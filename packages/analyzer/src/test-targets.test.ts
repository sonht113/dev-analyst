import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { analyzerOptionsSchema } from './analysis-options.js';
import { analyzeTestTargets } from './test-targets.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function project(
  code: string,
  other: Record<string, string> = {},
  include = ['**/*'],
  scenarios = false,
) {
  const workspaceRoot = await mkdtemp(join(tmpdir(), 'devanalyst-targets-'));
  roots.push(workspaceRoot);
  await mkdir(join(workspaceRoot, 'pkg/src'), { recursive: true });
  const file = 'pkg/src/data.ts';
  for (const [path, text] of Object.entries({ [file]: code, ...other }))
    await writeFile(join(workspaceRoot, path), text);
  const options = analyzerOptionsSchema.parse({
    workspaceRoot,
    source: { include },
    compilerOptions: { paths: { '@/*': ['pkg/src/*'] } },
  });
  return (...names: string[]) =>
    analyzeTestTargets(
      options,
      names.map((name) => {
        const prefix = code.slice(0, code.indexOf(name)).split('\n');
        return {
          file,
          start: { line: prefix.length, column: (prefix.at(-1)?.length ?? 0) + 1 },
          end: null,
        };
      }),
      scenarios,
    );
}

it('models early returns, negation, nested comparisons and array boundaries deterministically', async () => {
  for (const op of ['>', '>=']) {
    const inspect = await project(
      `export function check(items:readonly number[]):boolean {if(!(items.length ${op} 10))return false;return items.every(x=>x>0)?true:false}`,
      {},
      ['**/*'],
      true,
    );
    const { plan } = await inspect('check');
    expect(plan).toEqual((await inspect('check')).plan);
    const boundary = plan?.cases.slice(0, 3);
    expect(boundary?.map((c) => JSON.parse(c.input)[0].length)).toEqual([9, 10, 11]);
    expect(boundary?.map((c) => c.expected)).toEqual([false, op === '>=', true]);
    expect(
      plan?.rules.some(
        (r) => r.text === 'items.length ' + op + ' 10' && r.source.start?.line === 1,
      ),
    ).toBe(true);
    expect(plan?.cases.find((c) => c.kind === 'empty')?.expected).toBe(false);
  }
});
it('lists the record fields that every suggested case reads, also through a helper', async () => {
  const inspect = await project(
    `interface Row {id:number;kind:'a'|'b';price:number;note:string}
  const cost=(row:Row)=>row.price*2;
  export function revenue(rows:readonly Row[]):number {return rows.filter(row=>row.kind!=='b').reduce((sum,row)=>sum+cost(row),0)}
  export function first(row:Row):boolean {return row.kind==='a'}
  export function count(rows:Row[]):number {return rows.length}
  export function text(row:Row):string {return row.kind+row.note.padEnd(4)}
  export function pair(row:Row,limit:number):boolean {return row.price>limit}`,
    {},
    ['**/*'],
    true,
  );
  expect((await inspect('revenue')).plan?.reads).toEqual(['kind', 'price']);
  expect((await inspect('first')).plan?.reads).toEqual(['kind']);
  // Nothing read, a result that syntax cannot follow, and more than one parameter.
  for (const name of ['count', 'text', 'pair']) {
    const { plan } = await inspect(name);
    expect(plan?.cases.length).toBeGreaterThan(0);
    expect(plan).not.toHaveProperty('reads');
  }
});

it('keeps null and the empty string distinct, and varies one guard at a time', async () => {
  const inspect = await project(
    `export function optional(ok:boolean):string|null{return ok?'':null}
     export function ready(items:number[],allowed:boolean,busy:boolean):boolean{return allowed&&items.length>0&&!busy&&items.every(n=>n>0)}`,
    {},
    ['**/*'],
    true,
  );
  const optional = (await inspect('optional')).plan;
  expect(optional?.returns).toContain('null');
  expect(optional?.cases.map((c) => c.expected)).toEqual(['', null]);
  const plan = (await inspect('ready')).plan;
  const results = new Map(plan?.cases.map((c) => [c.input, c.expected]));
  expect(results.get('[[],true,false]')).toBe(false);
  expect(results.get('[[1],true,false]')).toBe(true);
  expect(results.get('[[1],false,false]')).toBe(false);
  expect(results.get('[[1],true,true]')).toBe(false);
  expect(results.get('[[1,0],true,false]')).toBe(false);
});

