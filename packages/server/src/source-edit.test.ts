import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { link, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createWorkspaceAccess } from '@sonht113/analyzer';
import { afterEach, expect, it } from 'vitest';
import { commitEdit, previewEdit } from './source-edit.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-edit-'));
  roots.push(root);
  const file = 'action.ts';
  const path = join(root, file);
  const original = '// uncommitted\r\nexport const count = 1;\r\n';
  await writeFile(path, original);
  const revision = createHash('sha256').update(original).digest('hex');
  const source = { file, start: { line: 2, column: 22 }, end: { line: 2, column: 23 } };
  const access = await createWorkspaceAccess(root, { include: ['*.ts'], exclude: [] });
  const selection = new AbortController();
  const start = original.indexOf('1');
  const preview = (replacement: string) =>
    previewEdit(access, source, revision, { start, end: start + 1, replacement }, selection.signal);
  const edit = await preview('2 +\n  3');
  const shutdown = new AbortController();
  const write = (undo = false) => commitEdit(root, access, edit, undo, shutdown.signal);
  return { root, path, original, preview, write, selection, edit };
}

it('rejects invalid syntax, unchanged responses and invisible control characters', async () => {
  const f = await fixture();
  for (const replacement of [')', '1', '2 /*\u202e*/'])
    await expect(f.preview(replacement)).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT' });
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
});
it('serializes competing approvals and rejects undo over a later save', async () => {
  const f = await fixture();
  const results = await Promise.allSettled([f.write(), f.write()]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(await readFile(f.path, 'utf8')).toBe(f.original.replace('1', '2 +\r\n  3'));
  await writeFile(f.path, '// developer save');
  await expect(f.write(true)).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe('// developer save');
});
it('refuses a stale proposal or an invalidated selection', async () => {
  const f = await fixture();
  await writeFile(f.path, '// concurrent save');
  await expect(f.write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe('// concurrent save');
  await writeFile(f.path, f.original);
  f.selection.abort();
  await expect(f.write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
});
it('rejects hard-linked targets before replacement', async () => {
  const f = await fixture();
  await link(f.path, join(f.root, 'other.ts'));
  await expect(f.write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
});

it('checks related source hashes at approval even before a watcher event arrives', async () => {
  const f = await fixture();
  f.edit.references = new Map([['other.ts', createHash('sha256').update('old').digest('hex')]]);
  await writeFile(join(f.root, 'other.ts'), 'new');
  await expect(f.write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
});
