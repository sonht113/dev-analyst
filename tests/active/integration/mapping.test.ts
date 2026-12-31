import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import {
  createLogger,
  createServer,
  normalizePath,
  version as viteVersion,
  type ViteDevServer,
} from 'vite';
import react from '@vitejs/plugin-react';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { devanalyst, type ViteIntegrationOptions } from '@devanalyst/vite-plugin';
import { createSourceMapping } from '../../../packages/vite-plugin/src/mapping.js';
import { createWorkspaceAccess } from '../../../packages/vite-plugin/src/workspace.js';
import { defineConfig } from '@devanalyst/core';
const disposals: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const dispose of disposals.splice(0).reverse()) await dispose();
});
async function directory() {
  const path = await mkdtemp(resolve('apps/playground-react/.devanalyst-e2e-mapping-'));
  disposals.push(() => rm(path, { recursive: true, force: true }));
  await mkdir(join(path, 'src'));
  return path;
}
/** Vite 7 treats port 0 as unset and uses 5173, so ask the OS for a free port first. */
async function freePort(): Promise<number> {
  const probe = createHttpServer();
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done));
  const address = probe.address();
  await new Promise<void>((done) => probe.close(() => done()));
  if (!address || typeof address === 'string') throw new Error('No free port');
  return address.port;
}