it('reports omitted oversized boundaries, capped cases and unsupported sensitive shapes', async () => {
  const inspect = await project(
    `export function many(items:number[]):boolean{return items.length>50}
  export function restricted(data:{password:string}):boolean{return !!data.password}
  export function choices(n:number){return n>2&&n<17||n===20||n===25||n===50}`,
    {},
    ['**/*'],
    true,
  );
  expect((await inspect('many')).plan?.omitted).toBe(3);
  expect((await inspect('restricted')).plan).toMatchObject({ partial: true, cases: [] });
  const plan = (await inspect('choices')).plan;
  expect(plan?.cases).toHaveLength(12);
  expect(plan?.omitted).toBeGreaterThan(0);
});

it('models boolean combinations and leaves unsupported methods unresolved', async () => {
  const inspect = await project(
    `export function check(ok:boolean,other:boolean){return (!ok || other) && ok}
 export function trimValue(text:string):string{return text.trim()}`,
    {},
    ['**/*'],
    true,
  );
  expect((await inspect('check')).plan?.cases.map((c) => c.expected)).toEqual([true, false, false]);
  const plan = (await inspect('trimValue')).plan;
  expect(plan?.partial).toBe(true);
  expect(plan?.cases.every((c) => c.expected === undefined)).toBe(true);
});

it('classifies only supported exports and stops at effects, hooks, recursive calls and unknown types', async () => {
  const inspect = await project(`export const total=(amount:number)=>amount*2;
function local(){return 1}
export function useOrders(){return true}
export async function loadOrders(){return 0}
export function now(){return Date.now()}
export function cycle(n:number):number{return cycle(n)}
export function unknownData(n:()=>void){return 1}
export function read(a:number){return a+1}`);
  const { targets } = await inspect(
    'total',
    'local',
    'useOrders',
    'loadOrders',
    'now',
    'cycle',
    'unknownData',
    'read',
  );
  expect(targets.map((t) => [t.kind, t.reason])).toEqual([
    ['unit', 'standalone'],
    ['component', 'local'],
    ['hook', 'hook'],
    ['dependency', 'async'],
    ['dependency', 'effects'],
    ['unknown', 'limit'],
    ['unknown', 'types'],
    ['unit', 'standalone'],
  ]);
});

it('models typed arrays and pure async records without executing application code', async () => {
  const inspect = await project(
    `
  export async function summarize(n:number):Promise<{n:number; values:number[]}>{return {n,values:[n,n+1]}}
  export function doubled(ns:number[]):number[]{return ns.map(n=>n*2)}
  export async function remote(n:number):Promise<number>{await fetch('/x');return n}
  `,
    {},
    ['**/*'],
    true,
  );
  const summary = await inspect('summarize');
  expect(summary.targets[0]).toMatchObject({ kind: 'unit', async: true });
  expect(summary.plan?.cases[0]?.expectedJson).toBe('{"n":1,"values":[1,2]}');
  expect((await inspect('doubled')).plan?.cases.some((c) => c.expectedJson === '[]')).toBe(true);
  expect((await inspect('remote')).targets[0]?.kind).not.toBe('unit');
});

it('resolves named imports through a barrel, distinguishes shadowing and keeps workspace evidence separate', async () => {
  const inspect = await project('export function total(n:number){return n+1}', {
    'package.json': '{"devDependencies":{"vitest":"*"}}',
    'pkg/package.json': '{"dependencies":{"jest":"*"}}',
    'pkg/src/index.ts': "export {total as sum} from './data'",
    'pkg/src/data.test.ts':
      "import {it} from 'vitest';import {sum as count} from '@/index'; it('case',()=>count(1))",
    'pkg/src/data.spec.ts':
      "import {total} from './data'; function shadow(total:()=>void){total()}",
    'pkg/src/data.spec.tsx':
      "import {test} from '@jest/globals'; function total(){};test('case',()=>total())",
  });
  const { targets, limited } = await inspect('total');
  expect(limited).toBe(false);
  expect(targets[0]?.manifests).toEqual([
    { file: 'pkg/package.json', runners: ['jest'] },
    { file: 'package.json', runners: ['vitest'] },
  ]);
  expect(targets[0]?.tests.map((t) => [t.reference, t.runners])).toEqual([
    ['call', ['vitest']],
    ['import', []],
    ['file', ['jest']],
  ]);
});

