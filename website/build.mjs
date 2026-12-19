import assert from 'node:assert/strict';
import console from 'node:console';
import { cp, lstat, mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { readChangelog } from '../scripts/changelog.mjs';
import { guides } from './guides.mjs';
import { renderChangelog, renderGuide, renderHome } from './templates.mjs';

const website = await realpath(fileURLToPath(new URL('.', import.meta.url)));
const output = join(website, 'dist');
const assetSource = join(website, 'assets');
const assetFiles = await readdir(assetSource, { withFileTypes: true });
const releases = await readChangelog();
const pages = new Map([
  ['index.html', renderHome()],
  ['changelog/index.html', renderChangelog(releases)],
  ...guides.map((guide) => [`guide/${guide.slug}/index.html`, renderGuide(guide)]),
]);
const css = await readFile(join(assetSource, 'site.css'), 'utf8');
const searchIndex = guides.flatMap(({ slug, title, description, sections, group }) => {
  const href = `guide/${slug}/`;
  return [
    { href, title, group, text: description },
    ...sections.map(({ id, title: section, body }) => ({
      href: `${href}#${id}`,
      title,
      section,
      group,
      text: body
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    })),
  ];
});

searchIndex.push(
  { href: 'changelog/', title: 'Changelog', group: 'Tra cứu', text: 'Lịch sử phát hành' },
  ...releases.map(({ version, groups }) => ({
    href: 'changelog/#v' + version,
    title: 'Changelog',
    section: version,
    group: 'Tra cứu',
    text: groups.flatMap(({ items }) => items).join(' '),
  })),
);

assert.equal(pages.size, guides.length + 2, 'Website routes must be unique');
const files = new Set([
  ...pages.keys(),
  ...assetFiles.filter((file) => file.isFile()).map((file) => `assets/${file.name}`),
  'assets/search.json',
]);
const idsByPage = new Map();
for (const [path, html] of pages) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, `Duplicate HTML id in ${path}`);
  idsByPage.set(path, new Set(ids));
}

function validateLinks(prefix) {
  const origin = 'https://devanalyst.example';
  const site = new URL(prefix, origin);

  function check(source, href) {
    const target = new URL(href, new URL(source.replace(/index\.html$/, ''), site));
    if (target.origin !== origin) return;
    assert(target.pathname.startsWith(prefix), `Link escapes the Pages site: ${source} → ${href}`);
    const path =
      target.pathname.slice(prefix.length) + (target.pathname.endsWith('/') ? 'index.html' : '');
    assert(files.has(path), `Missing target: ${source} → ${href}`);
    if (target.hash) {
      assert(
        idsByPage.get(path)?.has(decodeURIComponent(target.hash.slice(1))),
        `Missing anchor: ${source} → ${href}`,
      );
    }
  }

  for (const [path, html] of pages) {
    for (const [, href] of html.matchAll(/\b(?:href|src|poster)="([^"]+)"/g)) check(path, href);
  }
  for (const { href } of searchIndex) check('index.html', href);
  for (const [, href] of css.matchAll(/url\(['"]?([^'"\s)]+)['"]?\)/g))
    check('assets/site.css', href);
}

validateLinks('/');
validateLinks('/dev-analyst/');

const existingOutput = await lstat(output).catch((error) => {
  if (error.code === 'ENOENT') return undefined;
  throw error;
});
if (existingOutput) {
  assert(
    existingOutput.isDirectory() && !existingOutput.isSymbolicLink(),
    'Expected a real website/dist directory',
  );
  assert.equal(await realpath(output), output, 'The build output must resolve inside website');
  await rm(output, { recursive: true });
}
await mkdir(output);
await cp(assetSource, join(output, 'assets'), { recursive: true });
await writeFile(join(output, 'assets', 'search.json'), JSON.stringify(searchIndex), 'utf8');
await writeFile(join(output, '.nojekyll'), '');
for (const [path, html] of pages) {
  const destination = join(output, path);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, `${html}\n`, 'utf8');
}
console.log(
  `Built ${pages.size} pages and ${searchIndex.length} search entries in website/dist. Validated links at / and /dev-analyst/.`,
);
