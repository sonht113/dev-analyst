import { CodexCheck, IncompatibleCodex } from './codex-policy.js';
import { discoverCodex, invokeCodex } from './codex.js';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import {
  DevAnalystError,
  findingSchema,
  isSafeSourceContent,
  providerOrder,
} from '@devanalyst/core';
import type {
  EditRequest,
  EditingProvider,
  TestNamingProvider,
  ClaudeReadiness,
  ExplanationRequest,
  ExplanationResult,
  ModelResponse,
  TranslationRequest,
  TranslationResult,
} from './contracts.js';
import {
  aiError,
  claudeOptionsSchema,
  codingModels,
  requiredFlags,
  safetyArguments,
  type ClaudeCodeOptions,
  type CodexOptions,
} from './options.js';
import {
  Deadline,
  RequestGate,
  pause,
  resolveExecutable,
  runProcess,
  type Executable,
} from './process.js';
import {
  ClaudeStream,
  explanationContract,
  translationContracts,
  qaContract,
  testNamesContract,
  attributeContract,
  editContract,
  inferenceArguments,
  type Contract,
} from './protocol.js';
import {
  prepareContext,
  prepareCase,
  prepareTestNames,
  prepareEdit,
  replaceLiteral,
  prepareTranslation,
  sensitiveText,
  verifySnapshots,
  type PreparedContext,
} from './context.js';

/** Placeholders stand for runtime values; a translation that loses one would misreport the text. */
function samePlaceholders(source: string, translation: string): boolean {
  const list = (text: string) => JSON.stringify([...(text.match(/\{[^{}]*\}/g) ?? [])].sort());
  return list(source) === list(translation);
}
const globalGate = new RequestGate(4, 32);
const authSchema = z.looseObject({ loggedIn: z.boolean() });
/** No side effects at import/factory time. AI context transmission requires explicit enabled + permitted paths. */
export function createClaudeCodeProvider(
  input: ClaudeCodeOptions,
): EditingProvider & TestNamingProvider {
  return createProvider(input, 'claude-code');
}

export function createCodexProvider(input: CodexOptions): EditingProvider & TestNamingProvider {
  return createProvider({ ...input, executable: input.executable ?? 'codex' }, 'codex');
}