it('does not execute side-effect imports, and respects excluded manifests and tests', async () => {
  const inspect = await project(
    "import './start';export function total(){return 1}",
    {
      'pkg/src/start.ts': "throw Error('never run')",
      'pkg/package.json': '{"dependencies":{"jest":"*"}}',
      'pkg/src/data.test.ts': 'invalid',
    },
    ['pkg/src/data.ts', 'pkg/src/start.ts'],
  );
  expect((await inspect('total')).targets[0]).toMatchObject({
    kind: 'dependency',
    reason: 'effects',
    tests: [],
    manifests: [],
  });
});
it('does not promote side effects hidden in binding defaults or mutable captures', async () => {
  const inspect = await project(`const initial=2;
  export function fromDefault({value=Date.now()}:{value:number}){return value}
  export function captured(){return initial}
  export function fetchData(){fetch('/never');return true}
  export function nested(){function again():number{return again()}return again()}`);
  const { targets } = await inspect('fromDefault', 'captured', 'fetchData', 'nested');
  expect(targets.map((t) => t.kind)).toEqual(['dependency', 'unit', 'unknown', 'unknown']);
  const mutable = await project('let count=2;export function captured(){return count}');
  expect((await mutable('captured')).targets[0]?.kind).toBe('dependency');
});

it('accepts immutable module data and calls that only compute', async () => {
  const inspect = await project(
    `import { limits, Level } from './limits';
const labels=[{value:'A',label:'a'},{value:'B',label:'b'}] as const;
const codes=new Set(labels.map(item=>item.value));
const pattern=/^M([0-3])_(15|END)$/;
export function known(code:string):boolean{return codes.has(code)}
export function capped(n:number):number{return Math.min(Number(n),limits.max)}
export function high(level:string):boolean{return level===Level.High}
export function month(value:string):boolean{return pattern.exec(value)!==null}
export function leap(year:number):boolean{return new Date(Date.UTC(year,2,0)).getUTCDate()===29}
export function none(value:string):boolean{return value===undefined}`,
    {
      'pkg/src/limits.ts':
        "export enum Level {High='H',Low='L'}\nexport const limits={max:-1+11,...{min:0}};",
    },
  );
  const { targets } = await inspect('known', 'capped', 'high', 'month', 'leap', 'none');
  expect(targets.map((t) => [t.name, t.kind])).toEqual(
    ['known', 'capped', 'high', 'month', 'leap', 'none'].map((name) => [name, 'unit']),
  );
});

it.each([
  ['a call while loading', 'const id=crypto.randomUUID();'],
  ['an effect in an immediate callback', "const list=[1].map(()=>fetch('/x'));"],
  ['an effect in a named immediate callback', "const go=()=>fetch('/x');const list=[1].map(go);"],
  ['an arbitrary constructor', 'const value=new WebSocket("ws://x");'],
  ['browser storage', "const theme=localStorage.getItem('theme');"],
  ['an effect inside a project call', "function setup(){fetch('/x')} setup();"],
  ['an effect in a static field', "class Client{static id=fetch('/x')}"],
  ['a throw', "if(1)throw Error('stop');"],
  ['an unreadable project import', "import {x} from './missing';"],
])('rejects a module with %s', async (_, code) => {
  const inspect = await project(code + '\nexport function total(n:number):number{return n+1}');
  expect((await inspect('total')).targets[0]?.kind).not.toBe('unit');
});

it.each([
  ['the clock', 'return new Date().getUTCDate()'],
  ['the local time zone', "return new Date('2026-01-01 00:00').getUTCDate()"],
  ['randomness', 'return Math.random()*n'],
  ['an in-place sort of its input', 'return rows.sort()[0]??n'],
  ['a captured clock read', 'return started.now+n'],
  ['a captured environment value', "return mode==='test'?n:0"],
  ['a captured package value', 'return settings.max+n'],
  ['a changed module table', 'table.n=n;return n'],
  ['a changed input', 'rows.push(n);return n'],
  ['a nested change to shared data', 'const copy=[...rows];copy[0].n=n;return n'],
  ['the current date', "return Number(dayjs().format('D'))"],
  ['the machine locale', 'return Number(n.toLocaleString())'],
  ['a thrown error', "if(n)throw Error('x');return n"],
  ['a stateful expression', 'return sticky.test(String(n))?1:0'],
  ['a project method named like a data method', 'return tools.map(n)'],
  ['a shadowed global', 'return parseInt(String(n))'],
])('rejects a function that depends on %s', async (_, body) => {
  const inspect = await project(
    `import dayjs from 'dayjs';import settings from 'settings';
const started={now:Date.now()};const mode=import.meta.env.MODE;const table={n:0};
const sticky=/a/g;const tools={map:(n:number)=>{fetch('/x');return n}};
function parseInt(n:string){fetch('/x');return 1}
export function total(n:number,rows:any[]=[]):number{${body}}`,
  );
  const [target] = (await inspect('total')).targets;
  expect(target?.kind).not.toBe('unit');
  expect(target?.reason).not.toBe('types');
});

