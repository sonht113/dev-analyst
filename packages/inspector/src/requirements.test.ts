import { expect, it } from 'vitest';
import { reviewedCasesSchema, type TestPlan } from '@devanalyst/core';
import { appliesTo, readRequirements, requirementLabel } from './requirements.js';
import { createReview, validRun } from './test-review.js';

const markdown = [
  '# Đặc tả đơn hàng · bản nháp',
  '',
  'Giới thiệu chung.',
  '',
  '## REV-01 · v2 · sum',
  '',
  'Chỉ cộng số dương.',
  'Bỏ qua số âm.',
  '',
  '| Đầu vào | Kỳ vọng |',
  '| ------- | ------: |',
  '| `[[1, -2]]` | `1` |',
  '| `[[]]` | |',
  '',
  '```md',
  '## SAMPLE-01 · v1 · ignored',
  '```',
  '',
  '## REV-02 · v1 · src/sum.ts#sum',
  'Làm tròn kết quả.',
].join('\r\n');
const json = JSON.stringify({
  schema: 1,
  requirements: [
    {
      id: 'REV-01',
      version: 2,
      target: 'sum',
      rule: 'Chỉ cộng số dương. Bỏ qua số âm.',
      examples: [{ input: [[1, -2]], expected: 1 }, { input: [[]] }],
    },
    { id: 'REV-02', version: 1, target: 'src/sum.ts#sum', rule: 'Làm tròn kết quả.' },
  ],
});
const codes = (source: string) => readRequirements(source).issues.map((issue) => issue.code);
const rule = (id: string, rows: string, heading = ' · v1 · sum') =>
  `## ${id}${heading}\nRule\n\n| input | expected |\n| --- | --- |\n${rows}\n`;

it('reads the same requirements from Markdown and JSON', () => {
  const result = readRequirements('\uFEFF' + markdown);
  expect(result.issues).toEqual([]);
  expect(result).toEqual(readRequirements(json));
  expect(result.requirements.map(requirementLabel)).toEqual(['REV-01 v2', 'REV-02 v1']);
  expect(result.requirements[0]?.examples).toEqual([
    { input: '[[1,-2]]', expected: '1' },
    { input: '[[]]', expected: '' },
  ]);
  const [, qualified] = result.requirements;
  if (!qualified) throw Error();
  expect(appliesTo(qualified, 'src/sum.ts', 'sum')).toBe(true);
  expect(appliesTo(qualified, 'src/other.ts', 'sum')).toBe(false);
});

it('keeps escaped pipes and distinguishes null, false and an open expectation', () => {
  const rows = '| `["a\\|b"]` | `null` |\n| `["c"]` | false |\n| `["d"]` | |';
  expect(readRequirements(rule('A', rows)).requirements[0]?.examples).toEqual([
    { input: '["a|b"]', expected: 'null' },
    { input: '["c"]', expected: 'false' },
    { input: '["d"]', expected: '' },
  ]);
});

it('reports missing fields instead of importing part of a specification', () => {
  const good = rule('REV-01', '| `[1]` | `1` |');
  expect(codes(good + rule('REV-02', '| `[1]` | `1` |', ' · sum'))).toEqual(['version', 'target']);
  expect(readRequirements(good + rule('REV-02', '| 1 | 1 |')).requirements).toEqual([]);
  expect(codes('## REV-03')).toEqual(['version', 'target', 'rule']);
  expect(codes('## Rules\n| input | expected |\n| --- | --- |\n| [1] | 1 |')).toContain('version');
  expect(codes('| input | expected |\n| --- | --- |\n| [1] | 1 |')).toContain('example');
  for (const row of ['| [1] | oops |', '| [1] | 1 | 2 |', '| [1e999] | 1 |', '| [1] | 1e999 |'])
    expect(codes(rule('A', row)), row).toEqual(['example']);
  expect(codes(rule('user@example', '| [1] | 1 |'))).toEqual(['id']);
  expect(codes('Just text')).toEqual(['empty']);
  expect(codes('```\n' + good)).toEqual(['format']);
  expect(codes('x'.repeat(65537))).toEqual(['limit']);
});

