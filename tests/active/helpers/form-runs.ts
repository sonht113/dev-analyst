import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { expect } from 'vitest';
import { analyzerOptionsSchema } from '../../../packages/analyzer/src/analysis-options.js';
import { analyzeTestTargets } from '../../../packages/analyzer/src/test-targets.js';
import { buildVitestDraft } from '@devanalyst/analyzer';
import { runVitest } from '../../../packages/server/src/test-runner.js';
import { assessReview } from '../../../packages/inspector/src/test-review.js';
import { formSources } from './form-fixtures.js';

// Real React Hook Form, yup, Ant Design, React, jsdom and Vitest.
export const refund = 'orders/[id]/RefundModal.tsx';
export const note = 'notes/NoteForm.tsx';
export let root = '';
export async function prepareForms() {
  root = await mkdtemp(resolve('apps/playground-react/.devanalyst-form-'));
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  for (const [file, code] of Object.entries(formSources)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), code);
  }
}
export const removeForms = () => rm(root, { recursive: true, force: true, maxRetries: 3 });

export async function draftFor(file: string) {
  const code = await readFile(join(root, file), 'utf8');
  const name = file.split('/').at(-1)?.replace('.tsx', '') ?? '';
  const declared = code.search(new RegExp('(?:const|function) ' + name + '\\b'));
  const before = code.slice(0, code.indexOf(name, declared)).split('\n');
  const { targets, plan } = await analyzeTestTargets(
    analyzerOptionsSchema.parse({ workspaceRoot: root, source: { include: ['**/*'] } }),
    [{ file, start: { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 }, end: null }],
    true,
  );
  const [target] = targets;
  if (!target || !plan) throw new Error('Missing form target');
  const rows = plan.cases.map((item, index) => ({
    id: 'R' + (index + 1),
    selected: true,
    input: item.input,
    expected: item.expectedJson ?? '',
    note: '',
    edited: false,
  }));
  const review = assessReview(plan, rows);
  expect([...review.issues]).toEqual([]);
  const id = randomUUID();
  const draft = buildVitestDraft({ ...target, id, via: [target.source] }, review.cases, {
    suite: name,
    cases: review.cases.map((item) => ({ id: item.id, title: 'case' })),
  });
  return { code, draft, target, plan };
}
async function run(
  file: string,
  draft: Awaited<ReturnType<typeof draftFor>>['draft'],
  code?: string,
) {
  const outcome = await runVitest(
    root,
    {
      stage: 'ready',
      target: randomUUID(),
      grant: randomUUID(),
      destination: null,
      ...draft,
      subject: file,
    },
    new AbortController().signal,
    () => Promise.resolve(true),
    code === undefined ? undefined : { code, timeout: 60000 },
  );
  return typeof outcome === 'string' ? outcome : outcome.failed;
}
export const expectedOf = (plan: Awaited<ReturnType<typeof draftFor>>['plan']) =>
  plan.cases.map((item) => {
    const expected: unknown =
      item.expectedJson === undefined ? null : JSON.parse(item.expectedJson);
    const [values]: unknown[] = JSON.parse(item.input);
    return [item.kind, values, expected];
  });
/** Every fault must fail at least one case. A few processes at a time also fit in CI machines. */
export async function faults(file: string, list: readonly (readonly [string | RegExp, string])[]) {
  const { code, draft } = await draftFor(file);
  await writeFile(join(root, draft.file), draft.code);
  const sources = list.map(([from, to]) => code.replace(from, to));
  expect(sources).not.toContain(code);
  // The unchanged source runs alone, as in the product, with coverage and the real time limit.
  expect(await run(file, draft)).toEqual([]);
  const outcomes: unknown[] = [];
  const queue = [...sources.entries()];
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift())
        outcomes[next[0]] = await run(file, draft, next[1]);
    }),
  );
  return outcomes;
}
