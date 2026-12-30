import { afterEach, expect, it, vi } from 'vitest';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { rm, writeFile } from 'node:fs/promises';
import { createWorkspaceAccess } from '@devanalyst/analyzer/workspace';
import { analyzeScreen, createWorkerAnalyzer, screenLimits } from '@devanalyst/analyzer';
import {
  componentRequestSchema,
  componentUpdateSchema,
  configSchema,
  runtimeTranslationSchema,
  screenTranslationSchema,
  type ComponentItem,
  type ComponentUpdate,
  type PageElement,
  type RuntimeTranslation,
  type ScreenTranslation,
} from '@devanalyst/core';
import { createViteAnalysisCache } from '../../../packages/server/src/cache.js';
import { createSourceMapping } from '../../../packages/server/src/mapping.js';
import { createScreenService } from '../../../packages/server/src/screen.js';
import { claudeFixture } from '../helpers/claude-fixture.js';

const roots: string[] = [],
  stops: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0).reverse()) await stop();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
const file = 'src/App.tsx',
  child = 'src/Child.tsx';
const app = `import {useState} from 'react';import {Child} from './Child';
export default function App(){const [open,setOpen]=useState(false);
return <main><h1>注文一覧</h1><button onClick={()=>setOpen(true)}>一覧を開始</button>{open&&<Child/>}
<p data-private>非公開の情報</p></main>}`;
const childCode = `export function Child(){return <p>子の説明</p>}`;
const sha = (code: string) => createHash('sha256').update(code).digest('hex');

async function project(scenario: Readonly<Record<string, unknown>> = {}) {
  const f = await claudeFixture(scenario);
  roots.push(f.root);
  await writeFile(join(f.root, file), app);
  await writeFile(join(f.root, child), childCode);
  const revisions = new Map([
    [file, sha(app)],
    [child, sha(childCode)],
  ]);
  return {
    ...f,
    revisions,
    inferences: async () => (await f.calls()).flatMap((call) => (call.input ? [call.input] : [])),
    async edit(path: string, code: string) {
      await writeFile(join(f.root, path), code);
      revisions.set(path, sha(code));
    },
  };
}
type Project = Awaited<ReturnType<typeof project>>;
function session(
  f: Project,
  ai: Record<string, unknown> = {},
  maxMessageBytes = 16384,
  glossary?: (text: string) => string | null,
  selection?: NonNullable<Parameters<typeof createScreenService>[0]['fileSelection']>,
) {
  const config = configSchema.parse({
    ...(selection ? { source: { fullFile: [file] } } : {}),
    ai: { enabled: true, permittedPaths: ['src/**'], timeoutMs: 8000, ...ai },
  });
  const persistence = createViteAnalysisCache({
    workspaceRoot: f.root,
    config,
    analyzer: {},
    model: 'sonnet',
    enabledAI: false,
    report: () => undefined,
  });
  const components: ComponentUpdate[] = [],
    translations: ScreenTranslation[] = [],
    runtime: RuntimeTranslation[] = [],
    failures: string[] = [];
  const size = (payload: unknown) =>
    expect(Buffer.byteLength(JSON.stringify(payload))).toBeLessThan(maxMessageBytes - 200);
  const access = createWorkspaceAccess(f.root, config.source);
  const mapping = createSourceMapping(access, '/__devanalyst/mapping-runtime.js');
  const worker = createWorkerAnalyzer({ workspaceRoot: f.root, source: config.source });
  const service = createScreenService({
    access,
    workspaceRoot: f.root,
    config,
    ...(glossary ? { glossary } : {}),
    ...(selection ? { fileSelection: selection } : {}),
    mapping: {
      ...mapping,
      revision: (path: string) => f.revisions.get(path) ?? null,
    },
    analyze: worker.analyzeScreen,
    testTargets: worker.testTargets,
    persistence,
    claude: { executable: f.executable },
    onAiFailure: (code) => void failures.push(code),
    maxMessageBytes,
    sendComponent: (_client, payload) => {
      size(payload);
      components.push(componentUpdateSchema.parse(payload));
    },
    sendTranslation: (_client, payload) => {
      size(payload);
      translations.push(screenTranslationSchema.parse(payload));
    },
    sendRuntimeTranslation: (_client, payload) => {
      runtime.push(runtimeTranslationSchema.parse(payload));
    },
  });
  let stopped: Promise<unknown> | undefined;
  const stop = () => (stopped ??= service.stop().then(() => persistence.close()));
  stops.push(stop);
  const element = (path: string): PageElement => ({
    elementId: sha(path),
    file: path,
    revision: f.revisions.get(path) ?? '',
    tag: 'button',
    kind: 'button',
  });
  return {
    config,
    mapping,
    service,
    stop,
    translations,
    runtime,
    components,
    failures,
    /** Asks for the translation of one selected text and waits for the final answer. */
    async selected(text: string, language: 'vi' | 'en' = 'vi') {
      const requestId = randomUUID();
      service.translateText('browser', { requestId, language, text });
      await expect
        .poll(() => runtime.filter((item) => item.requestId === requestId).at(-1)?.state, {
          timeout: 12000,
        })
        .not.toBe(undefined);
      await expect
        .poll(() => runtime.filter((item) => item.requestId === requestId).at(-1)?.state, {
          timeout: 12000,
        })
        .not.toBe('TRANSLATING');
      return runtime.filter((item) => item.requestId === requestId).at(-1);
    },
    open: (page = 'page', client = 'browser') => service.index(client, page, [element(file)]),
    settled: (state: ScreenTranslation['state'] = 'READY') =>
      expect.poll(() => translations.at(-1)?.state, { timeout: 12000 }).toBe(state),
    texts: () =>
      new Map(translations.flatMap(({ items }) => items.map((item) => [item.id, item.text]))),
    async describe(
      name: string,
      path: string,
      line: number,
      column: number,
      revision?: string,
      explore?: 'controls' | 'impact',
      client = 'browser',
    ) {
      const requestId = randomUUID();
      service.request(client, {
        requestId,
        ...(explore ? { explore } : {}),
        component: { name, file: path, start: { line, column } },
        revision: revision ?? f.revisions.get(path) ?? null,
        ancestors: [],
        instance: null,
        route: { pathname: '/', hashPath: null },
      });
      const mine = () => components.filter((item) => item.requestId === requestId);
      await expect
        .poll(() => mine().at(-1)?.state, { timeout: 12000 })
        .toMatch(/^(?:READY|FAILED)$/);
      const items: ComponentItem[] = mine().flatMap((item) => item.items);
      return { items, last: mine().at(-1) };
    },
  };
}

