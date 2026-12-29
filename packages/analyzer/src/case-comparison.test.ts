import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { afterEach, expect, it } from 'vitest';
import { caseComparisonSchema } from '@devanalyst/core';
import { analyzerOptionsSchema } from './analysis-options.js';
import { analyzeTestTargets } from './test-targets.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
type Row = readonly [input: unknown[], expected: unknown];
/** Run the fixture for real, so an inferred result is never trusted on its own. */
function execute(code: string, other: Record<string, string>): Record<string, unknown> {
  const exports = {};
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    require: (path: string) => execute(other[path.replace('./', 'src/') + '.ts'] ?? '', other),
  });
  return exports;
}
async function compare(
  name: string,
  code: string,
  rows: readonly Row[],
  other: Record<string, string> = {},
) {
  const workspaceRoot = await mkdtemp(join(tmpdir(), 'devanalyst-compare-'));
  roots.push(workspaceRoot);
  const file = 'src/rules.ts';
  for (const [path, text] of Object.entries({ [file]: code, ...other })) {
    await mkdir(dirname(join(workspaceRoot, path)), { recursive: true });
    await writeFile(join(workspaceRoot, path), text);
  }
  const before = code.slice(0, code.indexOf('function ' + name) + 9).split('\n');
  const start = { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
  const { comparison, targets } = await analyzeTestTargets(
    analyzerOptionsSchema.parse({ workspaceRoot, source: { include: ['**/*'] } }),
    [{ file, start, end: null }],
    true,
    rows.map(([input, expected], index) => ({
      id: 'M' + (index + 1),
      input: JSON.stringify(input),
      expected: JSON.stringify(expected),
    })),
  );
  if (!comparison) throw Error('No comparison for ' + targets[0]?.kind);
  // The browser accepts only this shape.
  caseComparisonSchema.parse({ ...comparison, target: crypto.randomUUID() });
  const subject = execute(code, other)[name];
  if (typeof subject !== 'function') throw Error('Missing export');
  for (const [index, { actual }] of comparison.cases.entries()) {
    const real: unknown = Reflect.apply(subject, undefined, rows[index]?.[0] ?? []);
    if (actual !== undefined)
      expect(actual, name + ' ' + index).toBe(Object.is(real, -0) ? '-0' : JSON.stringify(real));
  }
  return { ...comparison, states: comparison.cases.map((item) => item.state) };
}

const approve: Row[] = [
  [[99_999_999], false],
  [[100_000_000], true],
  [[100_000_001], true],
];
it('names the operator and position when only the exact limit differs', async () => {
  const source = (op: string) =>
    `export function approve(amount: number): boolean {\n  return amount ${op} 100_000_000;\n}`;
  expect(await compare('approve', source('>'), approve)).toMatchObject({
    states: ['match', 'differ', 'match'],
    cases: [{ actual: 'false' }, { id: 'M2', actual: 'false' }, { actual: 'true' }],
    findings: [
      {
        kind: 'boundary',
        source: { file: 'src/rules.ts', start: { line: 2, column: 10 } },
        text: 'amount > 100_000_000',
        operator: '>',
        replacement: '>=',
        operands: [{ left: 100_000_000, right: 100_000_000, outcome: false }],
        cases: ['M2'],
      },
    ],
    gaps: [],
    limited: false,
  });
  expect(await compare('approve', source('>='), approve)).toMatchObject({
    states: ['match', 'match', 'match'],
    findings: [],
    gaps: [],
  });
});

it('reports a limit that matching cases never reach', async () => {
  const code = 'export function approve(amount: number) { return 100 < amount; }';
  const away: Row[] = [
    [[99], false],
    [[101], true],
  ];
  expect(await compare('approve', code, away)).toMatchObject({
    states: ['match', 'match'],
    findings: [],
    gaps: [{ text: '100 < amount', operator: '<', value: 100 }],
  });
  expect((await compare('approve', code, [...away, [[100], false]])).gaps).toEqual([]);
});

it('recognizes a reversed condition only when several values support it', async () => {
  const code = 'export function approve(amount: number) { return amount < 100_000_000; }';
  expect(await compare('approve', code, approve)).toMatchObject({
    states: ['differ', 'differ', 'differ'],
    findings: [{ kind: 'inverse', operator: '<', cases: ['M1', 'M2', 'M3'] }],
  });
  expect(await compare('approve', code, approve.slice(0, 1))).toMatchObject({
    findings: [{ kind: 'value', cases: ['M1'] }],
  });
  const flag =
    'export function label(locked: boolean): string { if (!locked) return "closed"; return "open"; }';
  expect(
    await compare('label', flag, [
      [[true], 'closed'],
      [[false], 'open'],
    ]),
  ).toMatchObject({ findings: [{ kind: 'inverse', text: 'locked', cases: ['M1', 'M2'] }] });
});

it('finds an input that the approved answers need and the source ignores', async () => {
  const rows: Row[] = [
    [[{ amount: 200, note: 'a' }, 'manager'], true],
    [[{ amount: 200, note: 'a' }, 'staff'], false],
    [[{ amount: 50, note: 'b' }, 'manager'], false],
  ];
  const source = (guard: string) =>
    `type Request = { amount: number; note: string };
export function approve(request: Request, role: 'manager' | 'staff'): boolean {
  return request.amount >= 100${guard};
}`;
  const { findings, states } = await compare('approve', source(''), rows);
  expect(states).toEqual(['match', 'differ', 'match']);
  // `note` also varies, but no approved answer depends on it.
  expect(findings).toEqual([
    {
      kind: 'unused',
      input: 'role',
      source: expect.objectContaining({ start: { line: 2, column: 43 } }),
      cases: ['M2'],
    },
  ]);
  expect(await compare('approve', source(" && role === 'manager'"), rows)).toMatchObject({
    states: ['match', 'match', 'match'],
    findings: [],
  });
});

it('finds the list values that a filter lets through', async () => {
  const code = `type Order = { status: 'pending' | 'approved' | 'shipped' | 'cancelled'; total: number };
export function revenue(orders: readonly Order[]): number {
  return orders.filter((order) => order.status !== 'cancelled').reduce((sum, order) => sum + order.total, 0);
}`;
  const order = (status: string, total: number) => ({ status, total });
  const rows: Row[] = [
    [[[]], 0],
    [[[order('shipped', 50)]], 50],
    [[[order('pending', 200)]], 0],
    [[[order('pending', 200), order('approved', 30), order('shipped', 50)]], 50],
    [[[order('cancelled', 900)]], 0],
  ];
  const { findings, cases } = await compare('revenue', code, rows);
  expect(cases.map((item) => item.actual)).toEqual(['0', '50', '200', '280', '0']);
  expect(findings).toMatchObject([
    {
      kind: 'value',
      text: "order.status !== 'cancelled'",
      operator: '!==',
      operands: [
        { left: 'pending', right: 'cancelled', outcome: true },
        { left: 'approved', right: 'cancelled', outcome: true },
      ],
      cases: ['M3', 'M4'],
    },
  ]);
  const one = rows.filter((_, index) => index !== 3);
  expect((await compare('revenue', code, one)).findings).toMatchObject([
    { operands: [{ left: 'pending' }], cases: ['M3'] },
  ]);
});

it('does not offer a change that would break a matching case', async () => {
  const code = 'export function fee(amount: number) { if (amount > 100) return 20; return 10; }';
  const { states, findings } = await compare('fee', code, [
    [[101], 20],
    [[50], 10],
    [[60], 15],
  ]);
  expect(states).toEqual(['match', 'match', 'differ']);
  expect(findings).toEqual([]);
});

it('follows helpers, constants, enums and lists, and names other files by position only', async () => {
  const code = `import { LIMIT, reached } from './limits';
enum Role { Staff = 'staff', Manager = 'manager' }
const approvers = [Role.Manager];
export function approve(amount: number, role: 'staff' | 'manager'): boolean {
  return approvers.includes(role) && reached(amount) && amount > -LIMIT;
}`;
  const other = {
    'src/limits.ts':
      'export const LIMIT = 100;\nexport function reached(n: number) { return n > LIMIT; }',
  };
  const { states, findings, cases } = await compare(
    'approve',
    code,
    [
      [[100, 'manager'], true],
      [[101, 'manager'], true],
      [[101, 'staff'], false],
    ],
    other,
  );
  expect(states, JSON.stringify(cases)).toEqual(['differ', 'match', 'match']);
  expect(findings).toMatchObject([
    {
      kind: 'boundary',
      source: { file: 'src/limits.ts', start: { line: 2, column: 45 } },
      replacement: '>=',
    },
  ]);
  expect(findings[0]).not.toHaveProperty('text');
});

it('keeps unsupported syntax and exhausted budgets unknown', async () => {
  const code =
    'export function share(value: number): string { return `${Math.round(value * 100)}%`; }';
  expect(await compare('share', code, [[[0.5], '50%']])).toEqual({
    states: ['unknown'],
    cases: [
      {
        id: 'M1',
        state: 'unknown',
        stop: {
          source: expect.objectContaining({ file: 'src/rules.ts' }),
          text: '`${Math.round(value * 100)}%`',
        },
      },
    ],
    findings: [],
    gaps: [],
    limited: false,
  });
});

it('compares records without regard to key order and distinguishes negative zero', async () => {
  const code =
    'export function pair(a: number): { low: number; high: number } { return { high: a, low: a * 0 }; }';
  expect(
    await compare('pair', code, [
      [[1], { low: 0, high: 1 }],
      [[-1], { low: 0, high: -1 }],
      [[2], { low: 0, high: 3 }],
    ]),
  ).toMatchObject({
    states: ['match', 'differ', 'differ'],
    findings: [],
  });
});
