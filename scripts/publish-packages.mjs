/**
 * Publishes the release-tagged @devanalyst/* packages to npm.
 *
 * Usage: node scripts/publish-packages.mjs --release-tag v0.1.0-beta.4 [--dry-run]
 *
 * - Packages whose version equals the tag are packed with pnpm (workspace:* becomes the exact
 *   version) and uploaded with the npm CLI, which authenticates through npm trusted publishing
 *   (GitHub Actions OIDC) and generates provenance. No token is read or stored here.
 * - Versions already on the registry are skipped, so a partially failed release can be re-run.
 * - Any other publishable package must already be on the registry; an unreleased version
 *   without a matching tag fails the run instead of being published implicitly.
 * - Dependencies are published before their dependents.
 * - A `-beta.` version also moves the `beta` tag, so `@beta` is never older than `latest`. Trusted
 *   publishing cannot move tags; the commands to run are printed when npm refuses.
 */
import console from 'node:console';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { readWorkspaces } from './check-boundaries.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const SCOPE = '@devanalyst/';
const TAG_PATTERN = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

/** @param {string} message @returns {never} */
function fail(message) {
  throw new Error(message);
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function record(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @param {readonly string[]} argv */
function parseArguments(argv) {
  let releaseTag = '';
  let dryRun = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--dry-run') dryRun = true;
    else if (argument === '--release-tag') releaseTag = argv[++index] ?? '';
    else fail(`Unknown argument: ${String(argument)}`);
  }
  const match = TAG_PATTERN.exec(releaseTag);
  if (!match?.[1]) fail('Pass --release-tag vMAJOR.MINOR.PATCH[-prerelease], e.g. v0.1.0-beta.4.');
  return { version: match[1], dryRun };
}

/**
 * @typedef {{name: string, version: string, directory: string, distTag: string, internal: string[]}} Release
 */

/** @returns {Promise<Release[]>} */
async function publishablePackages() {
  /** @type {Release[]} */
  const packages = [];
  for (const { directory, manifest } of await readWorkspaces(root)) {
    /** @type {unknown} */
    const metadata = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8'));
    if (!record(metadata) || metadata['private'] !== false || !manifest.name.startsWith(SCOPE))
      continue;
    const version = metadata['version'];
    if (typeof version !== 'string') fail(`${manifest.name}: missing version`);
    const publishConfig = metadata['publishConfig'];
    const configuredTag = record(publishConfig) ? publishConfig['tag'] : undefined;
    const distTag = typeof configuredTag === 'string' ? configuredTag : 'latest';
    const internal = Object.keys(manifest.dependencies ?? {}).filter((name) =>
      name.startsWith(SCOPE),
    );
    packages.push({ name: manifest.name, version, directory, distTag, internal });
  }
  return packages;
}

/** @param {readonly Release[]} packages @returns {Release[]} */
function dependencyOrder(packages) {
  const byName = new Map(packages.map((item) => [item.name, item]));
  /** @type {Release[]} */
  const ordered = [];
  const state = new Map();
  /** @param {Release} item */
  const visit = (item) => {
    if (state.get(item.name) === 'done') return;
    if (state.get(item.name) === 'visiting') fail(`Dependency cycle at ${item.name}`);
    state.set(item.name, 'visiting');
    for (const dependency of item.internal) {
      const target = byName.get(dependency);
      if (target) visit(target);
    }
    state.set(item.name, 'done');
    ordered.push(item);
  };
  for (const item of packages) visit(item);
  return ordered;
}

/** @param {string} name @param {string} version @returns {boolean} */
function isPublished(name, version) {
  const result = spawnSync('npm', ['view', `${name}@${version}`, 'version', '--json'], {
    encoding: 'utf8',
    shell: false,
  });
  if (result.status === 0) return result.stdout.trim().length > 0;
  if (`${result.stdout}${result.stderr}`.includes('E404')) return false;
  return fail(`${name}@${version}: registry lookup failed (exit ${String(result.status)}).`);
}

/** @param {string} name @returns {string} */
function betaVersion(name) {
  const result = spawnSync('npm', ['view', name, 'dist-tags.beta'], {
    encoding: 'utf8',
    shell: false,
  });
  return result.status === 0 ? result.stdout.trim() : '';
}

/** @param {Release} item @param {boolean} dryRun */
async function publish(item, dryRun) {
  const destination = await mkdtemp(join(tmpdir(), 'devanalyst-release-'));
  try {
    const packed = spawnSync('pnpm', ['pack', '--pack-destination', destination], {
      cwd: item.directory,
      encoding: 'utf8',
      shell: false,
    });
    if (packed.status !== 0) fail(`${item.name}: pnpm pack failed\n${packed.stderr}`);
    const archive = (await readdir(destination)).find((file) => file.endsWith('.tgz'));
    if (!archive) fail(`${item.name}: package archive missing`);
    const args = ['publish', join(destination, archive), '--access', 'public'];
    args.push('--tag', item.distTag);
    if (dryRun) args.push('--dry-run');
    const published = spawnSync('npm', args, { stdio: 'inherit', shell: false });
    if (published.status !== 0) fail(`${item.name}@${item.version}: npm publish failed.`);
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
}

const { version, dryRun } = parseArguments(process.argv.slice(2));
const packages = dependencyOrder(await publishablePackages());
const selected = packages.filter((item) => item.version === version);
if (selected.length === 0) fail(`No publishable package has version ${version}.`);

/** @type {Release[]} */
const pending = [];
for (const item of packages) {
  const exists = isPublished(item.name, item.version);
  if (item.version !== version) {
    if (!exists)
      fail(
        `${item.name}@${item.version} is not on npm and does not match the release tag v${version}.`,
      );
    console.log(`skip ${item.name}@${item.version} (not part of v${version}, already published)`);
  } else if (exists) console.log(`skip ${item.name}@${item.version} (already published)`);
  else pending.push(item);
}

for (const item of pending) {
  console.log(
    `${dryRun ? 'dry-run' : 'publish'} ${item.name}@${item.version} --tag ${item.distTag}`,
  );
  await publish(item, dryRun);
}
if (version.includes('-beta.') && !dryRun) {
  /** @type {string[]} */
  const refused = [];
  for (const item of selected) {
    if (item.distTag === 'beta' || betaVersion(item.name) === version) continue;
    const args = ['dist-tag', 'add', `${item.name}@${version}`, 'beta'];
    if (spawnSync('npm', args, { stdio: 'inherit', shell: false }).status !== 0)
      refused.push(`npm ${args.join(' ')}`);
  }
  if (refused.length)
    console.warn(`The beta tag was not moved. Run in your terminal:\n${refused.join('\n')}`);
}
console.log(
  pending.length === 0
    ? `Nothing to publish for v${version}.`
    : `${dryRun ? 'Dry-run completed' : 'Published'} ${pending.length} package(s) for v${version}.`,
);