it('isolates retained API evidence by client and drops invalidated runs', async () => {
  const f = await project();
  await f.edit(file, app.replace('setOpen(true)', "fetch('/api/orders',{method:'POST'})"));
  const current = session(f, { enabled: false });
  const view = (client: string) =>
    current.describe('Child', child, 1, 1, undefined, 'impact', client);
  const first = await current.describe('App', file, 2, 1, undefined, 'controls');
  expect(first.items.some((item) => item.kind === 'control')).toBe(true);
  const labels = first.items.flatMap((item) => (item.kind === 'text' ? [item.text] : []));
  expect(labels).toContain('注文一覧');
  expect(labels).toContain('子の説明');
  expect(labels).not.toContain('非公開の情報');
  const own = await view('browser');
  expect(own.items).toContainEqual(
    expect.objectContaining({ kind: 'impact', api: 'POST /api/orders' }),
  );
  const other = await view('second');
  expect(other.items.flatMap((i) => (i.kind === 'scope' ? i.files : []))).toEqual([child]);
  expect(other.items.some((i) => i.kind === 'impact')).toBe(false);
  current.service.invalidate(file);
  expect((await view('browser')).items.some((i) => i.kind === 'impact')).toBe(false);
  expect(await f.inferences()).toHaveLength(0);
});
it('translates every text of a screen when it opens; describing a component starts nothing', async () => {
  const f = await project(),
    current = session(f);
  current.open();
  await current.settled();
  const sent = await f.inferences();
  expect(sent).toHaveLength(1);
  const { texts } = JSON.parse(sent[0] ?? '') as { texts: { text: string }[] };
  // The closed child is included; private text, code and paths are not.
  expect(texts.map((item) => item.text)).toEqual(
    expect.arrayContaining(['注文一覧', '一覧を開始', '子の説明']),
  );
  expect(sent.join('')).not.toMatch(/非公開|useState|src\/|onClick/);
  const { items } = await current.describe('App', file, 2, 1);
  const known = current.texts();
  expect(
    items.flatMap((item) => (item.kind === 'text' ? [[item.text, known.get(item.id)]] : [])),
  ).toEqual(expect.arrayContaining([['子の説明', 'VI 子の説明']]));
  expect(items.filter((item) => item.kind === 'node').map((item) => item.name)).toEqual([
    'App',
    'Child',
  ]);
  expect(await f.inferences()).toHaveLength(1);
});
it('prefers project terminology to persisted AI results and never sends covered texts', async () => {
  const f = await project();
  const first = session(f);
  first.open();
  await first.settled();
  await first.stop();
  const second = session(f, {}, 16384, (text) => (text === '注文一覧' ? 'Đơn đã nhận' : null));
  second.open();
  await second.settled();
  expect(second.texts().get(sha('注文一覧'))).toBe('Đơn đã nhận');
  expect(await f.inferences()).toHaveLength(1);
  await second.stop();
  const fresh = await project();
  const local = session(fresh, {}, 16384, () => 'Tra cứu nội bộ');
  local.open();
  await local.settled();
  expect(await fresh.inferences()).toHaveLength(0);
});
it('reuses stored translations after a restart and sends only changed texts after an edit', async () => {
  const f = await project();
  const first = session(f);
  first.open();
  await first.settled();
  await first.stop();
  const second = session(f);
  second.open();
  await second.settled();
  expect(await f.inferences()).toHaveLength(1);
  await f.edit(file, app.replace('一覧を開始', '新しい操作'));
  second.service.invalidate(file);
  await expect.poll(async () => (await f.inferences()).length, { timeout: 12000 }).toBe(2);
  await second.settled();
  const { texts } = JSON.parse((await f.inferences())[1] ?? '') as { texts: { text: string }[] };
  expect(texts.map((item) => item.text)).toEqual(['新しい操作']);
});
it('translates into the chosen language, stores each language and returns without a request', async () => {
  const f = await project(),
    current = session(f);
  const target = async (index: number) =>
    (JSON.parse((await f.inferences())[index] ?? '') as { to: string }).to;
  // Known before the page is indexed, so nothing is translated into the default language.
  current.service.setLanguage('browser', 'en');
  current.open();
  await current.settled();
  expect(await f.inferences()).toHaveLength(1);
  expect(await target(0)).toBe('en');
  expect([...current.texts().values()]).toContain('EN 子の説明');
  current.service.setLanguage('browser', 'vi');
  await expect
    .poll(() => [...current.texts().values()], { timeout: 12000 })
    .toContain('VI 子の説明');
  expect(await f.inferences()).toHaveLength(2);
  expect(await target(1)).toBe('vi');
  // A screen change keeps the choice; only a closed tab forgets it.
  current.service.remove('browser');
  current.open('second');
  await current.settled();
  expect(current.translations.at(-1)?.language).toBe('vi');
  await current.stop();
  const restarted = session(f);
  restarted.service.setLanguage('browser', 'en');
  restarted.open();
  await restarted.settled();
  restarted.service.setLanguage('browser', 'vi');
  await expect
    .poll(() => [...restarted.texts().values()], { timeout: 12000 })
    .toContain('VI 子の説明');
  expect(await f.inferences()).toHaveLength(2);
});
it('translates with the translation model and keeps the answers of each model apart', async () => {
  const f = await project();
  const models = async () =>
    (await f.calls()).flatMap(({ input, args }) =>
      input ? [args[args.indexOf('--model') + 1]] : [],
    );
  for (const ai of [{}, { models: { explain: 'opus' } }, { models: { translate: 'sonnet' } }]) {
    const current = session(f, ai);
    current.open();
    await current.settled();
    await current.stop();
  }
  // Another explanation model reuses the stored answers; another translation model asks again.
  expect(await models()).toEqual(['haiku', 'sonnet']);
});
it('serves tabs with different languages in separate requests', async () => {
  const f = await project(),
    current = session(f);
  current.service.setLanguage('second', 'en');
  current.open();
  current.open('other', 'second');
  await expect.poll(async () => (await f.inferences()).length, { timeout: 12000 }).toBe(2);
  const sent = (await f.inferences()).map((input) => JSON.parse(input) as { to: string });
  expect(sent.map((item) => item.to).sort()).toEqual(['en', 'vi']);
});
it('lets a running request finish when the language changes and keeps its answer', async () => {
  const f = await project({ delay: 1000 }),
    current = session(f);
  current.open();
  await expect.poll(async () => (await f.inferences()).length, { timeout: 12000 }).toBe(1);
  current.service.setLanguage('browser', 'en');
  await expect
    .poll(() => [...current.texts().values()], { timeout: 12000 })
    .toContain('EN 子の説明');
  current.service.setLanguage('browser', 'vi');
  await expect
    .poll(() => [...current.texts().values()], { timeout: 12000 })
    .toContain('VI 子の説明');
  expect(await f.inferences()).toHaveLength(2);
});
it.each([{ enabled: false }, { autoTranslate: false }])(
  'never starts Claude with %o and still describes components',
  async (ai) => {
    const f = await project(),
      current = session(f, ai);
    current.open();
    await current.settled('AI_DISABLED');
    current.service.setLanguage('browser', 'en');
    await expect.poll(() => current.translations.at(-1)?.language).toBe('en');
    expect(current.translations.at(-1)?.state).toBe('AI_DISABLED');
    const { items, last } = await current.describe('App', file, 2, 1);
    expect(last?.state).toBe('READY');
    expect(items.some((item) => item.kind === 'action')).toBe(true);
    expect(await f.calls()).toEqual([]);
  },
);
it('reports a provider failure once instead of retrying every batch', async () => {
  const f = await project({ auth: false }),
    current = session(f);
  current.open();
  await current.settled('FAILED');
  expect(current.translations.at(-1)?.error).toBe('AI_AUTH_UNAVAILABLE');
  const calls = (await f.calls()).length;
  await current.describe('App', file, 2, 1);
  await new Promise((done) => setTimeout(done, 400));
  expect(await f.calls()).toHaveLength(calls);
});
it('reports a failure that affects every request, so the AI status can follow it', async () => {
  const f = await project({ mode: 'quota' }),
    current = session(f);
  current.open();
  await current.settled('FAILED');
  expect(current.failures).toEqual(['AI_QUOTA_EXHAUSTED']);
});
it('asks once more for texts left out of an answer, then stops', async () => {
  const f = await project({ mode: 'translation-missing' }),
    current = session(f);
  current.open();
  // The mock always drops the last text, so each round answers all but one.
  await current.settled('FAILED');
  expect(current.translations.at(-1)).toMatchObject({ error: 'AI_INVALID_OUTPUT' });
  expect((await f.inferences()).length).toBeLessThanOrEqual(3);
});
it('cancels a running translation when the last page leaves and resumes for a new page', async () => {
  const f = await project({ delay: 1500 }),
    current = session(f);
  current.open();
  await expect.poll(async () => (await f.inferences()).length, { timeout: 12000 }).toBe(1);
  current.service.remove('browser');
  const before = current.translations.length;
  await new Promise((done) => setTimeout(done, 1800));
  expect(current.translations).toHaveLength(before);
  expect(await f.inferences()).toHaveLength(1);
  current.open('second');
  await current.settled();
});
it('finishes an immediate hover when the first page index arrives during analysis', async () => {
  const current = session(await project(), { enabled: false });
  const pending = current.describe('App', file, 2, 1);
  expect(current.components.at(-1)?.state).toBe('ANALYZING');
  current.open();
  expect((await pending).last?.state).toBe('READY');
});
it('rejects an outdated mapping and keeps frames within a small message size', async () => {
  const f = await project(),
    current = session(f, { enabled: false }, 4096);
  const stale = await current.describe('App', file, 2, 1, '0'.repeat(64));
  expect(stale.last).toMatchObject({ state: 'FAILED', error: 'SOURCE_CHANGED' });
  const fresh = await current.describe('App', file, 2, 1);
  expect(fresh.last).toMatchObject({ state: 'READY', limited: false });
  const unknown = await current.describe('Missing', child, 9, 9);
  expect(unknown.last).toMatchObject({ state: 'FAILED', error: 'ANALYSIS_UNAVAILABLE' });
});
it('returns the same screen from the worker as in process', async () => {
  const f = await project();
  const source = { include: ['src/**'], exclude: [] };
  const entry = [{ file, start: null, end: null }];
  const local = await analyzeScreen(
    { workspaceRoot: f.root, framework: 'react-vite', source, limits: screenLimits },
    entry,
  );
  const remote = await createWorkerAnalyzer({ workspaceRoot: f.root, source }).analyzeScreen(
    entry,
    new AbortController().signal,
  );
  expect(remote.components).toEqual(local.components);
  expect(remote.hashes).toEqual(local.hashes);
});

