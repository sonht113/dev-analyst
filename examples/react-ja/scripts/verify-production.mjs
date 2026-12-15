import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { readdir, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const dist = resolve('dist');
const files = await readdir(dist, { recursive: true });
const markers = [
  'devanalyst-inspector',
  '__DEVANALYST',
  '/__devanalyst',
  'analysis-toggle',
  process.cwd(),
  process.cwd().replaceAll('\\', '/'),
];
let checked = 0;
for (const file of files) {
  if (!/\.(html|js|css|map)$/.test(file)) continue;
  const content = await readFile(join(dist, file), 'utf8');
  for (const marker of markers)
    assert.ok(!content.includes(marker), `${file} contains development marker ${marker}`);
  checked += 1;
}
assert.ok(checked > 0, 'No production assets found; run pnpm build first');
console.log(`Checked ${checked} production assets: no inspector markers or workspace paths.`);
