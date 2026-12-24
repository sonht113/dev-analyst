import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  analyzeScreen,
  screenLimits,
  createStaticAnalyzer,
  mergeProjectPaths,
  readTsconfigPaths,
} from './index.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function project(files: Readonly<Record<string, string>>) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'devanalyst-paths-')));
  roots.push(root);
  for (const [file, code] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), code);
  }
  return root;
}

it('reads paths through comments, extensions and referenced configurations', async () => {
  const root = await project({
    'tsconfig.base.json': '{"compilerOptions":{"paths":{"@ui/*":["./packages/ui/*"]}}}',
    'apps/web/tsconfig.json': `{ // solution file
      "extends": "../../tsconfig.base.json", "files": [],
      "references": [{ "path": "./tsconfig.app.json" }, { "path": "../../../outside" }] }`,
    'apps/web/tsconfig.app.json':
      '{"compilerOptions":{"paths":{"@/*":["./src/*"],"@ui/*":["x/*"]}}}',
  });
  expect(readTsconfigPaths(join(root, 'apps/web'), root)).toEqual({
    '@ui/*': ['packages/ui/*'],
    '@/*': ['apps/web/src/*'],
  });
  // Targets outside the workspace are dropped instead of being read.
  expect(readTsconfigPaths(join(root, 'apps/web'), join(root, 'apps/web'))).toEqual({
    '@ui/*': ['x/*'],
    '@/*': ['src/*'],
  });
});

it('reads jsconfig with baseUrl and tolerates missing or malformed files', async () => {
  const root = await project({
    'jsconfig.json': '{"compilerOptions":{"baseUrl":"src","paths":{"@/*":["*"]}}}',
    'broken/tsconfig.json': '{"compilerOptions":',
  });
  expect(readTsconfigPaths(root, root)).toEqual({ '@/*': ['src/*'], '*': ['src/*'] });
  expect(readTsconfigPaths(join(root, 'broken'), root)).toEqual({});
  expect(readTsconfigPaths(join(root, 'absent'), root)).toEqual({});
});

it('keeps explicit settings above detected ones', () => {
  expect(
    mergeProjectPaths(
      { aliases: { '~': 'other' }, paths: { '@/*': ['mine/*'] } },
      { '@/*': ['src/*'], '~/*': ['src/*'], '#/*': ['src/*'] },
    ),
  ).toEqual({ '@/*': ['mine/*'], '#/*': ['src/*'] });
  expect(mergeProjectPaths({ baseUrl: 'app' }, { '@/*': ['app/src/*'], '~/*': ['lib/*'] })).toEqual(
    {
      '@/*': ['src/*'],
      '~/*': ['../lib/*'],
    },
  );
});

it('resolves imports through a detected baseUrl and still obeys the source policy', async () => {
  const root = await project({
    'tsconfig.json': '{"compilerOptions":{"baseUrl":"./src"}}',
    'src/App.tsx':
      'import {save} from "services/save";import {key} from "secret/key";export const App=()=><button onClick={()=>save(key)}/>;',
    'src/services/save.ts':
      'export const save=(key:string)=>fetch("/api/save",{method:"POST",body:key});',
    'src/secret/key.ts': 'export const key="synthetic";',
  });
  const result = await createStaticAnalyzer({
    workspaceRoot: root,
    source: { include: ['src/**'], exclude: ['src/secret/**'] },
    compilerOptions: { paths: mergeProjectPaths({}, readTsconfigPaths(root, root)) },
  }).analyzeDetailed({
    requestId: 'paths',
    sources: [{ file: 'src/App.tsx', start: null, end: null }],
  });
  expect(Object.keys(result.sourceHashes).sort()).toEqual(['src/App.tsx', 'src/services/save.ts']);
  expect(result.findings.some((item) => item.detail.kind === 'api')).toBe(true);
});

it('keeps the nearest sources when an aliased project exceeds the file limit', async () => {
  const names = Array.from({ length: 8 }, (_, index) => `C${index}`);
  const root = await project({
    'src/App.tsx': `${names.map((name) => `import {${name}} from '@/${name}';`).join('')}
      export function App(){return <main>${names.map((name) => `<${name}/>`).join('')}</main>}`,
    ...Object.fromEntries(
      names.map((name) => [`src/${name}.tsx`, `export function ${name}(){return <p/>}`]),
    ),
  });
  const result = await createStaticAnalyzer({
    workspaceRoot: root,
    compilerOptions: { paths: { '@/*': ['src/*'] } },
    limits: { maxFiles: 4 },
  }).analyzeDetailed({
    requestId: 'limit',
    sources: [{ file: 'src/App.tsx', start: null, end: null }],
  });
  expect(result.completion).toBe('partial');
  expect(result.diagnostics.map((item) => item.code)).toContain('FILE_LIMIT');
  expect(Object.keys(result.sourceHashes)).toHaveLength(4);
  expect(result.findings.length).toBeGreaterThan(0);
});

it('keeps the higher priority miss while skipping lower priority shadow files', async () => {
  const root = await project({
    'src/App.tsx':
      "import {save} from './save';export function App(){return <button onClick={save}/>}",
    'src/save.tsx': "export function save(){return fetch('/first')}",
    'src/save.js': "export function save(){return fetch('/shadow')}",
    'src/save/index.ts': "export function save(){return fetch('/index')}",
  });
  const run = () =>
    analyzeScreen({ workspaceRoot: root, limits: { ...screenLimits, maxFiles: 2 } }, [
      { file: 'src/App.tsx', start: null, end: null },
    ]);
  const result = await run();
  expect(result.completion).toBe('complete');
  expect(result.missing).toContain('src/save.ts');
  expect(Object.keys(result.hashes).sort()).toEqual(['src/App.tsx', 'src/save.tsx']);
  await writeFile(join(root, 'src/save.ts'), "export function save(){return fetch('/preferred')}");
  expect(Object.keys((await run()).hashes).sort()).toEqual(['src/App.tsx', 'src/save.ts']);
});
