import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WebSocket } from 'ws';
import { createLogger, createServer, type ViteDevServer } from 'vite';
import {
  bridgeBootstrapSchema,
  serverEventSchema,
  type AiStatus,
  type DevAnalystConfigInput,
} from '@devanalyst/core';
import { devanalyst } from '../../../packages/vite-plugin/src/index.js';
import { codexFixture, hasCodexSandbox } from '../helpers/codex-fixture.js';
import { claudeFixture } from '../helpers/claude-fixture.js';

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

async function start(
  config: DevAnalystConfigInput,
  scenario: Readonly<Record<string, unknown>> = {},
  executable?: string,
) {
  const cli = await claudeFixture(scenario);
  cleanup.push(() => rm(cli.root, { recursive: true, force: true }));
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-status-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'index.html'), '<html><head></head><body></body></html>');
  const lines: string[] = [];
  const logger = createLogger('silent');
  logger.info = (message) => void lines.push(message);
  logger.warn = (message) => void lines.push(message);
  const plugin = devanalyst({
    config,
    preanalysis: { claude: { executable: executable ?? cli.executable } },
  });
  const server = await createServer({
    root,
    configFile: false,
    plugins: [plugin],
    customLogger: logger,
    server: { host: '127.0.0.1', port: 0, watch: { useFsEvents: false, usePolling: false } },
  });
  cleanup.push(() => server.close());
  await server.listen();
  await plugin.api.ready;
  return { server, cli, statusLines: () => lines.filter((line) => line.includes('] AI:')) };
}

/** Statuses a browser receives, including one that connects after the check finished. */
async function statuses(server: ViteDevServer): Promise<AiStatus[]> {
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('No Vite address');
  const from = `http://127.0.0.1:${address.port}`;
  const data = bridgeBootstrapSchema.parse(
    await (await fetch(`${from}/__devanalyst/bootstrap`)).json(),
  );
  const socket = new WebSocket(data.endpoint, ['devanalyst.v1', `devanalyst.auth.${data.token}`], {
    origin: from,
  });
  cleanup.push(async () => socket.terminate());
  const received: AiStatus[] = [];
  socket.on('message', (buffer) => {
    const event = serverEventSchema.parse(JSON.parse(buffer.toString()));
    if (event.type === 'ai.status') received.push(event.payload);
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  return received;
}

const enabled = { ai: { enabled: true, permittedPaths: ['src/**'] } };

describe('AI status line', () => {
  it('reports a signed-in CLI to the terminal and the browser without any inference', async () => {
    const app = await start(enabled);
    await expect
      .poll(app.statusLines, { timeout: 8000 })
      .toEqual(['[DevAnalyst] AI: Claude login detected · inference unverified']);
    const received = await statuses(app.server);
    await expect
      .poll(() => received)
      .toEqual([{ state: 'ready', error: null, verification: 'login-detected' }]);
    expect((await app.cli.calls()).filter((call) => call.input)).toEqual([]);
  });

  it('says AI is off without starting the CLI', async () => {
    const app = await start({});
    await expect.poll(app.statusLines).toEqual([expect.stringContaining('AI: off') as unknown]);
    const received = await statuses(app.server);
    await expect.poll(() => received).toEqual([{ state: 'off', error: null }]);
    expect(await app.cli.calls()).toEqual([]);
  });

  it.each([
    ['a signed-out CLI', { auth: false }, undefined, 'AI_AUTH_UNAVAILABLE', 'not signed in'],
    ['a missing CLI', {}, 'devanalyst-absent-claude', 'CLI_NOT_INSTALLED', 'not installed'],
  ])('explains %s', async (_name, scenario, executable, error, text) => {
    const app = await start(enabled, scenario, executable);
    await expect
      .poll(app.statusLines, { timeout: 8000 })
      .toEqual([expect.stringContaining(text) as unknown]);
    const received = await statuses(app.server);
    await expect.poll(() => received).toEqual([{ state: 'unavailable', error }]);
  });

  it('uses the inspector language and stays quiet when logging is silent', async () => {
    const vietnamese = await start({ ...enabled, inspector: { language: 'vi' } });
    await expect
      .poll(vietnamese.statusLines, { timeout: 8000 })
      .toEqual(['[DevAnalyst] AI: đã nhận đăng nhập Claude · chưa xác minh phản hồi']);
    const silent = await start({ ...enabled, logLevel: 'silent' });
    const received = await statuses(silent.server);
    await expect.poll(() => received.at(-1), { timeout: 8000 }).toMatchObject({ state: 'ready' });
    expect(silent.statusLines()).toEqual([]);
  });
});

it.runIf(hasCodexSandbox)(
  'advertises only allowed providers and recovers when Claude is signed out',
  async () => {
    const temp = await mkdtemp(join(tmpdir(), 'devanalyst-provider-'));
    cleanup.push(() => rm(temp, { recursive: true, force: true }));
    if (process.platform === 'win32') {
      vi.stubEnv('USERPROFILE', temp);
      vi.stubEnv('CODEX_HOME', undefined);
      cleanup.push(async () => {
        vi.unstubAllEnvs();
      });
    }
    const app = await start(
      {
        ai: {
          ...enabled.ai,
          mode: 'auto-fallback',
          providers: {
            claude: { enabled: true },
            codex: { enabled: true, executable: await codexFixture(temp) },
          },
        },
      },
      { auth: false },
    );
    const received = await statuses(app.server);
    await expect
      .poll(() => received.at(-1), { timeout: 8000 })
      .toMatchObject({
        state: 'ready',
        verification: 'login-detected',
        routing: {
          active: 'codex',
          selection: 'auto',
          reason: 'AI_AUTH_UNAVAILABLE',
          switchable: true,
        },
      });
    expect(JSON.stringify(received)).not.toContain(temp);
    expect(app.statusLines()).toContainEqual(
      expect.stringContaining('Codex login detected · inference unverified'),
    );
    expect((await app.cli.calls()).filter((entry) => entry.input)).toEqual([]);
  },
);