// Each delay starts a fresh Node worker and loads TypeScript before termination.
const cancellationTimeout = process.platform === 'win32' ? 90_000 : 30_000;
it(
  'survives cancelling an analysis while its worker is still loading',
  async () => {
    const f = await project();
    // Node aborted the whole process here, so the check needs a process of its own.
    const script = `
    const { createWorkerAnalyzer } = await import(${JSON.stringify(pathToFileURL(resolve('packages/analyzer/dist/index.js')).href)});
    let cancelled = 0;
    for (let delay = 0; delay < 200; delay += 8) {
      const analyzer = createWorkerAnalyzer({ workspaceRoot: ${JSON.stringify(f.root)} });
      const controller = new AbortController();
      const work = analyzer
        .analyzeScreen([{ file: 'src/App.tsx', start: null, end: null }], controller.signal)
        .catch(error => {
          if (error.code !== 'CANCELLED') throw error;
          cancelled++;
        });
      await new Promise((done) => setTimeout(done, delay));
      controller.abort();
      await work;
      await analyzer.close();
    }
    if (!cancelled) throw new Error('Nothing was cancelled');`;
    const exit = await new Promise((done, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: cancellationTimeout - 3000,
      });
      child.once('error', reject);
      child.once('exit', (code, signal) => done(code ?? signal));
    });
    expect(exit).toBe(0);
  },
  cancellationTimeout,
);

