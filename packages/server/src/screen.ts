import { partialReason } from './partial-reason.js';
import { createHash, randomUUID } from 'node:crypto';
import { createAIRouter, type AIRouter, type ClaudeCodeOptions } from '@devanalyst/ai';
import { componentKey, type ScreenAnalyzer } from '@devanalyst/analyzer';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import { createSourceLinks } from './source-links.js';
import {
  discoverTests,
  targetPaths,
  type CheckTestFiles,
  type DiscoverTargets,
} from './test-targets.js';
import { testDraft, type TestGrant } from './vitest-draft.js';
import type { createTestActions } from './test-actions.js';
import { sourceValidator } from './validate-sources.js';
import { fileView, offered, type FileViewPolicy, type FileGrant } from './file-view.js';
import { draftMessages } from './draft-parts.js';
import { anchors, componentContext, flowContext, snippetFrames } from './flow-context.js';
import { cacheFingerprint, isSafeCacheContent, type CacheIdentityInput } from '@devanalyst/cache';
import {
  DevAnalystError,
  type ClientEvent,
  type ComponentFlow,
  type ComponentText,
  type ComponentControl,
  type ComponentItem,
  type ComponentUpdate,
  type DevAnalystConfig,
  type Finding,
  type PageElement,
  type RuntimeTranslation,
  type ScreenAnalysisResult,
  type ScreenTranslation,
  type TranslationLanguage,
  type SourceReference,
} from '@devanalyst/core';
import { actionSources } from './action-sources.js';
import { excerptRanges, testedRanges } from './tested-source.js';
import { qaCases } from '@devanalyst/inspector/qa-cases';
import { glossaryTranslation } from '@devanalyst/inspector/glossary';
import type { Lookup } from './glossary.js';
import type { createViteAnalysisCache } from './cache.js';
import type { createSourceMapping } from './mapping.js';
import {
  describeComponent,
  exploreComponent,
  indexComponents,
  orderedScreenTexts,
  placements,
  type ComponentIndex,
} from './screen-view.js';

type Request = Extract<ClientEvent, { type: 'component.request' }>['payload'];
interface Run {
  readonly roots: readonly string[];
  readonly observedAt: string;
  readonly result: ScreenAnalysisResult;
  readonly index: ComponentIndex;
}
interface Page {
  readonly id: string;
  readonly files: Set<string>;
  /** Files in the order their first element appears on the page; the order the screen shows them. */
  readonly order: Map<string, number>;
  /** When the last batch of the index arrived. */
  indexedAt: number;
  texts: readonly ComponentText[];
  timer: ReturnType<typeof setTimeout> | undefined;
}
interface Translation {
  readonly destination?: RuntimeTranslation['destination'];
  readonly text: string;
  readonly origin: 'glossary' | 'ai';
}
/** Everything known about one target language; languages never share results or failures. */
interface Shelf {
  readonly known: Map<string, Translation>;
  readonly failures: Map<string, { attempts: number; at: number; code: string }>;
  readonly loaded: Set<string>;
  readonly saved: Map<string, string>;
}
interface TestScope {
  readonly run: Run;
  readonly placement: ReturnType<typeof createSourceLinks>['placement'];
}
const createShelf = (): Shelf => ({
  known: new Map(),
  failures: new Map(),
  loaded: new Set(),
  saved: new Map(),
});
/** Component names are sent as context only when they are plain identifiers. */
const regionName = /^[\p{L}\p{N}_$.-]{1,80}$/u;
const maxRuns = 8,
  maxRoots = 64,
  maxKnown = 5000,
  /** One request stays small enough to finish quickly and to fit the output budget. */
  batchTexts = 40,
  batchCharacters = 1600,
  maxAttempts = 2,
  retryAfterMs = 15_000;
/** These failures affect every batch; retrying each one would only repeat them. */
const fatal = new Set([
  'AI_DISABLED',
  'CLI_NOT_INSTALLED',
  'AI_CLI_INCOMPATIBLE',
  'AI_AUTH_UNAVAILABLE',
  'AI_QUOTA_EXHAUSTED',
  'AI_PERMISSION_DENIED',
  'DEVELOPMENT_ONLY',
]);

/**
 * Prepares a screen when it opens: describes its components and translates the Japanese texts in
 * their source. Hover only reads what is prepared here and never starts a translation.
 */
