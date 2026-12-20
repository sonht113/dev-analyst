import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { stopChild } from '../helpers/child.js';
import { dirname, resolve, join } from 'node:path';
import process from 'node:process';
import { afterEach, describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { openPersistentCache, cacheFingerprint, type CacheIdentityInput } from '@devanalyst/cache';
import { defineConfig } from '@devanalyst/core';
import { claudeFixture } from '../helpers/claude-fixture.js';
import { codexFixture } from '../helpers/codex-fixture.js';
import { bridgeBootstrapSchema } from '@devanalyst/core';

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test address');
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}

async function fixture(configured = true): Promise<{ root: string; port: number }> {
  const root = await mkdtemp(resolve('apps/playground-react/.devanalyst-e2e-cli-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  const port = await freePort();
  await writeFile(
    join(root, 'index.html'),
    '<!doctype html><html><head></head><body>CLI host application</body></html>',
  );
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      scripts: { dev: `vite --host 127.0.0.1 --port ${port} --strictPort` },
    }),
  );
  await writeFile(
    join(root, 'vite.config.mjs'),
    configured
      ? 'import {devanalyst} from "@devanalyst/vite-plugin"; export default {plugins:[devanalyst()]};'
      : 'export default {};',
  );
  return { root, port };
}

function launch(
  command: string,
  args: string[],
  root: string,
  production = false,
  profile?: string,
): {
  process: ChildProcess;
  done: Promise<number | null>;
  stderr: () => string;
  stdout: () => string;
} {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: production ? 'production' : 'development',
    NO_COLOR: '1',
    ...(profile ? { USERPROFILE: profile, CODEX_HOME: join(profile, '.codex') } : {}),
  };
  delete environment['FORCE_COLOR'];
  const windows = process.platform === 'win32';
  const ipc = windows && command === process.execPath && args[1] === 'dev';
  if (windows && command === 'npm') {
    command = process.execPath;
    args = [join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), ...args];
  }
  const child = spawn(command, args, {
    cwd: root,
    detached: !windows,
    windowsHide: true,
    shell: false,
    stdio: ipc ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'],
    env: environment,
  });
  let stderr = '';
  let stdout = '';
  child.stderr?.on('data', (value: Buffer) => {
    stderr = (stderr + value.toString()).slice(-8192);
  });
  child.stdout?.on('data', (value: Buffer) => {
    stdout = (stdout + value.toString()).slice(-8192);
  });
  const done = new Promise<number | null>((resolve, reject) => {
    child.once('exit', resolve);
    child.once('error', reject);
  });
  cleanup.push(async () => {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      stopChild(child);
      const deadline = setTimeout(() => {
        try {
          stopChild(child, true);
        } catch {
          /* Process group already exited. */
        }
      }, 5000);
      await done;
      clearTimeout(deadline);
    }
  });
  return { process: child, done, stderr: () => stderr, stdout: () => stdout };
}

async function ready(port: number): Promise<void> {
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(`http://127.0.0.1:${port}/__devanalyst/bootstrap`)).status;
        } catch {
          return 0;
        }
      },
      { timeout: 10000 },
    )
    .toBe(200);
}

