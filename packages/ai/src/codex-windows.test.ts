import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineConfig } from '@devanalyst/core';
import { codexFixture } from '../../../tests/active/helpers/codex-fixture.js';
import { createAIRouter, createCodexProvider } from './index.js';
import { windowsCapabilities } from './codex-windows.js';
import { aiError } from './options.js';
import * as processes from './process.js';

const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
});

async function setup() {
  const base = await mkdtemp(join(tmpdir(), 'devanalyst-đăng nhập-日本-'));
  roots.push(base);
  const root = join(base, 'project'),
    profile = join(base, 'profile'),
    temp = join(base, 'private temp');
  await mkdir(root);
  await mkdir(temp);
  const executable = await codexFixture(root, '0.177.4', profile);
  const login = join(profile, '.codex', 'auth.json');
  vi.stubEnv('TEMP', temp);
  vi.stubEnv('USERPROFILE', profile);
  vi.stubEnv('CODEX_HOME', undefined);
  const config = defineConfig({
    ai: {
      enabled: true,
      provider: 'codex',
      providers: { codex: { enabled: true, executable } },
      permittedPaths: ['src/**'],
      translateRuntimeText: true,
    },
  });
  const provider = () => createCodexProvider({ workspaceRoot: root, executable, ai: config.ai });
  return { base, root, profile, temp, executable, login, provider, config };
}

const greeting = {
  requestId: 'hello',
  runtime: true,
  texts: [{ id: 'save', text: '保存' }],
  sourceHashes: {},
};

