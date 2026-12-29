import { afterAll, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import type { AxiosStatic } from 'axios';
import ts from 'typescript';
import { componentItemSchema, type ComponentEffect } from '@devanalyst/core';
import { analyzeScreen, screenLimits } from './index.js';

// Every case presses the real button with the real Axios and compares what would leave the browser.

const post = "{method:'POST'}";
const client = "import axios from 'axios';\nexport const api=axios.create({baseURL:'/api'});\n";
const save = "export const save=()=>api.post('/orders',{});";
const pair = `export function approve(){return fetch('/api/orders/approve',${post})}
export function reject(){return fetch('/api/orders/reject',${post})}`;
/** One button, many handlers. `expect` is what the inspector shows for the first action. */
interface Case {
  readonly api: string;
  readonly click: string;
  readonly use?: string;
  readonly setup?: string;
  readonly expect: readonly string[];
}
const cases: Readonly<Record<string, Case>> = {
  'pair approve': {
    api: pair,
    use: 'approve,reject',
    click: 'approve',
    expect: ['VERIFIED POST /api/orders/approve'],
  },
  'pair reject': {
    api: pair,
    use: 'approve,reject',
    click: 'reject',
    expect: ['VERIFIED POST /api/orders/reject'],
  },
  'pair none': {
    api: pair,
    use: 'approve,reject',
    setup: 'const [open,setOpen]=useState(true);',
    click: '()=>setOpen(false)',
    expect: [],
  },
  hook: {
    api: `import {useCallback} from 'react';export function useOrders(){const approve=useCallback(()=>fetch('/api/orders/approve',${post}),[]);return {approve}}`,
    use: 'useOrders',
    setup: 'const {approve}=useOrders();',
    click: 'approve',
    expect: ['VERIFIED POST /api/orders/approve'],
  },
  'hook twice': {
    api: `function useBase(){const send=()=>fetch('/api/orders',${post});return {send}} export function useOrders(){const {send}=useBase();const approve=()=>send();return {approve}}`,
    use: 'useOrders',
    setup: 'const {approve}=useOrders();',
    click: '()=>approve()',
    expect: ['VERIFIED POST /api/orders'],
  },
  'hook member': {
    api: `export function useOrders(){const approve=()=>fetch('/api/orders/approve',${post});return {approve}}`,
    use: 'useOrders',
    setup: 'const orders=useOrders();',
    click: '()=>orders.approve()',
    expect: ['VERIFIED POST /api/orders/approve'],
  },
  'wrapper argument': {
    api: `const request=(path)=>fetch(path);export const save=()=>request('/api/orders');`,
    click: 'save',
    expect: ['INFERRED GET /api/orders · argument'],
  },
  'wrapper options': {
    api: `const request=(path,options)=>fetch(path,options);export const save=()=>request('/api/orders',${post});`,
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument, argument'],
  },
  'wrapper prefix concat': {
    api: `const request=(path)=>fetch('/api'+path,${post});export const save=()=>request('/orders');`,
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument'],
  },
  'wrapper prefix template': {
    api: `const request=(path)=>fetch(\`/api\${path}\`,${post});export const save=()=>request('/orders');`,
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument'],
  },
  'wrapper method argument': {
    api: `const request=(method,path)=>fetch(path,{method});export const save=()=>request('PUT','/api/orders');`,
    click: 'save',
    expect: ['INFERRED PUT /api/orders · argument, argument'],
  },
  'constant base': {
    api: `const BASE='/api';export const save=()=>fetch(\`\${BASE}/orders\`,${post});`,
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'environment base': {
    api: `const BASE=import.meta.env.VITE_API_URL;export const save=()=>fetch(\`\${BASE}/orders\`,${post});`,
    click: 'save',
    expect: ['INFERRED POST ${import.meta.env.VITE_API_URL}/orders · environment'],
  },
  'service object': {
    api: `const request=(path)=>fetch(path,${post});export const orders={save:()=>request('/api/orders')};`,
    use: 'orders',
    click: '()=>orders.save()',
    expect: ['INFERRED POST /api/orders · argument'],
  },
  'axios wrapper': {
    api:
      client +
      `const send=(url,data)=>api.post(url,data);export const save=()=>send('/orders',{});`,
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument'],
  },
  instance: { api: client + save, click: 'save', expect: ['VERIFIED POST /api/orders'] },
  'instance relative': {
    api: client + "export const save=()=>api.post('orders',{});",
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'instance absolute': {
    api: client + "export const save=()=>api.post('https://files.example.test/orders',{});",
    click: 'save',
    expect: ['VERIFIED POST https://files.example.test/orders'],
  },
  'instance environment': {
    api:
      "import axios from 'axios';const api=axios.create({baseURL:import.meta.env.VITE_API_URL});" +
      save,
    click: 'save',
    expect: ['INFERRED POST ${import.meta.env.VITE_API_URL}/orders · environment'],
  },
  'instance no base': {
    api: "import axios from 'axios';const api=axios.create();" + save,
    click: 'save',
    expect: ['VERIFIED POST /orders'],
  },
  'instance request': {
    api: client + "export const save=()=>api.request({method:'post',url:'/orders'});",
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'instance callable': {
    api: client + "export const save=()=>api({method:'post',url:'/orders'});",
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'instance callable text': {
    api: client + "export const save=()=>api('/orders',{method:'post'});",
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'instance constant base': {
    api:
      "import axios from 'axios';const BASE='/api';const api=axios.create({baseURL:BASE});" + save,
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'instance options object': {
    api:
      "import axios from 'axios';const options={baseURL:'/api'};const api=axios.create(options);" +
      save,
    click: 'save',
    expect: ['INFERRED POST /api/orders · options'],
  },
  'defaults changed': {
    api: client + "api.defaults.baseURL='/v2';" + save,
    click: 'save',
    expect: ['INFERRED POST /v2/orders · defaults'],
  },
  'request override': {
    api: client + "export const save=()=>api.post('/orders',{},{baseURL:'/legacy'});",
    click: 'save',
    expect: ['VERIFIED POST /legacy/orders · override'],
  },
  'interceptor header': {
    api:
      client +
      "api.interceptors.request.use((config)=>{config.headers.Authorization='x';return config});" +
      save,
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'interceptor header set': {
    api:
      client +
      "api.interceptors.request.use(async(config)=>{config.headers.set('X-Page','orders');return config});" +
      save,
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'interceptor address': {
    api:
      client +
      "api.interceptors.request.use((config)=>{config.url='/v2'+config.url;return config});" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor base': {
    api:
      client +
      "api.interceptors.request.use((config)=>{config.baseURL='/tenant';return config});" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor method': {
    api:
      client +
      "api.interceptors.request.use((config)=>{config.method='put';return config});" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor replacement': {
    api: client + "api.interceptors.request.use((config)=>({...config,url:'/proxy'}));" + save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor named': {
    api:
      client +
      "function tenant(config){config.url='/tenant'+config.url;return config}api.interceptors.request.use(tenant);" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor assign': {
    api:
      client +
      "api.interceptors.request.use((config)=>Object.assign(config,{url:'/proxy'}));" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor helper': {
    api:
      client +
      "const move=(config)=>{config.url='/moved'};api.interceptors.request.use((config)=>{move(config);return config});" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor setup': {
    api:
      client +
      "function setup(target){target.interceptors.request.use((config)=>{config.url='/setup'+config.url;return config})}setup(api);" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor on default': {
    api:
      client +
      "axios.interceptors.request.use((config)=>{config.url='/other';return config});" +
      save,
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'interceptor response': {
    api: client + 'api.interceptors.response.use((response)=>response.data);' + save,
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'dynamic template': {
    api: `export const save=(id)=>fetch(\`/api/orders/\${id}\`,${post});`,
    click: '()=>save(7)',
    expect: ['INFERRED POST /api/orders/7 · argument'],
  },
  'dynamic concat': {
    api: `export const save=(id)=>fetch('/api/orders/'+id,${post});`,
    click: '()=>save(row.id)',
    expect: ['INFERRED POST /api/orders/${id}'],
  },
  'dynamic axios': {
    api: client + 'export const save=(id)=>api.post(`/orders/${id}`,{});',
    click: '()=>save(row.id)',
    expect: ['INFERRED POST /api/orders/${id}'],
  },
  'dynamic unknown': {
    api: `export const save=(url)=>fetch(url,${post});`,
    click: '()=>save(row.url)',
    expect: ['UNKNOWN POST url · dynamic'],
  },
  'parallel different': {
    api: pair,
    use: 'approve,reject',
    click: '()=>Promise.all([approve(),reject()])',
    expect: ['VERIFIED POST /api/orders/approve #0', 'VERIFIED POST /api/orders/reject #0'],
  },
  'parallel same': {
    api: `export const save=(id)=>fetch(\`/api/orders/\${id}\`,${post});`,
    click: '()=>Promise.all([save(1),save(2)])',
    expect: [
      'INFERRED POST /api/orders/1 · argument #0',
      'INFERRED POST /api/orders/2 · argument #0',
    ],
  },
  'parallel list': {
    api: `export const save=(id)=>fetch(\`/api/orders/\${id}\`,${post});`,
    click: '()=>Promise.all([1,2].map((id)=>save(id)))',
    expect: ['INFERRED POST /api/orders/${id}'],
  },
  'parallel unawaited': {
    api: pair,
    use: 'approve,reject',
    click: '()=>{void approve();void reject()}',
    expect: ['VERIFIED POST /api/orders/approve #0', 'VERIFIED POST /api/orders/reject #0'],
  },
  sequential: {
    api: pair,
    use: 'approve,reject',
    click: 'async()=>{await approve();await reject()}',
    expect: ['VERIFIED POST /api/orders/approve', 'VERIFIED POST /api/orders/reject after'],
  },
  'local fetch': {
    api: 'const fetch=(path)=>path;export const save=()=>fetch("/api/orders");',
    click: 'save',
    expect: [],
  },
  'local client': { api: 'const api={post:(path)=>path};' + save, click: 'save', expect: [] },
  'uncalled helper': {
    api: `export const save=()=>{const later=()=>fetch('/api/orders');return typeof later};`,
    click: 'save',
    expect: [],
  },
  'options changed': {
    api: `const options={method:'POST'};options.method='PUT';export const save=()=>fetch('/api/orders',options);`,
    click: 'save',
    expect: ['UNKNOWN ? /api/orders · options'],
  },
  'options changed later': {
    api: `const options={method:'POST'};Object.assign(options,{method:'PUT'});export const save=()=>fetch('/api/orders',options);`,
    click: 'save',
    expect: ['UNKNOWN ? /api/orders · options'],
  },
  'instance options changed': {
    api:
      "import axios from 'axios';const options={baseURL:'/api'};options.baseURL='/v2';const api=axios.create(options);" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /orders · options'],
  },
  'wrapper fixed address': {
    api: `const send=(options)=>fetch('/api/orders',options);export const save=()=>send(${post});`,
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument'],
  },
  'wrapper pattern': {
    api: `const request=(path,{method='GET',body}={})=>fetch('/api'+path,{method,body});export const save=()=>request('/orders',${post});`,
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument, argument'],
  },
  'wrapper pattern default': {
    api: `const request=(path,{method='GET',body}={})=>fetch('/api'+path,{method,body});export const save=()=>request('/orders');`,
    click: 'save',
    expect: ['INFERRED GET /api/orders · argument, argument'],
  },
  'wrapper reassigned': {
    api: `const request=(path)=>{path='/v2'+path;return fetch(path)};export const save=()=>request('/orders');`,
    click: 'save',
    expect: ['UNKNOWN ? path · dynamic'],
  },
  'wrapper local address': {
    api: `const request=(path)=>{const url=\`/api\${path}\`;return fetch(url,${post})};export const save=()=>request('/orders');`,
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument'],
  },
  'client factory': {
    api:
      "import axios from 'axios';function create(){const made=axios.create({baseURL:'/api'});made.interceptors.request.use((config)=>{config.url='/v2'+config.url;return config});return made}const api=create();" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'client factory plain': {
    api:
      "import axios from 'axios';const create=(baseURL)=>axios.create({baseURL});const api=create('/api');" +
      save,
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument'],
  },
  'client argument': {
    api: client + "const send=(http)=>http.post('/orders',{});export const save=()=>send(api);",
    click: 'save',
    expect: ['INFERRED POST /api/orders · argument'],
  },
  'client class': {
    api: "import axios from 'axios';class Http{client;constructor(){const client=axios.create({baseURL:'/api'});client.interceptors.request.use((config)=>{config.url='/v2'+config.url;return config});this.client=client}post(url,data){return this.client.post(url,data)}}const http=new Http();export const save=()=>http.post('/orders',{});",
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'client class plain': {
    api: "import axios from 'axios';class Http{client;constructor(){const client=axios.create({baseURL:'/api'});this.client=client}post(url,data){return this.client.post(url,data)}}const http=new Http();export const save=()=>http.post('/orders',{});",
    click: 'save',
    expect: ['INFERRED POST /api/orders'],
  },
  'client class field': {
    api: "import axios from 'axios';class Http{client;constructor(){const client=axios.create({baseURL:'/api'});this.client=client}post(url,data){return this.client.post(url,data)}}const http=new Http();http.client.interceptors.request.use((config)=>{config.url='/x';return config});export const save=()=>http.post('/orders',{});",
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'client alias': {
    api: client + "const other=api;other.defaults.baseURL='/v2';" + save,
    click: 'save',
    expect: ['INFERRED POST /v2/orders · defaults'],
  },
  'client form': {
    api: client + "export const save=()=>api.postForm('/orders',{});",
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'interceptor promise': {
    api:
      client +
      "api.interceptors.request.use((config)=>Promise.resolve('x').then((token)=>{config.headers.Authorization=token;return config}));" +
      save,
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'interceptor promise address': {
    api:
      client +
      "api.interceptors.request.use((config)=>Promise.resolve('/v2').then((base)=>({...config,baseURL:base})));" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor reassigned': {
    api:
      client +
      "api.interceptors.request.use((config)=>{config={...config,url:'/x'};return config});" +
      save,
    click: 'save',
    expect: ['UNKNOWN POST /api/orders · rewrite'],
  },
  'interceptor destructured': {
    api:
      client + "api.interceptors.request.use(({url,...rest})=>({...rest,url:'/v2'+url}));" + save,
    click: 'save',
    expect: ['INFERRED POST /api/orders · interceptor'],
  },
  'interceptor guarded header': {
    api:
      client +
      "api.interceptors.request.use((config)=>{const token='x';if(config&&config.headers&&token)config.headers['X-Token']=token;if(config.url==='/login')return config;const next={...config};next.timeout=100;return next});" +
      save,
    click: 'save',
    expect: ['VERIFIED POST /api/orders'],
  },
  'interceptor bracket': {
    api:
      client +
      "api.interceptors.request.use((config)=>{const key='url';config[key]='/x';return config});" +
      save,
    click: 'save',
    expect: ['INFERRED POST /api/orders · interceptor'],
  },
  'interceptor spread list': {
    api:
      client +
      "const handlers=[(config)=>({...config,url:'/x'})];api.interceptors.request.use(...handlers);" +
      save,
    click: 'save',
    expect: ['INFERRED POST /api/orders · interceptor'],
  },
  'fetch replaced': {
    api: `const original=globalThis.fetch;globalThis.fetch=(url,options)=>original('/proxy'+url,options);export const save=()=>fetch('/api/orders',${post});`,
    click: 'save',
    expect: ['INFERRED POST /api/orders · interceptor'],
  },
  'exclusive branches': {
    api: pair,
    use: 'approve,reject',
    click: '()=>{if(row.id===7){void approve()}else{void reject()}}',
    expect: ['VERIFIED POST /api/orders/approve', 'VERIFIED POST /api/orders/reject'],
  },
  'parallel after wait': {
    api: pair + `\nexport const load=()=>fetch('/api/orders');`,
    use: 'approve,reject,load',
    click: 'async()=>{await load();await Promise.all([approve(),reject()]);await load()}',
    expect: [
      'VERIFIED GET /api/orders',
      'VERIFIED POST /api/orders/approve after #0',
      'VERIFIED POST /api/orders/reject after #0',
      'VERIFIED GET /api/orders after',
    ],
  },
  'then chain': {
    api: pair,
    use: 'approve,reject',
    click: '()=>approve().then(()=>reject())',
    expect: ['VERIFIED POST /api/orders/approve', 'VERIFIED POST /api/orders/reject after'],
  },
  beacon: {
    api: "export const save=()=>navigator.sendBeacon('/api/orders','{}');",
    click: 'save',
    expect: ["not followed: navigator.sendBeacon('/api/orders','{}')"],
  },
};
function sources({ api, setup = '', click, use = 'save' }: Case): Record<string, string> {
  return {
    'src/api.ts': api,
    'src/App.tsx': `import {useState} from 'react';import {${use}} from './api';
export function App({row}){${setup}
  return <button onClick={${click}}>Save</button>;}`,
  };
}
const require = createRequire(import.meta.url);
const axios = require('axios') as AxiosStatic;
/** Presses the real button and records what fetch and Axios would send. Nothing leaves the process. */
async function press(files: Record<string, string>) {
  const sent: string[] = [];
  const defaults = { ...axios.defaults };
  axios.interceptors.request.clear();
  axios.defaults.adapter = (config) => {
    sent.push(`${config.method?.toUpperCase()} ${axios.getUri(config)}`);
    return Promise.resolve({ data: {}, status: 200, statusText: 'OK', headers: {}, config });
  };
  const react = {
    useState: (value: unknown) => [value, () => undefined],
    useCallback: (value: unknown) => value,
    createElement: (_: unknown, props: { onClick(): unknown }) => props,
  };
  const context = vm.createContext({
    env: { VITE_API_URL: 'https://api.example.test' },
    navigator: { sendBeacon: (url: string) => sent.push('POST ' + url) },
    fetch: (url: string, options?: { method?: string }) => {
      sent.push(`${options?.method ?? 'GET'} ${url}`);
      return Promise.resolve({ ok: true });
    },
  });
  const load = (file: string): Record<string, unknown> => {
    const code = ts.transpileModule((files[file] ?? '').replaceAll('import.meta.env', 'env'), {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
    }).outputText;
    const exports = {};
    vm.runInContext(`(function(exports,require,React){${code}\n})`, context)(
      exports,
      (name: string) => (name === 'react' ? react : name === 'axios' ? axios : load('src/api.ts')),
      react,
    );
    return exports;
  };
  try {
    const { App } = load('src/App.tsx') as { App(props: unknown): { onClick(): unknown } };
    await App({ row: { id: 7, url: '/api/orders/7' } }).onClick();
  } finally {
    axios.interceptors.request.clear();
    Object.assign(axios.defaults, defaults);
  }
  return sent;
}
const roots: string[] = [];
afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true });
});
async function trace(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-api-'));
  roots.push(root);
  for (const [file, code] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), code);
  }
  const result = await analyzeScreen(
    {
      workspaceRoot: root,
      framework: 'react-vite',
      source: { include: ['src/**'], exclude: [] },
      limits: screenLimits,
    },
    [{ file: 'src/App.tsx', start: null, end: null }],
  );
  const action = result.components.find((c) => c.reference.name === 'App')?.actions[0];
  if (action) expect(componentItemSchema.parse(action)).toEqual(action);
  return action?.effects ?? [];
}
const shown = (effect: ComponentEffect) =>
  effect.type === 'api'
    ? [
        effect.status + ' ' + effect.text,
        effect.notes?.length ? '· ' + effect.notes.map((item) => item.kind).join(', ') : '',
        effect.moment === 'start' ? '' : effect.moment,
        effect.batch === undefined ? '' : '#' + effect.batch,
        effect.times ? '×' + effect.times : '',
      ]
        .filter(Boolean)
        .join(' ')
    : 'not followed: ' + effect.text;
/** `/orders/${id}` accepts any value in the place that source leaves open. */
const accepts = (claim: string, request: string) =>
  new RegExp(
    '^' +
      claim
        .split(/\$\{[^}]*\}/)
        .map((part) => part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'))
        .join('.+') +
      '$',
  ).test(request);

it.each(Object.entries(cases))('traces the button in "%s"', async (_, item) => {
  const files = sources(item);
  const sent = await press(files);
  const effects = (await trace(files)).filter(({ type }) => type === 'api' || type === 'unknown');
  expect(effects.map(shown)).toEqual(item.expect);
  // A silent result means that no request leaves, and no result claims a request that never does.
  expect(effects.length > 0).toBe(sent.length > 0);
  for (const { status, text, notes, source } of effects) {
    expect(source.start).not.toBeNull();
    if (item.click.includes('else')) continue;
    if (status === 'VERIFIED') expect(sent).toContain(text);
    // An interceptor that cannot be read is named, because it may still change the address.
    if (status === 'INFERRED' && !notes?.some(({ kind }) => kind === 'interceptor'))
      expect(sent.some((request) => accepts(text, request))).toBe(true);
  }
});

it('names the source behind an assumption and stays within the shared contract', async () => {
  const code = `${client}api.interceptors.request.use((config) => {
  config.url = '/v2' + config.url;
  return config;
});
export const save = () => api.post('/orders', {}, { baseURL: '/legacy' });`;
  const [effect] = await trace(sources({ api: code, click: 'save', expect: [] }));
  expect(effect?.notes).toEqual([
    {
      kind: 'rewrite',
      source: expect.objectContaining({ file: 'src/api.ts', start: { line: 3, column: 1 } }),
    },
    { kind: 'override', source: expect.objectContaining({ start: { line: 7, column: 62 } }) },
  ]);
});

it('counts calls that read alike as separate requests', async () => {
  const api = `export const save=(id)=>fetch(\`/api/orders/\${id}\`,${post});`;
  const [effect, ...rest] = await trace(
    sources({ api, click: '()=>Promise.all([save(row.a),save(row.b)])', expect: [] }),
  );
  expect(rest).toEqual([]);
  expect(effect).toMatchObject({ text: 'POST /api/orders/${id}', times: 2, status: 'INFERRED' });
});
