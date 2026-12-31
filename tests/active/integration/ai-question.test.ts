import { randomUUID } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { instrumentReactSource } from '@devanalyst/analyzer';
import {
  bridgeBootstrapSchema,
  serverEventSchema,
  type ComponentUpdate,
  type InspectorUpdate,
} from '@devanalyst/core';
import { createLogger, createServer } from 'vite';
import { afterEach, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { devanalyst } from '../../../packages/vite-plugin/src/index.js';
import { claudeFixture } from '../helpers/claude-fixture.js';

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** Vite 7 treats port 0 as unset and uses 5173, so ask the OS for a free port first. */
async function freePort(): Promise<number> {
  const probe = createHttpServer();
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done));
  const address = probe.address();
  await new Promise<void>((done) => probe.close(() => done()));
  if (!address || typeof address === 'string') throw Error('No free port');
  return address.port;
}

interface Prompt {
  readonly question: string;
  readonly deterministicFindings: readonly { source: { file: string }; code: string }[];
}

/** A page served by Vite, the real bridge and a controlled Claude executable. */
async function open(files: Readonly<Record<string, string>>, permittedPaths = ['src/**']) {
  const cli = await claudeFixture();
  const root = await realpath(cli.root);
  cleanup.push(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  await writeFile(
    join(root, 'index.html'),
    '<!doctype html><html><head></head><body><div id="app"></div></body></html>',
  );
  for (const [file, code] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), code);
  }
  const plugin = devanalyst({
    preanalysis: { enabled: false },
    config: {
      ai: {
        enabled: true,
        autoTranslate: false,
        permittedPaths,
        providers: { claude: { enabled: true, executable: cli.executable } },
      },
    },
  });
  const port = await freePort();
  const server = await createServer({
    root,
    configFile: false,
    plugins: [plugin],
    customLogger: createLogger('silent'),
    resolve: {
      alias: {
        'react/jsx-dev-runtime': join(
          process.cwd(),
          'apps/playground-react/node_modules/react/jsx-dev-runtime.js',
        ),
      },
    },
    server: { host: '127.0.0.1', port, watch: { useFsEvents: false, usePolling: false } },
  });
  cleanup.push(() => server.close());
  await server.listen();
  await plugin.api.ready;
  const origin = 'http://127.0.0.1:' + port;
  const { endpoint, token } = bridgeBootstrapSchema.parse(
    await (await fetch(origin + '/__devanalyst/bootstrap')).json(),
  );
  const socket = new WebSocket(endpoint, ['devanalyst.v1', 'devanalyst.auth.' + token], { origin });
  cleanup.push(async () => socket.terminate());
  const inspections: InspectorUpdate[] = [];
  const components: ComponentUpdate[] = [];
  socket.on('message', (data) => {
    const event = serverEventSchema.parse(JSON.parse(data.toString()));
    if (event.type === 'inspector.update') inspections.push(event.payload);
    if (event.type === 'component.update') components.push(event.payload);
  });
  await new Promise<void>((done, fail) => {
    socket.once('open', done);
    socket.once('error', fail);
  });
  const send = (type: string, payload: unknown) =>
    socket.send(
      JSON.stringify({
        version: 1,
        id: randomUUID(),
        timestamp: new Date().toISOString(),
        type,
        payload,
      }),
    );
  const route = { pathname: '/' };
  send('route.changed', route);
  for (const file of Object.keys(files))
    if (file.endsWith('.tsx')) await server.transformRequest('/' + file);

  /** Selects the first element of a file, as Alt + Click does. */
  async function select(file: string, ancestors: readonly string[] = []) {
    const manifest = (path: string) =>
      instrumentReactSource(files[path] ?? '', path, '/__devanalyst/mapping-runtime.js').manifest;
    const { sites, revision } = manifest(file);
    const site = sites[0];
    const identity = (component: NonNullable<typeof site>['component'] | undefined) => {
      const { source, name } = component ?? {};
      if (!source?.start || !name) throw Error('Missing component');
      const { line, column } = source.start;
      return { name, file: source.file, start: { line, column } };
    };
    if (!site) throw Error('Missing source origin');
    const placement = {
      ancestors: ancestors.map((path) => identity(manifest(path).sites[0]?.component)),
      instance: null,
    };
    const element = { elementId: site.id, revision };
    const requestId = randomUUID();
    send('inspector.request', {
      requestId,
      pageId: randomUUID(),
      route,
      element: { ...element, file, tag: site.tag, kind: 'button' },
      textDigest: null,
      mode: 'expanded',
      language: 'vi',
      placement,
    });
    const lane = (name: InspectorUpdate['lane'], questionId?: string) =>
      inspections
        .filter(
          (item) =>
            item.requestId === requestId && item.lane === name && item.questionId === questionId,
        )
        .at(-1);
    await expect.poll(() => lane('analysis')?.state, { timeout: 15000 }).toBe('READY');
    async function describe(tests?: object) {
      const id = randomUUID();
      send('component.request', {
        requestId: id,
        route,
        component: identity(site?.component),
        revision,
        ...placement,
        explore: 'controls',
        ...(tests ? { tests } : {}),
      });
      const answer = () => components.filter((item) => item.requestId === id).at(-1);
      await expect.poll(() => answer()?.state, { timeout: 15000 }).toMatch(/^(READY|FAILED)$/);
      return answer();
    }
    return {
      lane,
      async targets() {
        const view = await describe();
        const report = await describe({ inspection: requestId, snapshot: view?.requestId });
        return report?.tests?.targets ?? [];
      },
      async ask(question: string, target?: string) {
        const questionId = randomUUID();
        send('inspector.ask', {
          requestId,
          questionId,
          ...element,
          route,
          question,
          ...(target ? { target } : {}),
        });
        const final = () => lane('followup', questionId);
        await expect
          .poll(() => final()?.state, { timeout: 15000 })
          .toMatch(/^(READY|FAILED|STALE|NOT_ANALYZED)$/);
        return final();
      },
    };
  }
  const prompts = async () =>
    (await cli.calls()).flatMap((call) => (call.input ? [JSON.parse(call.input) as Prompt] : []));
  const last = async () => {
    const prompt = (await prompts()).at(-1);
    if (!prompt) throw Error('Nothing was sent');
    return {
      question: prompt.question,
      files: prompt.deterministicFindings.map((item) => item.source.file),
      code: prompt.deterministicFindings.map((item) => item.code).join('\n'),
    };
  };
  return { root, select, prompts, last };
}

