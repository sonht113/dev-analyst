import { randomUUID } from 'node:crypto';
import { createClaudeCodeProvider, type ClaudeCodeOptions } from '@sonht113/ai';
import { componentKey, type ScreenAnalyzer } from '@sonht113/analyzer';
import { cacheFingerprint, isSafeCacheContent, type CacheIdentityInput } from '@sonht113/cache';
import {
  DevAnalystError,
  type ClientEvent,
  type ComponentText,
  type ComponentUpdate,
  type DevAnalystConfig,
  type Finding,
  type PageElement,
  type ScreenAnalysisResult,
  type ScreenTranslation,
} from '@sonht113/core';
import { glossaryTranslation } from '@sonht113/inspector/glossary';
import type { createViteAnalysisCache } from './cache.js';
import type { createSourceMapping } from './mapping.js';
import {
  describeComponent,
  indexComponents,
  screenTexts,
  type ComponentIndex,
} from './screen-view.js';

type Request = Extract<ClientEvent, { type: 'component.request' }>['payload'];
interface Run {
  readonly result: ScreenAnalysisResult;
  readonly index: ComponentIndex;
}
interface Page {
  readonly id: string;
  readonly files: Set<string>;
  texts: readonly ComponentText[];
  timer: ReturnType<typeof setTimeout> | undefined;
}
interface Translation {
  readonly text: string;
  readonly origin: 'glossary' | 'ai';
}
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
  readonly workspaceRoot: string;
  readonly config: DevAnalystConfig;
  readonly mapping: ReturnType<typeof createSourceMapping>;
  readonly analyze: ScreenAnalyzer;
  readonly persistence: ReturnType<typeof createViteAnalysisCache>;
  readonly claude?: Pick<ClaudeCodeOptions, 'executable' | 'model'>;
  readonly maxMessageBytes: number;
  readonly sendComponent: (client: string, update: ComponentUpdate) => void;
  readonly sendTranslation: (client: string, update: ScreenTranslation) => void;
}) {
  const { ai } = options.config;
  const provider =
    ai.enabled && ai.autoTranslate
      ? createClaudeCodeProvider({
          ...options.claude,
          workspaceRoot: options.workspaceRoot,
          source: options.config.source,
          ai,
          maxOutputTokens: 8192,
          maxTotalTokens: 80_000,
        })
      : null;
  const pages = new Map<string, Page>(),
    latest = new Map<string, string>(),
    known = new Map<string, Translation>(),
    failures = new Map<string, { attempts: number; at: number; code: string }>(),
    loaded = new Set<string>(),
    saved = new Map<string, string>(),
    running = new Map<string, Promise<Run | null>>();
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
        const value = { result, index: indexComponents(result) };
        // A source change during analysis makes this result historical.
        if (started === generation && !stopped) runs = [value, ...runs].slice(0, maxRuns);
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
  const covering = (files: Iterable<string>): Run | undefined => {
    const needed = [...files];
    return runs.find((item) => needed.every((file) => file in item.result.hashes));
  };

  // --- Translations -------------------------------------------------------------------------
  function remember(id: string, value: Translation): void {
    known.delete(id);
    if (known.size >= maxKnown) known.delete(known.keys().next().value ?? '');
    known.set(id, value);
  }
  function lookup(text: ComponentText): Translation | undefined {
    const hit = known.get(text.id);
    if (hit) return hit;
    const glossary = glossaryTranslation(text.text);
    if (!glossary) return undefined;
    const value = { text: glossary, origin: 'glossary' } as const;
    remember(text.id, value);
    return value;
  }
  const retryable = (text: ComponentText): boolean => {
    const failure = failures.get(text.id);
    return !failure || (failure.attempts < maxAttempts && Date.now() - failure.at >= retryAfterMs);
  };
  const waiting = (page: Page): ComponentText[] =>
    provider && !blocked ? page.texts.filter((text) => !lookup(text) && retryable(text)) : [];
  function publish(client: string, texts: readonly ComponentText[]): void {
    const page = pages.get(client);
    if (stopped || !page) return;
    const missing = page.texts.filter((text) => !lookup(text));
    const status = {
      state: !missing.length
        ? 'READY'
        : !provider
          ? 'AI_DISABLED'
          : waiting(page).length || translating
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
      const value = lookup(text);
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
  const identity = (file: string, revision: string, part: number): CacheIdentityInput => ({
    scope: 'component',
    kind: 'translation',
    subject: cacheFingerprint({ screenTexts: file, part }),
    revision,
    // A translation depends on the text and the model only, not on analysis settings.
    policy: cacheFingerprint('screen-translation-1'),
    provider: 'claude-code',
    model: options.claude?.model ?? 'sonnet',
    schemaVersion: 'screen-translation-1',
    language: 'vi',
  });
  /** An unchanged text keeps its translation after its file was edited, so stale records help. */
  async function load(texts: readonly ComponentText[], hashes: Run['result']['hashes']) {
    const files = new Map<string, ComponentText[]>();
    for (const text of texts)
      if (!lookup(text))
        files.set(text.source.file, [...(files.get(text.source.file) ?? []), text]);
    const store = files.size ? await options.persistence.store() : null;
    if (!store) return;
    for (const [file, wanted] of files) {
      const revision = hashes[file];
      const stamp = `${file}:${revision}`;
      if (!revision || loaded.has(stamp)) continue;
      loaded.add(stamp);
      const byText = new Map(wanted.map((text) => [text.text, text]));
      try {
        for (let part = 0; part < 4; part++) {
          const hit = await store.get(identity(file, revision, part), { allowStale: true });
          if (hit.status === 'miss' || hit.payload.type !== 'translation') break;
          for (const finding of hit.payload.findings) {
            const text = byText.get(finding.evidence?.code ?? '');
            if (text) remember(text.id, { text: finding.explanation, origin: 'ai' });
          }
        }
      } catch (error: unknown) {
        options.persistence.reportFailure(error);
      }
    }
  }
  async function save(run: Run): Promise<void> {
    const store = await options.persistence.store();
    if (!store || stopped) return;
    const files = new Map<string, Map<string, Finding>>();
    for (const flow of run.result.components)
      for (const text of flow.texts) {
        const value = known.get(text.id);
        if (
          value?.origin !== 'ai' ||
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
          const key = identity(file, revision, part);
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
  function nextBatch(size: number): ComponentText[] {
    const batch = new Map<string, ComponentText>();
    let characters = 0;
    for (const page of pages.values())
      for (const text of waiting(page)) {
        if (batch.has(text.id)) continue;
        if (batch.size >= size || characters + text.text.length > batchCharacters) {
          if (batch.size) return [...batch.values()];
        }
        batch.set(text.id, text);
        characters += text.text.length;
      }
    return [...batch.values()];
  }
  function fail(texts: readonly ComponentText[], code: string, final = false): void {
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
      const batch = nextBatch(size);
      const current = runs[0];
      if (!batch.length || signal.aborted || !current) return;
      const hashes = Object.assign({}, ...runs.map((item) => item.result.hashes).reverse());
      try {
        const result = await provider.translate({
          requestId: randomUUID(),
          texts: batch.map(({ id, text, source }) => ({ id, text, file: source.file })),
          sourceHashes: hashes,
          signal,
        });
        if (signal.aborted) return;
        const answered = new Set<string>();
        for (const item of result.translations) {
          answered.add(item.id);
          failures.delete(item.id);
          remember(item.id, { text: item.text, origin: 'ai' });
        }
        const rejected = new Set(result.rejected);
        fail(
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
        for (const item of runs.slice(0, 2)) await save(item);
      } catch (error: unknown) {
        if (signal.aborted) return;
        const code = error instanceof DevAnalystError ? error.code : 'AI_PROVIDER_UNAVAILABLE';
        if (code === 'SOURCE_CHANGED') return;
        if (fatal.has(code)) {
          blocked = { code, at: Date.now() };
          return;
        }
        // A smaller request often succeeds after a timeout or a malformed long answer.
        if (size > 10 && ['AI_TIMEOUT', 'AI_INVALID_OUTPUT', 'AI_BUDGET_EXCEEDED'].includes(code)) {
          size = 10;
          continue;
        }
        fail(batch, code);
      }
    }
  }
  function startTranslating(): void {
    if (translating || stopped || ![...pages.values()].some((page) => waiting(page).length)) return;
    const { signal } = demand;
    translating = translate().finally(() => {
      translating = null;
      // A page opened while the previous request was being cancelled still waits for its texts.
      if (signal.aborted) {
        startTranslating();
        return;
      }
      for (const client of pages.keys()) publish(client, []);
      const later = [...pages.values()].some((page) =>
        page.texts.some(
          (text) => !lookup(text) && (failures.get(text.id)?.attempts ?? maxAttempts) < maxAttempts,
        ),
      );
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
    const prepared = covering(page.files) ?? (await run([...page.files]));
    if (!prepared || stopped || pages.get(client) !== page) return;
    const roots = [...prepared.index.values()].filter((flow) =>
      page.files.has(flow.reference.file),
    );
    const texts = screenTexts(prepared.index, roots);
    await load(texts, prepared.result.hashes);
    if (stopped || pages.get(client) !== page) return;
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
  function remove(client: string): void {
    clearTimeout(pages.get(client)?.timer);
    pages.delete(client);
    latest.delete(client);
  }
  /** Closing the last page or turning analysis off must also stop a queued transmission. */
  function leave(client: string): void {
    remove(client);
    if (pages.size) return;
    demand.abort();
    demand = new AbortController();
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
    let selected = runs.find(
      (item) => files.every((file) => file in item.result.hashes) && find(item),
    );
    if (!selected) {
      reply('ANALYZING');
      const fresh = await run([...files, ...(pages.get(client)?.files ?? [])]);
      if (!current()) return;
      selected = fresh && find(fresh) ? fresh : undefined;
    }
    const flow = selected ? find(selected) : undefined;
    if (!selected || !flow) {
      reply('FAILED', { error: 'ANALYSIS_UNAVAILABLE', completion: 'partial' });
      return;
    }
    const view = describeComponent(selected.index, flow, request);
    const { completion } = selected.result;
    let reset = true;
    const fits = view.items.every(
      (item) => Buffer.byteLength(JSON.stringify(item)) + 1 <= options.maxMessageBytes - 700,
    );
    await send(view.items, 32, (items, last) => {
      reply(last ? 'READY' : 'ANALYZING', {
        items,
        reset,
        completion,
        candidates: view.candidates,
        limited: view.limited || !fits,
      });
      reset = false;
    });
    // Prepared translations only: a hover never adds work for the provider.
    publish(
      client,
      view.items.filter((item) => item.kind === 'text'),
    );
  }

  return {
    /** Structural page index: the files whose components are mounted on the current screen. */
    index(client: string, pageId: string, elements: readonly PageElement[]): void {
      if (stopped || !elements.length) return;
      let page = pages.get(client);
      if (page?.id !== pageId) {
        remove(client);
        page = { id: pageId, files: new Set(), texts: [], timer: undefined };
        pages.set(client, page);
        // Opening a screen is a natural moment to try again, for example after signing in.
        if (blocked && Date.now() - blocked.at >= retryAfterMs) blocked = null;
        for (const [id, failure] of failures)
          if (failure.code !== 'AI_CONTEXT_REJECTED' && Date.now() - failure.at >= retryAfterMs)
            failures.delete(id);
      }
      const before = page.files.size;
      for (const element of elements) if (page.files.size < maxRoots) page.files.add(element.file);
      if (page.files.size !== before) schedule(client, page, 150);
    },
    request(client: string, request: Request): void {
      if (stopped) return;
      latest.set(client, request.requestId);
      track(describe(client, request));
    },
    remove: leave,
    invalidate(file: string): void {
      generation++;
      if (file === '*') {
        runs = [];
        known.clear();
        failures.clear();
        loaded.clear();
        saved.clear();
        blocked = null;
      } else {
        runs = runs.filter(
          ({ result }) => !(file in result.hashes) && !result.missing.includes(file),
        );
        for (const [client, page] of pages) if (!covering(page.files)) schedule(client, page, 400);
      }
    },
    async stop(): Promise<void> {
      stopped = true;
      demand.abort();
      clearTimeout(retry);
      for (const page of pages.values()) clearTimeout(page.timer);
      controller.abort();
      await Promise.allSettled([...jobs]);
      pages.clear();
    },
  };
}
