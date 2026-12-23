import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { viteAliasPaths } from './aliases.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function project() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'devanalyst-alias-')));
  roots.push(root);
  await mkdir(join(root, 'app/src/shared'), { recursive: true });
  return root;
}

it('maps folder, root-relative and prefix aliases into the workspace', async () => {
  const root = await project();
  const app = join(root, 'app');
  expect(
    viteAliasPaths(
      [
        { find: '@', replacement: join(app, 'src') },
        { find: '~', replacement: '/src' },
        { find: '#shared', replacement: join(app, 'src/shared/index.ts') },
        { find: /^\$lib\//, replacement: join(app, 'src/shared') + '/' },
        { find: /^%\/(.*)$/, replacement: join(app, 'src') + '/$1' },
      ],
      app,
      root,
    ),
  ).toEqual({
    '@': ['app/src'],
    '@/*': ['app/src/*'],
    '~': ['app/src'],
    '~/*': ['app/src/*'],
    '#shared': ['app/src/shared/index.ts'],
    '#shared/*': ['app/src/shared/index.ts/*'],
    '$lib/*': ['app/src/shared/*'],
    '%/*': ['app/src/*'],
  });
});

it('leaves out what it cannot translate and keeps the first matching entry', async () => {
  const root = await project();
  expect(
    viteAliasPaths(
      [
        { find: 'react', replacement: 'preact/compat' },
        { find: 'outside', replacement: join(root, '../elsewhere') },
        { find: /^\/?@vite\/env/, replacement: '/vite/env.mjs' },
        { find: /^icons-(\w+)$/, replacement: join(root, 'icons/$1') },
        { find: 'slash/', replacement: join(root, 'src') },
        { find: 'custom', replacement: join(root, 'src'), customResolver: {} },
        { find: 'custom/inner', replacement: join(root, 'inner') },
        { find: '@', replacement: join(root, 'src') },
        { find: '@/shared', replacement: join(root, 'other') },
      ],
      root,
      root,
    ),
  ).toEqual({ '@': ['src'], '@/*': ['src/*'] });
});

it('accepts a workspace opened through a directory link', async () => {
  const root = await project();
  const parent = await mkdtemp(join(tmpdir(), 'devanalyst-link-'));
  roots.unshift(parent);
  const link = join(parent, 'workspace');
  await symlink(root, link, process.platform === 'win32' ? 'junction' : 'dir');
  const expected = { '@': ['app/src'], '@/*': ['app/src/*'] };
  expect(viteAliasPaths([{ find: '@', replacement: join(root, 'app/src') }], link, link)).toEqual(
    expected,
  );
  expect(viteAliasPaths([{ find: '@', replacement: join(link, 'app/src') }], root, root)).toEqual(
    expected,
  );
});