const page = `import {toRange} from './range';
export function App(){return <button onClick={()=>alert(toRange(46))}>従業員数</button>}`;
const range = `import {LIMITS} from './limits';
export function toRange(count:number){
  const found = LIMITS.find((limit) => count <= limit.max);
  return found ? found.label : '1001人以上';
}
export function unrelated(){ return 'OTHER_FUNCTION'; }`;
const limits = `export const LIMITS = [{max:50,label:'50人以下'},{max:100,label:'100人以下'}];`;
const question = 'Phân tích các ca lỗi.\ntoRange\nR4 [51] → "50人以下"';

it('sends the tested function and what it uses with a question about failed cases', async () => {
  const app = await open({
    'src/App.tsx': page,
    'src/range.ts': range,
    'src/limits.ts': limits,
  });
  const selected = await app.select('src/App.tsx');
  const target = (await selected.targets()).find((item) => item.name === 'toRange');
  if (!target) throw Error('Missing test target');
  expect((await selected.ask(question, target.id))?.state).toBe('READY');
  const sent = await app.last();
  expect(sent.files).toEqual(['src/range.ts', 'src/limits.ts']);
  expect(sent.code).toContain('count <= limit.max');
  expect(sent.code).toContain("{max:50,label:'50人以下'}");
  expect(sent.code).not.toMatch(/OTHER_FUNCTION|従業員数/);
  expect(sent.question).toContain('failed test cases');
  expect(sent.question).toContain('The actual test output is not supplied');
  expect(sent.question).toContain('R4 [51] → "50人以下"');

  // A question without a target keeps the evidence of the selected element.
  expect((await selected.ask('Nút này làm gì?'))?.state).toBe('READY');
  const plain = await app.last();
  expect(plain.files[0]).toBe('src/App.tsx');
  expect(plain.question).not.toContain('failed test cases');

  // Only a target from the list of this client is accepted, and only for unchanged source.
  const before = (await app.prompts()).length;
  expect(await selected.ask(question, randomUUID())).toMatchObject({
    state: 'STALE',
    error: 'SOURCE_CHANGED',
  });
  await writeFile(join(app.root, 'src/limits.ts'), limits.replace('50', '60'));
  expect((await selected.ask(question, target.id))?.state).not.toBe('READY');
  expect(await app.prompts()).toHaveLength(before);
});

