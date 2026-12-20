import {
  DevAnalystError,
  providerOrder,
  type AiStatus,
  type DevAnalystConfig,
  type ProviderName,
} from '@devanalyst/core';
import { createClaudeCodeProvider, createCodexProvider } from './claude.js';
import type { EditingProvider } from './contracts.js';
import {
  aiError,
  claudeModels,
  codingModels,
  type ClaudeCodeOptions,
  type ClaudeTask,
} from './options.js';
import { Deadline, RequestGate } from './process.js';

type Routing = NonNullable<AiStatus['routing']>;
type Limits = Pick<
  ClaudeCodeOptions,
  'maxFiles' | 'maxSourceBytes' | 'maxTotalTokens' | 'maxOutputTokens'
>;
type Settings = {
  config: DevAnalystConfig;
  workspaceRoot: string;
  claude?: Pick<ClaudeCodeOptions, 'executable' | 'model'>;
  changed?: (status: AiStatus) => void;
};
const availability = new Set([
  'AI_AUTH_UNAVAILABLE',
  'CLI_NOT_INSTALLED',
  'AI_CLI_INCOMPATIBLE',
  'AI_PROVIDER_UNAVAILABLE',
]);
const unavailable = (code: string) =>
  availability.has(code) || code === 'AI_QUOTA_EXHAUSTED' || code === 'AI_RATE_LIMITED';

