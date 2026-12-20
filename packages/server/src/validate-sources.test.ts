import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import { sourceValidator } from './validate-sources.js';

it('bounds reads and checks hashes, missing files and aliases afresh across batches', async () => {
  const files = Array.from({ length: 9 }, (_, i) => `src/${i}.tsx`);
  const hashes = Object.fromEntries(
    files.map((file) => [file, createHash('sha256').update(file).digest('hex')]),
  );
  const roots = new Map<string, string>();
  let active = 0,
    peak = 0,
    reads = 0;
  let changed = false;
  const access: WorkspaceAccess = {
    async sourcePath() {
      throw Error('Unexpected lookup');
    },
    async canonicalSourcePath(path) {
      return roots.get(path) ?? null;
    },
    async readSource(file) {
      peak = Math.max(peak, ++active);
      reads++;
      await Promise.resolve();
      active--;
      return changed && file === 'src/8.tsx' ? 'changed' : file;
    },
  };
  const validate = sourceValidator(resolve('.'), Promise.resolve(access));
  const aliases = { 'src/link.tsx': 'src/1.tsx' };
  roots.set(resolve('src/link.tsx'), 'src/1.tsx');
  const check = () => validate(hashes, ['src/new.ts'], aliases);
  expect(await validate({})).toBe(false);
  expect(await check()).toBe(true);
  expect(reads).toBe(files.length);
  expect(peak).toBe(4);
  changed = true;
  expect(await check()).toBe(false);
  changed = false;
  roots.set(resolve('src/new.ts'), 'src/new.ts');
  expect(await check()).toBe(false);
  roots.delete(resolve('src/new.ts'));
  roots.set(resolve('src/link.tsx'), 'src/2.tsx');
  expect(await check()).toBe(false);
  access.readSource = async () => {
    throw Error('Source denied');
  };
  expect(await validate(hashes)).toBe(false);
});