it('translates a selected text that is not in the source only when allowed, and keeps it in memory', async () => {
  const f = await project();
  const off = session(f);
  expect(await off.selected('サーバー から届いた注文')).toMatchObject({ state: 'DISABLED' });
  expect(await f.inferences()).toHaveLength(0);
  await off.stop();

  const on = session(f, { autoTranslate: false, translateRuntimeText: true });
  on.open();
  // Source texts are not asked for: automatic translation of the source stays off.
  expect(await f.inferences()).toHaveLength(0);
  const first = await on.selected('サーバー から届いた注文');
  expect(first).toMatchObject({ state: 'READY', translation: 'VI サーバー から届いた注文' });
  const sent = await f.inferences();
  expect(sent).toHaveLength(1);
  // Only the one visible text travels: no file, component, digest or route.
  expect(JSON.parse(sent[0] ?? '')).toEqual({
    from: 'ja',
    to: 'vi',
    texts: [{ id: 't1', text: 'サーバー から届いた注文' }],
  });
  // The same text again, and the same text in the same words, is answered from memory.
  expect(await on.selected('サーバー から届いた注文')).toMatchObject({ state: 'READY' });
  expect(await f.inferences()).toHaveLength(1);
  expect(await on.selected('サーバー  から届いた注文')).toMatchObject({ state: 'READY' });
  expect(await f.inferences()).toHaveLength(1);
  // Another language is its own request.
  expect(await on.selected('サーバー から届いた注文', 'en')).toMatchObject({
    state: 'READY',
    translation: 'EN サーバー から届いた注文',
  });
  expect(await f.inferences()).toHaveLength(2);
});
it('does not send what is not Japanese, already prepared from source, or looks like a secret', async () => {
  const f = await project();
  const current = session(f, { translateRuntimeText: true });
  current.open();
  await current.settled();
  const before = (await f.inferences()).length;
  expect(await current.selected('Order list')).toMatchObject({ state: 'SKIPPED' });
  // This text is written in the source of the open screen, so its source translation is used.
  expect(await current.selected('注文一覧')).toMatchObject({ state: 'SKIPPED' });
  expect(await current.selected('token: "private-value" 注文')).toMatchObject({
    state: 'SKIPPED',
  });
  expect(await f.inferences()).toHaveLength(before);
});

