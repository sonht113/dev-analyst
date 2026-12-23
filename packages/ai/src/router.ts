import {
  DevAnalystError,
  providerOrder,
  type AiStatus,
  type DevAnalystConfig,
  type ProviderName,
  type ModelTask,
  type ModelSettings,
} from '@devanalyst/core';
import { createClaudeCodeProvider, createCodexProvider } from './claude.js';
import type { EditingProvider, TestNamingProvider } from './contracts.js';
import {
  aiError,
  modelTasks,
  codingModels,
  taskModelMenu,
  type ClaudeCodeOptions,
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
const priority: Record<ModelTask | 'check', number> = {
  coding: 0,
  chat: 1,
  qa: 1,
  explain: 2,
  check: 2,
  translate: 3,
  background: 4,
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
  const menus = order.map((name) =>
    taskModelMenu(ai, name, name === 'claude' ? settings.claude?.model : undefined),
  );
  const sessions = new Map(modelTasks.map((task) => [task, new AbortController()]));
  let preferences: ModelSettings = {
    revision: 0,
    ...(ai.taskProviders ? { providers: structuredClone(ai.taskProviders) } : {}),
  };
  let notice: Routing['notice'];
  let sequence = 0;
  function preferred(task: ModelTask | 'check'): ProviderName {
    const override = task === 'qa' || task === 'check' ? undefined : preferences.providers?.[task];
    return override ?? (selection === 'auto' ? primary : selection);
  }
  function destination(task: ModelTask) {
    const first = preferred(task);
    const provider =
      selection === 'auto' && task !== 'coding' && cooling.has(first)
        ? (order.find((name) => !cooling.has(name)) ?? first)
        : first;
    return { provider, model: modelFor(provider, task) };
  }

  function modelFor(name: ProviderName, task: ModelTask) {
    const model = menus.find((menu) => menu.provider === name)?.choices[task][
      preferences[name]?.[task] ?? 0
    ];
    if (!model) throw aiError('INVALID_CONFIG');
    return model;
  }
  function identity(task: ModelTask) {
    const { provider, model } = destination(task);
    return { provider: provider === 'codex' ? 'codex' : 'claude-code', model };
  }
  function snapshot(): AiStatus {
    if (!ai.enabled) return status;
    const current =
      preferences.revision || preferences.providers ? { ...status, models: preferences } : status;
    if (order.length === 1 && active === 'claude') return current;
    return {
      ...current,
      routing: {
        active,
        selection,
        automatic,
        switchable: order.length > 1,
        reason,
        revision,
        ...(cooling.size ? { cooling: [...cooling.keys()] } : {}),
        ...(notice ? { notice } : {}),
      },
    };
  }
  function selectModels(next: ModelSettings) {
    if (!ai.enabled || epoch.signal.aborted || next.revision !== preferences.revision) return false;
    const changed = new Set<ModelTask>();
    for (const [task, name] of Object.entries(next.providers ?? {})) {
      if (
        !modelTasks.some((t) => t === task && t !== 'qa') ||
        !name ||
        !order.includes(name) ||
        (task === 'coding' && !ai.editSource && name !== preferences.providers?.coding)
      )
        return false;
    }
    for (const task of modelTasks)
      if (task !== 'qa' && preferences.providers?.[task] !== next.providers?.[task])
        changed.add(task);
    for (const name of ['claude', 'codex'] as const) {
      const requested = next[name];
      const menu = menus.find((item) => item.provider === name);
      if (!menu) {
        if (requested) return false;
        continue;
      }
      for (const task of modelTasks) {
        const index = requested?.[task] ?? 0;
        if (
          !Number.isInteger(index) ||
          !menu.choices[task][index] ||
          (task === 'coding' && !ai.editSource && index)
        )
          return false;
        if (index !== (preferences[name]?.[task] ?? 0)) changed.add(task);
      }
    }
    if (!changed.size) return false;
    preferences = { ...structuredClone(next), revision: preferences.revision + 1 };
    // Reviews already submitted are pinned to their explicitly selected model.
    for (const task of changed)
      if (task !== 'coding') {
        sessions.get(task)?.abort();
        sessions.set(task, new AbortController());
      }
    publish(
      status.state === 'ready' ? { ...status, verification: 'login-detected' } : status,
      true,
    );
    return true;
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
  function build(name: ProviderName, limits: Limits, task: ModelTask = 'explain') {
    const model = modelFor(name, task);
    const base = { workspaceRoot: settings.workspaceRoot, source, ...limits };
    return name === 'codex'
      ? createCodexProvider({
          ...base,
          ai,
          executable: codex?.executable ?? 'codex',
          model,
        })
      : createClaudeCodeProvider({
          ...base,
          ...settings.claude,
          ai:
            task === 'coding'
              ? ai
              : { ...ai, models: { ...ai.models, translate: model, explain: model } },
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
    task: ModelTask | 'check',
    signal: AbortSignal | undefined,
    work: (name: ProviderName, signal: AbortSignal) => Promise<T>,
    pinned?: ProviderName,
    verification: (result: T) => AiStatus['verification'] = () => 'inference-verified',
  ): Promise<T> {
    if (!ai.enabled) throw aiError('AI_DISABLED');
    if (signal !== undefined && !(signal instanceof AbortSignal))
      throw aiError('AI_CONTEXT_REJECTED');
    const session = epoch.signal;
    const signals = [session];
    if (signal) signals.push(signal);
    const taskSignal = task === 'check' ? undefined : sessions.get(task)?.signal;
    if (taskSignal) signals.push(taskSignal);
    const deadline = new Deadline(ai.timeoutMs, AbortSignal.any(signals));
    try {
      return await gate.run(
        deadline.signal,
        async () => {
          if (pinned) {
            deadline.check();
            if (!order.includes(pinned)) throw aiError('AI_DISABLED');
            const result = await work(pinned, deadline.signal);
            deadline.check();
            if (active === pinned && !cooling.has(pinned))
              publish({ state: 'ready', error: null, verification: 'inference-verified' });
            return result;
          }
          const first = preferred(task);
          const candidates =
            selection === 'auto' ? [first, ...order.filter((name) => name !== first)] : [first];
          let failedProvider: ProviderName | undefined;
          let failure: DevAnalystError | undefined;
          for (const name of candidates) {
            deadline.check();
            failedProvider = name;
            const hold = cooling.get(name);
            if (hold && hold.until > Date.now()) {
              failure = hold.error;
              continue;
            }
            if (cooling.delete(name)) {
              if (notice?.from === name) notice = undefined;
              if (active !== name && (name === primary || cooling.has(active))) activate(name);
              else publish(status, true);
            }
            try {
              const result = await work(name, deadline.signal);
              deadline.check();
              if (cooling.has(name)) throw aiError('CANCELLED');
              const evidence = verification(result);
              // A late login check must not overwrite a completed inference in the same session.
              if (
                active === name &&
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
              if (!cooling.has(name)) {
                cooling.set(name, {
                  until: Date.now() + ai.fallback.cooldownMinutes * 60000,
                  error,
                });
                const to = order.find((other) => !cooling.has(other));
                if (to && task !== 'coding')
                  notice = { id: ++sequence, task, from: name, to, reason: error.code };
                if (to && active === name) activate(to);
                else publish(status, true);
              }
            }
          }
          const error = failure ?? aiError('AI_PROVIDER_UNAVAILABLE');
          if (failedProvider === active || cooling.has(active))
            publish({ state: 'unavailable', error: error.code });
          throw error;
        },
        priority[task],
      );
    } finally {
      deadline.dispose();
    }
  }
  function provider(
    limits: Limits = {},
    purpose: 'explain' | 'chat' | 'background' = 'explain',
  ): Pick<
    EditingProvider,
    'explain' | 'explainDetailed' | 'translate' | 'draftCase' | 'proposeEdit'
  > &
    TestNamingProvider {
    // Validate configured CLI options at service creation, before accepting any requests.
    const providers = new Map<
      string,
      { model: string; instance: EditingProvider & TestNamingProvider }
    >();
    function get(name: ProviderName, task: ModelTask) {
      const key = name + ':' + task;
      const model = modelFor(name, task);
      const existing = providers.get(key);
      if (existing?.model === model) return existing.instance;
      const instance = build(name, limits, task);
      providers.set(key, { model, instance });
      return instance;
    }
    for (const name of order) get(name, purpose);
    return {
      explain: (request) =>
        dispatch(purpose, request.signal, (name, signal) =>
          get(name, purpose).explain({ ...request, signal }),
        ),
      explainDetailed: (request) =>
        dispatch(purpose, request.signal, async (name, signal) => ({
          destination: { provider: name, model: modelFor(name, purpose) },
          ...(await get(name, purpose).explainDetailed({ ...request, signal })),
        })),
      translate: (request) =>
        dispatch(
          'translate',
          request.signal,
          async (name, signal) => ({
            destination: { provider: name, model: modelFor(name, 'translate') },
            ...(await get(name, 'translate').translate({ ...request, signal })),
          }),
          undefined,
          (result) => (result.translations.length ? 'inference-verified' : undefined),
        ),
      proposeEdit: (request) => {
        request.onStage?.('queued');
        return dispatch(
          'coding',
          request.signal,
          (name, signal) =>
            get(name, 'coding').proposeEdit({
              ...request,
              signal,
              coding: request.coding ?? {
                provider: name,
                model: modelFor(name, 'coding'),
                effort: ai.effort?.coding ?? 'medium',
              },
            }),
          request.coding?.provider ?? preferred('coding'),
        );
      },
      nameTests: (request) =>
        dispatch(
          'qa',
          request.signal,
          (name, signal) => {
            const current = destination('qa');
            if (
              !ai.generateTests ||
              current.provider !== name ||
              current.model !== request.destination.model
            )
              throw aiError('AI_CONTEXT_REJECTED');
            return get(name, 'qa').nameTests({ ...request, signal });
          },
          request.destination.provider,
        ),
      draftCase: (request) =>
        dispatch('qa', request.signal, (name, signal) =>
          get(name, 'qa').draftCase({ ...request, signal }),
        ),
    };
  }
  async function check() {
    if (!ai.enabled) return;
    const session = epoch.signal;
    try {
      await dispatch(
        'check',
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
    notice = undefined;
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
            await build(name, {}, 'translate').checkReadiness({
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
    codingModels(ai, name, name === 'claude' ? settings.claude?.model : undefined),
  );
  return {
    menus,
    selectModels,
    editModels,
    provider,
    identity,
    destination,
    snapshot,
    check,
    select,
    diagnostics,
    stop: () => epoch.abort(),
  };
}
export type AIRouter = ReturnType<typeof createAIRouter>;
