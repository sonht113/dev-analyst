import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { createClaudeCodeProvider, createCodexProvider, type EditSource } from '@devanalyst/ai';
import { claudeFixture } from '../helpers/claude-fixture.js';
import { codexFixture, hasCodexSandbox } from '../helpers/codex-fixture.js';

const roots: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
});

const modes = [
  { name: 'current', effort: 'medium', refs: 0 },
  { name: 'fast', effort: 'low', refs: 0 },
  { name: 'balanced', effort: 'medium', refs: 1 },
  { name: 'deep', effort: 'high', refs: 2 },
] as const;
const measure = process.env['DEVANALYST_MODE_BENCH'] === '1';
for (const provider of ['claude', 'codex'] as const) {
  it.runIf(provider === 'claude' || hasCodexSandbox)(
    'compares the coding presets with the current selection using a controlled ' +
      provider +
      ' executable',
    async () => {
      const fixture = await claudeFixture();
      roots.push(fixture.root);
      const parts = [
        '<button>保存</button>',
        'const canSave = true;',
        'function submit(){return canSave;}',
      ];
      const text = parts.join('\n');
      await writeFile(join(fixture.root, fixture.file), text);
      const revision = createHash('sha256').update(text).digest('hex');
      function range(index: number): EditSource {
        const line = index + 1;
        return {
          revision,
          source: {
            file: fixture.file,
            start: { line, column: 1 },
            end: { line, column: (parts[index]?.length ?? 0) + 1 },
          },
        };
      }
      const ai = { ...fixture.options.ai, editSource: true, timeoutMs: 12000 };
      const profile = await mkdtemp(join(tmpdir(), 'da-mode-profile-'));
      roots.push(profile);
      const executable =
        provider === 'codex'
          ? await codexFixture(fixture.root, '0.177.4', profile)
          : fixture.executable;
      if (provider === 'codex') {
        vi.stubEnv(process.platform === 'win32' ? 'USERPROFILE' : 'HOME', profile);
        vi.stubEnv('CODEX_HOME', undefined);
      }
      const client =
        provider === 'claude'
          ? createClaudeCodeProvider({ ...fixture.options, ai })
          : createCodexProvider({
              workspaceRoot: fixture.root,
              executable,
              ai: { ...ai, provider: 'codex', providers: { codex: { enabled: true, executable } } },
            });
      const results: { mode: string; ms: number; bytes: number }[] = [];
      for (let round = measure ? -1 : 0; round < (measure ? 4 : 1); round++) {
        const order =
          round < 0 ? modes.slice(0, 1) : [...modes.slice(round), ...modes.slice(0, round)];
        for (const mode of order) {
          const instruction = 'P2 benchmark · Rename 保存 to 確認';
          const context = parts.slice(1, 1 + mode.refs);
          const input = JSON.stringify({
            instruction,
            fragment: parts[0],
            ...(context.length ? { context } : {}),
          });
          const start = performance.now();
          const result = await client.proposeEdit({
            ...range(0),
            instruction,
            context: context.map((_, index) => range(index + 1)),
            ...(mode.name === 'current'
              ? {}
              : {
                  coding: {
                    provider,
                    model: provider === 'claude' ? 'opus' : 'gpt-6.3-astra',
                    effort: mode.effort,
                  },
                }),
          });
          const ms = Math.round(performance.now() - start);
          expect(result.replacement).toBe('<button>確認</button>');
          if (provider === 'claude') {
            const call = (await fixture.calls()).filter((item) => item.input).at(-1);
            expect(call?.input).toBe(input);
            expect(call?.args[(call?.args.indexOf('--effort') ?? 0) + 1]).toBe(mode.effort);
          }
          if (round >= 0) results.push({ mode: mode.name, ms, bytes: Buffer.byteLength(input) });
        }
      }
      if (measure) console.log(provider, JSON.stringify(results));
    },
    measure ? 120000 : 30000,
  );
}
