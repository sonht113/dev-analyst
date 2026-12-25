import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { planMutants } from './mutations.js';

const changes = (source: string, name = 'subject') =>
  planMutants(source, 'src/a.ts', name).mutants.map(({ before, after }) => before + ' => ' + after);

it('mutates the selected function and its same-file helpers only', async () => {
  const source = await readFile('apps/playground-react/src/entities/order/selectors.ts', 'utf8');
  const { mutants, omitted } = planMutants(source, 'src/selectors.ts', 'activeRevenue');
  expect(omitted).toBe(0);
  expect(mutants.map(({ id, line, before, after }) => ({ id, line, before, after }))).toEqual(
    [
      {
        id: 'X1',
        line: 11,
        before: "(order) => order.status !== 'cancelled'",
        after: '(order) => true',
      },
      {
        id: 'X2',
        line: 11,
        before: "order.status !== 'cancelled'",
        after: "order.status === 'cancelled'",
      },
      {
        id: 'X3',
        line: 12,
        before: 'total + orderTotal(order)',
        after: 'total - orderTotal(order)',
      },
      {
        id: 'X4',
        line: 3,
        before: 'order.quantity * order.unitPrice',
        after: 'order.quantity / order.unitPrice',
      },
    ].map((item) => expect.objectContaining(item)),
  );
  for (const { code } of mutants) {
    expect(code).not.toBe(source);
    expect(code).toContain("order.status === 'pending'");
  }
});

it('covers boundaries, guards, negation and literals', () => {
  expect(
    changes(
      'export function subject(n: number, ok: boolean) { if (n > 100 && !ok) return true; return n <= 1; }',
    ),
  ).toEqual([
    'n > 100 && !ok => false',
    'n > 100 && !ok => n > 100 || !ok',
    'n > 100 => n >= 100',
    '!ok => ok',
    'true => false',
    'n <= 1 => n < 1',
  ]);
});

it('ignores types, text concatenation and unrelated or missing functions', () => {
  const source =
    "const other = (n: number) => n > 1;\nexport const subject = (a: string, b: Array<true>) => a + '!' + b.length;";
  expect(changes(source)).toEqual([]);
  expect(changes(source, 'missing')).toEqual([]);
  expect(changes('export const subject = (a?: number, b = 1) => (a ?? b) + 1;')).toEqual([
    '(a ?? b) + 1 => (a ?? b) - 1',
  ]);
});

it('bounds the plan and reports what it left out', () => {
  const body = Array.from({ length: 20 }, (_, i) => 'n === ' + i).join(' || ');
  const { mutants, omitted } = planMutants(
    'export const subject = (n: number) => ' + body,
    'a.ts',
    'subject',
  );
  expect(mutants).toHaveLength(12);
  expect(omitted).toBe(27);
});
