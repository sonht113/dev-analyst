import assert from 'node:assert/strict';
import process from 'node:process';
import { readChangelog } from './changelog.mjs';

const tag = process.argv[2];
const release = (await readChangelog()).find(({ version }) => 'v' + version === tag);
assert(release, 'No changelog notes for ' + (tag ?? 'the requested release'));
process.stdout.write(release.notes + '\n');