function createProvider(
  input: ClaudeCodeOptions,
  id: ExplanationResult['provider'],
): EditingProvider & TestNamingProvider {
  const parsed = claudeOptionsSchema.safeParse(input);
  if (!parsed.success || (parsed.data.ai.enabled && !parsed.data.ai.permittedPaths.length))
    throw new DevAnalystError(
      'INVALID_CONFIG',
      `Provide bounded ${id === 'codex' ? 'Codex' : 'Claude'} options and explicit AI permitted paths.`,
    );
  const options = parsed.data,
    gate = new RequestGate(options.ai.concurrency, options.maxQueue);
  function guard(inference: boolean): void {
    if (process.env['NODE_ENV'] === 'production') throw aiError('DEVELOPMENT_ONLY');
    const name = id === 'codex' ? 'codex' : 'claude';
    if (
      inference &&
      (!options.ai.enabled ||
        !providerOrder(options.ai).includes(name) ||
        (options.ai.providers && !options.ai.providers[name]?.enabled))
    )
      throw aiError('AI_DISABLED');
    if (id === 'codex') {
      if (
        process.platform !== 'darwin' &&
        !(process.platform === 'win32' && process.arch === 'x64')
      )
        throw aiError('AI_CLI_INCOMPATIBLE');
      return;
    }
    if (
      process.env['ANTHROPIC_BASE_URL'] ||
      ['CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'].some(
        (key) => process.env[key] === '1',
      )
    )
      throw aiError('AI_CLI_INCOMPATIBLE');
  }
  async function job<T>(
    signal: AbortSignal | undefined,
    work: (deadline: Deadline, cwd: string) => Promise<T>,
    edit?: EditRequest,
  ): Promise<T> {
    if (signal !== undefined && !(signal instanceof AbortSignal))
      throw aiError('AI_CONTEXT_REJECTED');
    const deadline = new Deadline(options.ai.timeoutMs, signal);
    try {
      return await gate.run(deadline.signal, () =>
        globalGate.run(deadline.signal, async () => {
          deadline.check();
          edit?.onStage?.('context');
          const cwd = await mkdtemp(join(tmpdir(), `devanalyst-${id}-`));
          try {
            return await work(deadline, cwd);
          } finally {
            await rm(cwd, { recursive: true, force: true, maxRetries: 3 });
          }
        }),
      );
    } catch (error: unknown) {
      capability = undefined;
      throw error instanceof DevAnalystError ? error : aiError('AI_PROVIDER_UNAVAILABLE');
    } finally {
      deadline.dispose();
    }
  }
  // One short-lived entry per configured provider. Always resolve the binary,
  // recheck its identity at spawn and authenticate each job. Diagnostics probe afresh.
  let capability: { path: string; identity: string; release: string; until: number } | undefined;
  async function discover(
    deadline: Deadline,
    cwd: string,
    detected?: (release: string) => void,
    diagnostics?: CodexCheck,
    resolved?: Executable,
  ) {
    const executable = resolved ?? (await resolveExecutable(options.executable));
    if (id === 'codex')
      return discoverCodex(executable, cwd, options, deadline.signal, detected, diagnostics);
    const cached = capability;
    let release: string;
    if (
      !resolved &&
      cached &&
      cached.until > performance.now() &&
      cached.path === executable.path &&
      cached.identity === executable.identity
    ) {
      release = cached.release;
    } else {
      capability = undefined;
      const version = await runProcess(executable, ['--version'], cwd, options, deadline.signal);
      const match = /^(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,64})?) \(Claude Code\)\s*$/.exec(
        version.stdout,
      );
      if (version.code !== 0 || !match?.[1]) throw aiError('AI_CLI_INCOMPATIBLE');
      release = match[1];
      detected?.(release);
      const help = await runProcess(executable, ['--help'], cwd, options, deadline.signal);
      const advertised = new Set(help.stdout.match(/--[a-z][a-z-]*/g) ?? []);
      if (help.code !== 0 || requiredFlags.some((flag) => !advertised.has(flag)))
        throw aiError('AI_CLI_INCOMPATIBLE');
      if (process.platform === 'win32')
        capability = { ...executable, release, until: performance.now() + 60_000 };
    }
    const status = await runProcess(
      executable,
      [...safetyArguments, 'auth', 'status', '--json'],
      cwd,
      options,
      deadline.signal,
    );
    let raw: unknown;
    try {
      raw = JSON.parse(status.stdout);
    } catch {
      throw aiError('AI_AUTH_UNAVAILABLE');
    }
    const auth = authSchema.safeParse(raw);
    if (!auth.success) throw aiError('AI_AUTH_UNAVAILABLE');
    return { executable, version: release, authenticated: status.code === 0 && auth.data.loggedIn };
  }
  async function invoke<T>(
    contract: Contract<T>,
    executable: Executable,
    release: string,
    cwd: string,
    deadline: Deadline,
    prompt: string,
    account?: (usage: { inputTokens: number; outputTokens: number }) => void,
    sources?: Iterable<string>,
    started?: () => void,
  ) {
    deadline.check();
    const supplied = Buffer.byteLength(prompt + contract.systemPrompt + contract.jsonSchema);
    if (
      Buffer.byteLength(prompt) > options.maxContextBytes ||
      supplied > options.maxInputTokens ||
      supplied + options.maxOutputTokens > options.maxTotalTokens
    )
      throw aiError('AI_BUDGET_EXCEEDED');
    if (id === 'codex') {
      const result = await invokeCodex(
        executable,
        cwd,
        options,
        deadline.signal,
        contract,
        prompt,
        sources,
        started,
      );
      account?.(result);
      return result;
    }
    const stream = new ClaudeStream(release);
    const process = await runProcess(
      executable,
      inferenceArguments(options, contract),
      cwd,
      options,
      deadline.signal,
      prompt,
      stream.observe,
      undefined,
      started,
    );
    const usage = stream.usage();
    account?.(usage);
    if (
      usage.inputTokens + usage.outputTokens > options.maxTotalTokens ||
      usage.outputTokens > options.maxOutputTokens
    )
      throw aiError('AI_BUDGET_EXCEEDED');
    return stream.finish(process, contract.schema);
  }
  /** One prepared request with bounded retries, total budgets and a source recheck per attempt. */
  async function converse<T>(
    contract: Contract<T>,
    context: Pick<PreparedContext, 'prompt' | 'tokenUpperBound' | 'snapshots' | 'access'>,
    deadline: Deadline,
    cwd: string,
    edit?: EditRequest,
    current?: () => Promise<boolean>,
  ): Promise<{ response: T; attempts: number; inputTokens: number; outputTokens: number }> {
    edit?.onStage?.('startup');
    const found = await discover(deadline, cwd);
    if (!found.authenticated) throw aiError('AI_AUTH_UNAVAILABLE');
    let attempts = 0,
      inputTokens = 0,
      outputTokens = 0;
    while (attempts <= (current ? 0 : options.retries)) {
      deadline.check();
      if (
        (attempts + 1) * (context.tokenUpperBound + options.maxOutputTokens) >
        options.maxTotalTokens
      )
        throw aiError('AI_BUDGET_EXCEEDED');
      attempts++;
      try {
        if (current && !(await current())) throw aiError('SOURCE_CHANGED');
        await verifySnapshots(context, deadline);
        const result = await invoke(
          contract,
          found.executable,
          found.version,
          cwd,
          deadline,
          context.prompt,
          (usage) => {
            inputTokens += usage.inputTokens;
            outputTokens += usage.outputTokens;
            if (inputTokens + outputTokens > options.maxTotalTokens)
              throw aiError('AI_BUDGET_EXCEEDED');
          },
          context.snapshots.keys(),
          edit
            ? () => {
                edit.onStage?.('provider');
                edit.progress?.('thinking');
              }
            : undefined,
        );
        edit?.onStage?.('validating');
        await verifySnapshots(context, deadline);
        return { response: result.response, attempts, inputTokens, outputTokens };
      } catch (error: unknown) {
        if (
          !(error instanceof DevAnalystError) ||
          !['AI_RATE_LIMITED', 'AI_PROVIDER_UNAVAILABLE'].includes(error.code) ||
          current !== undefined ||
          attempts > options.retries ||
          (edit?.maxAttempts !== undefined && attempts >= edit.maxAttempts)
        )
          throw error;
        edit?.onStage?.('retry');
        await pause(Math.min(options.retryDelayMs * 2 ** (attempts - 1), 5000), deadline.signal);
        await verifySnapshots(context, deadline);
      }
    }
    throw aiError('AI_PROVIDER_UNAVAILABLE');
  }
  function convert(context: PreparedContext, response: ModelResponse) {
    const findings: ExplanationResult['findings'][number][] = [],
      citations: ExplanationResult['citations'][number][] = [];
    for (const item of response.explanations) {
      if (
        sensitiveText(item.text) ||
        new Set(item.evidenceIds).size !== item.evidenceIds.length ||
        item.evidenceIds.some((id) => !context.evidence.has(id)) ||
        (item.kind === 'translation'
          ? !item.uiTextId || !context.uiText.has(item.uiTextId)
          : item.uiTextId !== null)
      )
        throw aiError('AI_INVALID_OUTPUT');
      const ui = item.uiTextId ? context.uiText.get(item.uiTextId) : null;
      const references = item.evidenceIds.flatMap((id) => {
        const reference = context.evidence.get(id);
        return reference && (!ui || reference.evidence?.code.includes(ui)) ? [reference] : [];
      });
      const evidence = references[0]?.evidence ?? null;
      // Semantic model prose is never promoted to VERIFIED merely for citing a real source.
      const confidence =
        evidence &&
        item.confidence !== 'UNKNOWN' &&
        references.every((reference) => reference.confidence !== 'UNKNOWN')
          ? 'INFERRED'
          : 'UNKNOWN';
      const finding = findingSchema.parse({
        id: randomUUID(),
        type: item.kind === 'translation' ? 'translation' : 'explanation',
        explanation: item.text,
        confidence,
        evidence,
        analyzedAt: new Date().toISOString(),
        cacheStatus: 'miss',
      });
      findings.push(finding);
      citations.push({
        findingId: finding.id,
        evidenceIds: references.map((reference) => reference.id),
        uiTextId: item.uiTextId,
      });
    }
    return { findings, citations };
  }
  const provider: EditingProvider & TestNamingProvider = {
    id,
    async checkReadiness(input = {}): Promise<ClaudeReadiness> {
      const diagnostics = id === 'codex' ? new CodexCheck() : undefined;
      let available = false,
        authenticated: boolean | null = null,
        compatible = false,
        release: string | null = null;
      try {
        guard(input.probe ?? false);
        diagnostics?.enter('executable');
        return await job(input.signal, async (deadline, cwd) => {
          const executable = await resolveExecutable(options.executable);
          available = true;
          const found = await discover(
            deadline,
            cwd,
            (value) => {
              release = value;
            },
            diagnostics,
            executable,
          );
          compatible = true;
          authenticated = found.authenticated;
          if (!authenticated) throw aiError('AI_AUTH_UNAVAILABLE');
          if (input.probe && id === 'codex') {
            diagnostics?.enter('inference');
            // One fixed synthetic request, independent of source context, retries and routing.
            const { response } = await invoke(
              translationContracts.vi,
              found.executable,
              found.version,
              cwd,
              deadline,
              JSON.stringify({ language: 'vi', texts: [{ id: 't1', text: 'こんにちは' }] }),
            );
            const [item] = response.translations;
            if (
              response.translations.length !== 1 ||
              item?.id !== 't1' ||
              sensitiveText(item.text) ||
              !samePlaceholders('こんにちは', item.text)
            )
              throw aiError('AI_INVALID_OUTPUT');
          } else if (input.probe) {
            const result = await invoke(
              explanationContract,
              found.executable,
              found.version,
              cwd,
              deadline,
              JSON.stringify({
                language: 'vi',
                question: 'Dịch lời chào tiếng Nhật sang tiếng Việt.',
                deterministicFindings: [],
                uiText: [{ id: 'probe', text: 'こんにちは' }],
              }),
            );
            if (
              !result.response.explanations.every(
                (item) =>
                  item.evidenceIds.length === 0 &&
                  (item.uiTextId === null || item.uiTextId === 'probe'),
              )
            )
              throw aiError('AI_INVALID_OUTPUT');
          }
          diagnostics?.enter('complete');
          return {
            ...(diagnostics ? { diagnostics: diagnostics.report() } : {}),
            available: true,
            version: found.version,
            compatible: true,
            authenticated: true,
            nonInteractive: input.probe ? 'ready' : 'unverified',
            error: null,
          };
        });
      } catch (error: unknown) {
        const failure =
          error instanceof DevAnalystError ? error : aiError('AI_PROVIDER_UNAVAILABLE');
        return {
          ...(diagnostics ? { diagnostics: diagnostics.report(failure) } : {}),
          available,
          version: failure instanceof IncompatibleCodex ? failure.version : release,
          compatible,
          authenticated,
          nonInteractive: 'unavailable',
          error: failure.toJSON(),
        };
      }
    },
    async explainDetailed(request: ExplanationRequest): Promise<ExplanationResult> {
      guard(true);
      if (typeof request !== 'object' || request === null) throw aiError('AI_CONTEXT_REJECTED');
      return job(request.signal, async (deadline, cwd) => {
        const context = await prepareContext(options, request, deadline);
        const result = await converse(explanationContract, context, deadline, cwd);
        return {
          requestId: request.requestId,
          provider: id,
          language: 'vi',
          ...convert(context, result.response),
          usage: {
            attempts: result.attempts,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            suppliedTokenUpperBound: context.tokenUpperBound,
            durationMs: performance.now() - deadline.started,
          },
        };
      });
    },
    async proposeEdit(request) {
      guard(true);
      if (
        request.maxAttempts !== undefined &&
        (!Number.isSafeInteger(request.maxAttempts) || request.maxAttempts < 1)
      )
        throw aiError('AI_BUDGET_EXCEEDED');
      return job(
        request.signal,
        async (deadline, cwd) => {
          const provider = id === 'codex' ? 'codex' : 'claude';
          const models = codingModels(options.ai, provider, options.model);
          const model = request.coding?.model ?? models[0]?.model;
          const effort = request.coding?.effort ?? options.ai.effort?.coding ?? 'medium';
          if (
            !model ||
            (request.coding && request.coding.provider !== provider) ||
            !models.some((entry) => entry.model === model && entry.efforts.includes(effort))
          )
            throw aiError('AI_CONTEXT_REJECTED');
          const context = await prepareEdit(options, request, deadline);
          const coding = { provider, model, effort } satisfies NonNullable<EditRequest['coding']>;
          if (request.attributeId) {
            const { response } = await converse(
              { ...attributeContract, coding },
              context,
              deadline,
              cwd,
              request,
            );
            request.progress?.('validating');
            if (response.changes.length !== context.targets.length)
              throw aiError('AI_INVALID_OUTPUT');
            const [first, ...additional] = context.targets.map(
              ({ targetId, fragment, range, start, end }) => {
                const change = response.changes.find((item) => item.targetId === targetId);
                if (!change || change.expected !== fragment) throw aiError('AI_INVALID_OUTPUT');
                const replacement = replaceLiteral(range, change.replacement);
                if (replacement === fragment) throw aiError('AI_INVALID_OUTPUT');
                return { targetId, start, end, replacement };
              },
            );
            if (!first) throw aiError('AI_INVALID_OUTPUT');
            return {
              start: first.start,
              end: first.end,
              replacement: first.replacement,
              ...(additional.length ? { additional } : {}),
            };
          }
          const { response } = await converse(
            { ...editContract, coding },
            context,
            deadline,
            cwd,
            request,
          );
          request.progress?.('validating');
          const replacement = response.replacement;
          if (
            !replacement?.trim() ||
            sensitiveText(replacement) ||
            !isSafeSourceContent(replacement) ||
            /[\ud800-\udfff]/u.test(replacement)
          )
            throw aiError('AI_INVALID_OUTPUT');
          return { start: context.start, end: context.end, replacement };
        },
        request,
      );
    },
    async nameTests(request) {
      guard(true);
      if (!options.ai.generateTests) throw aiError('AI_DISABLED');
      return job(request.signal, async (deadline, cwd) => {
        const context = await prepareTestNames(options, request);
        if (context.prompt !== request.payload) throw aiError('AI_CONTEXT_REJECTED');
        const { response } = await converse(
          testNamesContract,
          context,
          deadline,
          cwd,
          undefined,
          request.current,
        );
        const ids = new Set(request.cases.map((c) => c.id));
        if (
          sensitiveText(response.suite) ||
          !isSafeSourceContent(response.suite) ||
          response.cases.some(
            (c) => !ids.delete(c.id) || sensitiveText(c.title) || !isSafeSourceContent(c.title),
          ) ||
          ids.size
        )
          throw aiError('AI_INVALID_OUTPUT');
        return response;
      });
    },
    async draftCase(request) {
      guard(true);
      if (!request || typeof request !== 'object') throw aiError('AI_CONTEXT_REJECTED');
      return job(request.signal, async (deadline, cwd) => {
        const context = await prepareCase(options, request, deadline);
        const { response } = await converse(qaContract, context, deadline, cwd);
        if (
          response.language !== request.facts.language ||
          [response.title, response.given, ...response.steps, response.expected].some(sensitiveText)
        )
          throw aiError('AI_INVALID_OUTPUT');
        return response;
      });
    },
    async translate(request: TranslationRequest): Promise<TranslationResult> {
      guard(true);
      if (typeof request !== 'object' || request === null) throw aiError('AI_CONTEXT_REJECTED');
      return job(request.signal, async (deadline, cwd) => {
        const context = await prepareTranslation(options, request, deadline);
        if (!context.sent.size)
          return {
            requestId: request.requestId,
            translations: [],
            rejected: context.rejected,
            usage: { inputTokens: 0, outputTokens: 0 },
          };
        const result = await converse(context.contract, context, deadline, cwd);
        const accepted = new Map<string, string>();
        for (const item of result.response.translations) {
          const source = context.sent.get(item.id);
          // An invented or repeated id means the answer cannot be matched to its texts safely.
          if (!source || accepted.has(source.id)) throw aiError('AI_INVALID_OUTPUT');
          if (!sensitiveText(item.text) && samePlaceholders(source.text, item.text))
            accepted.set(source.id, item.text);
        }
        return {
          requestId: request.requestId,
          translations: [...accepted].map(([id, text]) => ({ id, text })),
          rejected: context.rejected,
          usage: { inputTokens: result.inputTokens, outputTokens: result.outputTokens },
        };
      });
    },
    async explain(request) {
      return (await provider.explainDetailed(request)).findings;
    },
  };
  return provider;
}