/** One controller per development server, shared by all lanes and tabs. */
export function createAIRouter(settings: Settings) {
  const { ai, source } = settings.config;
  const order = providerOrder(ai);
  if (!order[0]) throw aiError('INVALID_CONFIG');
  const primary = order[0];
  const automatic = ai.mode === 'auto-fallback';
  let selection: Routing['selection'] = automatic ? 'auto' : primary;
  let active: ProviderName = primary;
  let revision = 0;
  let reason: string | null = null;
  let epoch = new AbortController();
  let status: AiStatus = { state: ai.enabled ? 'checking' : 'off', error: null };
  const cooling = new Map<ProviderName, { until: number; error: DevAnalystError }>();
  const gate = new RequestGate(ai.concurrency, 16);
  const claude = ai.providers?.claude;
  const codex = ai.providers?.codex;
  const models = claudeModels(
    { models: { ...ai.models, ...claude?.models } },
    settings.claude?.model,
  );
  const codexModel = codex?.model ?? 'gpt-6.3-astra';

  function identity(task: ClaudeTask) {
    return active === 'codex'
      ? { provider: 'codex', model: codexModel }
      : { provider: 'claude-code', model: models[task] };
  }
  function snapshot(): AiStatus {
    if (!ai.enabled || (order.length === 1 && active === 'claude')) return status;
    return {
      ...status,
      routing: { active, selection, automatic, switchable: order.length > 1, reason, revision },
    };
  }
  function publish(next: AiStatus, force = false) {
    if (
      !force &&
      next.state === status.state &&
      next.error === status.error &&
      next.verification === status.verification
    )
      return;
    status = next;
    settings.changed?.(snapshot());
  }
  function build(name: ProviderName, limits: Limits) {
    const base = { workspaceRoot: settings.workspaceRoot, source, ...limits };
    return name === 'codex'
      ? createCodexProvider({
          ...base,
          ai,
          executable: codex?.executable ?? 'codex',
          model: codexModel,
        })
      : createClaudeCodeProvider({
          ...base,
          ...settings.claude,
          ai: { ...ai, models: { ...ai.models, ...claude?.models, ...models } },
          executable: claude?.executable ?? settings.claude?.executable ?? 'claude',
        });
  }
  function allowed(code: string) {
    if (selection !== 'auto') return false;
    if (code === 'AI_QUOTA_EXHAUSTED') return ai.fallback.onQuotaExceeded;
    if (code === 'AI_RATE_LIMITED') return ai.fallback.onRateLimit;
    return availability.has(code) && ai.fallback.onUnavailable;
  }
  function activate(name: ProviderName) {
    if (name === active) return;
    reason = name === primary ? null : (cooling.get(active)?.error.code ?? null);
    active = name;
    publish({ state: 'checking', error: null }, true);
  }

  /** Retries stay inside a provider. Each permitted destination is tried at most once. */
  async function dispatch<T>(
    signal: AbortSignal | undefined,
    work: (name: ProviderName, signal: AbortSignal) => Promise<T>,
    pinned?: ProviderName,
    verification: (result: T) => AiStatus['verification'] = () => 'inference-verified',
  ): Promise<T> {
    if (!ai.enabled) throw aiError('AI_DISABLED');
    if (signal !== undefined && !(signal instanceof AbortSignal))
      throw aiError('AI_CONTEXT_REJECTED');
    const session = epoch.signal;
    const deadline = new Deadline(
      ai.timeoutMs,
      signal ? AbortSignal.any([signal, session]) : session,
    );
    try {
      return await gate.run(deadline.signal, async () => {
        if (pinned) {
          deadline.check();
          if (!order.includes(pinned)) throw aiError('AI_DISABLED');
          const result = await work(pinned, deadline.signal);
          deadline.check();
          if (active === pinned && !cooling.has(pinned))
            publish({ state: 'ready', error: null, verification: 'inference-verified' });
          return result;
        }
        const candidates = selection === 'auto' ? order : [selection];
        let failure: DevAnalystError | undefined;
        for (const name of candidates) {
          deadline.check();
          const hold = cooling.get(name);
          if (hold && hold.until > Date.now()) {
            failure = hold.error;
            continue;
          }
          cooling.delete(name);
          activate(name);
          try {
            const result = await work(name, deadline.signal);
            deadline.check();
            if (active !== name || cooling.has(name)) throw aiError('CANCELLED');
            const evidence = verification(result);
            // A late login check must not overwrite a completed inference in the same session.
            if (
              evidence &&
              !(evidence === 'login-detected' && status.verification === 'inference-verified')
            )
              publish({ state: 'ready', error: null, verification: evidence });
            return result;
          } catch (error) {
            deadline.check();
            if (!(error instanceof DevAnalystError) || !unavailable(error.code)) throw error;
            failure = error;
            if (!allowed(error.code)) break;
            cooling.set(name, { until: Date.now() + ai.fallback.cooldownMinutes * 60000, error });
          }
        }
        const error = failure ?? aiError('AI_PROVIDER_UNAVAILABLE');
        publish({ state: 'unavailable', error: error.code });
        throw error;
      });
    } finally {
      deadline.dispose();
    }
  }
  function provider(
    limits: Limits = {},
  ): Pick<
    EditingProvider,
    'explain' | 'explainDetailed' | 'translate' | 'draftCase' | 'proposeEdit'
  > {
    // Validate configured CLI options at service creation, before accepting any requests.
    const providers = new Map(order.map((name) => [name, build(name, limits)] as const));
    function get(name: ProviderName) {
      const instance = providers.get(name);
      if (!instance) throw aiError('AI_DISABLED');
      return instance;
    }
    return {
      explain: (request) =>
        dispatch(request.signal, (name, signal) => get(name).explain({ ...request, signal })),
      explainDetailed: (request) =>
        dispatch(request.signal, (name, signal) =>
          get(name).explainDetailed({ ...request, signal }),
        ),
      translate: (request) =>
        dispatch(
          request.signal,
          (name, signal) => get(name).translate({ ...request, signal }),
          undefined,
          (result) => (result.translations.length ? 'inference-verified' : undefined),
        ),
      proposeEdit: (request) =>
        dispatch(
          request.signal,
          (name, signal) => get(name).proposeEdit({ ...request, signal }),
          request.coding?.provider,
        ),
      draftCase: (request) =>
        dispatch(request.signal, (name, signal) => get(name).draftCase({ ...request, signal })),
    };
  }
  async function check() {
    if (!ai.enabled) return;
    const session = epoch.signal;
    try {
      await dispatch(
        session,
        async (name, signal) => {
          const result = await build(name, {}).checkReadiness({ signal });
          if (result.error) throw aiError(result.error.code);
        },
        undefined,
        () => 'login-detected',
      );
    } catch (error) {
      if (!session.aborted && status.state === 'checking')
        publish({
          state: 'unavailable',
          error: error instanceof DevAnalystError ? error.code : 'INVALID_CONFIG',
        });
    }
  }
  function select(choice: Routing['selection'] | 'check') {
    if (!ai.enabled || epoch.signal.aborted) return false;
    if (order.length === 1 && (choice !== 'check' || active === 'claude')) return false;
    if (choice !== 'check' && (choice === 'auto' ? !automatic : !order.includes(choice)))
      return false;
    if (choice !== 'check' && selection === choice) return false;
    if (choice === 'check') {
      if (status.state === 'checking') return false;
      publish({ state: 'checking', error: null });
      return true;
    }
    epoch.abort();
    epoch = new AbortController();
    selection = choice;
    cooling.clear();
    active = selection === 'auto' ? primary : selection;
    reason = null;
    revision++;
    publish({ state: 'checking', error: null }, true);
    return true;
  }
  async function diagnostics(probe?: 'codex') {
    if (probe === 'codex' && (!ai.enabled || !order.includes('codex')))
      throw aiError('AI_DISABLED');
    const results = await Promise.all(
      order.map(
        async (name) =>
          [
            name,
            await build(name, {}).checkReadiness({
              signal: epoch.signal,
              probe: probe === 'codex' && name === 'codex',
            }),
          ] as const,
      ),
    );
    const usable = results.find(
      ([name, result]) =>
        (name === primary || (automatic && ai.fallback.onUnavailable)) &&
        result.authenticated &&
        result.compatible &&
        !result.error,
    );
    return {
      providers: Object.fromEntries(results),
      preferred: primary,
      available: usable?.[0] ?? null,
    };
  }
  const editModels = order.flatMap((name) =>
    codingModels(ai, name, name === 'claude' ? models.explain : codexModel),
  );
  return {
    editModels,
    provider,
    identity,
    snapshot,
    check,
    select,
    diagnostics,
    stop: () => epoch.abort(),
  };
}
export type AIRouter = ReturnType<typeof createAIRouter>;
