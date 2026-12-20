import { afterEach, expect, it } from 'vitest';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { rm, writeFile } from 'node:fs/promises';
import { analyzeScreen, createWorkerAnalyzer, screenLimits } from '@devanalyst/analyzer';
import {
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
) {
  const config = configSchema.parse({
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
  const service = createScreenService({
    workspaceRoot: f.root,
    config,
    ...(glossary ? { glossary } : {}),
    mapping: { revision: (path: string) => f.revisions.get(path) ?? null } as Parameters<
      typeof createScreenService
    >[0]['mapping'],
    analyze: createWorkerAnalyzer({ workspaceRoot: f.root, source: config.source }).analyzeScreen,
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

it('survives cancelling an analysis while its worker is still loading', async () => {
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
        .catch(() => cancelled++);
      await new Promise((done) => setTimeout(done, delay));
      controller.abort();
      await work;
      await analyzer.close();
    }
    if (!cancelled) throw new Error('Nothing was cancelled');`;
  const exit = await new Promise((done, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      stdio: 'ignore',
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => done(code ?? signal));
  });
  expect(exit).toBe(0);
}, 30000);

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