it('rejects malformed JSON and misspelled keys', () => {
  expect(codes('{')).toEqual(['format']);
  expect(codes('[]')).toEqual(['format']);
  expect(codes('{"schema":2,"requirements":[]}')).toEqual(['format']);
  const base = { id: 'A', version: 1, target: 'sum', rule: 'Rule' };
  const read = (item: object) => codes(JSON.stringify({ schema: 1, requirements: [item] }));
  expect(read({ ...base, examples: [{ input: [1], expect: 1 }] })).toEqual(['example']);
  expect(read({ ...base, note: '' })).toEqual(['format']);
  expect(read({ ...base, version: '1' })).toEqual(['version']);
  expect(read({ ...base, examples: Array(13).fill({ input: [1] }) })).toEqual(['limit']);
});

it('finds duplicate IDs and contradictory answers regardless of key order', () => {
  const rows = '| `[{"a":1,"b":2}]` | `1` |';
  expect(codes(rule('REV-01', rows) + rule('rev-01', rows))).toEqual(['duplicate']);
  const result = readRequirements(
    rule('REV-01', rows) + rule('REV-02', '| `[{"b":2,"a":1}]` | `2` |'),
  );
  expect(result.issues).toMatchObject([{ code: 'conflict' }]);
  expect(result.issues[0]?.at).toMatch(/^REV-01 ↔ REV-02/);
});

const plan: TestPlan = {
  parameters: [{ name: 'n', shape: { kind: 'number' } }],
  returns: ['number'],
  cases: [
    { kind: 'base', rule: 0, input: '[1]', expected: 250 },
    { kind: 'branch', rule: 0, input: '[2]', expected: 9 },
  ],
  rules: [],
  partial: false,
  omitted: 0,
};
const imported = (label: string, input: string, expected: string) => ({
  label,
  rule: 'Private rule text',
  input,
  expected,
});

it('replaces inferred answers, keeps user cases and traces merged rules', () => {
  const review = createReview(plan, 'sum', 'rev');
  const [, second] = review.rows;
  if (!second) throw Error();
  review.edit(second, { expected: '7' });
  expect(
    review.applyRequirements([
      imported('REV-01 v1', '[1]', '50'),
      imported('REV-02 v3', '[ 1 ]', '50'),
    ]),
  ).toBe(true);
  expect(review.independent).toBe(true);
  const locked = review.confirm();
  expect(locked?.cases).toEqual([
    { id: 'M3', input: '[1]', expected: '50', requirements: ['REV-01 v1', 'REV-02 v3'] },
    { id: 'R2', input: '[2]', expected: '7' },
  ]);
  expect(reviewedCasesSchema.safeParse(locked?.cases).success).toBe(true);
  expect(JSON.stringify(locked)).not.toContain('Private');
  // A second import supersedes the first one.
  expect(review.applyRequirements([imported('REV-01 v2', '[1]', '60')])).toBe(true);
  expect(review.confirm()?.cases.map((c) => c.expected)).toEqual(['60', '7']);
});

it('drops the rule link once a value no longer comes from the specification', () => {
  const review = createReview(plan, 'sum', 'rev');
  review.applyRequirements([imported('REV-01 v1', '[1]', ''), imported('REV-02 v1', '[2]', '3')]);
  const [open, answered] = review.rows;
  if (!open || !answered) throw Error();
  expect(review.confirm()).toBeUndefined();
  review.edit(answered, { note: 'checked', selected: true });
  expect(answered.requirements).toEqual(['REV-02 v1']);
  review.edit(open, { expected: '4' });
  expect(open.requirements).toBeUndefined();
  expect(open.rule).toBeUndefined();
  expect(review.confirm()?.cases[0]).toEqual({ id: 'M3', input: '[1]', expected: '4' });
});