export function createScreenService(options: {
  readonly fileSelection?: NonNullable<FileViewPolicy['fileSelection']>;
  readonly access?: Promise<WorkspaceAccess>;
  readonly glossary?: Lookup;
  readonly workspaceRoot: string;
  readonly config: DevAnalystConfig;
  readonly mapping: ReturnType<typeof createSourceMapping>;
  readonly analyze: ScreenAnalyzer;
  readonly testTargets?: DiscoverTargets;
  readonly testActions?: ReturnType<typeof createTestActions>;
  readonly persistence: ReturnType<typeof createViteAnalysisCache>;
  readonly router?: AIRouter;
  readonly claude?: Pick<ClaudeCodeOptions, 'executable' | 'model'>;
  readonly maxMessageBytes: number;
  readonly sendComponent: (client: string, update: ComponentUpdate) => void;
  readonly sendTranslation: (client: string, update: ScreenTranslation) => void;
  readonly sendRuntimeTranslation: (client: string, update: RuntimeTranslation) => void;
  /** A failure that affects every request, so the shown AI status is no longer true. */
  readonly onAiFailure?: (code: string) => void;
}) {
  const { ai } = options.config;
  const router = options.router ?? createAIRouter(options);
  const writer = ai.enabled
    ? router.provider({
        maxFiles: 16,
        maxSourceBytes: 256 * 1024,
      })
    : null;
  // Retain the delivered order so a browser can identify steps and QA cases by ordinal.
  const views = new Map<
    string,
    {
      id: string;
      run: Run;
      items: ComponentItem[];
      grant?: FileGrant;
      navigation: ReturnType<typeof createSourceLinks>;
      placement: string;
      testReport?: NonNullable<ComponentUpdate['tests']>;
      testDependencies?: CheckTestFiles;
      /** Test files that this client approved and saved since the target list was read. */
      testSaved?: Readonly<Record<string, string>>;
      /** Tests follow components up the page, so they can need more files than the view. */
      testScope?: TestScope | undefined;
      testGrant?: TestGrant;
      revision: Request['revision'];
      controls: ComponentControl[];
      route: string;
      key: string;
    }
  >();
  const drafting = new Map<string, AbortController>();
  const previews = new Map<string, { next?: Request }>();
  const draftsStarted = new Map<string, number[]>();
  /** `signal` also ends with the selection, so a request for an earlier one blocks nothing. */
  const testing = new Map<
    string,
    { controller: AbortController; signal: AbortSignal; requestId: string }
  >();
  function clearView(client: string) {
    options.testActions?.revoke(client);
    testing.get(client)?.controller.abort();
    views.delete(client);
    const active = previews.get(client);
    if (active) delete active.next;
    drafting.get(client)?.abort();
    drafting.delete(client);
  }
  async function tests(client: string, request: Request) {
    const view = views.get(client);
    const { requestId, tests: intent } = request;
    function reply(report?: ComponentUpdate['tests'], error = 'SOURCE_CHANGED') {
      if (stopped) return;
      const update: ComponentUpdate = {
        requestId,
        state: report ? 'READY' : 'FAILED',
        error: report ? null : error,
        completion: report && !report.limited ? 'complete' : 'partial',
        limited: report?.limited ?? false,
        candidates: report?.candidates.length ?? 0,
        reset: true,
        items: [],
        ...(report ? { tests: report } : {}),
      };
      if (report) {
        if (report.limited)
          report.reason ??= report.candidates.length ? 'callerUnknown' : 'testScope';
        const fits = () =>
          Buffer.byteLength(JSON.stringify(update)) <= options.maxMessageBytes - 256;
        if (report.review) {
          const plan = report.review.plan;
          while (!fits() && plan.cases.length) {
            plan.cases.pop();
            plan.omitted++;
            report.reason = 'resultBudget';
            report.limited = update.limited = true;
            update.completion = 'partial';
          }
        }
        if (!fits()) for (const item of report.targets) delete item.preview;
        const { draft } = report;
        if (!fits() && draft?.stage === 'ready') {
          const messages = draftMessages(
            { ...update, tests: report },
            draft,
            options.maxMessageBytes,
          );
          if (!messages.length) return reply(undefined, 'ANALYSIS_LIMIT');
          // Give the socket time to send each message, as for a complete file.
          const next = (index: number) => {
            const message = messages[index];
            if (!message || stopped) return;
            options.sendComponent(client, message);
            setImmediate(next, index + 1);
          };
          return next(0);
        }
        while (!fits() && report.targets.length) {
          report.targets.pop();
          report.reason = 'resultBudget';
          report.limited = update.limited = true;
          update.completion = 'partial';
        }
        if (!fits()) return reply(undefined, 'ANALYSIS_LIMIT');
        if (view && !report.review && !report.draft && !report.comparison) view.testReport = report;
      }
      options.sendComponent(client, update);
    }
    if (
      !options.access ||
      !options.testTargets ||
      !intent ||
      request.qa ||
      request.step ||
      request.explore !== 'controls' ||
      !view ||
      view.id !== intent.snapshot ||
      view.key !== componentKey(request.component) ||
      view.route !== JSON.stringify(request.route) ||
      view.revision !== request.revision ||
      !runs.includes(view.run)
    )
      return reply();
    const selection = options.fileSelection?.(client, intent.inspection, request.route);
    if (
      !selection?.component?.start ||
      !selection.placement ||
      selection.signal.aborted ||
      selection.revision !== view.revision ||
      selection.component.file !== request.component.file ||
      selection.component.start.line !== request.component.start.line ||
      selection.component.start.column !== request.component.start.column ||
      JSON.stringify(selection.placement) !== view.placement ||
      selection.source.file !== request.component.file ||
      selection.revision !== view.run.result.hashes[selection.source.file] ||
      options.mapping.revision(selection.source.file) !== selection.revision
    )
      return reply();
    const previous = testing.get(client);
    const draft = intent.draft;
    if (draft?.action === 'cancel') {
      if (previous?.requestId === draft.requestId) previous.controller.abort();
      return;
    }
    if (previous && !previous.signal.aborted) return reply(undefined, 'ANALYSIS_BUSY');
    if (draft && !(draft.action === 'preview' && draft.local) && (!ai.enabled || !ai.generateTests))
      return reply(undefined, 'AI_DISABLED');
    if (draft?.action === 'generate') {
      const now = Date.now();
      const recent = (draftsStarted.get(client) ?? []).filter((t) => now - t < 60000);
      if (recent.length >= 10) return reply(undefined, 'AI_RATE_LIMITED');
      draftsStarted.set(client, [...recent, now]);
    }
    // Remember an approved save, so that its cases can be edited and approved again.
    const saved = options.testActions?.saved(client);
    if (saved) view.testSaved = { ...view.testSaved, [saved.file]: saved.hash };
    // A comparison only reads source, so a prepared draft and its approval stay valid.
    if (!intent.compare) {
      options.testActions?.revoke(client);
      if (draft?.action !== 'generate') delete view.testGrant;
    }
    const task = new AbortController();
    const signal = AbortSignal.any([selection.signal, task.signal]);
    testing.set(client, { controller: task, signal, requestId });
    try {
      // Discovery also reads type dependencies and test manifests outside the screen graph.
      if (
        intent.target &&
        view.testDependencies &&
        !(await view.testDependencies(view.testSaved ?? {}))
      )
        return reply();
      if (!intent.target) view.testScope = await testScope(client, view, request, signal);
      const scope = view.testScope ?? { run: view.run, placement: view.navigation.placement };
      const report = await discoverTests(
        options.workspaceRoot,
        options.access,
        options.testTargets,
        scope.run.result,
        scope.placement,
        selection.source,
        intent,
        signal,
        view.testReport,
        (check) => {
          view.testDependencies = check;
          delete view.testSaved;
        },
      );
      if (
        signal.aborted ||
        views.get(client) !== view ||
        !runs.includes(view.run) ||
        !runs.includes(scope.run) ||
        options.fileSelection?.(client, intent.inspection, request.route)?.signal !==
          selection.signal
      )
        return reply();
      if (report) {
        report.generation = ai.enabled && ai.generateTests;
        report.runs = !!options.config.source.runTests && !!options.testActions;
      }
      if (draft) {
        const target = view.testReport?.targets.find((t) => t.id === intent.target);
        const { result } = scope.run;
        const range =
          target &&
          targetPaths(result, selection.source, scope.placement).paths.get(
            JSON.stringify(target.source),
          )?.edge.scope;
        if (!target || !range || !report?.review || !report.graph) return reply();
        const validate = sourceValidator(options.workspaceRoot, options.access);
        const selected = () =>
          !signal.aborted &&
          views.get(client) === view &&
          runs.includes(view.run) &&
          runs.includes(scope.run) &&
          options.fileSelection?.(client, intent.inspection, request.route)?.signal ===
            selection.signal;
        /** An approved action outlives this selection, but not a change of its source. */
        const current = async (output?: string, savedHash?: string, started = false) =>
          (started || selected()) &&
          (await validate(result.hashes, result.missing, result.sourceAliases)) &&
          !!view.testDependencies &&
          (await view.testDependencies(
            { ...view.testSaved, ...(output && savedHash ? { [output]: savedHash } : {}) },
            output,
          ));
        report.draft = await testDraft({
          request: draft,
          register: (ready, check, plan, mutants) =>
            options.testActions?.register(client, ready, check, plan, target.source.file, mutants),
          target,
          range,
          graph: report.graph,
          plan: report.review.plan,
          session: view,
          router,
          signal,
          config: options.config,
          workspaceRoot: options.workspaceRoot,
          access: options.access,
          current,
        });
        delete report.review;
        if (!(await current())) return reply();
      }
      reply(report);
    } catch (error) {
      reply(undefined, error instanceof DevAnalystError ? error.code : 'ANALYSIS_UNAVAILABLE');
    } finally {
      if (testing.get(client)?.controller === task) testing.delete(client);
    }
  }
  async function preview(client: string, request: Request) {
    const { step, requestId } = request;
    const view = views.get(client);
    const reply = (
      snippets: NonNullable<ComponentUpdate['snippets']>,
      reset = true,
      last = true,
    ) => {
      if (!stopped)
        options.sendComponent(client, {
          requestId,
          state: !snippets.length ? 'FAILED' : last ? 'READY' : 'ANALYZING',
          error: snippets.length ? null : 'SOURCE_CHANGED',
          completion: 'complete',
          limited: false,
          candidates: 0,
          reset,
          items: [],
          snippets,
        });
    };
    if (
      !options.access ||
      !step ||
      request.qa ||
      request.explore !== 'controls' ||
      !view ||
      view.id !== step.snapshot ||
      view.revision !== request.revision ||
      view.key !== componentKey(request.component) ||
      view.route !== JSON.stringify(request.route) ||
      !runs.includes(view.run)
    )
      return reply([]);
    // One read per client at a time. Rapid clicks replace the queued selection.
    const active = previews.get(client);
    if (active) {
      active.next = request;
      return;
    }
    const job: { next?: Request } = {};
    previews.set(client, job);
    try {
      const { result } = view.run;
      const definition =
        step.group === 'definition' ? view.navigation.lookup(step.item, step.index) : undefined;
      const current = () => !stopped && views.get(client) === view && runs.includes(view.run);
      const item = view.items[step.item];
      const target = definition?.target ?? anchors(item, step)[0];
      // Only the live expanded selection can request its component. The browser sends no range.
      const selection =
        step.group === 'component' && step.inspection
          ? options.fileSelection?.(client, step.inspection, request.route)
          : undefined;
      if (
        step.group === 'component' &&
        (!selection ||
          selection.revision !== request.revision ||
          selection.revision !== result.hashes[selection.source.file])
      )
        return reply([]);
      const verified =
        item?.kind === 'control' &&
        !item.related &&
        target &&
        (definition
          ? view.navigation.verified(step.item, step.index)
          : target.file === item.source.file) &&
        (!selection ||
          (selection.source.file === target.file &&
            selection.source.start?.line === target.start?.line &&
            selection.source.start?.column === target.start?.column));
      if (step.file) {
        if (
          !verified ||
          !(await fileView(
            options,
            client,
            request,
            step,
            result,
            item.source,
            target,
            view,
            () => current() && !job.next,
            (payload) =>
              options.sendComponent(client, {
                requestId,
                error: null,
                completion: 'complete',
                limited: false,
                candidates: 0,
                items: [],
                ...payload,
              }),
          ))
        )
          reply([]);
        return;
      }
      delete view.grant;
      if (step.group === 'definition') {
        if (
          !definition ||
          !(await sourceValidator(options.workspaceRoot, options.access)(
            result.hashes,
            result.missing,
            result.sourceAliases,
          )) ||
          !current()
        )
          return reply([]);
        if (job.next) return;
      }
      const snippets = selection
        ? await componentContext(await options.access, result, selection.source)
        : await flowContext(
            await options.access,
            result,
            view.items,
            step,
            options.maxMessageBytes - 700,
            definition,
          );
      if (!current() || job.next || selection?.signal.aborted) return reply([]);
      let remaining =
        options.maxMessageBytes -
        800 -
        (step.expand === undefined
          ? Buffer.byteLength(JSON.stringify(snippets))
          : Buffer.byteLength(JSON.stringify({ ...snippets[0], code: '' })));
      // Every frame still needs room for code beside the links.
      if (selection) remaining = Math.min(remaining, Math.floor(options.maxMessageBytes / 2));
      if (
        verified &&
        snippets[0]?.source.file === target.file &&
        offered(options, target.file, result) &&
        remaining >= 24
      ) {
        snippets[0].canViewFile = true;
        remaining -= 24;
      }
      for (const snippet of snippets) {
        const links = view.navigation.links(
          step.item,
          snippet.source,
          remaining - 32,
          !!verified && snippet.source.file === target.file,
          selection?.source.start?.line,
        );
        if (links.length) {
          snippet.links = links;
          remaining -= Buffer.byteLength(JSON.stringify(links)) + 12;
        }
      }
      if (step.expand === undefined || !snippets[0]) {
        reply(snippets);
        return;
      }
      for (const frame of snippetFrames(snippets[0], options.maxMessageBytes - 700)) {
        if (job.next || stopped) return;
        if (!current() || selection?.signal.aborted) return reply([]);
        reply([frame.snippet], frame.reset, frame.last);
        if (!frame.last) await new Promise((resolve) => setImmediate(resolve));
      }
    } catch {
      reply([]);
    } finally {
      previews.delete(client);
      if (job.next && !stopped) track(preview(client, job.next));
    }
  }
  async function rewrite(client: string, request: Request) {
    const { qa, requestId } = request;
    const reply = (error: string | null, items: ComponentUpdate['items'] = []) => {
      if (!stopped)
        options.sendComponent(client, {
          requestId,
          state: error ? 'FAILED' : 'READY',
          error,
          completion: 'complete',
          limited: false,
          candidates: 0,
          reset: true,
          items,
        });
    };
    if (!writer) return reply('AI_DISABLED');
    const view = views.get(client);
    if (
      !qa ||
      request.explore !== 'controls' ||
      !view ||
      view.id !== qa.snapshot ||
      view.key !== componentKey(request.component) ||
      view.route !== JSON.stringify(request.route) ||
      !runs.includes(view.run)
    )
      return reply('SOURCE_CHANGED');
    const now = Date.now();
    const recent = (draftsStarted.get(client) ?? []).filter((at) => now - at < 60000);
    if (drafting.has(client) || recent.length >= 10) return reply('AI_RATE_LIMITED');
    const row = qaCases(view.controls, qa.language).cases[qa.index];
    if (!row) return reply('AI_CONTEXT_REJECTED');
    const active = new AbortController();
    drafting.set(client, active);
    draftsStarted.set(client, [...recent, now]);
    try {
      const draft = await writer.draftCase({
        facts: {
          language: qa.language,
          label: row.control.label,
          event: row.control.action?.event ?? '',
          scenario: row.title,
          evidence: row.evidence,
        },
        files: [...new Set(row.refs.map((s) => s.file))],
        sourceHashes: view.run.result.hashes,
        signal: active.signal,
      });
      if (views.get(client) !== view || !runs.includes(view.run)) return reply('SOURCE_CHANGED');
      const serialized = JSON.stringify(draft);
      if (
        !isSafeCacheContent(serialized) ||
        Buffer.byteLength(serialized) > options.maxMessageBytes - 700
      )
        return reply('AI_INVALID_OUTPUT');
      reply(null, [draft]);
    } catch (error: unknown) {
      const code = error instanceof DevAnalystError ? error.code : 'AI_PROVIDER_UNAVAILABLE';
      reply(/^[A-Z_]{1,64}$/.test(code) ? code : 'AI_PROVIDER_UNAVAILABLE');
    } finally {
      if (drafting.get(client) === active) drafting.delete(client);
    }
  }
  const provider =
    ai.enabled && ai.autoTranslate
      ? router.provider({ maxOutputTokens: 8192, maxTotalTokens: 80_000 })
      : null;
  const runtimeProvider =
    ai.enabled && ai.translateRuntimeText
      ? router.provider({ maxOutputTokens: 2048, maxTotalTokens: 20_000 })
      : null;
  /** Held in memory only, per language, for the life of the dev server. */
  const runtimeKnown: Record<TranslationLanguage, Map<string, Translation>> = {
    vi: new Map(),
    en: new Map(),
  };
  const runtimeBusy = new Set<string>(),
    runtimeCalls = new Map<string, number[]>();
  const pages = new Map<string, Page>(),
    latest = new Map<string, string>(),
    /** Chosen in the browser; kept while its tab moves between screens. */
    languages = new Map<string, TranslationLanguage>(),
    shelves: Readonly<Record<TranslationLanguage, Shelf>> = {
      vi: createShelf(),
      en: createShelf(),
    },
    running = new Map<string, Promise<Run | null>>();
  const history = new Map<string, WeakSet<Run>>();
  function rememberRun(client: string, entry: Run) {
    const visited = history.get(client) ?? new WeakSet<Run>();
    visited.add(entry);
    history.set(client, visited);
  }
  let runs: Run[] = [],
    generation = 0,
    stopped = false,
    translating: Promise<void> | null = null,
    blocked: { readonly code: string; readonly at: number } | null = null,
    retry: ReturnType<typeof setTimeout> | undefined,
    /** Open while a page wants translations; aborted as soon as no page is left. */
    demand = new AbortController();
  const controller = new AbortController();
  const jobs = new Set<Promise<void>>();
  function track(work: Promise<void>): void {
    const job = work.catch(() => undefined);
    jobs.add(job);
    void job.finally(() => jobs.delete(job));
  }

  async function run(files: readonly string[]): Promise<Run | null> {
    const roots = [...new Set(files)].slice(0, maxRoots).sort(),
      key = `${generation}:${roots.join('\n')}`;
    const active = running.get(key);
    if (active) return active;
    const started = generation;
    const work = (async () => {
      try {
        const result = await options.analyze(
          roots.map((file) => ({ file, start: null, end: null })),
          controller.signal,
        );
        const value = {
          roots,
          result,
          index: indexComponents(result),
          observedAt: new Date().toISOString(),
        };
        // A source change during analysis makes this result historical.
        if (started !== generation || stopped) return null;
        runs = [value, ...runs].slice(0, maxRuns);
        return value;
      } catch {
        return null;
      } finally {
        running.delete(key);
      }
    })();
    running.set(key, work);
    return work;
  }
  // A shared run can cover a common widget and unrelated roots opened by another tab.
  const available = (client: string, item: Run, files: ReadonlySet<string>) =>
    history.get(client)?.has(item) || item.roots.every((file) => files.has(file));
  /** Files on the screen, then loaded pages that only compose others and so never appear there. */
  const rootsOf = (files: Iterable<string>): Set<string> =>
    new Set([...new Set([...files, ...options.mapping.composers()])].slice(0, maxRoots));
  /** A root that could not be read stays missing; asking for it again would repeat the analysis. */
  const considered = (item: Run, file: string) =>
    file in item.result.hashes || item.roots.includes(file);
  const covering = (client: string, page: ReadonlySet<string>): Run | undefined => {
    const needed = rootsOf(page);
    return runs.find(
      (item) =>
        available(client, item, needed) &&
        [...page].every((file) => file in item.result.hashes) &&
        [...needed].every((file) => considered(item, file)),
    );
  };

  // --- Translations -------------------------------------------------------------------------
  const languageOf = (client: string): TranslationLanguage => languages.get(client) ?? 'vi';
  function remember(language: TranslationLanguage, id: string, value: Translation): void {
    const { known } = shelves[language];
    known.delete(id);
    if (known.size >= maxKnown) known.delete(known.keys().next().value ?? '');
    known.set(id, value);
  }
  function lookup(language: TranslationLanguage, text: ComponentText): Translation | undefined {
    const hit = shelves[language].known.get(text.id);
    if (hit) return hit;
    const glossary = (options.glossary ?? glossaryTranslation)(text.text, language);
    if (!glossary) return undefined;
    const value = { text: glossary, origin: 'glossary' } as const;
    remember(language, text.id, value);
    return value;
  }
  const retryable = (language: TranslationLanguage, text: ComponentText): boolean => {
    const failure = shelves[language].failures.get(text.id);
    return !failure || (failure.attempts < maxAttempts && Date.now() - failure.at >= retryAfterMs);
  };
  const waiting = (client: string, page: Page): ComponentText[] => {
    const language = languageOf(client);
    return provider && !blocked
      ? page.texts.filter((text) => !lookup(language, text) && retryable(language, text))
      : [];
  };
  function publish(client: string, texts: readonly ComponentText[]): void {
    const page = pages.get(client);
    if (stopped || !page) return;
    const language = languageOf(client),
      { failures } = shelves[language];
    const missing = page.texts.filter((text) => !lookup(language, text));
    const status = {
      language,
      state: !missing.length
        ? 'READY'
        : !provider
          ? 'AI_DISABLED'
          : waiting(client, page).length || translating
            ? 'TRANSLATING'
            : 'FAILED',
      error:
        missing.length && provider
          ? (blocked?.code ??
            missing.map((text) => failures.get(text.id)?.code).find(Boolean) ??
            null)
          : null,
      completed: page.texts.length - missing.length,
      total: page.texts.length,
    } as const;
    const items = texts.flatMap((text) => {
      const value = lookup(language, text);
      return value ? [{ id: text.id, ...value }] : [];
    });
    void send(items, 32, (batch) => options.sendTranslation(client, { ...status, items: batch }));
  }
  /** Splits items over frames that respect the configured bridge message size. */
  async function send<T>(
    items: readonly T[],
    limit: number,
    emit: (batch: T[], last: boolean) => void,
  ): Promise<void> {
    let batch: T[] = [],
      bytes = 0,
      frames = 0;
    const budget = options.maxMessageBytes - 700;
    for (const item of items) {
      const size = Buffer.byteLength(JSON.stringify(item)) + 1;
      if (size > budget) continue;
      if (batch.length >= limit || bytes + size > budget) {
        emit(batch, false);
        batch = [];
        bytes = 0;
        // Let the socket drain; the bridge drops peers whose buffer keeps growing.
        if (++frames % 2 === 0) await new Promise((resolve) => setImmediate(resolve));
      }
      batch.push(item);
      bytes += size;
    }
    emit(batch, true);
  }
  const identity = (
    language: TranslationLanguage,
    file: string,
    revision: string,
    part: number,
  ): CacheIdentityInput => ({
    scope: 'component',
    kind: 'translation',
    subject: cacheFingerprint({ screenTexts: file, part }),
    revision,
    // A translation depends on the text and the model only, not on analysis settings.
    policy: cacheFingerprint('screen-translation-2'),
    ...router.identity('translate'),
    schemaVersion: 'screen-translation-2',
    language,
  });
  /** An unchanged text keeps its translation after its file was edited, so stale records help. */
  async function load(
    language: TranslationLanguage,
    texts: readonly ComponentText[],
    hashes: Run['result']['hashes'],
  ) {
    const { loaded } = shelves[language];
    const destination = router.identity('translate');
    const files = new Map<string, ComponentText[]>();
    for (const text of texts)
      if (!lookup(language, text))
        files.set(text.source.file, [...(files.get(text.source.file) ?? []), text]);
    const store = files.size ? await options.persistence.store() : null;
    if (!store) return;
    for (const [file, wanted] of files) {
      const revision = hashes[file];
      const stamp = `${file}:${revision}`;
      if (!revision || loaded.has(stamp)) continue;
      const byText = new Map(wanted.map((text) => [text.text, text]));
      try {
        for (let part = 0; part < 4; part++) {
          const hit = await store.get(identity(language, file, revision, part), {
            allowStale: true,
          });
          const current = router.identity('translate');
          if (current.provider !== destination.provider || current.model !== destination.model)
            return;
          if (hit.status === 'miss' || hit.payload.type !== 'translation') break;
          for (const finding of hit.payload.findings) {
            const text = byText.get(finding.evidence?.code ?? '');
            if (text)
              remember(language, text.id, {
                text: finding.explanation,
                origin: 'ai',
                destination: router.destination('translate'),
              });
          }
        }
      } catch (error: unknown) {
        options.persistence.reportFailure(error);
      }
      // Marked only now: a preparation running at the same time must not take an unread file for
      // one without stored translations and send its texts again.
      loaded.add(stamp);
    }
  }
  async function save(language: TranslationLanguage, run: Run): Promise<void> {
    const destination = router.identity('translate');
    const { known, saved } = shelves[language];
    const store = await options.persistence.store();
    if (!store || stopped) return;
    const files = new Map<string, Map<string, Finding>>();
    for (const flow of run.result.components)
      for (const text of flow.texts) {
        const value = known.get(text.id);
        if (
          value?.origin !== 'ai' ||
          value.destination?.model !== destination.model ||
          value.destination?.provider !== (destination.provider === 'codex' ? 'codex' : 'claude') ||
          !isSafeCacheContent(value.text) ||
          !isSafeCacheContent(text.text)
        )
          continue;
        const findings = files.get(text.source.file) ?? new Map<string, Finding>();
        findings.set(text.id, {
          id: randomUUID(),
          type: 'translation',
          confidence: 'INFERRED',
          explanation: value.text,
          evidence: { source: text.source, code: text.text },
          analyzedAt: new Date().toISOString(),
          cacheStatus: 'miss',
        });
        files.set(text.source.file, findings);
      }
    for (const [file, findings] of files) {
      const revision = run.result.hashes[file];
      if (!revision) continue;
      const stamp = `${revision}:${[...findings.keys()].sort().join()}`;
      if (saved.get(file) === stamp) continue;
      saved.set(file, stamp);
      const list = [...findings.values()];
      try {
        for (let part = 0; part * 64 < Math.min(list.length, 256); part++) {
          const current = router.identity('translate');
          if (current.provider !== destination.provider || current.model !== destination.model)
            return;
          const key = identity(language, file, revision, part);
          const { generation } = await store.get(key);
          await store.put({
            identity: key,
            payload: { type: 'translation', findings: list.slice(part * 64, part * 64 + 64) },
            hashes: { [file]: revision },
            generation,
          });
        }
      } catch (error: unknown) {
        options.persistence.reportFailure(error);
      }
    }
  }
  /** One request has one target language; tabs with another target wait for the next request. */
  function nextBatch(size: number): { language: TranslationLanguage; texts: ComponentText[] } {
    const batch = new Map<string, ComponentText>();
    let characters = 0,
      language: TranslationLanguage | null = null;
    for (const [client, page] of pages) {
      const own = languageOf(client);
      if (language && own !== language) continue;
      for (const text of waiting(client, page)) {
        if (batch.has(text.id)) continue;
        if (batch.size >= size || characters + text.text.length > batchCharacters) {
          if (batch.size) return { language: own, texts: [...batch.values()] };
        }
        language = own;
        batch.set(text.id, text);
        characters += text.text.length;
      }
    }
    return { language: language ?? 'vi', texts: [...batch.values()] };
  }
  function fail(
    language: TranslationLanguage,
    texts: readonly ComponentText[],
    code: string,
    final = false,
  ): void {
    const { failures } = shelves[language];
    for (const { id } of texts) {
      const attempts = final ? maxAttempts : (failures.get(id)?.attempts ?? 0) + 1;
      failures.set(id, { attempts, at: Date.now(), code });
    }
  }
  /** One bounded loop serves every open page; it stops when no page waits for a text. */
  async function translate(): Promise<void> {
    if (!provider) return;
    const { signal } = demand;
    let size = batchTexts;
    for (;;) {
      const { language, texts: batch } = nextBatch(size);
      const { failures } = shelves[language];
      const current = runs[0];
      if (!batch.length || signal.aborted || !current) return;
      const hashes = Object.assign({}, ...runs.map((item) => item.result.hashes).reverse());
      try {
        const result = await provider.translate({
          requestId: randomUUID(),
          texts: batch.map(({ id, text, source, component }) => ({
            id,
            text,
            file: source.file,
            // A name that is not a plain component name is left out instead of failing the batch.
            ...(regionName.test(component) ? { region: component } : {}),
          })),
          sourceHashes: hashes,
          language,
          signal,
        });
        if (signal.aborted) return;
        const answered = new Set<string>();
        for (const item of result.translations) {
          answered.add(item.id);
          failures.delete(item.id);
          remember(language, item.id, {
            text: item.text,
            origin: 'ai',
            destination: result.destination,
          });
        }
        const rejected = new Set(result.rejected);
        fail(
          language,
          batch.filter((text) => rejected.has(text.id)),
          'AI_CONTEXT_REJECTED',
          true,
        );
        // A text left out of a valid answer is asked once more without waiting.
        for (const text of batch)
          if (!answered.has(text.id) && !rejected.has(text.id)) {
            const attempts = (failures.get(text.id)?.attempts ?? 0) + 1;
            failures.set(text.id, { attempts, at: 0, code: 'AI_INVALID_OUTPUT' });
          }
        for (const client of pages.keys()) publish(client, batch);
        for (const item of runs.slice(0, 2)) await save(language, item);
      } catch (error: unknown) {
        if (signal.aborted) return;
        const code = error instanceof DevAnalystError ? error.code : 'AI_PROVIDER_UNAVAILABLE';
        if (code === 'SOURCE_CHANGED') return;
        if (fatal.has(code)) {
          blocked = { code, at: Date.now() };
          if (code !== 'AI_DISABLED' && code !== 'DEVELOPMENT_ONLY') options.onAiFailure?.(code);
          return;
        }
        // A smaller request often succeeds after a timeout or a malformed long answer.
        if (size > 10 && ['AI_TIMEOUT', 'AI_INVALID_OUTPUT', 'AI_BUDGET_EXCEEDED'].includes(code)) {
          size = 10;
          continue;
        }
        fail(language, batch, code);
      }
    }
  }
  function startTranslating(): void {
    if (
      translating ||
      stopped ||
      ![...pages].some(([client, page]) => waiting(client, page).length)
    )
      return;
    const { signal } = demand;
    translating = translate().finally(() => {
      translating = null;
      // A page opened while the previous request was being cancelled still waits for its texts.
      if (signal.aborted) {
        startTranslating();
        return;
      }
      for (const client of pages.keys()) publish(client, []);
      const later = [...pages].some(([client, page]) => {
        const language = languageOf(client);
        return page.texts.some(
          (text) =>
            !lookup(language, text) &&
            (shelves[language].failures.get(text.id)?.attempts ?? maxAttempts) < maxAttempts,
        );
      });
      if (later && !blocked && !stopped) {
        clearTimeout(retry);
        retry = setTimeout(startTranslating, retryAfterMs);
        retry.unref();
      }
    });
    track(translating);
  }

  // --- Screens ------------------------------------------------------------------------------
  async function prepare(client: string, page: Page): Promise<void> {
    const prepared = covering(client, page.files) ?? (await run([...rootsOf(page.files)]));
    if (!prepared || stopped || pages.get(client) !== page) return;
    rememberRun(client, prepared);
    const roots = [...prepared.index.values()].filter((flow) =>
      page.files.has(flow.reference.file),
    );
    const texts = orderedScreenTexts(
      prepared.index,
      roots,
      (file) => page.order.get(file) ?? Number.MAX_SAFE_INTEGER,
    );
    const language = languageOf(client);
    await load(language, texts, prepared.result.hashes);
    // Choosing another language schedules its own preparation, which reads that language's cache.
    if (stopped || pages.get(client) !== page || languageOf(client) !== language) return;
    page.texts = texts;
    publish(client, texts);
    startTranslating();
  }
  function schedule(client: string, page: Page, delay: number): void {
    clearTimeout(page.timer);
    page.timer = setTimeout(() => {
      page.timer = undefined;
      track(prepare(client, page));
    }, delay);
  }
  /** Closing the last page or turning analysis off must also stop a queued transmission. */
  function leave(client: string): void {
    clearView(client);
    clearTimeout(pages.get(client)?.timer);
    pages.delete(client);
    latest.delete(client);
    if (pages.size) return;
    demand.abort();
    demand = new AbortController();
  }

  /** Opening a screen or choosing a language is a natural moment to try again, e.g. after sign-in. */
  function renew(): void {
    if (blocked && Date.now() - blocked.at >= retryAfterMs) blocked = null;
    for (const { failures } of Object.values(shelves))
      for (const [id, failure] of failures)
        if (failure.code !== 'AI_CONTEXT_REJECTED' && Date.now() - failure.at >= retryAfterMs)
          failures.delete(id);
  }

  /** Tabs that never send an index, for example because page analysis is turned off. */
  const unindexed = new Set<string>();
  /**
   * A selection right after a screen opens can arrive before the index of that screen. Wait for it
   * only while pages that share a component are still indistinguishable, and never for long.
   */
  async function settle(
    client: string,
    index: ComponentIndex,
    flow: ComponentFlow,
    request: Request,
    current: () => boolean,
  ): Promise<void> {
    await indexed(client, () => {
      if (!current()) return false;
      const files = pages.get(client)?.files;
      const { sites, matched } = placements(flow, request, files && { index, files });
      return matched && new Set(sites.map((site) => componentKey(site.parent))).size > 1;
    });
  }
  /** Wait for the page index while it can still change the answer. */
  async function indexed(client: string, undecided: () => boolean): Promise<void> {
    const started = Date.now();
    while (undecided()) {
      const now = Date.now(),
        indexedAt = pages.get(client)?.indexedAt;
      // Batches follow each other every 200 ms, so a longer pause means that all have arrived.
      if (indexedAt ? now - started > 2000 || now - indexedAt > 500 : unindexed.has(client)) return;
      if (!indexedAt && now - started > 700) unindexed.add(client);
      await new Promise((done) => setTimeout(done, 100));
    }
  }

  /** A selection right after a page opens can be described before the rest of the page is known. */
  async function testScope(
    client: string,
    view: { readonly run: Run },
    request: Request,
    signal: AbortSignal,
  ): Promise<TestScope | undefined> {
    await indexed(client, () => !signal.aborted && !stopped);
    const files = pages.get(client)?.files;
    if (!files || signal.aborted || [...files].every((file) => considered(view.run, file))) return;
    const wide =
      covering(client, files) ?? (await run([...rootsOf([request.component.file, ...files])]));
    const flow = wide?.index.get(componentKey(request.component));
    const { file } = request.component;
    if (!wide || !flow || wide.result.hashes[file] !== view.run.result.hashes[file]) return;
    rememberRun(client, wide);
    const evidence = { index: wide.index, files };
    return {
      run: wide,
      placement: createSourceLinks(wide.result, flow, request, evidence).placement,
    };
  }

  async function describe(client: string, request: Request): Promise<void> {
    const { component, revision, ancestors } = request;
    const current = () => !stopped && latest.get(client) === request.requestId;
    const reply = (
      state: ComponentUpdate['state'],
      extra: Partial<Omit<ComponentUpdate, 'requestId' | 'state'>> = {},
    ) => {
      if (current())
        options.sendComponent(client, {
          requestId: request.requestId,
          state,
          error: null,
          completion: 'complete',
          limited: false,
          candidates: 0,
          reset: true,
          items: [],
          ...extra,
        });
    };
    const mapped = options.mapping.revision(component.file);
    if (revision !== null && mapped !== revision) {
      reply('FAILED', { error: 'SOURCE_CHANGED', completion: 'partial' });
      return;
    }
    const key = componentKey(component),
      files = [component.file, ...ancestors.slice(0, 3).map((item) => item.file)];
    const find = (item: Run) =>
      (revision === null || item.result.hashes[component.file] === revision) &&
      (item.index.get(key) ??
        [...item.index.values()].find(
          (flow) =>
            flow.reference.file === component.file && flow.reference.name === component.name,
        ));
    const composers = options.mapping.composers();
    const roots = rootsOf([...files, ...(pages.get(client)?.files ?? [])]);
    let selected = runs.find(
      (item) =>
        available(client, item, roots) &&
        files.every((file) => file in item.result.hashes) &&
        composers.every((file) => !roots.has(file) || considered(item, file)) &&
        find(item),
    );
    const reused = !!selected;
    if (!selected) {
      reply('ANALYZING');
      const fresh = await run([...roots]);
      if (!current()) return;
      selected = fresh && find(fresh) ? fresh : undefined;
    }
    const flow = selected ? find(selected) : undefined;
    if (!selected || !flow) {
      reply('FAILED', { error: 'ANALYSIS_UNAVAILABLE', completion: 'partial' });
      return;
    }
    rememberRun(client, selected);
    await settle(client, selected.index, flow, request, current);
    if (!current()) return;
    const onPage = pages.get(client)?.files;
    const view = request.explore
      ? exploreComponent(
          selected,
          runs.filter((run) => run !== selected && history.get(client)?.has(run)),
          flow,
          request,
          reused,
          onPage,
        )
      : describeComponent(selected.index, flow, request, onPage);
    const { completion } = selected.result;
    let reset = true;
    const delivered = view.items.filter(
      (item) => Buffer.byteLength(JSON.stringify(item)) + 1 <= options.maxMessageBytes - 700,
    );
    if (request.explore === 'controls' && current()) {
      const navigation = createSourceLinks(
        selected.result,
        flow,
        request,
        onPage && { index: selected.index, files: onPage },
      );
      for (const [index, item] of delivered.entries()) {
        if (item.kind !== 'control' || item.related) continue;
        const links = navigation.links(
          index,
          item.source,
          options.maxMessageBytes - 750 - Buffer.byteLength(JSON.stringify(item)),
        );
        if (links.length) delivered[index] = { ...item, links };
        if (
          offered(options, item.source.file, selected.result) &&
          Buffer.byteLength(JSON.stringify(delivered[index])) + 25 <= options.maxMessageBytes - 700
        )
          delivered[index] = { ...item, ...(links.length ? { links } : {}), canViewFile: true };
      }
      views.set(client, {
        navigation,
        placement: JSON.stringify({ ancestors, instance: request.instance }),
        revision,
        id: request.requestId,
        run: selected,
        items: delivered,
        controls: delivered.filter((item) => item.kind === 'control'),
        route: JSON.stringify(request.route),
        key,
      });
    }
    await send(delivered, 32, (items, last) => {
      reply(last ? 'READY' : 'ANALYZING', {
        items,
        reset,
        completion,
        candidates: view.candidates,
        limited: view.limited || delivered.length !== view.items.length,
        reason: partialReason(
          selected.result,
          view.limited || delivered.length !== view.items.length,
        ),
      });
      reset = false;
    });
    // Prepared translations only: a hover never adds work for the provider.
    publish(
      client,
      view.items.filter((item) => item.kind === 'text'),
    );
  }

  /** Text of the screen written in source is translated from source; only the rest comes here. */
  async function translateText(
    client: string,
    request: Extract<ClientEvent, { type: 'runtime.text' }>['payload'],
  ): Promise<void> {
    const { requestId, language } = request;
    const reply = (
      state: RuntimeTranslation['state'],
      translation: string | null = null,
      error: string | null = null,
      destination?: RuntimeTranslation['destination'],
    ) => {
      if (!stopped)
        options.sendRuntimeTranslation(client, {
          requestId,
          language,
          state,
          error,
          translation,
          ...(destination ? { destination } : {}),
        });
    };
    if (!runtimeProvider) return reply('DISABLED');
    const text = request.text.replace(/\s+/g, ' ').trim();
    if (
      !/[\u3040-\u30ff\u3400-\u9fff]/u.test(text) ||
      !isSafeCacheContent(text) ||
      // Already prepared from source for this screen.
      pages.get(client)?.texts.some((item) => item.text.replace(/\s+/g, ' ').trim() === text)
    )
      return reply('SKIPPED');
    const term = (options.glossary ?? glossaryTranslation)(text, language);
    if (term) return reply('READY', term);
    const known = runtimeKnown[language].get(text);
    if (known) return reply('READY', known.text, null, known.destination);
    const now = Date.now(),
      recent = (runtimeCalls.get(client) ?? []).filter((at) => now - at < 60_000);
    if (runtimeBusy.has(client) || recent.length >= 20)
      return reply('FAILED', null, 'AI_RATE_LIMITED');
    runtimeCalls.set(client, [...recent, now]);
    runtimeBusy.add(client);
    reply('TRANSLATING');
    try {
      const result = await runtimeProvider.translate({
        requestId: randomUUID(),
        texts: [{ id: 'text', text }],
        sourceHashes: {},
        language,
        runtime: true,
        signal: controller.signal,
      });
      const answer = result.translations.find((item) => item.id === 'text')?.text;
      if (answer) {
        const map = runtimeKnown[language];
        if (map.size >= 500) map.delete(map.keys().next().value ?? '');
        map.set(text, { text: answer, origin: 'ai', destination: result.destination });
        reply('READY', answer, null, result.destination);
      } else reply(result.rejected.length ? 'SKIPPED' : 'FAILED', null, null);
    } catch (error: unknown) {
      const code = error instanceof DevAnalystError ? error.code : 'AI_PROVIDER_UNAVAILABLE';
      if (code !== 'DEVELOPMENT_ONLY' && code !== 'AI_DISABLED') options.onAiFailure?.(code);
      reply('FAILED', null, /^[A-Z_]{1,64}$/.test(code) ? code : 'AI_PROVIDER_UNAVAILABLE');
    } finally {
      runtimeBusy.delete(client);
    }
  }

  return {
    /** Ranges behind a question about a test target. The client names only the target. */
    async testedSource(
      client: string,
      ask: Extract<ClientEvent, { type: 'inspector.ask' }>['payload'],
    ) {
      const view = views.get(client);
      const report = view?.testReport;
      const target = report?.targets.find((item) => item.id === ask.target);
      const selection = options.fileSelection?.(client, ask.requestId, ask.route);
      if (
        stopped ||
        !options.access ||
        !view ||
        !target ||
        !selection ||
        selection.signal.aborted ||
        report?.inspection !== ask.requestId
      )
        return;
      const scope = view.testScope ?? { run: view.run, placement: view.navigation.placement };
      const { result } = scope.run;
      const tested = targetPaths(result, selection.source, scope.placement).paths.get(
        JSON.stringify(target.source),
      )?.edge.scope;
      if (!tested || !runs.includes(scope.run) || result.hashes[tested.file] !== target.revision)
        return;
      const access = await options.access;
      const files = new Map<string, string>();
      const ranges: SourceReference[] = [];
      for (const range of testedRanges(result, tested)) {
        let text = files.get(range.file);
        if (text === undefined) {
          text = await access.readSource(range.file);
          if (createHash('sha256').update(text).digest('hex') !== result.hashes[range.file]) return;
          files.set(range.file, text);
        }
        ranges.push(...excerptRanges(text, range));
      }
      return { ranges, result };
    },
    async selectedAction(
      client: string,
      request: Extract<ClientEvent, { type: 'inspector.request' }>['payload'],
    ) {
      const { placement, element } = request;
      if (!placement || stopped || request.mode !== 'expanded') return;
      const site = options.mapping.resolve(element);
      if (!site?.component || options.mapping.inspect(element)?.private) return;
      const parents = placement.ancestors.filter((p) => options.mapping.revision(p.file));
      if (parents.length !== placement.ancestors.length) return;
      const files = new Set([
        element.file,
        ...parents.map((p) => p.file),
        ...(pages.get(client)?.files ?? []),
      ]);
      const routerFile = options.mapping.routeRoot();
      if (routerFile) files.add(routerFile);
      for (const file of options.mapping.composers()) if (files.size < maxRoots) files.add(file);
      // A previous screen may mount the same widget under a different parent.
      const current =
        runs.find(
          (entry) =>
            entry.roots.length === files.size && entry.roots.every((file) => files.has(file)),
        ) ?? (await run([...files]));
      if (
        !current ||
        stopped ||
        current.result.hashes[element.file] !== element.revision ||
        parents.some((p) => current.result.hashes[p.file] !== options.mapping.revision(p.file))
      )
        return;
      const action = actionSources(
        current.result,
        current.index,
        site.source,
        placement,
        pages.get(client)?.files,
      );
      return action && { ...action, result: current.result };
    },
    translateText(
      client: string,
      request: Extract<ClientEvent, { type: 'runtime.text' }>['payload'],
    ): void {
      if (!stopped) track(translateText(client, request));
    },
    /** Structural page index: the files whose components are mounted on the current screen. */
    index(client: string, pageId: string, elements: readonly PageElement[]): void {
      if (stopped || !elements.length) return;
      let page = pages.get(client);
      if (page?.id !== pageId) {
        // A hover on this route can arrive before its first batched page index.
        // Only leaving the route or a newer hover supersedes that request.
        clearTimeout(page?.timer);
        page = {
          id: pageId,
          files: new Set(),
          order: new Map(),
          indexedAt: 0,
          texts: [],
          timer: undefined,
        };
        pages.set(client, page);
        renew();
      }
      page.indexedAt = Date.now();
      unindexed.delete(client);
      const before = page.files.size;
      for (const element of elements)
        if (page.files.size < maxRoots) {
          page.files.add(element.file);
          if (!page.order.has(element.file)) page.order.set(element.file, page.order.size);
        }
      // Index batches arrive every 200 ms. Let consecutive roots settle together.
      // Explicit component requests still run immediately.
      if (page.files.size !== before) schedule(client, page, 275);
    },
    request(client: string, request: Request): void {
      if (stopped) return;
      if (request.tests) {
        track(tests(client, request));
        return;
      }
      if (request.step) {
        track(preview(client, request));
        return;
      }
      if (request.qa) {
        track(rewrite(client, request));
        return;
      }
      clearView(client);
      latest.set(client, request.requestId);
      track(describe(client, request));
    },
    /**
     * Translates the open screen into the chosen language. A request that is already running
     * finishes first; its answer is stored, so returning to that language sends nothing.
     */
    setLanguage(client: string, language: TranslationLanguage): void {
      if (stopped || languageOf(client) === language) return;
      languages.set(client, language);
      const page = pages.get(client);
      if (!page) return;
      renew();
      // Nothing is requested for this page until stored translations have been read.
      page.texts = [];
      schedule(client, page, 0);
    },
    providerChanged(manual: boolean): void {
      blocked = null;
      for (const shelf of Object.values(shelves))
        for (const store of Object.values(shelf)) store.clear();
      for (const map of Object.values(runtimeKnown)) map.clear();
      if (manual) {
        demand.abort();
        demand = new AbortController();
      }
      for (const [client, page] of pages) schedule(client, page, 0);
    },
    remove: leave,
    disconnect(client: string): void {
      leave(client);
      draftsStarted.delete(client);
      history.delete(client);
      unindexed.delete(client);
      languages.delete(client);
      runtimeCalls.delete(client);
    },
    invalidate(file: string): void {
      generation++;
      for (const [client, view] of views)
        if (
          file === '*' ||
          file in view.run.result.hashes ||
          view.run.result.missing.includes(file)
        )
          clearView(client);
      if (file === '*') {
        runs = [];
        for (const shelf of Object.values(shelves))
          for (const store of Object.values(shelf)) store.clear();
        blocked = null;
      } else {
        runs = runs.filter(
          ({ result }) => !(file in result.hashes) && !result.missing.includes(file),
        );
        for (const [client, page] of pages)
          if (!covering(client, page.files)) schedule(client, page, 400);
      }
    },
    async stop(): Promise<void> {
      stopped = true;
      for (const client of views.keys()) clearView(client);
      demand.abort();
      clearTimeout(retry);
      for (const page of pages.values()) clearTimeout(page.timer);
      controller.abort();
      await Promise.allSettled([...jobs]);
      history.clear();
      pages.clear();
    },
  };
}
