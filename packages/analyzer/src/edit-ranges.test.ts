import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { analyzerOptionsSchema } from './analysis-options.js';
import { editRanges } from './edit-ranges.js';
import { instrumentReactSource } from './instrumentation.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

const card =
  'export function Card({title:label,note}){return <article><h2>{label}</h2><p>{note}</p></article>}';
async function inspect(
  calls: string,
  tag = 'h2',
  title = '保存',
  instance?: { index: number; total: number },
) {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-ranges-'));
  roots.push(root);
  await mkdir(join(root, 'src'));
  const parent =
    'import {Card} from "./Card"; export function App(){return <main>' + calls + '</main>}';
  async function site(code: string, file: string, tag: string) {
    await writeFile(join(root, file), code);
    const match = instrumentReactSource(
      code,
      file,
      '/__devanalyst/mapping-runtime.js',
    ).manifest.sites.find((value) => value.tag === tag);
    if (!match) throw new Error('Missing fixture site');
    return match.source;
  }
  const sources = await Promise.all([
    site(card, 'src/Card.tsx', tag),
    site(parent, 'src/App.tsx', 'main'),
  ]);
  const result = await editRanges(
    analyzerOptionsSchema.parse({
      workspaceRoot: root,
      source: { include: ['src/**'], exclude: [] },
    }),
    sources,
    { instance, digest: createHash('sha256').update(title).digest('hex') },
  );
  return result.options.map(({ kind, source }) => [
    kind,
    source.file,
    parent.slice((source.start?.column ?? 1) - 1, (source.end?.column ?? 1) - 1),
  ]);
}
it('follows an aliased direct prop across a real import and offers the specific JSX call', async () => {
  expect(await inspect('<Card title="入力"/><Card title="保存"/>')).toEqual([
    ['prop', 'src/App.tsx', 'title="保存"'],
    ['usage', 'src/App.tsx', '<Card title="保存"/>'],
  ]);
});
it('allows choosing the title from the card root using bounded sibling evidence', async () => {
  expect(
    await inspect('<Card title="入力"/><Card title="保存" note="ok"/>', 'article', '', {
      index: 1,
      total: 2,
    }),
  ).toEqual([
    ['prop', 'src/App.tsx', 'title="保存"'],
    ['prop', 'src/App.tsx', 'note="ok"'],
    ['usage', 'src/App.tsx', '<Card title="保存" note="ok"/>'],
  ]);
});
it('omits ambiguous, contradictory, private and indirect targets', async () => {
  expect(await inspect('<Card title="保存"/><Card title="保存"/>')).toEqual([]);
  expect(
    await inspect('<Card title="入力"/><Card title="保存"/>', 'h2', '保存', { index: 0, total: 2 }),
  ).toEqual([]);
  expect(await inspect('<aside data-private><Card title="保存"/></aside>')).toEqual([]);
  expect((await inspect('<Card title="保存" {...other}/>')).map((item) => item[0])).toEqual([
    'usage',
  ]);
  expect((await inspect('<Card title={data.title}/>')).map((item) => item[0])).toEqual(['usage']);
});
