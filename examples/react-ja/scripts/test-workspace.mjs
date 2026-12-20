// Run the independent example against built workspace packages without editing its npm installation.
import { cp, mkdir, mkdtemp, rm, symlink, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const base = fileURLToPath(new URL('../', import.meta.url));
const root = await mkdtemp(join(base, '.devanalyst-e2e-local-'));
try {
  for (const file of [
    'src',
    'index.html',
    'mock-api.ts',
    'devanalyst.config.ts',
    'devanalyst.glossary.json',
    'vite.config.ts',
    'playwright.config.ts',
    'tsconfig.json',
    'package.json',
    'tests/e2e',
  ]) {
    await cp(join(base, file), join(root, file), { recursive: true });
  }
  await cp(join(base, 'tests/workspace'), join(root, 'tests/e2e'), { recursive: true });
  await mkdir(join(root, 'node_modules/@devanalyst'), { recursive: true });
  for (const name of ['vite', '@devanalyst/vite-plugin']) {
    const source = name === 'vite' ? base : join(base, '../..');
    await symlink(
      await realpath(join(source, 'node_modules', name)),
      join(root, 'node_modules', name),
      'junction',
    );
  }
  const run = spawnSync(
    process.execPath,
    [join(base, 'node_modules/@playwright/test/cli.js'), 'test', ...process.argv.slice(2)],
    { cwd: root, stdio: 'inherit', shell: false },
  );
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