it('binds definition ordinals to the delivered client, route, item and revision before reading', async () => {
  const f = await project();
  await f.edit(
    file,
    `import {Child} from './Child';
 export function App(){
   function start(){return 42}
   return <main><button onClick={start}>Open</button><Child/></main>
 }`,
  );
  const current = session(f, { enabled: false });
  const { items, last } = await current.describe('App', file, 2, 2, undefined, 'controls');
  const item = items.findIndex((i) => i.kind === 'control' && i.links?.length);
  const control = items[item];
  if (!last || control?.kind !== 'control' || !control.links?.[0]) throw Error('missing link');
  const step = {
    snapshot: last.requestId,
    group: 'definition' as const,
    item,
    index: control.links[0].index,
  };
  async function navigate(change: Partial<typeof step> = {}, client = 'browser', pathname = '/') {
    const requestId = randomUUID();
    current.service.request(client, {
      requestId,
      step: { ...step, ...change },
      component: { name: 'App', file, start: { line: 2, column: 2 } },
      revision: f.revisions.get(file) ?? null,
      ancestors: [],
      instance: null,
      route: { pathname, hashPath: null },
      explore: 'controls',
    });
    const response = () => current.components.find((c) => c.requestId === requestId);
    await expect.poll(() => response()?.state).toMatch(/READY|FAILED/);
    return response()?.snippets;
  }
  expect((await navigate())?.[0]?.code).toBe('function start(){return 42}');
  expect(await navigate({}, 'second')).toEqual([]);
  expect(await navigate({}, 'browser', '/other')).toEqual([]);
  expect(await navigate({ item: item + 1 })).toEqual([]);
  expect(await navigate({ index: 511 })).toEqual([]);
  expect(await navigate({ snapshot: randomUUID() })).toEqual([]);
  await f.edit(child, childCode + '\n');
  expect(await navigate()).toEqual([]);
  current.service.invalidate(child);
  expect(await navigate()).toEqual([]);
  expect(await f.inferences()).toHaveLength(0);
});

it('binds one-shot file grants to the active selection and revalidates permission and dependencies', async () => {
  const f = await project();
  const code =
    `import {Child} from './Child';
export function App(){
  function start(){return 42}
  return <main><button onClick={start}>Open</button><Child/></main>
}
// ` + '注文🍀'.repeat(2000);
  await f.edit(file, code);
  const inspection = randomUUID();
  let signal = new AbortController().signal;
  const current = session(f, { enabled: false }, 4096, undefined, (_client, id) =>
    id === inspection
      ? {
          signal,
          revision: sha(code),
          source: { file, start: { line: 4, column: 16 }, end: null },
        }
      : undefined,
  );
  await current.mapping.transform(code, join(f.root, file));
  const { items, last } = await current.describe('App', file, 2, 1, undefined, 'controls');
  const item = items.findIndex((i) => i.kind === 'control' && i.canViewFile);
  const control = items[item];
  if (!last || control?.kind !== 'control' || !control.links?.[0]) throw Error('missing control');
  const step = { snapshot: last.requestId, item, group: 'opening' as const, index: 0 };
  const component = { name: 'App', file, start: { line: 2, column: 1 } };
  const base = {
    component,
    revision: sha(code),
    ancestors: [],
    instance: null,
    explore: 'controls' as const,
  };
  async function ask(
    grant?: string,
    client = 'browser',
    pathname = '/',
    change: Record<string, unknown> = {},
  ) {
    const requestId = randomUUID();
    const req = componentRequestSchema.parse({
      ...base,
      requestId,
      step: { ...step, file: { inspection, grant }, ...change },
    });
    current.service.request(client, { ...req, route: { pathname, hashPath: null } });
    const frames = () => current.components.filter((x) => x.requestId === requestId);
    await expect.poll(() => frames().at(-1)?.state, { interval: 10 }).toMatch(/READY|FAILED/);
    return frames();
  }
  async function issue() {
    const response = await ask();
    expect(response).toHaveLength(1);
    expect(response[0]?.snippets).toBeUndefined();
    const id = response[0]?.fileGrant?.id;
    if (!id) throw Error('missing grant');
    return id;
  }
  const denied = [expect.objectContaining({ state: 'FAILED', snippets: [] })];
  const id = await issue();
  expect(await ask(id, 'foreign')).toEqual(denied);
  expect(await ask(id, 'browser', '/other')).toEqual(denied);
  expect(await ask(id, 'browser', '/', { snapshot: randomUUID() })).toEqual(denied);
  const frames = await ask(id);
  expect(frames.length).toBeGreaterThan(1);
  expect(frames.map((x) => x.snippets?.[0]?.code).join('')).toBe(code);
  frames.forEach((frame, i) =>
    expect(frame.filePart).toEqual({
      id,
      revision: sha(code),
      bytes: Buffer.byteLength(code),
      part: i + 1,
      total: frames.length,
    }),
  );
  expect(await ask(id)).toEqual(denied);
  expect(
    await ask(await issue(), 'browser', '/', {
      group: 'definition',
      index: control.links[0].index,
    }),
  ).toEqual(denied);
  const old = await issue();
  signal = new AbortController().signal;
  expect(await ask(old)).toEqual(denied);
  const expired = await issue();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 11000);
  try {
    expect(await ask(expired)).toEqual(denied);
  } finally {
    clock.mockRestore();
  }
  const revoke = await issue();
  current.config.source.fullFile = [];
  expect(await ask(revoke)).toEqual(denied);
  expect(await ask()).toEqual(denied);
  current.config.source.fullFile = [file];
  const stale = await issue();
  await f.edit(child, childCode + '\n');
  expect(await ask(stale)).toEqual(denied);
  expect(await f.inferences()).toEqual([]);
});

it('accepts only explicit frontend names and file ordinals without client ranges', () => {
  for (const value of [
    'src/**',
    'src/**/*.tsx',
    '/App.tsx',
    '../App.tsx',
    'src/App.ts',
    'src/.env',
    'src/../App.jsx',
  ])
    expect(configSchema.safeParse({ source: { fullFile: [value] } }).success).toBe(false);
  const step = {
    group: 'opening',
    item: 1,
    index: 0,
    snapshot: randomUUID(),
    file: { inspection: randomUUID() },
  };
  const schema = componentRequestSchema.shape.step;
  expect(schema.safeParse(step).success).toBe(true);
  for (const change of [
    { file: undefined },
    { index: 1 },
    { expand: 0 },
    { file: { ...step.file, path: file } },
    { offset: 2 },
  ])
    expect(schema.safeParse({ ...step, ...change }).success).toBe(false);
});

