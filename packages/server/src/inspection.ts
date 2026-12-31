import { createHash, randomUUID } from 'node:crypto';
import { sourceValidator } from './validate-sources.js';
import { ANALYSIS_WAIT_MS, waitForAnalysis } from './analysis-wait.js';
import {
  eligibleEditSources,
  eligibleLocalLiterals,
  previewLocalLiteral,
  prepareLocalEdit,
  selectedSourceEvidence,
  previewEditSources,
  type EditStage,
  type EditSource,
  type AIRouter,
} from '@devanalyst/ai';
import {
  createPageOrchestrator,
  createWorkerAnalyzer,
  type StaticAnalyzerOptions,
} from '@devanalyst/analyzer';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import {
  cacheFingerprint,
  createCacheKey,
  isSafeCacheContent,
  type CacheIdentityInput,
} from '@devanalyst/cache';
import {
  DevAnalystError,
  type ClientEvent,
  type EditSelection,
  type EditContext,
  type EditOption,
  type DevAnalystConfig,
  type InspectorItem,
  type MappingSite,
  type ScreenAnalysisResult,
  type StaticAnalysisResult,
  type SourceReference,
  type InspectorUpdate,
  type Finding,
} from '@devanalyst/core';
import type { createScreenService } from './screen.js';
import type { createSourceMapping } from './mapping.js';
import type { createViteAnalysisCache } from './cache.js';
import { EditLimitError, previewEdit } from './source-edit.js';
import { containerEvidence, selectComponentSummary, selectInspection } from './inspection-view.js';
import { glossaryTranslation } from '@devanalyst/inspector/glossary';
import type { Lookup } from './glossary.js';
type Request = Extract<ClientEvent, { type: 'inspector.request' }>['payload'];
type Ask = Extract<ClientEvent, { type: 'inspector.ask' }>['payload'];
interface FollowUp {
  readonly questionId: string;
  readonly controller: AbortController;
}
type DeferredLane = 'ai' | 'translation';
interface Session {
  fileReady?: boolean;
  request: Request;
  controller: AbortController;
  routeKey: string;
  /** At most one follow-up question runs per selection. */
  followup: FollowUp | null;
  /** In-memory only; never logged or persisted. Cleared with the selection. */
  history: { readonly question: string; readonly answer: string }[];
  asked: number;
  deferred: Partial<Record<DeferredLane, () => Promise<void>>>;
  edit?: {
    key: string;
    targets: Map<string, SourceReference>;
    impact?: { callers: SourceReference[]; observedAt: string; hashes: Map<string, string> };
    menu?: Promise<EditOption[] | null>;
    component: SourceReference | null;
    related: SourceReference[];
    hashes: Readonly<Record<string, string>>;
    busy: boolean;
    count: number;
    attempts: number;
  };
}
function containsRange(outer: SourceReference, inner: SourceReference) {
  if (outer.file !== inner.file || !outer.start || !outer.end || !inner.start || !inner.end)
    return false;
  const before = (
    a: NonNullable<SourceReference['start']>,
    b: NonNullable<SourceReference['start']>,
  ) => a.line < b.line || (a.line === b.line && a.column <= b.column);
  return before(outer.start, inner.start) && before(inner.end, outer.end);
}
function editSources(
  grant: NonNullable<Session['edit']>,
  target: string,
  context: EditContext,
): EditSource[] {
  const source = grant.targets.get(target);
  if (!source || !grant.hashes[source.file])
    throw new DevAnalystError('SOURCE_CHANGED', 'Choose a current target.');
  const extra =
    context === 'related'
      ? grant.related
      : context === 'component' && grant.component
        ? [grant.component]
        : [];
  const ranges = new Set<string>();
  const sources: EditSource[] = [];
  for (const ref of [source, ...extra]) {
    const id = JSON.stringify(ref);
    const revision = grant.hashes[ref.file];
    if (!revision || ranges.has(id)) continue;
    // References inside another displayed snippet would still be sent after being unchecked.
    if (context === 'related' && sources.some((item) => containsRange(item.source, ref))) continue;
    ranges.add(id);
    if (context === 'related') {
      for (let index = sources.length - 1; index > 0; index--) {
        const item = sources[index];
        if (item && containsRange(ref, item.source)) sources.splice(index, 1);
      }
    }
    sources.push(
      context === 'component' && ref === grant.component && ref !== source
        ? { source: ref, revision, role: 'component' }
        : { source: ref, revision },
    );
  }
  return sources;
}
/** Bounded conversational follow-ups per selected element. */
const FOLLOWUP_LIMIT = 8;
const EDIT_LIMIT = 8;
// Bound local checks independently, including rejected input and cancelled queue entries.
const EDIT_ATTEMPTS = 16;
const FOLLOWUP_HISTORY = 2;
const FOLLOWUP_INSTRUCTION =
  'Answer the developer follow-up question about the selected element in concise Vietnamese. Use only the supplied deterministic evidence and cite it. If the evidence does not answer the question, say so and mark it UNKNOWN. Never claim runtime execution or invent endpoints, destinations or behavior.';
/** Runtime results stay on the machine (ADR 0081), so the model works from the source alone. */
const TESTED_INSTRUCTION =
  'The question is about failed test cases. The first excerpt starts the tested source, the others continue it or are code it uses. Trace each failing input through this source with exact code names, say what it returns and why that differs from the expectation, then propose the smallest source change. If an expectation contradicts a rule in the source, ask the developer to confirm it. The actual test output is not supplied. Cite 1-3 supplied IDs per finding, uiTextId null. ';
const UNTESTED_INSTRUCTION =
  'The question is about failed test cases, but the tested source could not be supplied because of its size, content or permissions. Say so first. ';