it('separates a pure function from what its module runs while loading', async () => {
  const inspect = await project(
    `import axios from 'axios';import dayjs from 'dayjs';import icon from './icon.svg';
import {routes} from './routes';
const api=axios.create({baseURL:import.meta.env.VITE_API});
api.interceptors.request.use(config=>{window.stop();return config});
export function detail(id:string):string{return routes.detail(id)}
export function shortDate(value:string):string{return dayjs(value).format('YYYY-MM-DD')}
export function load(){return api.get('/x')}`,
    { 'pkg/src/routes.ts': 'export const routes={detail:(id:string)=>`/orders/${id}`};' },
  );
  const { targets } = await inspect('detail', 'shortDate', 'load');
  expect(targets.map((t) => [t.kind, t.notes])).toEqual([
    ['unit', ['load']],
    ['unit', ['load', 'timezone']],
    ['dependency', undefined],
  ]);
});

it('allows changes to values created inside the call', async () => {
  const inspect = await project(`export function group(items:{key:string;n:number}[]):unknown{
  const seen=new Set<string>();const out:string[]=[];let sum=0;
  for(const item of items){sum+=item.n;if(!seen.has(item.key)){seen.add(item.key);out.push(item.key)}}
  const totals=items.reduce((acc,item)=>{acc[item.key]=item.n;return acc},{});
  return {keys:out.sort(),sum,totals,first:[...items].reverse()[0]}}
export function price(value:number|null|undefined){return value==null?'-':value.toLocaleString('ja-JP')}`);
  const { targets } = await inspect('group', 'price');
  expect(targets.map((t) => [t.kind, t.notes])).toEqual([
    ['unit', undefined],
    ['unit', undefined],
  ]);
});

it('reads optional, nullable, derived and unknown types without a standard library', async () => {
  const inspect = await project(
    `enum Status {Open='OPEN',Done='DONE'}
interface Base {id:string}
interface Row extends Base {status:Status;note?:string|null;tags:string[]}
type Query=Partial<Pick<Row,'id'|'status'>>&{page:number};
export function row(input:Row|null,status:Row['status'],tag:Row['tags'][number]):string|undefined{return input?.id}
export function query(params:Query,extra:Record<string,unknown>):Omit<Row,'tags'>|null{return null}
export function isText(value:unknown):value is string{return typeof value==='string'}
export function open({id}:{id:string},size=20){return {id,size}}
export function render(value:string){return ()=>value}`,
    {},
    ['**/*'],
    true,
  );
  const plan = async (name: string) => (await inspect(name)).plan;
  const status = { kind: 'enum', values: ['OPEN', 'DONE'] };
  const row = await plan('row');
  expect(row?.returns).toEqual(['string']);
  expect(row?.parameters.map((p) => p.shape)).toEqual([
    {
      kind: 'union',
      options: [
        {
          kind: 'record',
          fields: {
            id: { kind: 'string' },
            status,
            note: { kind: 'union', options: [{ kind: 'string' }, { kind: 'null' }] },
            tags: { kind: 'array', item: { kind: 'string' } },
          },
          optional: ['note'],
        },
        { kind: 'null' },
      ],
    },
    status,
    { kind: 'string' },
  ]);
  const inputs = row?.cases.map((c) => JSON.parse(c.input)[0]);
  expect(inputs).toContain(null);
  const query = await plan('query');
  expect(query?.returns).toEqual(['record', 'null']);
  expect(query?.parameters.map((p) => p.shape)).toEqual([
    {
      kind: 'record',
      fields: { id: { kind: 'string' }, status, page: { kind: 'number' } },
      optional: ['id', 'status'],
    },
    { kind: 'map', item: { kind: 'json' } },
  ]);
  expect(query?.cases.map((c) => JSON.parse(c.input)[1])).toContainEqual({});
  expect((await plan('isText'))?.returns).toEqual(['boolean']);
  expect(await plan('open')).toMatchObject({
    parameters: [{ name: 'arg1' }, { name: 'size', shape: { kind: 'number' } }],
    returns: ['record'],
  });
  expect((await inspect('render')).targets[0]).toMatchObject({ kind: 'unknown', reason: 'types' });
});

it('reports malformed metadata and honors the analysis budget', async () => {
  const inspect = await project('export function total(){return 1}', { 'pkg/package.json': '{' });
  expect((await inspect('total')).limited).toBe(true);
  const restricted = analyzerOptionsSchema.parse({
    workspaceRoot: roots[0],
    source: { include: ['**/*'] },
    limits: { maxAstNodes: 1 },
  });
  const result = await analyzeTestTargets(restricted, [
    { file: 'pkg/src/data.ts', start: { line: 1, column: 17 }, end: null },
  ]);
  expect(result.limited).toBe(true);
});