describe('actual CLI and consumer npm dev startup', () => {
  it('npm run dev starts the configured plugin and local bridge automatically', async () => {
    const { root, port } = await fixture();
    launch('npm', ['run', 'dev'], root);
    await ready(port);
    const data = bridgeBootstrapSchema.parse(
      await (await fetch(`http://127.0.0.1:${port}/__devanalyst/bootstrap`)).json(),
    );
    expect(data.endpoint).toMatch(/^ws:\/\/127\.0\.0\.1:/);
    expect(await (await fetch(`http://127.0.0.1:${port}`)).text()).toContain(
      '/__devanalyst/client.js',
    );
  });

  it('dev starts Vite and releases its app and bridge ports on graceful shutdown', async () => {
    const { root, port } = await fixture();
    const child = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'dev', root, '--port', String(port), '--strict-port'],
      root,
    );
    await ready(port);
    const data = bridgeBootstrapSchema.parse(
      await (await fetch(`http://127.0.0.1:${port}/__devanalyst/bootstrap`)).json(),
    );
    const bridgePort = Number(new URL(data.endpoint).port);
    if (!child.process.pid) throw new Error('No CLI pid');
    stopChild(child.process);
    expect(await child.done).toBe(0);
    for (const released of [port, bridgePort]) {
      const check = createServer();
      await new Promise<void>((resolve, reject) => {
        check.once('error', reject);
        check.listen(released, '127.0.0.1', resolve);
      });
      await new Promise<void>((resolve) => check.close(() => resolve()));
    }
  });

  it('doctor reports real configured Vite state without starting services', async () => {
    const { root } = await fixture();
    const child = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'doctor', root],
      root,
    );
    expect(await child.done).toBe(0);
    expect(JSON.parse(child.stdout())).toMatchObject({
      pluginConfigured: true,
      bridgeStarted: false,
      aiStarted: false,
    });
  });

  it('setup preserves existing files and generates executable typed configuration', async () => {
    const { root } = await fixture();
    const run = () =>
      launch(process.execPath, [resolve('packages/cli/dist/bin.js'), 'setup', root], root);
    const created = run();
    expect(await created.done).toBe(0);
    const original = await readFile(join(root, 'devanalyst.config.ts'), 'utf8');
    expect(original).toBe(
      "import { defineConfig } from '@devanalyst/vite-plugin';\n\nexport default defineConfig({});\n",
    );
    const again = run();
    expect(await again.done).toBe(2);
    expect(await readFile(join(root, 'devanalyst.config.ts'), 'utf8')).toBe(original);
    const doctor = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'doctor', root],
      root,
    );
    expect(await doctor.done).toBe(0);
    expect(JSON.parse(doctor.stdout())).toMatchObject({
      configurationValid: true,
      claude: { compatible: expect.any(Boolean) },
    });
  });

  it('setup removes the file it created when the plugin cannot be resolved', async () => {
    // Outside the workspace nothing provides @devanalyst/vite-plugin, as with a project that installed only the CLI under pnpm.
    const root = await mkdtemp(join(tmpdir(), 'devanalyst-setup-'));
    cleanup.push(() => rm(root, { recursive: true, force: true }));
    await writeFile(join(root, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
    const setup = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'setup', root],
      root,
    );
    expect(await setup.done).toBe(2);
    await expect(readFile(join(root, 'devanalyst.config.ts'), 'utf8')).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('reports invalid configuration safely without starting bridge services', async () => {
    const { root } = await fixture();
    await writeFile(
      join(root, 'devanalyst.config.ts'),
      "export default { ai:{enabled:'PRIVATE_CONFIG_VALUE'} }",
    );
    const doctor = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'doctor', root],
      root,
    );
    expect(await doctor.done).toBe(2);
    expect(JSON.parse(doctor.stderr())).toMatchObject({
      code: 'INVALID_CONFIG',
      message: expect.stringContaining('ai.enabled'),
    });
    expect(doctor.stderr()).not.toContain('PRIVATE_CONFIG_VALUE');
    const dev = launch(process.execPath, [resolve('packages/cli/dist/bin.js'), 'dev', root], root);
    expect(await dev.done).toBe(2);
    await writeFile(
      join(root, 'devanalyst.config.ts'),
      "export default {workspaceRoot:'missing-private-workspace'}",
    );
    const workspace = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'doctor', root],
      root,
    );
    expect(await workspace.done).toBe(1);
    expect(JSON.parse(workspace.stderr())).toMatchObject({
      code: 'WORKSPACE_ACCESS_DENIED',
      message: expect.stringContaining('workspaceRoot'),
    });
    expect(workspace.stderr()).not.toContain('missing-private-workspace');
  });

  it('doctor uses effective inline AI consent and configured Claude executable', async () => {
    const { root } = await fixture();
    const cli = await claudeFixture();
    cleanup.push(() => rm(cli.root, { recursive: true, force: true }));
    await writeFile(
      join(root, 'vite.config.mjs'),
      `import {devanalyst} from '@devanalyst/vite-plugin'; export default {plugins:[devanalyst({config:{ai:{enabled:true,permittedPaths:['src/**']}},preanalysis:{claude:{executable:${JSON.stringify(cli.executable)}}}})]};`,
    );
    const doctor = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'doctor', root],
      root,
    );
    expect(await doctor.done).toBe(0);
    expect(JSON.parse(doctor.stdout())).toMatchObject({
      aiEnabled: true,
      claude: { compatible: true, authenticated: true },
      bridgeStarted: false,
      aiStarted: false,
    });
    expect((await cli.calls()).some((call) => call.input)).toBe(false);
  });

  it.runIf(process.platform === 'win32')(
    'doctor probes only the enabled Codex on explicit consent',
    async () => {
      const { root } = await fixture();
      const profile = await mkdtemp(join(tmpdir(), 'devanalyst-private-check-'));
      cleanup.push(() => rm(profile, { recursive: true, force: true }));
      const executable = await codexFixture(root, '0.177.3', profile);
      const cli = resolve('packages/cli/dist/bin.js');
      const configure = (enabled: boolean) => {
        const config = {
          ai: {
            enabled,
            provider: 'codex',
            permittedPaths: ['src/**'],
            providers: { codex: { enabled: true, executable } },
          },
        };
        return writeFile(
          join(root, 'vite.config.mjs'),
          `import {devanalyst} from '@devanalyst/vite-plugin';export default {plugins:[devanalyst({config:${JSON.stringify(config)}})]};`,
        );
      };
      const doctor = (probe: boolean) =>
        launch(
          process.execPath,
          [cli, 'doctor', root, ...(probe ? ['--probe-codex'] : [])],
          root,
          false,
          profile,
        );
      await configure(false);
      const refused = doctor(true);
      expect(await refused.done).toBe(1);
      expect(JSON.parse(refused.stderr())).toMatchObject({ code: 'AI_DISABLED' });
      await configure(true);
      for (const probe of [false, true]) {
        const result = doctor(probe);
        expect(await result.done).toBe(0);
        expect(JSON.parse(result.stdout())).toMatchObject({
          aiStarted: probe,
          bridgeStarted: false,
          routing: {
            available: 'codex',
            providers: {
              codex: {
                version: '0.177.3',
                authenticated: true,
                nonInteractive: probe ? 'ready' : 'unverified',
                diagnostics: {
                  stage: 'complete',
                  loginSource: 'CODEX_HOME',
                  probeAttempted: probe,
                  elapsedMs: { login: expect.any(Number) },
                },
              },
            },
          },
        });
        expect(result.stdout()).not.toMatch(
          /devanalyst-private-check-|codex-fixture|Codex translation|こんにちは|fixture":true/,
        );
      }
      await codexFixture(root, '0.1.0', profile);
      const rejected = doctor(true);
      expect(await rejected.done).toBe(1);
      expect(JSON.parse(rejected.stdout())).toMatchObject({
        aiStarted: false,
        routing: {
          available: null,
          providers: { codex: { version: '0.1.0', diagnostics: { stage: 'compatibility' } } },
        },
      });
    },
    20000,
  );

  it('status inspects a running bridge and reports stopped or unsafe destinations', async () => {
    const { root, port } = await fixture();
    const dev = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'dev', root, '--port', String(port), '--strict-port'],
      root,
    );
    await ready(port);
    const run = (url: string) =>
      launch(
        process.execPath,
        [resolve('packages/cli/dist/bin.js'), 'status', root, '--url', url],
        root,
      );
    const status = run(`http://127.0.0.1:${port}/`);
    expect(await status.done).toBe(0);
    expect(JSON.parse(status.stdout())).toMatchObject({
      state: 'ready',
      clients: 0,
      // Counts only: how many files and JSX sites are mapped, and why others were skipped.
      mapping: {
        files: expect.any(Number),
        sites: expect.any(Number),
        skipped: expect.any(Object),
      },
    });
    expect(status.stdout()).not.toMatch(/token|endpoint/);
    const denied = run('https://example.com/PRIVATE_URL');
    expect(await denied.done).toBe(2);
    expect(denied.stderr()).not.toContain('PRIVATE_URL');
    if (!dev.process.pid) throw new Error('No pid');
    stopChild(dev.process);
    await dev.done;
    const stopped = run(`http://127.0.0.1:${port}/`);
    expect(await stopped.done).toBe(1);
    expect(JSON.parse(stopped.stderr())).toMatchObject({ code: 'BRIDGE_DISCONNECTED' });
  });

  it('analyzes allowed React sources without execution and operates on the actual SQLite cache', async () => {
    const { root } = await fixture();
    await mkdir(join(root, 'src'));
    await writeFile(
      join(root, 'src/App.tsx'),
      'export default function App(){return <button onClick={()=>fetch("/api/orders")}>Save</button>}',
    );
    const analyze = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'analyze', 'src/App.tsx', root],
      root,
    );
    expect(await analyze.done).toBe(0);
    expect(analyze.stdout()).toContain('/api/orders');
    const denied = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'analyze', '../PRIVATE_PATH', root],
      root,
    );
    expect(await denied.done).toBe(1);
    expect(denied.stderr()).not.toContain('PRIVATE_PATH');
    const config = defineConfig({});
    const store = await openPersistentCache({
      workspaceRoot: root,
      source: config.source,
      directory: config.cache.directory,
    });
    const revision = createHash('sha256')
      .update(await readFile(join(root, 'src/App.tsx')))
      .digest('hex');
    const identity: CacheIdentityInput = {
      scope: 'component',
      kind: 'translation',
      subject: cacheFingerprint('src/App.tsx'),
      revision,
      policy: cacheFingerprint('cli-test'),
      provider: 'claude-code',
      model: 'sonnet',
      schemaVersion: 'translation-1',
      language: 'vi',
    };
    const lookup = await store.get(identity);
    expect(
      (
        await store.put({
          identity,
          generation: lookup.generation,
          hashes: { 'src/App.tsx': revision },
          payload: {
            type: 'translation',
            findings: [
              {
                id: randomUUID(),
                type: 'translation',
                explanation: 'Lưu',
                confidence: 'UNKNOWN',
                evidence: null,
                analyzedAt: new Date().toISOString(),
                cacheStatus: 'miss',
              },
            ],
          },
        })
      ).stored,
    ).toBe(true);
    expect((await store.inspect()).entries).toBe(1);
    await store.close();
    const clear = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'cache', 'clear', root],
      root,
    );
    expect(await clear.done).toBe(0);
    expect(JSON.parse(clear.stdout())).toMatchObject({
      enabled: true,
      cleared: 1,
      inspection: { persistent: true, entries: 0 },
    });
    const inspect = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'cache', 'inspect', root],
      root,
    );
    expect(await inspect.done).toBe(0);
    expect(JSON.parse(inspect.stdout()).inspection.entries).toBe(0);
  });

  it('reports missing plugin configuration and refuses production dev execution', async () => {
    const { root } = await fixture(false);
    const missing = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'dev', root],
      root,
    );
    expect(await missing.done).toBe(2);
    expect(JSON.parse(missing.stderr()).code).toBe('INVALID_CONFIG');
    const production = launch(
      process.execPath,
      [resolve('packages/cli/dist/bin.js'), 'dev', root],
      root,
      true,
    );
    expect(await production.done).toBe(1);
    expect(JSON.parse(production.stderr()).code).toBe('DEVELOPMENT_ONLY');
  });
});