it('refuses an import over the case limit without changing the review', () => {
  const review = createReview(plan, 'sum', 'rev');
  const before = JSON.stringify(review.rows);
  const many = Array.from({ length: 13 }, (_, i) => imported('A v1', `[${i}]`, '1'));
  expect(review.applyRequirements(many)).toBe(false);
  expect(review.applyRequirements([])).toBe(false);
  expect(JSON.stringify(review.rows)).toBe(before);
  expect(review.independent).toBe(false);
});

it('preserves each imported example through merging, deselection, edits and removal', () => {
  const review = createReview(plan, 'sum', 'rev');
  review.applyRequirements(
    [
      imported('A v1', '[1]', '50'),
      imported('B v2', '[1]', '50'),
      imported('B v2', '[2]', '60'),
      imported('C v1', '[3]', ''),
    ],
    ['D v1'],
  );
  const [a, b, c, d] = review.rows;
  if (!a || !b || !c || !d) throw Error();
  review.edit(d, { selected: false });
  const locked = review.confirm();
  if (!locked) throw Error();
  const run = {
    passed: [a.id],
    failed: [],
    skipped: [c.id],
    observedAt: 1,
    branches: { missed: [], unmapped: 0, omitted: 0 },
  };
  expect(validRun(run, locked.cases)).toBe(true);
  expect(review.coverage(run)).toMatchObject({
    answered: 3,
    confirmed: 3,
    ran: 2,
    passed: 2,
    failed: 0,
    complete: false,
    emptyRules: ['D v1'],
    items: [
      { id: a.id, state: 'passed' },
      { id: a.id, state: 'passed' },
      { id: c.id, state: 'skipped' },
      { state: 'missing' },
    ],
  });
  review.remove(a);
  review.edit(b, { input: '[4]' });
  review.edit(c, { selected: false });
  expect(review.coverage(run)).toMatchObject({
    confirmed: 0,
    ran: 0,
    items: [
      { state: 'detached' },
      { state: 'detached' },
      { state: 'excluded' },
      { state: 'missing' },
    ],
  });
  review.applyRequirements([imported('A v2', '[1]', '51')]);
  expect(review.coverage()).toMatchObject({
    emptyRules: [],
    items: [{ label: 'A v2', state: 'unconfirmed' }],
  });
});

it('accepts only a complete partition of the reviewed IDs and bounded branch positions', () => {
  const review = createReview(plan, 'sum', 'rev');
  review.applyRequirements([imported('A v1', '[1]', '1'), imported('A v1', '[2]', '2')]);
  const locked = review.confirm();
  if (!locked) throw Error();
  const run = {
    passed: ['M3'],
    failed: ['M4'],
    skipped: [],
    observedAt: 1,
    branches: 'unavailable' as const,
  };
  expect(validRun(run, locked.cases)).toBe(true);
  expect(review.coverage(run)).toMatchObject({ complete: true, ran: 2, passed: 1, failed: 1 });
  for (const change of [
    { passed: [] },
    { failed: ['M3'] },
    { skipped: ['M4'] },
    { passed: ['M1'] },
    { observedAt: -1 },
    { branches: { omitted: 0, unmapped: 0, missed: [{ line: 0, column: 1 }] } },
    { branches: { omitted: 0, unmapped: 0, missed: Array(33).fill({ line: 1, column: 1 }) } },
    { branches: 'stale' },
  ])
    expect(validRun({ ...run, ...change }, locked.cases)).toBe(false);
});

it('keeps explicitly empty specifications and fully duplicate merges visible as gaps', () => {
  const review = createReview(plan, 'sum', 'rev');
  review.applyRequirements([imported('A v1', '[1]', '50')]);
  review.confirm();
  expect(review.coverage(undefined, true)).toMatchObject({
    gapCount: 1,
    ran: 0,
    items: [{ state: 'skipped' }],
  });
  review.applyRequirements([], ['A v2']);
  expect(review.locked).toBeUndefined();
  expect(review.coverage()).toMatchObject({
    gapCount: 1,
    complete: false,
    items: [],
    emptyRules: ['A v2'],
  });
});