describe.runIf(process.platform === 'win32')('Windows native Codex execution', () => {
  it('shares compilation and discovery across concurrent jobs, rechecks each login and rejects an updated version', async () => {
    const { provider, executable, profile, root, login, temp } = await setup();
    const before = await processes.fileIdentity(executable);
    const calls = vi.spyOn(processes, 'runProcess');
    const results = await Promise.all([
      provider().checkReadiness(),
      provider().checkReadiness(),
      provider().checkReadiness(),
    ]);
    expect(
      results.every((value) => value.authenticated && value.nonInteractive === 'unverified'),
    ).toBe(true);
    const count = (flag: string) => calls.mock.calls.filter((call) => call[1][0] === flag).length;
    expect(results.filter((value) => value.diagnostics?.cache.launcher === 'miss')).toHaveLength(1);
    expect(
      results.filter((value) => value.diagnostics?.cache.capabilities === 'miss'),
    ).toHaveLength(1);
    expect(count('/noconfig')).toBe(1);
    expect(count('--version')).toBe(1);
    expect(count('exec')).toBe(1);
    expect(count('login')).toBe(3);
    expect(await processes.fileIdentity(executable)).toBe(before);
    expect(await readdir(temp)).toEqual([]);
    await writeFile(login, '{}');
    expect((await provider().checkReadiness()).error?.code).toBe('AI_AUTH_UNAVAILABLE');
    expect(count('login')).toBe(4);
    expect(count('--version')).toBe(1);
    await codexFixture(root, '0.1.0', profile);
    expect(await provider().checkReadiness()).toMatchObject({
      version: '0.1.0',
      compatible: false,
      authenticated: null,
      error: { code: 'AI_CLI_INCOMPATIBLE' },
      diagnostics: {
        stage: 'compatibility',
        testedVersions: ['0.177.4', '0.177.3'],
        probeAttempted: false,
        cache: { launcher: 'reused', capabilities: 'miss' },
      },
    });
    expect((await provider().checkReadiness()).error?.code).toBe('AI_CLI_INCOMPATIBLE');
    expect(count('--version')).toBe(3);
    expect(count('login')).toBe(4);
    expect(count('/noconfig')).toBe(1);
  });

  it('reports missing options without forwarding CLI output or attempting login', async () => {
    const { provider, root } = await setup();
    const run = processes.runProcess;
    const spy = vi.spyOn(processes, 'runProcess').mockImplementation(async (...args) => {
      const response = await run(...args);
      if (args[1][0] !== 'exec') return response;
      return {
        ...response,
        stdout: response.stdout.replace('--json', '--json-extra') + '\nPRIVATE_STRING',
      };
    });
    const result = await provider().checkReadiness({ probe: true });
    expect(result).toMatchObject({
      version: '0.177.4',
      compatible: false,
      authenticated: null,
      diagnostics: { stage: 'compatibility', probeAttempted: false, missingFlags: ['--json'] },
    });
    expect(JSON.stringify(result)).not.toContain('PRIVATE_STRING');
    expect(JSON.stringify(result)).not.toContain(root.split('\\').at(-2));
    expect(spy.mock.calls.map((args) => args[1][0])).not.toContain('login');
  });

  it('reports a failed probe even with a healthy login and never retries inference', async () => {
    const { root, config } = await setup();
    const router = createAIRouter({ workspaceRoot: root, config });
    const run = processes.runProcess;
    const calls = vi.spyOn(processes, 'runProcess').mockImplementation(async (...args) => {
      if (args[1][0] === '--no-daemon')
        return { code: 1, stdout: '', stderr: 'usage limit PRIVATE_STRING' };
      return run(...args);
    });
    const result = await router.diagnostics('codex');
    expect(result).toMatchObject({
      available: null,
      providers: {
        codex: {
          authenticated: true,
          compatible: true,
          nonInteractive: 'unavailable',
          error: { code: 'AI_QUOTA_EXHAUSTED' },
          diagnostics: { stage: 'inference', probeAttempted: true },
        },
      },
    });
    expect(JSON.stringify(result)).not.toContain('PRIVATE_STRING');
    expect(calls.mock.calls.filter((args) => args[1][0] === '--no-daemon')).toHaveLength(1);
    expect(router.snapshot().verification).toBeUndefined();
    router.stop();
  });

  it('rejects mismatched native file identity even after the Node check', async () => {
    const { provider } = await setup();
    const run = processes.runProcess;
    vi.spyOn(processes, 'runProcess').mockImplementation((...args) => {
      const sandbox = args[7];
      if (args[1][0] === 'login' && sandbox) sandbox.env['DEVANALYST_IDENTITY'] = 'changed';
      return run(...args);
    });
    expect((await provider().checkReadiness()).error?.code).toBe('AI_PERMISSION_DENIED');
  });

  it('rejects a login replaced between the status check and the inference process', async () => {
    const { provider, login } = await setup();
    const run = processes.runProcess;
    vi.spyOn(processes, 'runProcess').mockImplementation(async (...args) => {
      const result = await run(...args);
      if (args[1][0] === 'login') {
        await rename(login, login + '.previous');
        await writeFile(login, '{"fixture":true}');
      }
      return result;
    });
    await expect(provider().translate(greeting)).rejects.toMatchObject({
      code: 'AI_AUTH_UNAVAILABLE',
    });
  });

  it('blocks linked credentials and rejects an explicitly shared source file under a private project', async () => {
    const { root, profile, login, provider } = await setup();
    const directory = join(profile, 'real');
    await rename(join(profile, '.codex'), directory);
    await symlink(directory, join(profile, '.codex'), 'junction');
    expect((await provider().checkReadiness()).error?.code).toBe('AI_PERMISSION_DENIED');
    vi.stubEnv('CODEX_HOME', directory);
    const other = join(profile, 'other.json');
    await link(login, other);
    expect((await provider().checkReadiness()).error?.code).toBe('AI_PERMISSION_DENIED');
    await rm(other);
    const file = 'src/保存.tsx',
      source = 'export const A=()=> <button>保存</button>';
    await mkdir(join(root, 'src'));
    await writeFile(join(root, file), source);
    const request = {
      requestId: 'source',
      texts: [{ id: 'save', text: '保存', file }],
      sourceHashes: { [file]: createHash('sha256').update(source).digest('hex') },
    };
    await expect(provider().translate(request)).resolves.toMatchObject({
      translations: [{ id: 'save', text: 'Codex translation' }],
    });
    await promisify(execFile)(
      join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32/icacls.exe'),
      [join(root, file), '/grant', '*S-1-5-32-545:(R)'],
      { windowsHide: true, timeout: 5000 },
    );
    await expect(provider().translate(request)).rejects.toMatchObject({
      code: 'AI_PERMISSION_DENIED',
    });
    expect(await readFile(join(root, file), 'utf8')).toBe(source);
  });

  it('distinguishes login, rejected local input, inference and a fresh user check', async () => {
    const { root, config } = await setup();
    const router = createAIRouter({ workspaceRoot: root, config });
    await router.check();
    expect(router.snapshot().verification).toBe('login-detected');
    const provider = router.provider();
    const excluded = await provider.translate({
      ...greeting,
      runtime: false,
      texts: [{ id: 'x', text: '保存', file: 'other.tsx' }],
    });
    expect(excluded.usage.inputTokens).toBe(0);
    expect(router.snapshot().verification).toBe('login-detected');
    await provider.translate(greeting);
    expect(router.snapshot().verification).toBe('inference-verified');
    expect(router.select('check')).toBe(true);
    expect(router.snapshot().verification).toBeUndefined();
    await router.check();
    expect(router.snapshot().verification).toBe('login-detected');
    router.stop();
  });
});

it('shares capability work while isolating cancellation and invalidating policy changes', async () => {
  const executable = { path: 'unit', identity: 'fixture' };
  const owner = new AbortController(),
    waiter = new AbortController();
  const check = vi.fn(async () => 'valid');
  const running = windowsCapabilities(
    executable,
    'policy',
    owner.signal,
    async () =>
      new Promise<string>((_, reject) => {
        owner.signal.addEventListener('abort', () => reject(aiError('CANCELLED')), { once: true });
      }),
  );
  const waiting = windowsCapabilities(executable, 'policy', waiter.signal, check);
  const surviving = windowsCapabilities(executable, 'policy', new AbortController().signal, check);
  waiter.abort();
  await expect(waiting).rejects.toMatchObject({ code: 'CANCELLED' });
  owner.abort();
  await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  await expect(surviving).resolves.toBe('valid');
  expect(check).toHaveBeenCalledTimes(1);
  await windowsCapabilities(executable, 'policy-2', new AbortController().signal, check);
  expect(check).toHaveBeenCalledTimes(2);
});