it.each([false, true])(
  'binds Tests to the live controls and rechecks the graph (generation %s)',
  async (generateTests) => {
    const f = await project();
    const code = `import {total} from './math';
export function App(){return <button>{total(1)}<span>{other()}</span></button>}
function other(){return 0}`;
    await f.edit(file, code);
    await f.edit('src/math.ts', 'export function total(n:number){return n+1}');
    const inspection = randomUUID();
    const controller = new AbortController();
    const start = { line: 2, column: 1 };
    const source = {
      file,
      start: { line: 2, column: (code.split('\n')[1]?.indexOf('<button>') ?? 0) + 1 },
      end: null,
    };
    const current = session(
      f,
      { enabled: true, generateTests, autoTranslate: false },
      16384,
      undefined,
      (client, id, route) =>
        client === 'browser' && id === inspection && route.pathname === '/'
          ? {
              source,
              revision: sha(code),
              signal: controller.signal,
              component: { file, start, end: null },
              placement: { ancestors: [], instance: null },
            }
          : undefined,
    );
    await current.mapping.transform(code, join(f.root, file));
    const { last } = await current.describe('App', file, 2, 1, undefined, 'controls');
    const request = {
      requestId: randomUUID(),
      component: { name: 'App', file, start },
      revision: sha(code),
      ancestors: [],
      instance: null,
      explore: 'controls',
      tests: { inspection, snapshot: last?.requestId },
    };
    for (const change of [
      { tests: { ...request.tests, file: 'other.ts' } },
      { revision: null },
      { explore: 'impact' },
      { tests: { inspection, snapshot: 'bad' } },
    ])
      expect(componentRequestSchema.safeParse({ ...request, ...change }).success).toBe(false);
    async function get(change: Record<string, unknown> = {}, client = 'browser', pathname = '/') {
      const requestId = randomUUID();
      current.service.request(client, {
        ...componentRequestSchema.parse({ ...request, ...change, requestId }),
        route: { pathname, hashPath: null },
      });
      const answer = () => current.components.find((c) => c.requestId === requestId);
      await expect.poll(answer, { interval: 10, timeout: 12000 }).toBeDefined();
      return answer();
    }
    const report = (await get())?.tests;
    expect(report?.targets).toMatchObject([
      { name: 'total', kind: 'unit', source: { file: 'src/math.ts' } },
    ]);
    const choose = { tests: { ...request.tests, target: report?.targets[0]?.id } };
    const review = await get(choose);
    expect(review?.tests?.review?.plan.cases[0]).toMatchObject({ input: '[1]', expected: 2 });
    expect(review?.tests?.graph).toBe(report?.graph);
    expect(report?.generation).toBe(generateTests);
    const row = { id: 'R1', input: '[1]', expected: '50' };
    const preview = {
      action: 'preview',
      graph: report?.graph,
      language: 'en',
      format: 'vitest',
      cases: [row],
    };
    const submit = (draft: unknown) => get({ tests: { ...choose.tests, draft } });
    expect(
      componentRequestSchema.safeParse({
        ...request,
        tests: { ...choose.tests, draft: { ...preview, cases: [{ ...row, note: 'private' }] } },
      }).success,
    ).toBe(false);
    const compare = { graph: report?.graph, cases: [row] };
    const judge = (change: object) =>
      get({ tests: { ...choose.tests, compare: { ...compare, ...change } } });
    const compared = await judge({ cases: [row, { id: 'M2', input: '[2]', expected: '3' }] });
    expect(compared?.tests).toMatchObject({
      graph: report?.graph,
      targets: [],
      comparison: {
        target: report?.targets[0]?.id,
        cases: [
          { id: 'R1', state: 'differ', actual: '2' },
          { id: 'M2', state: 'match', actual: '3' },
        ],
      },
    });
    expect(compared?.tests).not.toHaveProperty('review');
    expect((await judge({ graph: sha('old') }))?.error).toBe('SOURCE_CHANGED');
    expect((await judge({ cases: [{ ...row, input: '["wrong"]' }] }))?.error).toBe(
      'SOURCE_CHANGED',
    );
    for (const tests of [
      { ...choose.tests, compare, draft: preview },
      { ...request.tests, compare },
      { ...choose.tests, compare: { ...compare, rule: 'private' } },
    ])
      expect(componentRequestSchema.safeParse({ ...request, tests }).success).toBe(false);
    const offline = { ...preview, local: {} };
    expect((await submit(offline))?.tests?.draft).toMatchObject({
      stage: 'ready',
      destination: null,
      code: expect.stringContaining('expect(subject(1)).toBe(50)'),
    });
    expect((await submit({ ...offline, graph: sha('old') }))?.error).toBe('SOURCE_CHANGED');
    expect((await submit({ ...offline, local: { redux: true } }))?.error).toBe(
      'AI_CONTEXT_REJECTED',
    );
    expect(await f.inferences()).toEqual([]);
    if (generateTests) {
      expect((await submit({ ...preview, graph: sha('old') }))?.error).toBe('SOURCE_CHANGED');
      for (const change of [{ id: 'R999' }, { input: '["wrong"]' }, { expected: '{}' }]) {
        expect((await submit({ ...preview, cases: [{ ...row, ...change }] }))?.error).toBe(
          'AI_CONTEXT_REJECTED',
        );
      }
      await f.edit('src/math.js', 'export function total(){ return 42 }');
      expect((await submit(preview))?.error).toBe('SOURCE_CHANGED');
      await rm(join(f.root, 'src/math.js'));
      const expiring = (await submit(preview))?.tests?.draft;
      const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 121000);
      try {
        expect((await submit({ action: 'generate', grant: expiring?.grant }))?.error).toBe(
          'SOURCE_CHANGED',
        );
      } finally {
        clock.mockRestore();
      }
      const draft = (await submit(preview))?.tests?.draft;
      if (draft?.stage !== 'preview') throw Error('Missing preview');
      expect(draft.payload).toContain('"expected":50');
      expect(await f.inferences()).toEqual([]);
      const generate = { action: 'generate', grant: draft.grant };
      expect((await submit(generate))?.tests?.draft).toMatchObject({
        stage: 'ready',
        code: expect.stringContaining('expect(subject(1)).toBe(50)'),
      });
      expect((await submit(generate))?.error).toBe('SOURCE_CHANGED');
      expect(await f.inferences()).toEqual([draft.payload]);
    } else expect((await submit(preview))?.error).toBe('AI_DISABLED');
    expect((await get({ tests: { ...request.tests, target: randomUUID() } }))?.error).toBe(
      'SOURCE_CHANGED',
    );
    expect(
      componentRequestSchema.safeParse({
        ...request,
        tests: { ...choose.tests, note: 'never sent' },
      }).success,
    ).toBe(false);
    for (const change of [
      { revision: sha('old') },
      { tests: { inspection, snapshot: randomUUID() } },
      { tests: { ...request.tests, inspection: randomUUID() } },
    ])
      expect((await get(change))?.error).toBe('SOURCE_CHANGED');
    expect((await get({}, 'elsewhere'))?.error).toBe('SOURCE_CHANGED');
    expect((await get({}, 'browser', '/other'))?.error).toBe('SOURCE_CHANGED');
    const pending = generateTests ? (await submit(preview))?.tests?.draft : undefined;
    await f.edit('src/math.ts', 'export function total(n:number){return n-1}');
    if (generateTests)
      expect((await submit({ action: 'generate', grant: pending?.grant }))?.error).toBe(
        'SOURCE_CHANGED',
      );
    expect((await get(choose))?.error).toBe('SOURCE_CHANGED');
    expect((await get())?.error).toBe('SOURCE_CHANGED');
    controller.abort();
    expect((await get())?.error).toBe('SOURCE_CHANGED');
    expect(await f.inferences()).toHaveLength(generateTests ? 1 : 0);
  },
);

