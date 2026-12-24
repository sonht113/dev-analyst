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
export function unknownData(n:unknown){return n}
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
it('does not promote side effects hidden in binding defaults or captured dependencies', async () => {
  const inspect = await project(`const initial=2;
  export function fromDefault({value=Date.now()}:{value:number}){return value}
  export function captured(){return initial}
  export function fetchData(){fetch('/never');return true}
  export function nested(){function again():number{return again()}return again()}`);
  const { targets } = await inspect('fromDefault', 'captured', 'fetchData', 'nested');
  expect(targets.map((t) => t.kind)).toEqual(['dependency', 'dependency', 'unknown', 'unknown']);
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