it('sends nothing when AI may not read the file of the tested function', async () => {
  const files = { 'src/App.tsx': page, 'src/range.ts': range, 'src/limits.ts': limits };
  const app = await open(files, ['src/App.tsx']);
  const selected = await app.select('src/App.tsx');
  const target = (await selected.targets()).find((item) => item.name === 'toRange');
  if (!target) throw Error('Missing test target');
  expect(await selected.ask(question, target.id)).toMatchObject({
    state: 'FAILED',
    error: 'AI_CONTEXT_REJECTED',
  });
  expect(await app.prompts()).toEqual([]);
});

it('tells the model when the tested source is too large to include', async () => {
  const long = 'count' + ' + 0'.repeat(600);
  const app = await open({
    'src/App.tsx': page,
    'src/range.ts': `export function toRange(count:number){ return ${long} <= 50 ? '50人以下' : '51人以上'; }`,
  });
  const selected = await app.select('src/App.tsx');
  const target = (await selected.targets()).find((item) => item.name === 'toRange');
  if (!target) throw Error('Missing test target');
  expect((await selected.ask(question, target.id))?.state).toBe('READY');
  expect((await app.last()).question).toContain('the tested source could not be supplied');
});

it('explains a shared library button with the handler that its caller spreads into it', async () => {
  const app = await open({
    'node_modules/antd/package.json': '{"name":"antd","type":"module","main":"index.js"}',
    'node_modules/antd/index.js': 'export function Button(){return null}',
    'src/BaseButton.tsx': `import {Button} from 'antd';
export function BaseButton({children,...props}){return <Button className="base" {...props}>{children}</Button>}`,
    // With a single caller, the definition itself would already show the handler.
    'src/AddressSearch.tsx': `import {BaseButton} from './BaseButton';
export function AddressSearch(){
  const search = async () => { await fetch('/api/postal/1000001'); };
  return <section><BaseButton onClick={() => search()}>住所検索</BaseButton></section>;
}`,
    'src/DraftActions.tsx': `import {BaseButton} from './BaseButton';
export function DraftActions(){
  const discard = async () => { await fetch('/api/drafts/1', {method:'DELETE'}); };
  return <section><BaseButton onClick={() => discard()}>下書き削除</BaseButton></section>;
}`,
    'src/App.tsx': `import {AddressSearch} from './AddressSearch';import {DraftActions} from './DraftActions';
export function App(){return <main><AddressSearch/><DraftActions/></main>}`,
  });
  const selected = await app.select('src/BaseButton.tsx', ['src/AddressSearch.tsx', 'src/App.tsx']);
  await expect.poll(() => selected.lane('ai')?.state, { timeout: 15000 }).toBe('READY');
  const explained = await app.last();
  expect(explained.files.slice(0, 2)).toEqual(['src/BaseButton.tsx', 'src/AddressSearch.tsx']);
  expect(explained.code).toContain("fetch('/api/postal/1000001')");
  expect(explained.code).not.toContain('/api/drafts/');
  expect((await selected.ask('Bấm nút này thì gọi API nào?'))?.state).toBe('READY');
  expect((await app.last()).code).toContain("fetch('/api/postal/1000001')");
});
