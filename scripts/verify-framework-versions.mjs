import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { pnpm, pnpmArgs } from './pnpm-command.mjs';

/**
 * Runs the repository's own browser and production tests against other framework versions, in an
 * owned temporary copy. The peer ranges of the integrations are limited to what passes here.
 * Packages are built once with the pinned tools, like a release, and only the hosts change.
 *
 * With --shard, the first shard also runs the integration tests.
 *
 * Usage: node scripts/verify-framework-versions.mjs [--keep] [--shard=1/4] [set ...]
 */
const root = fileURLToPath(new URL('../', import.meta.url));
const reactTests = {
  integration: [
    ...['bridge.test.ts', 'cli.test.ts', 'mapping.test.ts', 'production-react.test.ts'].map(
      (name) => `tests/active/integration/${name}`,
    ),
    // Runs generated component tests with the Vite of the host.
    'packages/server/src/test-runner.test.ts',
  ],
  browser: ['bridge', 'mapping', 'inspector', 'analysis-ui', 'developer-experience', 'frameworks'],
  grep: undefined,
};
const nextTests = {
  integration: ['tests/active/integration/production-frameworks.test.ts'],
  browser: ['frameworks'],
  grep: 'next',
};
/** @type {Record<string, {versions: Record<string, string>, tests: typeof reactTests | typeof nextTests}>} */
const sets = {
  'vite-8-latest': { versions: { vite: '8.4.2' }, tests: reactTests },
  // @vitejs/plugin-react 6 targets Vite 8; version 5 supports Vite 7.
  'vite-7-lowest': {
    versions: { vite: '7.1.0', '@vitejs/plugin-react': '5.2.0' },
    tests: reactTests,
  },
  'vite-7-latest': {
    versions: { vite: '7.3.8', '@vitejs/plugin-react': '5.2.0' },
    tests: reactTests,
  },
  'vite-8-react-18': {
    versions: { vite: '8.4.2', react: '18.3.1', 'react-dom': '18.3.1' },
    tests: reactTests,
  },
  'next-15-lowest': {
    versions: { next: '15.5.0', react: '19.0.0', 'react-dom': '19.0.0' },
    tests: nextTests,
  },
  'next-15': { versions: { next: '15.5.29' }, tests: nextTests },
  'next-16-latest': { versions: { next: '16.5.1' }, tests: nextTests },
};

const args = process.argv.slice(2);
const keep = args.includes('--keep');
const shard = args.find((name) => name.startsWith('--shard='));
const [part = 0, parts = 0] =
  /^--shard=(\d+)\/(\d+)$/
    .exec(shard ?? '--shard=1/1')
    ?.slice(1)
    .map(Number) ?? [];
assert.ok(part >= 1 && part <= parts, `Invalid ${shard}. Use --shard=1/4`);
const selected = args.filter((name) => name !== '--keep' && name !== shard);
for (const name of selected)
  assert.ok(Object.hasOwn(sets, name), `Unknown set ${name}. Use: ${Object.keys(sets).join(', ')}`);

/** @param {string} cwd @param {string[]} command @returns {boolean} */
function run(cwd, command) {
  console.log(`$ pnpm ${command.join(' ')}`);
  const result = spawnSync(pnpm, [...pnpmArgs, ...command], {
    cwd,
    stdio: 'inherit',
    shell: false,
    env: { ...process.env, CI: '1', NEXT_TELEMETRY_DISABLED: '1' },
  });
  return result.status === 0;
}

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
})
  .split('\0')
  .filter(Boolean);
assert.ok(run(root, ['build:packages']), 'Package build failed');
const built = await readdir(join(root, 'packages'));
const work = await mkdtemp(join(tmpdir(), 'devanalyst-versions-'));
/** @type {Record<string, boolean>} */
const results = {};
try {
  for (const [name, { versions, tests }] of Object.entries(sets)) {
    if (selected.length && !selected.includes(name)) continue;
    console.log(`\n=== ${name}: ${JSON.stringify(versions)}`);
    const copy = join(work, name);
    for (const file of files) {
      await mkdir(dirname(join(copy, file)), { recursive: true });
      await cp(resolve(root, file), join(copy, file));
    }
    for (const name of built)
      await cp(join(root, 'packages', name, 'dist'), join(copy, 'packages', name, 'dist'), {
        recursive: true,
      });
    const path = join(copy, 'package.json');
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    // Overrides replace every declared version, so no second copy of a framework can be used.
    await writeFile(
      path,
      JSON.stringify({ ...manifest, pnpm: { ...manifest.pnpm, overrides: versions } }, null, 2),
    );
    const grep = tests.grep ? ['--grep', tests.grep] : [];
    results[name] =
      run(copy, [
        'install',
        '--no-frozen-lockfile',
        '--config.strict-dep-builds=false',
        '--store-dir',
        join(work, 'store'),
      ]) &&
      // Both suites run, so one failure does not hide the other.
      [
        part > 1 || run(copy, ['exec', 'vitest', 'run', ...tests.integration]),
        run(copy, [
          'exec',
          'playwright',
          'test',
          ...tests.browser.map((spec) => `tests/e2e/${spec}.spec.ts`),
          ...grep,
          // Without --fully-parallel a shard is a whole file. One worker still runs one test at a time.
          ...(parts > 1 ? ['--fully-parallel', `--shard=${part}/${parts}`] : []),
        ]),
      ].every(Boolean);
  }
} finally {
  if (keep) console.log(`Kept ${work}`);
  else await rm(work, { recursive: true, force: true });
}
for (const [name, passed] of Object.entries(results))
  console.log(`${passed ? 'passed' : 'FAILED'}  ${name}`);
process.exitCode = Object.values(results).every(Boolean) ? 0 : 1;