async function start(options: ViteIntegrationOptions = {}, base = '/') {
  const root = await directory();
  await writeFile(
    join(root, 'src/App.tsx'),
    'export function App(){ return <button onClick={()=>explode()}>保存</button>; }',
  );
  await writeFile(join(root, 'index.html'), '<div id="root"></div>');
  const plugin = devanalyst(options);
  const errors: string[] = [];
  const logger = createLogger('silent');
  logger.error = (message) => {
    errors.push(message);
  };
  const server = await createServer({
    root,
    configFile: false,
    plugins: [react(), plugin],
    optimizeDeps: { noDiscovery: true, include: [] },
    base,
    logLevel: 'silent',
    customLogger: logger,
    server: { host: '127.0.0.1', port: await freePort() },
    cacheDir: join(root, 'node_modules/.vite'),
  });
  disposals.push(() => server.close());
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('No server');
  return { root, server, plugin, errors, url: `http://127.0.0.1:${address.port}` };
}
async function transformed(server: ViteDevServer, path = '/src/App.tsx') {
  const result = await server.transformRequest(path);
  if (!result) throw new Error('No transformed module');
  return result;
}
describe('real Vite JSX provenance transforms', () => {
  it.each(['/', '/app/'])(
    'pre-transforms browser mapping runtimes without filesystem errors at base %s',
    async (base) => {
      const { server, url, errors } = await start({}, base);
      const response = await fetch(url + base + 'src/App.tsx');
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(`${base}__devanalyst/mapping-runtime.js`);
      const client = server.environments['client'];
      if (!client) throw new Error('Missing Vite client environment');
      for (const name of ['mapping-runtime.js']) {
        await client.warmupRequest(`${base}__devanalyst/${name}`);
        const warmed = await client.transformRequest(`${base}__devanalyst/${name}`);
        expect(warmed?.code).toContain('registerSourceModule');
        const runtime = await fetch(url + base + '__devanalyst/' + name);
        expect(runtime.status).toBe(200);
        expect(runtime.headers.get('content-type')).toContain('javascript');
        expect(await runtime.text()).toContain('registerSourceModule');
      }
      await client.waitForRequestsIdle();
      expect(errors).toEqual([]);
    },
  );
  it('instruments original React TSX before Vite and composes source maps through the actual React transform', async () => {
    const { server, root, plugin } = await start();
    const result = await transformed(server);
    expect(result.code).toContain('registerSourceModule');
    expect(result.code).toContain('mapping-runtime.js');
    const marker = result.code.indexOf('explode()');
    const lines = result.code.slice(0, marker).split('\n');
    if (!result.map) throw new Error('Missing composed map');
    const mapped = originalPositionFor(new TraceMap(JSON.stringify(result.map)), {
      line: lines.length,
      column: lines.at(-1)?.length ?? 0,
    });
    expect(mapped.source).toContain('src/App.tsx');
    expect(mapped.line).toBe(1);
    expect(mapped.column).toBe(51);
    expect(plugin.api.getMappingDiagnostics()).toEqual([
      expect.objectContaining({ file: 'src/App.tsx', status: 'instrumented', sites: 1 }),
    ]);
    expect(result.code).not.toContain(root + '\\');
  });
  it('serves the exact mapping runtime on base paths with origin, query and path protections', async () => {
    const { server, url } = await start({}, '/app/');
    const result = await transformed(server, '/src/App.tsx');
    expect(result.code).toContain('/app/__devanalyst/mapping-runtime.js');
    const response = await fetch(url + '/app/__devanalyst/mapping-runtime.js');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(
      (
        await fetch(url + '/app/__devanalyst/mapping-runtime.js', {
          headers: { Origin: 'http://foreign.example' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await fetch(url + '/app/__devanalyst/mapping-runtime.js?file=src/App.tsx')).status,
    ).toBe(403);
    expect((await fetch(url + '/app/__devanalyst/source.tsx')).status).toBe(404);
  });
  it('keeps serving the runtime after every instrumented module briefly disappears', async () => {
    const { server, root, url } = await start();
    const file = join(root, 'src/App.tsx');
    const client = server.environments['client'];
    if (!client) throw new Error('Missing Vite client environment');
    const original = (await transformed(server)).code;
    expect(original).toContain('"/__devanalyst/mapping-runtime.js"');
    const save = async (code: string) => {
      await writeFile(file, code);
      for (const module of client.moduleGraph.getModulesByFile(normalizePath(file)) ?? [])
        client.moduleGraph.invalidateModule(module);
      return (await transformed(server)).code;
    };
    // An editor can truncate a file before writing it. Vite then prunes the unused runtime module
    // and, from version 8, adds its own timestamp to every later import of it.
    await save('export const App = null;');
    const restored = await save('export function App(){ return <button>保存</button>; }');
    const runtime = /"(\/__devanalyst\/mapping-runtime\.js[^"]*)"/.exec(restored)?.[1] ?? '';
    // Vite 8 adds the timestamp; Vite 7 re-imports the module under its plain URL.
    expect(runtime).toMatch(
      Number(viteVersion.split('.')[0]) >= 8 ? /\?t=\d+$/ : /\.js(\?t=\d+)?$/,
    );
    const response = await fetch(url + runtime);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('registerSourceModule');
    for (const denied of [
      'mapping-runtime.js?t=',
      'mapping-runtime.js?t=1x',
      'mapping-runtime.js?t=1&file=src/App.tsx',
      'mapping-runtime.js?file=src/App.tsx&t=1',
      'client.js?t=1',
      'bootstrap?t=1',
      'diagnostics?t=1',
    ])
      expect((await fetch(`${url}/__devanalyst/${denied}`)).status, denied).toBe(403);
  });
  it.each([{ enabled: false }, { config: { inspector: { enabled: false } } }])(
    'leaves disabled configurations untouched: %j',
    async (options) => {
      const { server, plugin } = await start(options);
      expect((await transformed(server)).code).not.toContain('registerSourceModule');
      expect(plugin.api.getMappingDiagnostics()).toEqual([]);
    },
  );
  it.each(['react-vite', 'next-react'] as const)(
    'holds an immediate %s navigation until native invalidation or client recompilation',
    async (framework) => {
      const root = await directory();
      const file = 'src/App.tsx';
      const id = join(root, file);
      const first = 'export function App(){return <button title="old"/>}';
      const second = first.replace('old', 'next');
      const hash = (code: string) => createHash('sha256').update(code).digest('hex');
      const mapping = createSourceMapping(
        createWorkspaceAccess(root, defineConfig({}).source),
        '/__devanalyst/mapping-runtime.js',
        undefined,
        framework,
      );
      try {
        await writeFile(id, first);
        expect(await mapping.transform(first, id)).not.toBeNull();
        // A late notification for an already compiled revision must retain its guard.
        mapping.invalidate(file, hash(first));
        await writeFile(id, second);
        const pending = mapping.beforeDocument();
        expect(pending).toBeDefined();
        let resumed = false;
        void pending?.then(() => {
          resumed = true;
        });
        await new Promise((resolve) => setTimeout(resolve, 15));
        expect(resumed).toBe(false);
        mapping.invalidate(file, hash(second));
        expect(mapping.revision(file)).toBeNull();
        if (framework === 'next-react') {
          await new Promise((resolve) => setTimeout(resolve, 10));
          expect(resumed).toBe(false);
          expect(await mapping.transform(second, id)).not.toBeNull();
        }
        await pending;
        expect(resumed).toBe(true);
        if (framework === 'react-vite') expect(await mapping.transform(second, id)).not.toBeNull();
        expect(mapping.revision(file)).toBe(hash(second));
      } finally {
        mapping.stop();
      }
    },
  );
  it('keeps mapping new modules of an application with more than 512 files', async () => {
    const root = await directory();
    const mapping = createSourceMapping(
      createWorkspaceAccess(root, defineConfig({}).source),
      '/__devanalyst/mapping-runtime.js',
    );
    const code = 'export const App=()=> <button/>';
    const files = Array.from({ length: 600 }, (_, index) => `src/Part${index}.tsx`);
    try {
      for (const file of files) await writeFile(join(root, file), code);
      for (const file of files)
        expect(await mapping.transform(code, join(root, file)), file).not.toBeNull();
      const revision = createHash('sha256').update(code).digest('hex');
      // The first module is still on screen, so it must not make room for the last one.
      for (const file of ['src/Part0.tsx', 'src/Part599.tsx']) {
        expect(mapping.revision(file)).toBe(revision);
        expect(mapping.publicModule(file, revision)).toBe(true);
      }
    } finally {
      mapping.stop();
    }
  });
  it('does not instrument SSR modules', async () => {
    const { server, plugin } = await start();
    const result = await server.environments['ssr']?.transformRequest('/src/App.tsx');
    expect(result?.code).not.toContain('registerSourceModule');
    expect(plugin.api.getMappingDiagnostics()).toEqual([]);
  });
  it('diagnoses upstream rewrites and respects real source access exclusions/symlink containment', async () => {
    const root = await directory();
    const outside = await mkdtemp(join(tmpdir(), 'devanalyst-outside-'));
    disposals.push(() => rm(outside, { recursive: true, force: true }));
    const source = 'export const App=()=> <button/>';
    await writeFile(join(root, 'src/App.tsx'), source);
    await writeFile(join(outside, 'Outside.tsx'), source);
    await symlink(outside, join(root, 'src/escape'), 'junction');
    await writeFile(join(root, 'src/.env.tsx'), source);
    const config = defineConfig({});
    const mapping = createSourceMapping(
      createWorkspaceAccess(root, config.source),
      '/__devanalyst/mapping-runtime.js',
    );
    expect(await mapping.transform(source + ' ', join(root, 'src/App.tsx'))).toBeNull();
    expect(mapping.diagnostics()[0]?.reason).toBe('TRANSFORMED_INPUT');
    expect(await mapping.transform(source, join(root, 'src/escape/Outside.tsx'))).toBeNull();
    expect(await mapping.transform(source, join(root, 'src/.env.tsx'))).toBeNull();
    expect(await mapping.transform(source, join(root, 'src/App.tsx') + '?raw')).toBeNull();
    expect(await mapping.transform(source, join(root, 'src/App.tsx'))).not.toBeNull();
    const snapshot = mapping.diagnostics();
    Reflect.set(snapshot[0] ?? {}, 'file', 'wrong');
    expect(mapping.diagnostics()[0]?.file).toBe('src/App.tsx');
    mapping.stop();
    expect(await mapping.transform(source, join(root, 'src/App.tsx'))).toBeNull();
  });
});
