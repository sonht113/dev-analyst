import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  readFile,
  writeFile,
  realpath,
  symlink,
  link,
  chmod,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { configSchema, defineConfig, type DevAnalystConfigInput } from '@devanalyst/core';
import { claudeFixture } from '../../../tests/active/helpers/claude-fixture.js';
import { codexFixture, hasCodexSandbox } from '../../../tests/active/helpers/codex-fixture.js';
import { createAIRouter, createCodexProvider, previewTestNames } from './index.js';
import { CodexStream } from './codex.js';
import { ClaudeStream } from './protocol.js';
import { z } from 'zod';

const cleanup: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const root of cleanup.splice(0)) await rm(root, { recursive: true, force: true });
});

async function setup(mode: string, overrides: DevAnalystConfigInput['ai'] = {}) {
  const f = await claudeFixture({ mode });
  cleanup.push(f.root);
  const profile = await mkdtemp(join(tmpdir(), 'devanalyst-login-'));
  cleanup.push(profile);
  const executable = await codexFixture(f.root, '0.177.4', profile);
  if (process.platform === 'win32') {
    vi.stubEnv('USERPROFILE', profile);
    vi.stubEnv('CODEX_HOME', undefined);
  }
  if (process.platform === 'darwin') {
    vi.stubEnv('HOME', profile);
    vi.stubEnv('CODEX_HOME', undefined);
  }
  const config = defineConfig({
    ai: {
      enabled: true,
      permittedPaths: ['src/**'],
      mode: 'auto-fallback',
      providers: {
        claude: { enabled: true, executable: f.executable },
        codex: { enabled: true, executable },
      },
      ...overrides,
    },
  });
  const router = createAIRouter({ config, workspaceRoot: f.root });
  return { ...f, router, provider: router.provider(), codex: executable, profile };
}
async function namingFixture(mode = 'standard') {
  const f = await setup(mode, { generateTests: true, autoTranslate: false });
  const declaration = 'export function total(n:number){return n+1}';
  const file = 'src/total.ts';
  await writeFile(join(f.root, file), declaration);
  const request = {
    source: {
      file,
      start: { line: 1, column: 1 },
      end: { line: 1, column: declaration.length + 1 },
    },
    revision: createHash('sha256').update(declaration).digest('hex'),
    cases: [{ id: 'R1', input: '[2]', expected: '50' }],
    language: 'en' as const,
    payload: JSON.stringify({
      unitTests: { language: 'en', declaration, cases: [{ id: 'R1', args: [2], expected: 50 }] },
    }),
    current: async () => true,
    destination: f.router.destination('qa'),
  };
  return { ...f, naming: request };
}
describe('AI provider routing', () => {
  it('blocks test names without both permissions, with local paths, secrets or excessive data', async () => {
    const f = await namingFixture();
    const { source, ai } = configSchema.parse({
      ai: { enabled: true, permittedPaths: ['src/**'] },
    });
    expect(ai.generateTests).toBe(false);
    const options = { workspaceRoot: f.root, source, ai: { ...ai, generateTests: true } };
    await expect(previewTestNames({ ...options, ai }, f.naming)).rejects.toMatchObject({
      code: 'AI_DISABLED',
    });
    await expect(
      previewTestNames(
        { ...options, ai: { ...options.ai, permittedPaths: ['other/**'] } },
        f.naming,
      ),
    ).rejects.toMatchObject({ code: 'AI_CONTEXT_REJECTED' });
    await expect(
      previewTestNames({ ...options, source: { ...source, exclude: ['src/**'] } }, f.naming),
    ).rejects.toMatchObject({ code: 'AI_CONTEXT_REJECTED' });
    for (const value of [
      'C:\\Users\\dev\\private.txt',
      '/home/test/private',
      'Bearer abcdefghijklmnop',
      'person@example.test',
    ]) {
      const cases = [{ id: 'M1', input: JSON.stringify([value]), expected: '50' }];
      await expect(previewTestNames(options, { ...f.naming, cases })).rejects.toMatchObject({
        code: 'AI_CONTEXT_REJECTED',
      });
    }
    const cases = Array.from({ length: 12 }, (_, i) => ({
      id: 'M' + (i + 1),
      input: JSON.stringify(['abc '.repeat(980)]),
      expected: '50',
    }));
    await expect(previewTestNames(options, { ...f.naming, cases })).rejects.toMatchObject({
      code: 'AI_BUDGET_EXCEEDED',
    });
    expect(await f.calls()).toEqual([]);
  });
  it('pins test names to the approved destination and exact source and payload', async () => {
    const f = await namingFixture();
    const request = f.naming;
    for (const patch of [
      { payload: '{}' },
      { revision: '0'.repeat(64) },
      { current: async () => false },
      { destination: { ...request.destination, model: 'other' } },
    ]) {
      await expect(f.provider.nameTests({ ...request, ...patch })).rejects.toThrow();
    }
    expect((await f.calls()).filter((c) => c.input)).toEqual([]);
    await expect(f.provider.nameTests(request)).resolves.toMatchObject({
      suite: 'Reviewed behavior',
      cases: [{ id: 'R1' }],
    });
    expect((await f.calls()).filter((c) => c.input).map((c) => c.input)).toEqual([request.payload]);
    expect(f.router.select('codex')).toBe(true);
    await expect(f.provider.nameTests(request)).rejects.toThrow();
    expect((await f.calls()).filter((c) => c.input)).toHaveLength(1);
  });
  it.runIf(hasCodexSandbox)('accepts test names from the sandboxed Codex fixture', async () => {
    const f = await namingFixture();
    expect(f.router.select('codex')).toBe(true);
    await expect(
      f.provider.nameTests({ ...f.naming, destination: f.router.destination('qa') }),
    ).resolves.toEqual({ suite: 'Codex review', cases: [{ id: 'R1', title: 'Approved result' }] });
  });
  it.each(['duplicate', 'unknown-target', 'missing-extra', 'bad-extra'])(
    'rejects invalid test names without retry or fallback (%s)',
    async (mode) => {
      const f = await namingFixture(mode);
      await expect(f.provider.nameTests(f.naming)).rejects.toMatchObject({
        code: 'AI_INVALID_OUTPUT',
      });
      expect((await f.calls()).filter((c) => c.input)).toHaveLength(1);
    },
  );
  it('starts coding ahead of queued Explain and leaves the running request alone', async () => {
    const f = await setup('standard', { editSource: true, concurrency: 1 });
    if (!f.evidence.evidence) throw new Error('Missing source');
    const stages: string[] = [];
    const calls: string[] = [];
    const explain = f.provider.explain(f.request).then(() => calls.push('running'));
    const queued = f.provider.explain(f.request).then(() => calls.push('queued'));
    const edit = f.provider
      .proposeEdit({
        source: f.evidence.evidence.source,
        revision: f.request.sourceHashes['src/App.tsx'],
        instruction: 'Rename button',
        onStage: (stage) => stages.push(stage),
      })
      .then(() => calls.push('coding'));
    await Promise.all([explain, queued, edit]);
    expect(calls).toEqual(['running', 'coding', 'queued']);
    expect(stages).toEqual(['queued', 'context', 'startup', 'provider', 'validating']);
  });
  it('accepts only enabled task providers, keeps manual overrides independent and rejects stale updates', async () => {
    expect(() => defineConfig({ ai: { taskProviders: { chat: 'codex' } } })).toThrow();
    const f = await setup('standard', { mode: 'manual', taskProviders: { chat: 'codex' } });
    expect(f.router.snapshot().models).toMatchObject({ revision: 0, providers: { chat: 'codex' } });
    expect(f.router.identity('chat').provider).toBe('codex');
    expect(f.router.identity('translate').provider).toBe('claude-code');
    expect(f.router.selectModels({ revision: 0, providers: { coding: 'codex' } })).toBe(false);
    expect(f.router.selectModels({ revision: 0, providers: { explain: 'claude' } })).toBe(true);
    expect(f.router.selectModels({ revision: 0 })).toBe(false);
    expect(f.router.select('codex')).toBe(true);
    expect(f.router.identity('chat').provider).toBe('codex');
    expect((await f.provider.explainDetailed(f.request)).destination).toEqual({
      provider: 'claude',
      model: 'sonnet',
    });
    expect(f.router.snapshot().routing?.active).toBe('codex');
  });
  it('falls back from a task override without changing a healthy default or repeating the notice', async () => {
    const f = await setup('standard', { taskProviders: { chat: 'codex' } });
    await rm(f.codex);
    const chat = f.router.provider({}, 'chat');
    const response = await chat.explainDetailed(f.request);
    expect(response.destination).toEqual({ provider: 'claude', model: 'sonnet' });
    expect(f.router.snapshot().routing).toMatchObject({
      active: 'claude',
      reason: null,
      cooling: ['codex'],
      notice: { id: 1, task: 'chat', from: 'codex', to: 'claude' },
    });
    await chat.explainDetailed(f.request);
    expect(f.router.snapshot().routing?.notice?.id).toBe(1);
    expect(f.router.select('claude')).toBe(true);
    await expect(chat.explainDetailed(f.request)).rejects.toBeDefined();
    expect(f.router.snapshot().routing?.notice).toBeUndefined();
    expect((await f.calls()).filter((entry) => entry.input)).toHaveLength(2);
  });
  it('uses project defaults per task and applies only allowed, current settings atomically', () => {
    const config = defineConfig({
      ai: {
        enabled: true,
        permittedPaths: ['src/**'],
        editSource: true,
        models: { chat: 'custom-chat' },
        providers: {
          claude: { enabled: true, models: { qa: 'custom-qa' } },
          codex: { enabled: true, models: { background: 'custom-bg', coding: 'custom-coding' } },
        },
      },
    });
    const router = createAIRouter({ config, workspaceRoot: tmpdir() });
    const tasks = ['translate', 'background', 'explain', 'chat', 'qa', 'coding'] as const;
    const models = () => tasks.map((task) => router.identity(task).model);
    const zero = { translate: 0, background: 0, explain: 0, chat: 0, qa: 0, coding: 0 };
    expect(models()).toEqual(['haiku', 'haiku', 'sonnet', 'custom-chat', 'custom-qa', 'opus']);
    expect(
      router.selectModels({ revision: 0, claude: { ...zero, chat: 1 }, codex: { ...zero, qa: 9 } }),
    ).toBe(false);
    expect(router.identity('chat').model).toBe('custom-chat');
    expect(router.selectModels({ revision: 0, claude: { ...zero, chat: 1 } })).toBe(true);
    expect(router.identity('chat').model).toBe('sonnet');
    expect(router.selectModels({ revision: 0 })).toBe(false);
    expect(router.select('codex')).toBe(true);
    expect(models()).toEqual([
      'gpt-6-luna',
      'custom-bg',
      'gpt-6.2-sol',
      'gpt-6.2-sol',
      'gpt-6.2-sol',
      'custom-coding',
    ]);
    expect(router.selectModels({ revision: 1 })).toBe(true);
    expect(router.select('claude')).toBe(true);
    expect(router.identity('chat').model).toBe('custom-chat');
    router.stop();
  });

  it('routes background, deep analysis, chat, QA and translation through their own models', async () => {
    const f = await setup('standard', {
      models: {
        background: 'light',
        explain: 'deep',
        chat: 'chat',
        qa: 'qa',
        translate: 'translate',
      },
    });
    await f.router.provider({}, 'background').explain(f.request);
    await f.provider.explain(f.request);
    await f.router.provider({}, 'chat').explain(f.request);
    await f.provider.draftCase({
      files: [f.file],
      sourceHashes: f.request.sourceHashes,
      facts: {
        language: 'vi',
        label: '保存',
        event: 'onClick',
        scenario: 'Click',
        evidence: '!busy',
      },
    });
    await f.provider.translate({
      requestId: 't',
      texts: [{ id: 'x', text: '保存', file: f.file }],
      sourceHashes: f.request.sourceHashes,
    });
    expect(
      (await f.calls())
        .filter((call) => call.input)
        .map((call) => call.args[call.args.indexOf('--model') + 1]),
    ).toEqual(['light', 'deep', 'chat', 'qa', 'translate']);
  });

  it('keeps editing presets independent of translation and explanation models', () => {
    const config = defineConfig({
      ai: {
        enabled: true,
        editSource: true,
        permittedPaths: ['src/**'],
        providers: {
          claude: { enabled: true },
          codex: { enabled: true, model: 'gpt-6.2-sol', codingModel: 'gpt-6-luna' },
        },
      },
    });
    const router = createAIRouter({ config, workspaceRoot: tmpdir() });
    try {
      expect(router.identity('translate').model).toBe('haiku');
      expect(router.identity('explain').model).toBe('sonnet');
      expect(router.select('codex')).toBe(true);
      expect(router.identity('translate').model).toBe('gpt-6.2-sol');
      expect(router.identity('explain').model).toBe('gpt-6.2-sol');
      const models = router.editModels.filter(({ provider }) => provider === 'codex');
      expect(models.map(({ model }) => model)).toEqual([
        'gpt-6-luna',
        'gpt-6.3-astra',
        'gpt-6.2-sol',
        'gpt-6.2-astra',
        'gpt-6.1-terra',
        'gpt-6.1-sol',
        'gpt-6-astra',
        'gpt-6-sol',
        'gpt-5.6-luna',
      ]);
      expect(models[0]?.efforts).toEqual(['low', 'medium', 'high']);
    } finally {
      router.stop();
    }
  });

  it.each([
    ['error_during_execution', 'Unknown failure', 'AI_CLI_FAILED'],
    ['error_max_budget_usd', 'Budget limit reached', 'AI_BUDGET_EXCEEDED'],
    ['error_during_execution', "You've hit your session limit", 'AI_QUOTA_EXHAUSTED'],
  ])('classifies %s from error fields only (%s)', (subtype, result, code) => {
    const stream = new ClaudeStream('2.1.349');
    const stdout = JSON.stringify({
      type: 'result',
      subtype,
      is_error: true,
      result,
      session_id: '401-429-503',
    });
    stream.observe(stdout, true);
    expect(() => stream.finish({ code: 1, stderr: '', stdout }, z.unknown())).toThrow(
      expect.objectContaining({ code }),
    );
  });
  it('requires explicit consent for both destinations and denies browser overrides', () => {
    expect(() => defineConfig({ ai: { mode: 'auto-fallback' } })).toThrow();
    expect(() =>
      defineConfig({ ai: { providers: { codex: { enabled: false } }, priority: ['codex'] } }),
    ).toThrow();
    expect(() => defineConfig({ ai: { priority: ['claude', 'claude'] } })).toThrow();
    const router = createAIRouter({
      config: defineConfig({ ai: { enabled: true, permittedPaths: ['src/**'] } }),
      workspaceRoot: process.cwd(),
    });
    expect(router.select('codex')).toBe(false);
    expect(router.select('auto')).toBe(false);
    expect(router.identity('explain')).toEqual({ provider: 'claude-code', model: 'sonnet' });
  });
  it.each(['tools', 'permission', 'schema', 'citation'])(
    'never reroutes rejected output or permissions (%s)',
    async (mode) => {
      const f = await setup(mode);
      await expect(f.provider.explain(f.request)).rejects.toMatchObject({
        code:
          mode === 'tools' || mode === 'permission' ? 'AI_PERMISSION_DENIED' : 'AI_INVALID_OUTPUT',
      });
      expect(f.router.snapshot().routing?.active).toBe('claude');
    },
  );
  it('never dispatches excluded source and respects disabled fallback reasons', async () => {
    const f = await setup('quota', { fallback: { onQuotaExceeded: false } });
    await expect(f.provider.explain({ ...f.request, sourceHashes: {} })).rejects.toMatchObject({
      code: 'AI_CONTEXT_REJECTED',
    });
    expect(await f.calls()).toHaveLength(0);
    await expect(f.provider.explain(f.request)).rejects.toMatchObject({
      code: 'AI_QUOTA_EXHAUSTED',
    });
    expect(f.router.snapshot().routing?.active).toBe('claude');
  });
  it('stops both failed destinations until cooldown and keeps deterministic errors local', async () => {
    const f = await setup('quota');
    await rm(f.codex);
    await expect(f.provider.explain(f.request)).rejects.toMatchObject({
      code: hasCodexSandbox ? 'CLI_NOT_INSTALLED' : 'AI_CLI_INCOMPATIBLE',
    });
    expect(f.router.snapshot().state).toBe('unavailable');
    await expect(f.provider.explain(f.request)).rejects.toBeDefined();
    expect((await f.calls()).filter((entry) => entry.input)).toHaveLength(1);
  });
  it.runIf(hasCodexSandbox)(
    'honors reversed priority and switches back on a successful request after cooldown',
    async () => {
      const f = await setup('quota', { priority: ['codex', 'claude'] });
      await codexFixture(f.root, '0.1.0', f.profile);
      const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
      await expect(f.provider.explain(f.request)).rejects.toMatchObject({
        code: 'AI_QUOTA_EXHAUSTED',
      });
      await codexFixture(f.root, '0.177.4', f.profile);
      time.mockReturnValue(Date.now() + 31 * 60_000);
      await expect(f.provider.explainDetailed(f.request)).resolves.toMatchObject({
        provider: 'codex',
      });
      expect(f.router.snapshot().state).toBe('ready');
    },
  );
  it('respects disabled AI, authentication, provider priority and manual-only configuration', async () => {
    const f = await setup('auth-failure', { mode: 'manual' });
    expect(f.router.select('auto')).toBe(false);
    await expect(f.provider.explain(f.request)).rejects.toMatchObject({
      code: 'AI_AUTH_UNAVAILABLE',
    });
    const disabled = await setup('unused', { enabled: false });
    expect(disabled.router.select('codex')).toBe(false);
    await expect(disabled.provider.explain(disabled.request)).rejects.toMatchObject({
      code: 'AI_DISABLED',
    });
    expect(await disabled.calls()).toHaveLength(0);
  });
  it('pins a coding request across quota errors without switching global routing', async () => {
    const f = await setup('quota', {
      editSource: true,
      models: { coding: 'custom-model' },
      effort: { coding: 'high' },
    });
    if (!f.evidence.evidence) throw new Error('Missing source');
    expect(f.router.editModels[0]?.model).toBe('custom-model');
    const before = f.router.snapshot();
    await expect(
      f.provider.proposeEdit({
        source: f.evidence.evidence.source,
        revision: f.request.sourceHashes['src/App.tsx'],
        coding: { provider: 'claude', model: 'custom-model', effort: 'high' },
        instruction: 'Rename button',
      }),
    ).rejects.toMatchObject({ code: 'AI_QUOTA_EXHAUSTED' });
    await expect(
      f.provider.proposeEdit({
        source: f.evidence.evidence.source,
        revision: f.request.sourceHashes['src/App.tsx'],
        instruction: 'Rename button',
      }),
    ).rejects.toMatchObject({ code: 'AI_QUOTA_EXHAUSTED' });
    expect(f.router.snapshot()).toEqual(before);
    const call = (await f.calls()).find((entry) => entry.input);
    expect(call?.args[call.args.indexOf('--model') + 1]).toBe('custom-model');
    expect(call?.args[call.args.indexOf('--effort') + 1]).toBe('high');
  });
  it('reports workspace credit exhaustion for Codex error events', () => {
    const message = 'Your workspace is out of credits.';
    for (const event of [
      { type: 'error', message },
      { type: 'turn.failed', error: { message } },
    ])
      expect(() => new CodexStream().observe(JSON.stringify(event), true)).toThrow(
        expect.objectContaining({ code: 'AI_QUOTA_EXHAUSTED' }),
      );
  });
  it('fails closed on unexpected Codex events', () => {
    const stream = new CodexStream();
    stream.observe('{"type":"thread.started"}\n{"type":"turn.started"}\n', false);
    expect(() =>
      stream.observe('{"type":"item.started","item":{"type":"command_execution"}}\n', false),
    ).toThrow(expect.objectContaining({ code: 'AI_PERMISSION_DENIED' }));
  });
  it('only allows the exact disabled host notice once before a Windows turn', () => {
    const start = '{"type":"thread.started"}\n';
    const notice =
      JSON.stringify({
        type: 'item.completed',
        item: {
          id: 'item_0',
          type: 'error',
          message:
            'Code Mode is unavailable because code-mode host is disabled. Code mode will fail closed; enable `features.code_mode_host` and install `codex-code-mode-host`.',
        },
      }) + '\n';
    for (const [windows, data] of [
      [false, notice],
      [true, notice + notice],
      [true, notice.replace('disabled', 'enabled')],
      [true, '{"type":"turn.started"}\n' + notice],
    ] as const) {
      expect(() => new CodexStream(windows).observe(start + data, true)).toThrow(
        expect.objectContaining({ code: 'AI_PERMISSION_DENIED' }),
      );
    }
  });
  it.runIf(hasCodexSandbox)(
    'handles quota, cooldown, expiry and manual switching in a real sandbox',
    async () => {
      const f = await setup('quota', { editSource: true });
      vi.stubEnv('ANTHROPIC_API_KEY', 'test-only');
      vi.stubEnv('OPENAI_API_KEY', 'test-only');
      vi.stubEnv('CODEX_CA_CERTIFICATE', 'must-not-be-inherited');
      const count = async () => (await f.calls()).filter((call) => call.input).length;
      const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
      const reply = await f.provider.explainDetailed(f.request);
      expect(reply.provider).toBe('codex');
      expect(reply.destination).toEqual({ provider: 'codex', model: 'gpt-6.2-sol' });
      expect(f.router.identity('coding').provider).toBe('claude-code');
      expect(reply.findings[0]?.explanation).toBe('Codex response');
      expect(f.router.snapshot()).toMatchObject({
        state: 'ready',
        routing: { active: 'codex', reason: 'AI_QUOTA_EXHAUSTED' },
      });
      const translation = await f.router.provider().translate({
        requestId: 't',
        texts: [{ id: 'x', text: '保存', file: f.file }],
        sourceHashes: f.request.sourceHashes,
      });
      expect(translation.destination).toEqual({ provider: 'codex', model: 'gpt-6-luna' });
      expect(translation.translations).toEqual([{ id: 'x', text: 'Codex translation' }]);
      expect(await count()).toBe(1);
      clock.mockReturnValue(Date.now() + 31 * 60_000);
      await f.router.check();
      expect(f.router.snapshot()).toMatchObject({
        state: 'ready',
        routing: { active: 'claude', reason: null },
      });
      expect(f.router.select('claude')).toBe(true);
      await expect(f.provider.explain(f.request)).rejects.toMatchObject({
        code: 'AI_QUOTA_EXHAUSTED',
      });
      expect(await count()).toBe(2);
      expect(f.router.select('codex')).toBe(true);
      await expect(
        f.provider.draftCase({
          files: [f.file],
          sourceHashes: f.request.sourceHashes,
          facts: {
            language: 'vi',
            label: '保存',
            event: 'onClick',
            scenario: 'Click',
            evidence: '!busy',
          },
        }),
      ).resolves.toMatchObject({ title: 'Codex QA' });
      if (!f.evidence.evidence) throw new Error('Missing source');
      await expect(
        f.provider.proposeEdit({
          source: f.evidence.evidence.source,
          revision: f.request.sourceHashes['src/App.tsx'],
          coding: { provider: 'codex', model: 'gpt-6.3-astra', effort: 'high' },
          instruction: 'Rename this button',
        }),
      ).resolves.toMatchObject({ replacement: '<button>確認</button>' });
    },
  );
  it('cancels work during a switch and rejects further work after shutdown', async () => {
    const f = await setup('hang');
    const pending = Promise.allSettled([f.provider.explain(f.request)]);
    try {
      // Wait for discovery and process startup before testing cancellation of an active call.
      await expect
        .poll(async () => (await f.calls()).some((entry) => entry.input), { timeout: 7000 })
        .toBe(true);
      expect(f.router.select('codex')).toBe(true);
      expect(await pending).toMatchObject([{ status: 'rejected', reason: { code: 'CANCELLED' } }]);
    } finally {
      // The hanging fixture must also be reaped if the startup assertion fails.
      f.router.stop();
      await pending;
    }
    await expect(f.provider.explain(f.request)).rejects.toMatchObject({ code: 'CANCELLED' });
  });
  it.runIf(process.platform === 'darwin')(
    'honors the session login and refuses unsafe overrides without trying the default profile',
    async () => {
      const f = await setup('unused');
      const profile = await realpath(f.profile);
      const home = join(profile, 'session');
      const auth = join(home, 'auth.json');
      await mkdir(home, { mode: 0o700 });
      await writeFile(auth, 'fixture', { mode: 0o600 });
      const provider = createCodexProvider({ workspaceRoot: f.root, executable: f.codex });
      expect((await provider.checkReadiness()).diagnostics?.loginSource).toBe('profile');
      vi.stubEnv('CODEX_HOME', home);
      expect(await provider.checkReadiness()).toMatchObject({
        authenticated: true,
        diagnostics: { loginSource: 'CODEX_HOME' },
      });
      const refused = async (path: string, code = 'AI_PERMISSION_DENIED') => {
        vi.stubEnv('CODEX_HOME', path);
        expect((await provider.checkReadiness()).error?.code).toBe(code);
      };
      await refused('session');
      await refused(f.root);
      await refused(join(profile, 'missing'), 'AI_AUTH_UNAVAILABLE');
      await symlink(home, join(profile, 'alias'));
      await refused(join(profile, 'alias'));
      await chmod(auth, 0o644);
      await refused(home);
      await chmod(auth, 0o600);
      const other = join(profile, 'other');
      await link(auth, other);
      await refused(home);
      await rm(auth);
      await refused(home, 'AI_AUTH_UNAVAILABLE');
      await symlink(other, auth);
      await refused(home);
    },
  );
  it.runIf(process.platform === 'win32')(
    'isolates login checks and fails closed without a private home',
    async () => {
      const f = await setup('unused');
      const provider = createCodexProvider({ workspaceRoot: f.root, executable: f.codex });
      expect(await provider.checkReadiness()).toMatchObject({
        authenticated: true,
        compatible: true,
      });
      const auth = join(f.profile, '.codex', 'auth.json');
      expect(await readFile(auth, 'utf8')).toBe('{"fixture":true}');
      vi.stubEnv('CODEX_HOME', f.root);
      expect((await provider.checkReadiness()).error?.code).toBe('AI_PERMISSION_DENIED');
      vi.stubEnv('CODEX_HOME', join(f.profile, 'absent'));
      expect((await provider.checkReadiness()).error?.code).toBe('AI_AUTH_UNAVAILABLE');
      vi.stubEnv('CODEX_HOME', join(f.profile, '.codex'));
      const publicRoot = createCodexProvider({
        workspaceRoot: join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32'),
        executable: f.codex,
      });
      expect((await publicRoot.checkReadiness()).error?.code).toBe('AI_PERMISSION_DENIED');
      await writeFile(auth, ' { } ');
      expect((await provider.checkReadiness()).error?.code).toBe('AI_AUTH_UNAVAILABLE');
      await rm(auth);
      expect((await provider.checkReadiness()).error?.code).toBe('AI_AUTH_UNAVAILABLE');
      vi.stubEnv('TEMP', f.root);
      expect((await provider.checkReadiness()).error?.code).toBe('AI_PERMISSION_DENIED');
    },
  );
  it.runIf(process.platform === 'win32')(
    'terminates the restricted CLI and removes its temporary login on cancellation',
    async () => {
      const f = await setup('unused');
      const temp = join(f.root, 'temporary directory');
      const workspaceRoot = join(f.root, 'src');
      await mkdir(temp);
      vi.stubEnv('TEMP', temp);
      const provider = createCodexProvider({
        workspaceRoot,
        executable: f.codex,
        ai: {
          enabled: true,
          provider: 'codex',
          permittedPaths: ['src/**'],
          translateRuntimeText: true,
        },
      });
      const controller = new AbortController();
      const pending = provider.translate({
        requestId: 'cancel',
        runtime: true,
        texts: [{ id: 'x', text: '待機テスト' }],
        sourceHashes: {},
        signal: controller.signal,
      });
      const rejected = expect(pending).rejects.toMatchObject({ code: 'CANCELLED' });
      try {
        await expect
          .poll(
            async () =>
              (await readdir(temp, { recursive: true })).some((file) =>
                file.endsWith('waiting.txt'),
              ),
            { timeout: 7000 },
          )
          .toBe(true);
      } finally {
        controller.abort();
        await rejected;
      }
      expect(await readdir(temp)).toEqual([]);
    },
  );
  it.runIf(!hasCodexSandbox)('declines Codex without OS isolation', async () => {
    const result = await createCodexProvider({ workspaceRoot: process.cwd() }).checkReadiness();
    expect(result.error?.code).toBe('AI_CLI_INCOMPATIBLE');
  });
});
