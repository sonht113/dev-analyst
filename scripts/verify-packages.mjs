import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { readWorkspaces } from './check-boundaries.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const workspaces = await readWorkspaces(root);
// pnpm sets npm_execpath when it runs a package script. Use the native binary or
// Node entry point to avoid invoking a Windows .cmd shim through a shell.
const scriptRunner = process.env['npm_execpath'];
const pnpmEntry =
  scriptRunner && /(?:^|[\\/])pnpm(?:\.(?:[cm]?js|exe))?$/i.test(scriptRunner)
    ? scriptRunner
    : 'pnpm';
const pnpmScript = /\.[cm]?js$/i.test(pnpmEntry) ? pnpmEntry : null;
const pnpm = pnpmScript ? process.execPath : pnpmEntry;

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function record(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

for (const { directory, manifest } of workspaces) {
  if (!manifest.name.startsWith('@devanalyst/')) continue;
  /** @type {{version: string, exports: Record<string, {types: string, import: string}>, bin?: Record<string, string>}} */
  const metadata = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8'));
  const entry = metadata.exports['.'];
  assert.ok(entry, `${manifest.name}: missing public export`);
  await access(resolve(directory, entry.types));
  await access(resolve(directory, entry.import));
  await access(resolve(directory, `${entry.types}.map`));
  await access(resolve(directory, `${entry.import}.map`));
  const imported = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', 'await import(process.argv[1]);', manifest.name],
    { cwd: directory, encoding: 'utf8', shell: false },
  );
  assert.equal(
    imported.status,
    0,
    `${manifest.name}: public ESM import failed\n${imported.stderr}`,
  );
  const privateImport = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `try { await import(process.argv[1]); process.exitCode = 1; }
       catch (error) { if (error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error; }`,
      `${manifest.name}/src/index.ts`,
    ],
    { cwd: directory, encoding: 'utf8', shell: false },
  );
  assert.equal(privateImport.status, 0, `${manifest.name}: private source import was not blocked`);
  const destination = await mkdtemp(resolve(tmpdir(), 'devanalyst-pack-'));
  try {
    const packed = spawnSync(
      pnpm,
      [...(pnpmScript ? [pnpmScript] : []), 'pack', '--pack-destination', destination],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false,
      },
    );
    assert.equal(
      packed.status,
      0,
      `${manifest.name}: package creation failed\n${packed.error?.message ?? packed.stderr}`,
    );
    const archive = (await readdir(destination)).find((name) => name.endsWith('.tgz'));
    assert.ok(archive, `${manifest.name}: package archive missing`);
    const contents = spawnSync('tar', ['-tzf', resolve(destination, archive)], {
      encoding: 'utf8',
      shell: false,
    });
    assert.equal(contents.status, 0, contents.stderr);
    const files = contents.stdout.split(/\r?\n/);
    for (const expected of [
      'package/dist/index.js',
      'package/dist/index.d.ts',
      'package/src/index.ts',
      ...(manifest.name === '@devanalyst/ai' ? ['package/src/codex-windows.cs'] : []),
      'package/README.md',
      'package/LICENSE',
    ]) {
      assert.ok(files.includes(expected), `${manifest.name}: missing ${expected} in archive`);
    }
    assert.ok(
      !files.some((file) => file.includes('.test.') || file.includes('.tsbuildinfo')),
      `${manifest.name}: test or incremental-build artifacts included in archive`,
    );
    assert.ok(
      !files.some((file) =>
        /(?:^|\/)(?:\.env(?:\.|$)|\.npmrc$|\.cache\/)|\.sqlite(?:$|-)/.test(file),
      ),
      `${manifest.name}: local configuration/cache data included in archive`,
    );
    const packedMetadata = spawnSync(
      'tar',
      ['-xOf', resolve(destination, archive), 'package/package.json'],
      { encoding: 'utf8', shell: false },
    );
    assert.equal(packedMetadata.status, 0, packedMetadata.stderr);
    /** @type {unknown} */
    const published = JSON.parse(packedMetadata.stdout);
    assert.ok(record(published), `${manifest.name}: invalid packed metadata`);
    assert.equal(published['name'], manifest.name);
    assert.equal(published['version'], metadata.version);
    assert.equal(published['license'], 'MIT');
    assert.equal(published['private'], false);
    const publishing = published['publishConfig'];
    assert.ok(record(publishing));
    assert.equal(publishing['access'], 'public');
    assert.equal(publishing['registry'], 'https://registry.npmjs.org/');
    // The owner publishes the current beta as the default version. See ADR 0034.
    assert.equal(publishing['tag'], 'latest');
    for (const section of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      const dependencies = published[section] ?? {};
      assert.ok(record(dependencies));
      for (const version of Object.values(dependencies))
        assert.ok(
          typeof version === 'string' && !version.startsWith('workspace:'),
          `${manifest.name}: unresolved workspace dependency in published metadata`,
        );
    }
    // Host tooling must deduplicate with the consumer's Vite instead of installing a pinned copy.
    const runtime = published['dependencies'] ?? {};
    const peers = published['peerDependencies'] ?? {};
    assert.ok(record(runtime) && record(peers));
    const bundled = runtime['vite'];
    assert.ok(
      bundled === undefined || (typeof bundled === 'string' && /^[\^~]/.test(bundled)),
      `${manifest.name}: vite must be a range or a peer dependency, not an exact pin`,
    );
    if (manifest.name === '@devanalyst/cli')
      assert.ok(
        bundled === undefined && typeof peers['vite'] === 'string',
        `${manifest.name}: the CLI must start the consumer's Vite through a peer dependency`,
      );
    assert.ok(record(published['exports']));
    for (const entry of Object.values(published['exports'])) {
      assert.ok(record(entry));
      for (const key of ['types', 'import', 'default']) {
        const target = entry[key];
        if (target) {
          assert.ok(typeof target === 'string' && target.startsWith('./'));
          assert.ok(
            files.includes('package/' + target.slice(2)),
            `${manifest.name}: exported ${key} target missing from archive`,
          );
        }
      }
    }
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
  console.log(`${manifest.name}: exports, declarations, source maps, and local packaging passed`);
}

const cli = resolve(root, 'packages/cli/dist/bin.js');
const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8', shell: false });
assert.equal(help.status, 0);
assert.match(help.stdout, /Usage: devanalyst/);
const version = spawnSync(process.execPath, [cli, '--version'], { encoding: 'utf8', shell: false });
const metadata = JSON.parse(await readFile(resolve(root, 'packages/cli/package.json'), 'utf8'));
assert.equal(version.status, 0);
assert.equal(version.stdout.trim(), metadata.version);
const invalid = spawnSync(process.execPath, [cli, 'inspect'], { encoding: 'utf8', shell: false });
assert.equal(invalid.status, 2);
assert.equal(JSON.parse(invalid.stderr).code, 'UNSUPPORTED_FEATURE');
console.log('CLI executable smoke checks passed.');