it('finds the form of an element that was selected before the page index arrived', async () => {
  const f = await project();
  const shared = 'src/Label.tsx';
  const label = 'export function Label({text}){return <span>{text}</span>}';
  await f.edit(shared, label);
  await f.edit(
    'src/Editor.tsx',
    `import {Controller,useForm} from 'react-hook-form';
import {Label} from './Label';
export function Editor({onSave}:{onSave:(values:object)=>void}){
  const {control,handleSubmit}=useForm({defaultValues:{note:''}});
  return <><Label text="Note"/><Controller name="note" control={control} render={({field})=><input {...field} name="note"/>}/>
    <button onClick={handleSubmit((values)=>onSave(values))}>Save</button></>;
}`,
  );
  await f.edit(
    file,
    `import {Editor} from './Editor';
export function App(){return <main><Editor onSave={()=>{}}/></main>}`,
  );
  const inspection = randomUUID();
  const start = { line: 1, column: 1 };
  const { signal } = new AbortController();
  const current = session(f, { enabled: false }, 16384, undefined, () => ({
    source: { file: shared, start: { line: 1, column: label.indexOf('<span>') + 1 }, end: null },
    revision: sha(label),
    signal,
    component: { file: shared, start, end: null },
    placement: { ancestors: [], instance: null },
  }));
  // This description knows only the file of the label.
  const { last } = await current.describe('Label', shared, 1, 1, undefined, 'controls');
  const requestId = randomUUID();
  current.service.request('browser', {
    ...componentRequestSchema.parse({
      requestId,
      component: { name: 'Label', file: shared, start },
      revision: sha(label),
      ancestors: [],
      instance: null,
      explore: 'controls',
      tests: { inspection, snapshot: last?.requestId },
    }),
    route: { pathname: '/', hashPath: null },
  });
  await new Promise((done) => setTimeout(done, 200));
  current.open();
  const answer = () => current.components.find((item) => item.requestId === requestId);
  await expect.poll(answer, { interval: 10, timeout: 12000 }).toBeDefined();
  expect(answer()?.tests?.targets).toMatchObject([
    { name: 'Editor', renderForm: { submit: { callback: 'onSave' } } },
  ]);
  expect(answer()?.tests?.targets[0]).not.toHaveProperty('possibleForm');
});

