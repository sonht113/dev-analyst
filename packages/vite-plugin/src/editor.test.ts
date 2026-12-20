import { mkdtemp, realpath, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { afterEach, describe, expect, it } from 'vitest';
import { defineConfig } from '@devanalyst/core';
import { nodeFixture } from '../../../tests/active/helpers/executable.js';
import { openSource } from './editor.js';

const roots: string[] = [];
const previousPath = process.env['PATH'];
afterEach(async () => {
  process.env['PATH'] = previousPath;
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function fixture(failure = false) {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-editor-'));
  roots.push(root);
  await mkdir(join(root, 'src'));
  await mkdir(join(root, 'bin'));
  await writeFile(
    join(root, 'src/space file.tsx'),
    'export const App = () => <button>Hi</button>;\n',
  );
  const log = join(root, 'arguments.json');
  const record = failure
    ? 'process.exit(3);'
    : `import('node:fs').then(fs=>fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2))));`;
  for (const command of ['code', 'cursor', 'zed'])
    await nodeFixture(join(root, 'bin', command), record);
  process.env['PATH'] = join(root, 'bin');
  return { root, log, record };
}
const source = { file: 'src/space file.tsx', start: { line: 1, column: 26 }, end: null };
describe('safe exact editor navigation', () => {
  it.each(['code', 'cursor'] as const)(
    'launches %s with fixed argument arrays and exact coordinates',
    async (command) => {
      const { root, log } = await fixture();
      await openSource(root, defineConfig({ editor: { command } }), source);
      expect(JSON.parse(await readFile(log, 'utf8'))).toEqual([
        '--reuse-window',
        '--goto',
        `${join(await realpath(root), 'src/space file.tsx')}:1:26`,
      ]);
    },
  );
  it('passes the position to Zed with the path', async () => {
    const { root, log } = await fixture();
    await openSource(root, defineConfig({ editor: { command: 'zed' } }), source);
    expect(JSON.parse(await readFile(log, 'utf8'))).toEqual([
      '--add',
      `${join(await realpath(root), 'src/space file.tsx')}:1:26`,
    ]);
  });
  it.each([
    [
      'code',
      process.platform === 'win32'
        ? 'Microsoft VS Code/Code'
        : 'Visual Studio Code.app/Contents/Resources/app/bin/code',
    ],
    [
      'cursor',
      process.platform === 'win32'
        ? 'Cursor/Cursor'
        : 'Cursor.app/Contents/Resources/app/bin/cursor',
    ],
    ['zed', process.platform === 'win32' ? 'Zed/bin/zed' : 'Zed.app/Contents/MacOS/cli'],
  ] as const)(
    'uses the command inside the %s application when PATH has none',
    async (command, inside) => {
      const { root, log, record } = await fixture();
      const folder = join(root, 'Applications');
      await mkdir(dirname(join(folder, inside)), { recursive: true });
      await nodeFixture(join(folder, inside), record);
      process.env['PATH'] = join(root, 'missing-bin');
      await openSource(root, defineConfig({ editor: { command } }), source, undefined, [
        join(root, 'missing-applications'),
        folder,
      ]);
      expect(JSON.parse(await readFile(log, 'utf8')).at(-1)).toBe(
        `${join(await realpath(root), 'src/space file.tsx')}:1:26`,
      );
    },
  );
  it('reports an editor that starts but fails without trying another one', async () => {
    const { root } = await fixture(true);
    await expect(openSource(root, defineConfig({}), source)).rejects.toMatchObject({
      code: 'UNSUPPORTED_FEATURE',
      message: expect.stringContaining('launch failed'),
    });
  });
  it('rejects traversal, missing/excluded files, secrets, options, invalid positions and symlink escapes', async () => {
    const { root, log } = await fixture();
    const other = await fixture();
    await symlink(join(other.root, 'src'), join(root, 'src/escape'), 'junction');
    await writeFile(join(root, 'src/.env.ts'), 'PRIVATE_TOKEN');
    for (const file of [
      '../outside.ts',
      '/etc/passwd',
      '--command',
      'src/.env.ts',
      'src/escape/space file.tsx',
      'src/missing.ts',
      'src/space file.tsx',
    ]) {
      await expect(
        openSource(root, defineConfig({ source: { exclude: ['src/space file.tsx'] } }), {
          ...source,
          file,
        }),
      ).rejects.toMatchObject({ code: expect.any(String) });
    }
    await expect(openSource(root, defineConfig({}), source, '0'.repeat(64))).rejects.toMatchObject({
      code: 'SOURCE_CHANGED',
    });
    for (const position of [
      null,
      { line: 0, column: 1 },
      { line: 99, column: 1 },
      { line: 1, column: 999 },
    ])
      await expect(
        openSource(root, defineConfig({}), { ...source, start: position }),
      ).rejects.toMatchObject({ code: expect.any(String) });
    await expect(readFile(log)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('reports disabled and missing editor commands with recovery', async () => {
    const { root } = await fixture();
    await expect(
      openSource(root, defineConfig({ editor: { enabled: false } }), source),
    ).rejects.toMatchObject({ code: 'DEVELOPMENT_ONLY' });
    process.env['PATH'] = join(root, 'missing-bin');
    await expect(openSource(root, defineConfig({}), source, undefined, [])).rejects.toMatchObject({
      code: 'UNSUPPORTED_FEATURE',
      message: expect.stringContaining('PATH'),
    });
  });
});