function followUpQuestion(
  instruction: string,
  question: string,
  history: readonly { readonly question: string; readonly answer: string }[],
): string {
  const clip = (text: string, length: number) =>
    text.length > length ? text.slice(0, length - 1) + '…' : text;
  const turns = history
    .slice(-FOLLOWUP_HISTORY)
    .map(
      (turn) =>
        `Earlier question: ${clip(turn.question, 200)}\nEarlier answer (model-authored, INFERRED): ${clip(turn.answer, 300)}`,
    );
  // The provider accepts at most 2000 characters; drop the oldest turns first.
  for (;;) {
    const text = [FOLLOWUP_INSTRUCTION + ' ' + instruction, ...turns, `Question: ${question}`].join(
      '\n\n',
    );
    if (text.length <= 2000 || !turns.length) return text;
    turns.shift();
  }
}
interface Context {
  readonly evidence: readonly Finding[];
  readonly hashes: Readonly<Record<string, string>>;
  readonly missing: readonly string[];
  readonly aliases: Readonly<Record<string, string>>;
  readonly instruction: string;
}
export function createInspectionService(options: {
  workspaceRoot: string;
  config: DevAnalystConfig;
  selectedAction?: ReturnType<typeof createScreenService>['selectedAction'];
  testedSource?: ReturnType<typeof createScreenService>['testedSource'];
  analyzer?: Pick<
    StaticAnalyzerOptions,
    'aliases' | 'tsconfig' | 'compilerOptions' | 'limits' | 'framework'
  >;
  router: AIRouter;
  mapping: ReturnType<typeof createSourceMapping>;
  access: Promise<WorkspaceAccess>;
  glossary?: Lookup;
  orchestrator?: ReturnType<typeof createPageOrchestrator>;
  persistence: ReturnType<typeof createViteAnalysisCache>;
  maxMessageBytes: number;
  send: (client: string, update: InspectorUpdate) => void;
}) {
  const active = new Map<string, Session>();
  let stopped = false;
  const jobs = new Set<Promise<void>>();
  const own = !options.orchestrator;
  const aiEditing = options.config.ai.enabled && options.config.ai.editSource;
  const localEditing = options.config.source.editLiterals === true;
  const workers =
    own || aiEditing || localEditing
      ? createWorkerAnalyzer({
          ...options.analyzer,
          workspaceRoot: options.workspaceRoot,
          source: options.config.source,
        })
      : undefined;
  const validate = sourceValidator(options.workspaceRoot, options.access);
  const engine =
    options.orchestrator ??
    createPageOrchestrator({
      analyze: (request) =>
        workers
          ? workers.analyzeDetailed(request)
          : Promise.reject(new DevAnalystError('INTERNAL_ERROR', 'Analysis workers unavailable.')),
      validate,
      persistence: options.persistence.hooks,
      limits: { maxEntries: 32, maxPages: 32, concurrency: 1 },
    });
  const policyForEdits = {
    workspaceRoot: options.workspaceRoot,
    source: options.config.source,
    ai: options.config.ai,
  };
  let lookups = 0,
    checking = 0;
  async function editOptions(
    session: Session,
    grant: NonNullable<Session['edit']>,
    input: Extract<ClientEvent, { type: 'edit.context' }>['payload'],
  ): Promise<EditOption[] | null> {
    const { element, textDigest } = session.request;
    const site = options.mapping.resolve(element);
    if (!workers || !site || lookups >= 2) return null;
    const parent =
      input.parent && !options.mapping.inspect(input.parent)?.private
        ? options.mapping.resolve(input.parent)
        : null;
    const signal = session.controller.signal;
    lookups++;
    try {
      const result = await workers.editRanges(
        parent ? [site.source, parent.source] : [site.source],
        { digest: textDigest, ...(input.instance ? { instance: input.instance } : {}) },
        signal,
      );
      if (
        signal.aborted ||
        result.hashes[element.file] !== element.revision ||
        (parent && input.parent && result.hashes[input.parent.file] !== input.parent.revision)
      )
        return null;
      const candidates = result.options;
      if (site.component && site.component.name.length <= 160)
        candidates.push({
          kind: 'component',
          name: site.component.name,
          source: site.component.source,
          inferred: false,
        });
      const sources = candidates.map(({ source }) => ({
        source,
        revision: result.hashes[source.file] ?? '',
      }));
      const eligible = aiEditing
        ? await eligibleEditSources(policyForEdits, sources, signal)
        : new Set<EditSource>();
      const local = localEditing
        ? await eligibleLocalLiterals(
            policyForEdits,
            sources.filter((_, i) => candidates[i]?.literal),
            signal,
          )
        : new Set<EditSource>();
      // Impact locations are neither edit grants nor AI context.
      const callers = (result.callers ?? []).map((source) => ({
        source,
        revision: result.hashes[source.file] ?? '',
      }));
      const visible = aiEditing
        ? await eligibleEditSources(policyForEdits, callers, signal)
        : new Set<EditSource>();
      const checked = callers.filter((item) => visible.has(item));
      grant.impact = {
        callers: checked.map((item) => item.source),
        observedAt: new Date().toISOString(),
        hashes: new Map(checked.map((item) => [item.source.file, item.revision])),
      };
      const targets: EditOption[] = [];
      const hashes = { ...grant.hashes };
      for (const [index, option] of candidates.entries()) {
        const item = sources[index];
        if (!item || (!eligible.has(item) && !local.has(item)) || !item.revision || signal.aborted)
          continue;
        const file = item.source.file;
        if (hashes[file] && hashes[file] !== item.revision) continue;
        hashes[file] = item.revision;
        const id = 'scope-' + index;
        targets.push({ ...option, id, ...(!eligible.has(item) ? { localOnly: true } : {}) });
        grant.targets.set(id, item.source);
      }
      grant.hashes = hashes;
      return targets;
    } finally {
      lookups--;
    }
  }
  const provider = options.config.ai.enabled ? options.router.provider() : null;
  const chat = options.config.ai.enabled ? options.router.provider({}, 'chat') : null;
  const translator = provider;
  const memories = new Map<string, readonly Finding[]>();

  // Each identity names its own model, so changing one task's model keeps the other's answers.
  const policy = cacheFingerprint({
    analyzer: options.analyzer ?? {},
    source: options.config.source,
    ai: { ...options.config.ai, models: {} },
    version: 'inspector-v1',
    cli: 'capability-v1',
  });
  const routeKey = (route: Request['route']) =>
    JSON.stringify([route.pathname, route.hashPath ?? null]);
  function send(
    client: string,
    session: Session,
    lane: InspectorUpdate['lane'],
    state: InspectorUpdate['state'],
    items: InspectorItem[] = [],
    extra: Partial<
      Pick<
        InspectorUpdate,
        'destination' | 'cache' | 'completion' | 'error' | 'limited' | 'questionId'
      >
    > = {},
  ): void {
    if (stopped || session.controller.signal.aborted || active.get(client) !== session) return;
    let batch: InspectorItem[] = [];
    let reset = true;
    let limited = extra.limited ?? false;
    const payload = (
      items: InspectorItem[],
      reset: boolean,
      batchState: InspectorUpdate['state'] = state,
    ): InspectorUpdate => ({
      requestId: session.request.requestId,
      elementId: session.request.element.elementId,
      revision: session.request.element.revision,
      lane,
      ...(lane === 'analysis' && batchState === 'READY' && session.edit
        ? { editKey: session.edit.key }
        : {}),
      ...(extra.questionId ? { questionId: extra.questionId } : {}),
      ...(extra.destination ? { destination: extra.destination } : {}),
      state: batchState,
      cache: extra.cache ?? 'miss',
      completion: extra.completion ?? 'complete',
      error: extra.error ?? null,
      limited,
      reset,
      items,
      observedAt: new Date().toISOString(),
    });
    const fits = (items: InspectorItem[]) =>
      Buffer.byteLength(JSON.stringify(payload(items, reset))) + 180 <= options.maxMessageBytes;
    for (const original of items.slice(0, 80)) {
      let item = original;
      if (!fits([item])) {
        limited = true;
        item = {
          ...item,
          confidence: 'UNKNOWN',
          evidence: null,
          trace: [],
          title: 'Transport limit',
          description: 'Evidence omitted because the configured message size is too small.',
        };
      }
      if (!fits([item])) continue;
      if (batch.length === 4 || !fits([...batch, item])) {
        // Clients can read the lane between WebSocket frames. Only the last
        // batch marks the result complete so READY includes all delivered evidence.
        options.send(client, payload(batch, reset, state === 'READY' ? 'ANALYZING' : state));
        reset = false;
        batch = [];
      }
      batch.push(item);
    }
    options.send(client, payload(batch, reset));
  }
  function item(
    finding: Finding,
    group: InspectorItem['group'],
    title = group === 'translation' ? 'Translation' : 'AI explanation · Vietnamese',
  ): InspectorItem {
    const safe =
      isSafeCacheContent(finding.explanation) &&
      (!finding.evidence || isSafeCacheContent(finding.evidence.code));
    return {
      id: finding.id,
      group,
      title,
      description: safe ? finding.explanation.slice(0, 2000) : 'Private context omitted.',
      confidence:
        safe && finding.confidence !== 'VERIFIED'
          ? finding.confidence
          : safe
            ? 'INFERRED'
            : 'UNKNOWN',
      evidence:
        safe && finding.evidence
          ? { source: finding.evidence.source, code: finding.evidence.code.slice(0, 768) }
          : null,
      trace: [],
      analyzedAt: finding.analyzedAt,
      cacheStatus: finding.cacheStatus,
    };
  }
  async function translation(client: string, session: Session, explicit = false): Promise<void> {
    const request = session.request,
      origin = options.mapping.inspect(request.element),
      variants = origin?.variants;
    // The browser sends only a digest, so a source text is chosen only when it matches exactly.
    const literal = [
      ...(origin?.literal ? [origin.literal] : []),
      ...(variants?.texts.map((text) => ({ text, evidence: variants.evidence })) ?? []),
    ].find(
      (candidate) =>
        createHash('sha256').update(candidate.text).digest('hex') === request.textDigest,
    );
    if (
      origin?.private ||
      !literal ||
      !isSafeCacheContent(literal.evidence.code) ||
      !isSafeCacheContent(literal.text)
    ) {
      send(client, session, 'translation', 'READY', [], {
        error: origin?.private ? 'PRIVATE_CONTEXT' : 'NO_STATIC_TEXT',
        completion: 'partial',
      });
      return;
    }
    const hashes = { [request.element.file]: request.element.revision };
    if (!(await validate(hashes))) {
      send(client, session, 'translation', 'STALE', [], {
        cache: 'stale',
        error: 'SOURCE_CHANGED',
      });
      return;
    }
    const { language } = request,
      glossary = (options.glossary ?? glossaryTranslation)(literal.text, language),
      destination = glossary ? undefined : options.router.destination('translate'),
      identity: CacheIdentityInput = {
        scope: 'element',
        kind: 'translation',
        subject: cacheFingerprint({ site: request.element.elementId, text: request.textDigest }),
        revision: request.element.revision,
        policy: glossary ? cacheFingerprint([policy, glossary]) : policy,
        runtime: request.textDigest,
        ...(glossary
          ? { provider: 'glossary', model: `ja-${language}-ui-1` }
          : options.router.identity('translate')),
        schemaVersion: 'inspector-translation-1',
        language,
      };
    const key = cacheFingerprint({ identity, hashes });
    const memory = memories.get(key);
    if (memory) {
      send(
        client,
        session,
        'translation',
        'READY',
        memory.map((finding) => item({ ...finding, cacheStatus: 'fresh' }, 'translation')),
        { cache: 'fresh', destination },
      );
      return;
    }
    const cache = await options.persistence.store();
    let generation: number | undefined;
    try {
      if (cache) {
        const hit = await cache.get(identity);
        generation = hit.generation;
        if (hit.status === 'fresh' && hit.payload.type === 'translation') {
          send(
            client,
            session,
            'translation',
            'READY',
            hit.payload.findings.map((finding) => item(finding, 'translation')),
            { cache: 'fresh', destination },
          );
          return;
        }
      }
    } catch (error: unknown) {
      options.persistence.reportFailure(error);
    }
    if (session.controller.signal.aborted) return;
    if (glossary) {
      const finding: Finding = {
        id: randomUUID(),
        type: 'translation',
        confidence: 'INFERRED',
        explanation: glossary,
        evidence: literal.evidence,
        analyzedAt: new Date().toISOString(),
        cacheStatus: 'miss',
      };
      send(client, session, 'translation', 'READY', [item(finding, 'translation')]);
      remember(key, [finding]);
      try {
        if (cache && generation !== undefined)
          await cache.put({
            identity,
            payload: { type: 'translation', findings: [finding] },
            hashes,
            generation,
          });
      } catch (error: unknown) {
        options.persistence.reportFailure(error);
      }
      return;
    }
    if (request.mode !== 'expanded' || !translator) {
      send(client, session, 'translation', 'NOT_ANALYZED', [], {
        error: translator ? 'EXPAND_TO_TRANSLATE' : 'AI_DISABLED',
      });
      return;
    }
    // Quick Edit can use every local answer above. Recheck mapping, source and cache
    // on demand instead of retaining an old literal or a cache generation.
    if (request.deferExplanation && !explicit) {
      session.deferred.translation = () => translation(client, session, true);
      send(client, session, 'translation', 'NOT_ANALYZED', [], { error: 'TRANSLATION_DEFERRED' });
      return;
    }
    send(client, session, 'translation', 'ANALYZING');
    try {
      const result = await translator.translate({
        requestId: request.requestId,
        texts: [{ id: 'literal', text: literal.text, file: request.element.file }],
        sourceHashes: hashes,
        language,
        signal: session.controller.signal,
      });
      const findings = result.translations.map(({ text }): Finding => ({
        id: randomUUID(),
        type: 'translation',
        confidence: 'INFERRED',
        explanation: text,
        evidence: literal.evidence,
        analyzedAt: new Date().toISOString(),
        cacheStatus: 'miss',
      }));
      if (!(await validate(hashes))) {
        send(client, session, 'translation', 'STALE', [], {
          cache: 'stale',
          error: 'SOURCE_CHANGED',
        });
        return;
      }
      if (session.controller.signal.aborted) return;
      const answered = answeredIdentity('translate', identity, result.destination);
      if (answered && findings.length)
        remember(cacheFingerprint({ identity: answered, hashes }), findings);
      send(
        client,
        session,
        'translation',
        findings.length ? 'READY' : 'FAILED',
        findings.map((finding) => item(finding, 'translation')),
        {
          destination: result.destination,
          error: findings.length
            ? null
            : result.rejected.length
              ? 'AI_CONTEXT_REJECTED'
              : 'AI_INVALID_OUTPUT',
        },
      );
      if (!findings.length || !answered) return;
      try {
        if (cache && generation !== undefined)
          await cache.put({
            identity: answered,
            payload: { type: 'translation', findings: [...findings] },
            hashes,
            generation,
          });
      } catch (error: unknown) {
        options.persistence.reportFailure(error);
      }
    } catch (error: unknown) {
      send(client, session, 'translation', 'FAILED', [], {
        error: error instanceof DevAnalystError ? error.code : 'AI_PROVIDER_UNAVAILABLE',
      });
    }
  }
  // A fallback may have answered after the initial cache lookup. Keep the
  // original source hashes and generation, and key the write by the actual CLI.
  function answeredIdentity(
    task: 'translate' | 'explain',
    identity: CacheIdentityInput,
    answer: InspectorUpdate['destination'],
  ) {
    const current = options.router.destination(task);
    if (!answer || answer.provider !== current.provider || answer.model !== current.model)
      return null;
    return { ...identity, ...options.router.identity(task) };
  }
  function remember(key: string, findings: readonly Finding[]): void {
    if (Buffer.byteLength(JSON.stringify(findings)) > 65536) return;
    while (memories.size >= 16) memories.delete(memories.keys().next().value ?? '');
    memories.set(key, findings);
  }
  async function wait(ms: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return;
    await new Promise<void>((resolve) => {
      const end = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', end);
        resolve();
      };
      const timer = setTimeout(end, ms);
      signal.addEventListener('abort', end, { once: true });
    });
  }
  /**
   * The engine rechecks source hashes before reusing a cached result, and withholds the result
   * meanwhile. Wait for that bounded recheck instead of reporting a current result as missing.
   */
  async function settled(
    client: string,
    session: Session,
    signal: AbortSignal,
    attempts: number,
  ): Promise<ReturnType<typeof engine.getResult>> {
    const { file, revision } = session.request.element;
    for (let attempt = 0; attempt < attempts && !signal.aborted; attempt++) {
      const result = engine.getResult(file, revision);
      if (result) return result;
      if (engine.getSnapshot('inspector:' + client)?.items[0]?.state === 'FAILED') return null;
      await wait(50, signal);
    }
    return null;
  }
  async function explanationContext(
    client: string,
    request: Request,
    result: StaticAnalysisResult,
    site: MappingSite,
    local: readonly Finding[],
    signal: AbortSignal,
  ): Promise<Context | null> {
    const original = [
      ...local,
      ...containerEvidence(result, site, options.mapping.publicSites(request.element)),
    ]
      .filter((finding) => finding.evidence !== null)
      .slice(0, 24);
    const base = {
      evidence: original,
      hashes: result.dependencyHashes ?? result.sourceHashes,
      missing: result.missingDependencies ?? [],
      aliases: result.sourceAliases ?? {},
      instruction: '',
    };
    if (!original.length || !request.placement || signal.aborted) return base;
    const action = await options.selectedAction?.(client, request);
    if (!action || signal.aborted) return base;
    const selected = await screenContext(base, action.result, action.ranges, signal);
    if (!selected) return null;
    const { evidence } = selected;
    if (evidence.length < 2) return base;
    const mounted =
      action.mount &&
      evidence[1]?.evidence &&
      JSON.stringify(action.mount) === JSON.stringify(evidence[1].evidence.source);
    if (action.mount && !mounted) return base;
    const instruction =
      'First excerpt is the selected control. ' +
      (mounted
        ? 'Second is the matching JSX usage. Distinguish any alternative layout from it. '
        : '') +
      'Trace this action across callbacks, guards, hooks and services with exact code names. Context providers are candidates only. Keep separate user actions separate. Do not infer server permissions. Cite 1-3 distinct supplied IDs per finding, uiTextId null. Use at most 5 findings, 240 words total. ';
    return { ...selected, instruction };
  }
  /** Excerpts for ranges that a screen analysis selected, read again under the AI policy. */
  async function screenContext(
    base: Pick<Context, 'hashes' | 'missing' | 'aliases'>,
    screen: Pick<ScreenAnalysisResult, 'hashes' | 'missing' | 'sourceAliases'>,
    ranges: readonly SourceReference[],
    signal: AbortSignal,
  ): Promise<Omit<Context, 'instruction'> | null> {
    const hashes = { ...base.hashes, ...screen.hashes };
    if (Object.entries(base.hashes).some(([file, hash]) => hashes[file] !== hash)) return null;
    const missing = [...new Set([...base.missing, ...screen.missing])];
    const aliases = { ...base.aliases, ...screen.sourceAliases };
    if (
      Object.entries(base.aliases).some(([file, target]) => aliases[file] !== target) ||
      !(await validate(hashes, missing, aliases))
    )
      return null;
    try {
      const evidence = await selectedSourceEvidence(
        policyForEdits,
        ranges.flatMap((source) => {
          const revision = hashes[source.file];
          return revision ? [{ source, revision }] : [];
        }),
        signal,
      );
      return { evidence, hashes, missing, aliases };
    } catch (error) {
      if (error instanceof DevAnalystError && error.code === 'SOURCE_CHANGED') return null;
      throw error;
    }
  }
  async function analysis(client: string, session: Session): Promise<void> {
    const request = session.request,
      site = options.mapping.resolve(request.element);
    if (!site || options.mapping.inspect(request.element)?.private) {
      send(client, session, 'analysis', 'FAILED', [], { error: 'SOURCE_MAPPING_UNAVAILABLE' });
      return;
    }
    let result = engine.getResult(request.element.file, request.element.revision);
    const alreadyCached = Boolean(result);
    const subscriber = 'inspector:' + client;
    // A local cache hit is checked below. Subscribing again also requeues the
    // same checks and broadcasts progress to every tab. AI follow-ups still
    // need a subscription to retain the selected result.
    const localHit = alreadyCached && !provider && request.mode === 'expanded';
    const subscribe = () =>
      engine.index(
        subscriber,
        request.requestId,
        request.route,
        [request.element],
        false,
        'selected',
      );
    if (request.mode === 'expanded' && !localHit) {
      subscribe();
      if (!result && !engine.getSnapshot(subscriber)) {
        send(client, session, 'analysis', 'FAILED', [], { error: 'INSPECTOR_LIMIT' });
        return;
      }
      send(client, session, 'analysis', 'QUEUED');
      if (!result) {
        const outcome = await waitForAnalysis({
          result: () => engine.getResult(request.element.file, request.element.revision),
          state: () => engine.getSnapshot(subscriber)?.items[0]?.state,
          report: (state) =>
            send(client, session, 'analysis', state, [], {
              cache: state === 'STALE' ? 'stale' : 'miss',
            }),
          pause: wait,
          signal: session.controller.signal,
        });
        if ('result' in outcome) result = outcome.result;
        else {
          send(client, session, 'analysis', 'FAILED', [], { error: outcome.error });
          return;
        }
      }
    } else if (!result) {
      // Hover never starts analysis. It only waits for page analysis that is already running.
      send(client, session, 'analysis', 'QUEUED');
      result = await settled(client, session, session.controller.signal, 60);
    }
    if (!result) {
      send(
        client,
        session,
        'analysis',
        request.mode === 'compact' ? 'NOT_ANALYZED' : 'FAILED',
        [],
        { error: request.mode === 'compact' ? null : 'ANALYSIS_UNAVAILABLE' },
      );
      return;
    }
    if (
      session.controller.signal.aborted ||
      !(await validate(
        result.dependencyHashes ?? result.sourceHashes,
        result.missingDependencies,
        result.sourceAliases,
      ))
    ) {
      if (localHit && !session.controller.signal.aborted) subscribe();
      send(client, session, 'analysis', 'STALE', [], { cache: 'stale', error: 'SOURCE_CHANGED' });
      return;
    }
    const selected =
        request.mode === 'compact'
          ? selectComponentSummary(result, site)
          : selectInspection(result, site),
      cache =
        alreadyCached || result.findings.some((finding) => finding.cacheStatus === 'fresh')
          ? 'fresh'
          : 'miss';
    session.fileReady =
      request.mode === 'expanded' &&
      result.sourceHashes[site.source.file] === request.element.revision;
    if (request.mode === 'expanded' && (localEditing || aiEditing)) {
      const targets = new Map<string, SourceReference>([['element', site.source]]);
      for (const item of selected.items) {
        if (item.evidence) targets.set(item.id, item.evidence.source);
        item.trace.forEach((source, index) => targets.set(item.id + '-' + index, source));
      }
      const nodes = new Map(result.graph.nodes.map((node) => [node.id, node]));
      const related: SourceReference[] = [site.source];
      for (const finding of selected.findings.slice(0, 80)) {
        const detail = finding.detail;
        if ('targetId' in detail && detail.targetId) {
          const node = nodes.get(detail.targetId);
          if (node?.kind === 'function' && node.source) related.push(node.source);
        }
        if ('declarations' in detail)
          for (const declaration of detail.declarations ?? []) related.push(declaration.source);
      }
      for (const item of selected.items) {
        related.push(...item.trace);
        if (item.evidence) related.push(item.evidence.source);
      }
      session.edit = {
        component: site.component?.source ?? null,
        related,
        key: randomUUID(),
        targets,
        hashes: result.sourceHashes,
        busy: false,
        count: 0,
        attempts: 0,
      };
    }
    send(
      client,
      session,
      'analysis',
      'READY',
      selected.items.map((item) => ({
        ...item,
        cacheStatus: cache,
      })),
      {
        cache,
        completion: result.completion === 'complete' ? 'complete' : 'partial',
        limited: selected.limited,
        error: result.completion === 'partial' ? 'PARTIAL_ANALYSIS' : null,
      },
    );
    if (request.mode !== 'expanded') return;
    if (!provider) {
      send(client, session, 'ai', 'NOT_ANALYZED', [], { error: 'AI_DISABLED' });
      return;
    }
    const explain = async () => {
      const context = await explanationContext(
        client,
        request,
        result,
        site,
        selected.findings,
        session.controller.signal,
      );
      if (!context) {
        send(client, session, 'ai', 'STALE', [], { cache: 'stale', error: 'SOURCE_CHANGED' });
        return;
      }
      if (session.controller.signal.aborted) return;
      const { evidence, hashes, missing, aliases, instruction } = context;
      if (!evidence.length) {
        send(client, session, 'ai', 'NOT_ANALYZED', [], { error: 'NO_SOURCE_EVIDENCE' });
        return;
      }
      const destination = options.router.destination('explain');
      const identity: CacheIdentityInput = {
        scope: 'element',
        kind: 'analysis',
        subject: request.element.elementId,
        revision: request.element.revision,
        policy,
        runtime: cacheFingerprint({
          version: 2,
          placement: request.placement ?? null,
          ranges: evidence.map((f) => f.evidence?.source),
          instruction,
        }),
        ...options.router.identity('explain'),
        schemaVersion: 'inspector-analysis-5',
        language: 'vi',
      };
      // The map belongs to this workspace. Use the persistent key's set semantics for
      // unresolved imports, whose discovery order may change as the page index fills in.
      const { key } = createCacheKey('inspector', identity, hashes, missing, aliases);
      const memory = memories.get(key);
      if (memory) {
        send(
          client,
          session,
          'ai',
          'READY',
          memory.map((finding) => item({ ...finding, cacheStatus: 'fresh' }, 'purpose')),
          { cache: 'fresh', destination },
        );
        return;
      }
      const store = await options.persistence.store();
      let generation: number | undefined;
      try {
        if (store) {
          const hit = await store.get(identity);
          generation = hit.generation;
          if (hit.status === 'fresh' && hit.payload.type === 'explanation') {
            send(
              client,
              session,
              'ai',
              'READY',
              hit.payload.findings.map((finding) => item(finding, 'purpose')),
              { cache: 'fresh', destination },
            );
            return;
          }
        }
      } catch (error: unknown) {
        options.persistence.reportFailure(error);
      }
      send(client, session, 'ai', 'ANALYZING');
      try {
        const response = await provider.explainDetailed({
          requestId: request.requestId,
          evidence,
          sourceHashes: hashes,
          depth: options.config.ai.depth,
          question:
            instruction +
            'Explain the selected UI in concise Vietnamese for business users. Start with its purpose, then explain user actions, prerequisites, outcomes and error cases supported by evidence. For a container summarize supported workflows. Mention value sources, state changes, requests and destinations when relevant. Keep guards inside handlers separate from conditions that render the element. State UNKNOWN for missing provenance or dynamic destinations. Avoid component/prop inventories and repeated technical caveats. Cite supplied evidence; never claim runtime execution or invent behavior.',
          signal: session.controller.signal,
        });
        const findings = response.findings.filter((finding) => finding.type !== 'translation');
        if (!(await validate(hashes, missing, aliases))) {
          send(client, session, 'ai', 'STALE', [], { cache: 'stale', error: 'SOURCE_CHANGED' });
          return;
        }
        if (session.controller.signal.aborted) return;
        const answered = answeredIdentity('explain', identity, response.destination);
        if (answered)
          remember(createCacheKey('inspector', answered, hashes, missing, aliases).key, findings);
        send(
          client,
          session,
          'ai',
          findings.length ? 'READY' : 'FAILED',
          findings.map((finding) => item(finding, 'purpose')),
          {
            destination: response.destination,
            error: findings.length ? null : 'AI_INVALID_OUTPUT',
          },
        );
        try {
          if (answered && store && generation !== undefined)
            await store.put({
              identity: answered,
              payload: { type: 'explanation', findings: [...findings] },
              hashes,
              missing,
              aliases,
              generation,
            });
        } catch (error: unknown) {
          options.persistence.reportFailure(error);
        }
      } catch (error: unknown) {
        send(client, session, 'ai', 'FAILED', [], {
          error: error instanceof DevAnalystError ? error.code : 'AI_PROVIDER_UNAVAILABLE',
        });
      }
    };
    if (request.deferExplanation && session.edit) {
      session.deferred.ai = explain;
      send(client, session, 'ai', 'NOT_ANALYZED', [], { error: 'EXPLAIN_DEFERRED' });
      return;
    }
    await explain();
  }
  async function followup(client: string, session: Session, ask: Ask, turn: FollowUp) {
    const reply = (
      state: InspectorUpdate['state'],
      items: InspectorItem[] = [],
      extra: Partial<Pick<InspectorUpdate, 'destination' | 'cache' | 'completion' | 'error'>> = {},
    ) => {
      if (!turn.controller.signal.aborted)
        send(client, session, 'followup', state, items, { ...extra, questionId: ask.questionId });
    };
    if (!chat) {
      reply('NOT_ANALYZED', [], { error: 'AI_DISABLED' });
      return;
    }
    const request = session.request,
      site = options.mapping.resolve(request.element);
    if (!site || options.mapping.inspect(request.element)?.private) {
      reply('FAILED', [], { error: 'SOURCE_MAPPING_UNAVAILABLE' });
      return;
    }
    const result = await settled(client, session, turn.controller.signal, 120);
    if (!result) {
      reply('FAILED', [], { error: 'ANALYSIS_UNAVAILABLE' });
      return;
    }
    const hashes = result.dependencyHashes ?? result.sourceHashes,
      missing = result.missingDependencies ?? [],
      aliases = result.sourceAliases ?? {};
    if (!(await validate(hashes, missing, aliases))) {
      reply('STALE', [], { cache: 'stale', error: 'SOURCE_CHANGED' });
      return;
    }
    const { signal } = turn.controller;
    let context = await explanationContext(
      client,
      request,
      result,
      site,
      selectInspection(result, site).findings,
      signal,
    );
    if (context && ask.target) {
      // The selected element only calls the tested code, so its evidence cannot explain a failure.
      const tested = await options.testedSource?.(client, ask);
      const source = tested && (await screenContext(context, tested.result, tested.ranges, signal));
      if (!source) context = null;
      else if (source.evidence.length) context = { ...source, instruction: TESTED_INSTRUCTION };
      else context = { ...context, instruction: context.instruction + UNTESTED_INSTRUCTION };
    }
    if (!context) {
      reply('STALE', [], { cache: 'stale', error: 'SOURCE_CHANGED' });
      return;
    }
    if (turn.controller.signal.aborted) return;
    const { evidence } = context;
    if (!evidence.length) {
      reply('NOT_ANALYZED', [], { error: 'NO_SOURCE_EVIDENCE' });
      return;
    }
    reply('ANALYZING');
    const response = await chat.explainDetailed({
      requestId: ask.questionId,
      evidence,
      sourceHashes: context.hashes,
      depth: options.config.ai.depth,
      // A fallback must never transfer another provider's conversation history.
      question: followUpQuestion(
        context.instruction,
        ask.question,
        options.router.snapshot().routing?.switchable ? [] : session.history,
      ),
      signal: turn.controller.signal,
    });
    const findings = response.findings.filter((finding) => finding.type !== 'translation');
    if (!(await validate(context.hashes, context.missing, context.aliases))) {
      reply('STALE', [], { cache: 'stale', error: 'SOURCE_CHANGED' });
      return;
    }
    if (turn.controller.signal.aborted) return;
    const items = findings.map((finding) => item(finding, 'purpose', 'AI follow-up · Vietnamese'));
    if (items.length) {
      session.history.push({
        question: ask.question,
        answer: items.map((entry) => entry.description).join(' '),
      });
      session.history.splice(0, Math.max(0, session.history.length - FOLLOWUP_HISTORY));
    }
    reply(items.length ? 'READY' : 'FAILED', items, {
      destination: response.destination,
      error: items.length ? null : 'AI_INVALID_OUTPUT',
    });
  }
  function cancel(client: string, stale = false): void {
    const session = active.get(client);
    if (!session) return;
    if (stale) {
      for (const lane of ['translation', 'analysis', 'ai'] as const)
        send(client, session, lane, 'STALE', [], { cache: 'stale', error: 'SOURCE_CHANGED' });
      if (session.followup)
        send(client, session, 'followup', 'STALE', [], {
          cache: 'stale',
          error: 'SOURCE_CHANGED',
          questionId: session.followup.questionId,
        });
    }
    session.followup?.controller.abort();
    session.controller.abort();
    engine.remove('inspector:' + client);
    active.delete(client);
  }
  return {
    fileSelection(
      client: string,
      id: string,
      route: Request['route'],
    ):
      | {
          source: SourceReference;
          revision: string;
          signal: AbortSignal;
          component?: SourceReference;
          placement?: NonNullable<Request['placement']>;
        }
      | undefined {
      const session = active.get(client);
      if (
        !session?.fileReady ||
        session.request.requestId !== id ||
        session.routeKey !== routeKey(route) ||
        session.controller.signal.aborted
      )
        return;
      const { element } = session.request;
      const site = options.mapping.resolve(element);
      if (!site || options.mapping.inspect(element)?.private !== false) return;
      return {
        source: site.source,
        revision: element.revision,
        signal: session.controller.signal,
        ...(site.component ? { component: site.component.source } : {}),
        ...(session.request.placement ? { placement: session.request.placement } : {}),
      };
    },
    request(client: string, request: Request): void {
      cancel(client);
      if (stopped) return;
      const session: Session = {
        request,
        controller: new AbortController(),
        routeKey: routeKey(request.route),
        followup: null,
        history: [],
        asked: 0,
        deferred: {},
      };
      active.set(client, session);
      if (active.size > 32) {
        send(client, session, 'analysis', 'FAILED', [], { error: 'INSPECTOR_LIMIT' });
        cancel(client);
        return;
      }
      if (!options.mapping.resolve(request.element)) {
        send(client, session, 'analysis', 'FAILED', [], { error: 'SOURCE_MAPPING_UNAVAILABLE' });
        return;
      }
      // A slow analysis must not consume the time reserved for the AI explanation after it.
      const deadline = setTimeout(
        () => cancel(client, true),
        ANALYSIS_WAIT_MS + options.config.ai.timeoutMs + 10000,
      );
      const run = Promise.allSettled([translation(client, session), analysis(client, session)])
        .then((results) => {
          for (let index = 0; index < results.length; index++)
            if (results[index]?.status === 'rejected')
              send(client, session, index === 0 ? 'translation' : 'analysis', 'FAILED', [], {
                error: 'INSPECTOR_UNAVAILABLE',
              });
        })
        .finally(() => {
          clearTimeout(deadline);
          jobs.delete(run);
        });
      jobs.add(run);
    },
    resume(
      client: string,
      lane: DeferredLane,
      input: Extract<ClientEvent, { type: 'inspector.explain' | 'inspector.translate' }>['payload'],
    ) {
      const session = active.get(client);
      if (
        !session?.deferred[lane] ||
        session.request.requestId !== input.requestId ||
        session.routeKey !== routeKey(input.route) ||
        !options.mapping.resolve(session.request.element)
      )
        return;
      const run = session.deferred[lane];
      delete session.deferred[lane];
      send(client, session, lane, 'QUEUED');
      const timeout = setTimeout(() => {
        if (active.get(client) === session) cancel(client, true);
      }, options.config.ai.timeoutMs + 10000);
      const job = run()
        .catch(() => {
          send(client, session, lane, 'FAILED', [], { error: 'INSPECTOR_UNAVAILABLE' });
        })
        .finally(() => {
          clearTimeout(timeout);
          jobs.delete(job);
        });
      jobs.add(job);
    },
    async editContext(
      client: string,
      input: Extract<ClientEvent, { type: 'edit.context' }>['payload'],
    ) {
      const session = active.get(client);
      if (
        !session?.edit ||
        session.request.requestId !== input.requestId ||
        !options.mapping.resolve(session.request.element)
      )
        throw new DevAnalystError('SOURCE_CHANGED', 'Select the element again.');
      const grant = session.edit;
      const signal = session.controller.signal;
      const option = input.target.startsWith('scope-')
        ? (await grant.menu)?.find((item) => item.id === input.target)
        : undefined;
      if (!aiEditing || option?.localOnly) {
        if (!localEditing || input.context !== 'selection')
          throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Local scope required.');
        if (input.target === 'element') {
          grant.menu ??= editOptions(session, grant, input).catch(() => null);
          return { snippets: [], limited: false, targets: (await grant.menu) ?? [] };
        }
        const [item] = editSources(grant, input.target, 'selection');
        if (!item || !option?.literal)
          throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Literal required.');
        return previewLocalLiteral(policyForEdits, item, signal);
      }
      const preview = await previewEditSources(
        policyForEdits,
        editSources(grant, input.target, input.context),
        signal,
      ).catch((error: unknown) => {
        // A local grant can be narrower than the enclosing JSX, or outside AI paths.
        if (
          localEditing &&
          input.target === 'element' &&
          error instanceof DevAnalystError &&
          [
            'AI_CONTEXT_REJECTED',
            'WORKSPACE_ACCESS_DENIED',
            'SOURCE_TOO_LARGE',
            'AI_BUDGET_EXCEEDED',
          ].includes(error.code)
        )
          return { snippets: [], limited: true };
        throw error;
      });
      // Evidence previews need no new lookup. Switching away during worker startup
      // must not block those requests behind discovery of the JSX menu.
      if (input.target !== 'element') {
        if (option?.literal !== 'attribute') return preview;
        const others =
          (await grant.menu)
            ?.filter(
              (item) => item.id !== option.id && item.literal === 'attribute' && !item.localOnly,
            )
            .slice(0, 3) ?? [];
        if (!others.length) return preview;
        const targets = others.map((item) => ({
          source: item.source,
          revision: grant.hashes[item.source.file] ?? '',
        }));
        const more = await previewEditSources(policyForEdits, targets, signal);
        const attributes = more.snippets.flatMap((item) => {
          const choice = others[item.index];
          return choice
            ? [{ targetId: choice.id, fragment: item.code, file: choice.source.file }]
            : [];
        });
        return { ...preview, attributes, limited: preview.limited || more.limited };
      }
      grant.menu ??= editOptions(session, grant, input).catch(() => null);
      const targets = await grant.menu;
      return targets
        ? {
            ...preview,
            targets: [...targets],
            ...(grant.impact
              ? { callers: [...grant.impact.callers], observedAt: grant.impact.observedAt }
              : {}),
          }
        : { ...preview, limited: true };
    },
    async proposeEdit(
      key: string,
      target: string,
      instruction: string,
      signal: AbortSignal,
      coding: EditSelection,
      progress: (phase: EditStage) => void,
      draft?: string,
      diagnostics?: readonly { code: number; line: number; column: number }[],
    ) {
      const session = [...active.values()].find((entry) => entry.edit?.key === key);
      const grant = session?.edit;
      const source = grant?.targets.get(target);
      const revision = source && grant?.hashes[source.file];
      if (
        (coding.method === 'local' ? !localEditing : !aiEditing || !provider) ||
        stopped ||
        !session ||
        !grant ||
        !source ||
        !revision ||
        grant.busy ||
        !options.mapping.resolve(session.request.element)
      )
        throw new DevAnalystError('SOURCE_CHANGED', 'Select the element again.');
      if (coding.method !== 'local' && grant.count >= EDIT_LIMIT)
        throw new EditLimitError('provider');
      if (grant.attempts >= EDIT_ATTEMPTS) throw new EditLimitError('local');
      grant.busy = true;
      grant.attempts++;
      try {
        const selection = session.controller.signal;
        const sources = editSources(grant, target, coding.context);
        if (
          (coding.context === 'selection'
            ? coding.include.length > 0
            : coding.include.length === 0) ||
          new Set(coding.include).size !== coding.include.length ||
          (coding.method !== 'local' &&
            !options.router.editModels.some(
              (model) =>
                model.provider === coding.provider &&
                model.model === coding.model &&
                model.efforts.includes(coding.effort),
            ))
        )
          throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Invalid coding options.');
        const context = coding.include.map((index) => {
          const item = sources[index];
          if (!item) throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Invalid context range.');
          return item;
        });
        const choice = target.startsWith('scope-')
          ? (await grant.menu)?.find((item) => item.id === target)
          : undefined;
        if (choice?.localOnly && coding.method !== 'local')
          throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Local scope required.');
        const literal = choice?.literal;
        if (
          coding.method &&
          (!literal ||
            draft !== undefined ||
            (coding.method === 'attribute' && literal !== 'attribute') ||
            (coding.method === 'local' && coding.context !== 'selection'))
        )
          throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Choose a static literal.');
        const extras = coding.method === 'local' ? [] : (coding.additional ?? []);
        const menu = extras.length ? await grant.menu : null;
        const additional = extras.map((targetId) => {
          const item = menu?.find((entry) => entry.id === targetId);
          if (
            coding.method !== 'attribute' ||
            !item ||
            item.localOnly ||
            item.literal !== 'attribute' ||
            !grant.hashes[item.source.file] ||
            targetId === target
          )
            throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Invalid attribute selection.');
          return { source: item.source, revision: grant.hashes[item.source.file] ?? '', targetId };
        });
        if (new Set([source.file, ...additional.map((item) => item.source.file)]).size > 2)
          throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Choose at most two files.');
        let budget = 0;
        const combined = AbortSignal.any([selection, signal]);
        let span: Awaited<ReturnType<NonNullable<typeof provider>['proposeEdit']>>;
        if (coding.method === 'local') {
          if (!literal) throw new DevAnalystError('AI_CONTEXT_REJECTED', 'Literal required.');
          span = await prepareLocalEdit(
            policyForEdits,
            { source, revision },
            literal,
            instruction,
            combined,
          );
        } else {
          if (!provider) throw new DevAnalystError('AI_DISABLED', 'AI unavailable.');
          span = await provider.proposeEdit({
            ...(coding.method === 'attribute' ? { attributeId: target } : {}),
            ...(additional.length ? { additional } : {}),
            ...(diagnostics?.length ? { diagnostics } : {}),
            maxAttempts: EDIT_LIMIT - grant.count,
            onStage(stage) {
              if (stage === 'provider') grant.count++;
              progress(stage);
            },
            onRefinementBudget(bytes) {
              budget = bytes;
            },
            ...(draft !== undefined ? { draft } : {}),
            coding,
            context,
            source,
            revision,
            instruction,
            signal: combined,
          });
        }
        const references = new Map(
          context
            .filter((item) => item.source.file !== source.file)
            .map((item) => [item.source.file, item.revision]),
        );
        if (target.startsWith('scope-') && source.file !== session.request.element.file)
          references.set(session.request.element.file, session.request.element.revision);
        const caller = choice?.kind === 'usage' || choice?.kind === 'prop';
        if (!caller && (target === 'element' || choice)) {
          for (const [file, hash] of grant.impact?.hashes ?? []) {
            if ((references.get(file) ?? grant.hashes[file] ?? hash) !== hash)
              throw new DevAnalystError('SOURCE_CHANGED', 'Select the element again.');
            if (file !== source.file) references.set(file, hash);
          }
        }
        const changes = span.additional ?? [];
        if (
          changes.length !== additional.length ||
          additional.some((a) => changes.filter((c) => c.targetId === a.targetId).length !== 1)
        )
          throw new DevAnalystError('AI_INVALID_OUTPUT', 'Missing selection.');
        const forFile = (file: string) =>
          changes.filter((c) =>
            additional.some((a) => a.targetId === c.targetId && a.source.file === file),
          );
        const edit = await previewEdit(
          await options.access,
          source,
          revision,
          { ...span, additional: forFile(source.file) },
          selection,
          references,
        );
        const other = additional.find((a) => a.source.file !== source.file);
        if (other) {
          const [first, ...rest] = forFile(other.source.file);
          if (!first) throw new DevAnalystError('AI_INVALID_OUTPUT', 'Missing selection.');
          edit.peer = await previewEdit(
            await options.access,
            other.source,
            other.revision,
            { ...first, additional: rest },
            selection,
          );
        }
        // Semantic checks are advisory. A stale snapshot, unlike a warning, invalidates review.
        if (!edit.peer && workers && checking < 2) {
          checking++;
          try {
            const check = await workers
              .checkDraft(
                source,
                {
                  revision,
                  updated: edit.updated,
                  ...(edit.parts
                    ? {
                        ranges: edit.parts.map(({ start, before, after }) => ({
                          start,
                          end: start + before.length,
                          length: after.length,
                        })),
                      }
                    : {}),
                },
                combined,
              )
              .catch(() => null);
            if (check?.state === 'stale')
              throw new DevAnalystError('SOURCE_CHANGED', 'Select the current source.');
            if (check) {
              const verify = () => validate(check.hashes, check.missing, check.aliases);
              if (!(await verify()))
                throw new DevAnalystError('SOURCE_CHANGED', 'Dependencies changed.');
              edit.validateSnapshot = verify;
              const start = source.start;
              const lines = edit.after.split(/\r?\n/);
              edit.report = {
                ...check.report,
                issues: check.report.issues.map((issue) => {
                  if (coding.method || !start) return issue;
                  const line = issue.line - start.line + 1;
                  const column = issue.column - (line === 1 ? start.column - 1 : 0);
                  const text = lines[line - 1];
                  return text && column > 0 && column <= text.length
                    ? { ...issue, hint: { code: issue.code, line, column } }
                    : issue;
                }),
              };
            }
          } finally {
            checking--;
          }
        }
        if (combined.aborted) throw new DevAnalystError('CANCELLED', 'Review cancelled.');
        if (draft === edit.after)
          throw new DevAnalystError('AI_INVALID_OUTPUT', 'Unchanged draft.');
        return {
          edit: {
            ...edit,
            impact: caller && !edit.peer ? ('caller' as const) : ('shared' as const),
            instructionBytes: coding.method
              ? 0
              : budget - Buffer.byteLength(JSON.stringify(edit.after)),
          },
          remaining: () => EDIT_LIMIT - grant.count,
          localRemaining: () => EDIT_ATTEMPTS - grant.attempts,
        };
      } finally {
        grant.busy = false;
      }
    },
    ask(client: string, ask: Ask): void {
      if (stopped) return;
      const session = active.get(client);
      const reject = (error: string) =>
        options.send(client, {
          requestId: ask.requestId,
          elementId: ask.elementId,
          revision: ask.revision,
          lane: 'followup',
          questionId: ask.questionId,
          state: 'FAILED',
          cache: 'miss',
          completion: 'partial',
          error,
          reset: true,
          limited: false,
          items: [],
          observedAt: new Date().toISOString(),
        });
      if (
        !session ||
        session.controller.signal.aborted ||
        session.request.requestId !== ask.requestId ||
        session.request.element.elementId !== ask.elementId ||
        session.request.element.revision !== ask.revision ||
        session.request.mode !== 'expanded' ||
        session.routeKey !== routeKey(ask.route)
      ) {
        reject('NO_ACTIVE_SELECTION');
        return;
      }
      if (session.followup) {
        reject('FOLLOWUP_BUSY');
        return;
      }
      if (session.asked >= FOLLOWUP_LIMIT) {
        reject('FOLLOWUP_LIMIT');
        return;
      }
      session.asked++;
      const turn: FollowUp = { questionId: ask.questionId, controller: new AbortController() };
      session.followup = turn;
      const deadline = setTimeout(() => {
        if (session.followup !== turn) return;
        send(client, session, 'followup', 'FAILED', [], {
          error: 'AI_TIMEOUT',
          questionId: turn.questionId,
        });
        turn.controller.abort();
      }, options.config.ai.timeoutMs + 10000);
      const run = followup(client, session, ask, turn)
        .catch((error: unknown) => {
          if (!turn.controller.signal.aborted)
            send(client, session, 'followup', 'FAILED', [], {
              error: error instanceof DevAnalystError ? error.code : 'AI_PROVIDER_UNAVAILABLE',
              questionId: turn.questionId,
            });
        })
        .finally(() => {
          clearTimeout(deadline);
          if (session.followup === turn) session.followup = null;
          jobs.delete(run);
        });
      jobs.add(run);
    },
    cancel(client: string, requestId?: string) {
      const session = active.get(client);
      if (requestId && session?.followup?.questionId === requestId) {
        session.followup.controller.abort();
        session.followup = null;
        return;
      }
      if (!requestId || session?.request.requestId === requestId) cancel(client);
    },
    route(client: string, route: Request['route']) {
      if (active.get(client)?.routeKey !== routeKey(route)) cancel(client, true);
    },
    invalidate(file: string, writer?: string) {
      memories.clear();
      for (const client of active.keys()) if (client !== writer) cancel(client, true);
      if (own) engine.invalidate(file, true);
    },
    async stop() {
      stopped = true;
      for (const client of active.keys()) cancel(client);
      await Promise.allSettled([...jobs]);
      if (own) {
        await engine.stop();
      }
      await workers?.close();
    },
  };
}