it('lists targets for a new inspection while the list of the previous one is still ending', async () => {
  const f = await project();
  const code = `import {price} from './price';
export function App(){return <main><b>{price(2)}</b></main>}`;
  await f.edit('src/price.ts', 'export function price(n:number){return n+1}');
  await f.edit(file, code);
  const start = { line: 2, column: 1 };
  const selections = new Map<string, AbortController>();
  const current = session(f, { enabled: false }, 16384, undefined, (_client, id) => {
    const signal = selections.get(id)?.signal;
    return (
      signal && {
        source: {
          file,
          start: { line: 2, column: code.split('\n')[1]!.indexOf('<b>') + 1 },
          end: null,
        },
        revision: sha(code),
        signal,
        component: { file, start, end: null },
        placement: { ancestors: [], instance: null },
      }
    );
  });
  const { last } = await current.describe('App', file, 2, 1, undefined, 'controls');
  function list() {
    const inspection = randomUUID();
    const requestId = randomUUID();
    const selection = new AbortController();
    selections.set(inspection, selection);
    current.service.request('browser', {
      ...componentRequestSchema.parse({
        requestId,
        component: { name: 'App', file, start },
        revision: sha(code),
        ancestors: [],
        instance: null,
        explore: 'controls',
        tests: { inspection, snapshot: last?.requestId },
      }),
      route: { pathname: '/', hashPath: null },
    });
    return {
      selection,
      answer: () => current.components.find((item) => item.requestId === requestId),
    };
  }
  // Without a page index the first list keeps waiting, so the others arrive while it is open.
  const first = list();
  const second = list();
  await expect.poll(second.answer).toMatchObject({ state: 'FAILED', error: 'ANALYSIS_BUSY' });
  first.selection.abort();
  const third = list();
  current.open();
  await expect.poll(third.answer, { timeout: 12000 }).toMatchObject({ state: 'READY' });
  expect(third.answer()?.tests?.targets.map(({ name }) => name)).toContain('price');
  await expect.poll(first.answer).toMatchObject({ state: 'FAILED', error: 'SOURCE_CHANGED' });
});

it('returns the enclosing component only to the live selection and narrows blocked blocks', async () => {
  const f = await project();
  const filler = '  // 注文🍀' + 'x'.repeat(60) + '\n';
  const code = `import {Child} from './Child';
export function Outer(){
  function Nested(){return <i>nested</i>}
  return <main><h1>Title</h1><Nested/><Child/></main>
}
export const Form = () => (
  <section>
    <header><h2>Form</h2><small>note</small></header>
    <input type="password" />
  </section>
);
export const Long = () => {
${filler.repeat(120)}  return <p>long</p>;
};
export const Status = () => <label><em>State</em><select><option value="open">Open</option></select></label>;
`;
  await f.edit(file, code);
  const at = (text: string) => {
    const before = code.slice(0, code.indexOf(text)).split('\n');
    return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
  };
  const inspection = randomUUID();
  let start = at('<h1>');
  const controller = new AbortController();
  const current = session(f, { enabled: false }, 4096, undefined, (client, id, route) =>
    client === 'browser' && id === inspection && route.pathname === '/'
      ? { signal: controller.signal, revision: sha(code), source: { file, start, end: null } }
      : undefined,
  );
  await current.mapping.transform(code, join(f.root, file));
  const { items, last } = await current.describe('Outer', file, 2, 1, undefined, 'controls');
  if (!last) throw Error('missing controls');
  async function read(change: Record<string, unknown> = {}, client = 'browser', pathname = '/') {
    const requestId = randomUUID();
    const request = componentRequestSchema.parse({
      requestId,
      component: { name: 'Outer', file, start: { line: 2, column: 1 } },
      revision: sha(code),
      ancestors: [],
      instance: null,
      explore: 'controls',
      step: {
        snapshot: last?.requestId,
        item: items.length,
        group: 'component',
        index: 0,
        expand: 0,
        inspection,
        ...change,
      },
    });
    current.service.request(client, { ...request, route: { pathname, hashPath: null } });
    const frames = () => current.components.filter((x) => x.requestId === requestId);
    await expect.poll(() => frames().at(-1)?.state, { interval: 10 }).toMatch(/READY|FAILED/);
    const first = frames()[0]?.snippets?.[0];
    return {
      first,
      frames: frames().length,
      code: frames()
        .map((x) => x.snippets?.[0]?.code ?? '')
        .join(''),
    };
  }
  const outer = await read();
  expect(outer.code).toMatch(/^export function Outer[\s\S]*<\/main>\n\}$/);
  expect(outer.first).toMatchObject({ scope: 'component', selection: { file, start } });
  expect(outer.first?.canViewFile).toBeUndefined();
  start = at('<i>');
  expect((await read()).code).toBe('function Nested(){return <i>nested</i>}');
  start = at('<p>');
  const long = await read();
  expect(long.frames).toBeGreaterThan(1);
  expect(long.code).toContain('export const Long');
  expect(long.code.split('\n')).toHaveLength(123);
  // A password field and a literal option value block the component, not its clean parts.
  start = at('<h2>');
  expect(await read()).toMatchObject({
    code: '<header><h2>Form</h2><small>note</small></header>',
    first: { scope: 'element' },
  });
  start = at('<em>');
  expect((await read()).code).toBe('<em>State</em>');
  start = at('<h1>');
  expect((await read({}, 'other')).code).toBe('');
  expect((await read({}, 'browser', '/other')).code).toBe('');
  expect((await read({ inspection: randomUUID() })).code).toBe('');
  expect((await read({ snapshot: randomUUID() })).code).toBe('');
  controller.abort();
  expect((await read()).code).toBe('');
  expect(await f.inferences()).toEqual([]);
  const schema = componentRequestSchema.shape.step;
  const step = {
    group: 'component',
    item: 0,
    index: 0,
    expand: 0,
    inspection,
    snapshot: inspection,
  };
  expect(schema.safeParse(step).success).toBe(true);
  for (const change of [
    { inspection: undefined },
    { expand: undefined },
    { index: 1 },
    { file: { inspection } },
    { group: 'action' },
    { source: file },
  ])
    expect(schema.safeParse({ ...step, ...change }).success).toBe(false);
});
