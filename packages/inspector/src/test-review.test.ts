import { expect, it } from 'vitest';
import type { TestPlan } from '@devanalyst/core';
import {
  answer,
  assessReview,
  callText,
  createReview,
  inputRows,
  quoted,
  reviewBlocker,
  safe,
  shown,
} from './test-review.js';

const plan: TestPlan = {
  parameters: [{ name: 'n', shape: { kind: 'number' } }],
  returns: ['number', 'boolean', 'string', 'null'],
  cases: [{ kind: 'base', rule: 0, input: '[1]', expected: 250 }],
  rules: [],
  partial: false,
  omitted: 0,
};
it('keeps the original expectation and excludes notes from the immutable confirmation', () => {
  const review = createReview(plan, 'sum', 'rev');
  const row = review.rows[0];
  if (!row) throw Error();
  review.edit(row, { note: 'PM requirement', expected: '50' });
  expect(row.original?.expected).toBe(250);
  expect(review.confirm()?.cases[0]?.expected).toBe('50');
  expect(JSON.stringify(review.locked)).not.toContain('PM');
  review.edit(row, { input: '[2]' });
  expect(review.locked).toBeUndefined();
  expect(review.confirm()).toBeUndefined();
  for (const expected of ['false', '0', '""', 'null']) {
    review.edit(row, { expected });
    expect(review.confirm()?.cases[0]?.expected).toBe(expected);
  }
  review.edit(row, { expected: '' });
  expect(review.confirm()).toBeUndefined();
});

it('puts manual cases first, merges equivalent arguments and blocks conflicts', () => {
  const review = createReview(plan, 'sum', 'rev');
  const row = review.add();
  if (!row) throw Error();
  review.edit(row, { input: '[ 1.0 ]', expected: '250' });
  expect(review.confirm()?.cases.map((c) => c.id)).toEqual([row.id]);
  review.edit(row, { expected: '50' });
  expect(assessReview(plan, review.rows).issues.get(row.id)).toBe('conflict');
  expect(review.confirm()).toBeUndefined();
  review.edit(row, { selected: false });
  expect(review.confirm()?.cases).toHaveLength(1);
  review.remove(row);
  expect(review.locked).toBeUndefined();
  for (let i = 0; i < 15; i++) review.add();
  expect(review.rows).toHaveLength(12);
});

it('names the cases that block confirmation, one problem at a time', () => {
  const review = createReview(plan, 'sum', 'rev');
  const [first] = review.rows;
  const second = review.add();
  if (!first || !second) throw Error();
  const why = () => reviewBlocker(plan, review.rows);
  review.edit(first, { expected: '' });
  review.edit(second, { input: '[2]', expected: ' ', selected: true });
  expect(why()).toEqual({ kind: 'missing', ids: [second.id, first.id] });
  // Text without quotes is the common mistake. Other invalid values stay generic.
  review.edit(second, { expected: ' ￥1 ' });
  expect(why()).toEqual({ kind: 'unquoted', ids: [second.id] });
  expect(quoted(second.expected, plan)).toBe('"￥1"');
  expect(quoted('"￥1"', plan)).toBeUndefined();
  expect(quoted('￥1', { ...plan, returns: ['number'] })).toBeUndefined();
  expect(quoted('my password', plan)).toBeUndefined();
  review.edit(second, { expected: '[' + '1'.repeat(200) });
  expect(why()).toEqual({ kind: 'invalid', ids: [second.id] });
  review.edit(second, { input: '[1]', expected: '1' });
  review.edit(first, { expected: '2' });
  expect(why()).toEqual({ kind: 'conflict', ids: [second.id, first.id] });
  // Equal cases merge on confirmation, so they do not block it.
  review.edit(first, { expected: '1' });
  expect(why()).toBeUndefined();
  expect(review.confirm()?.cases).toHaveLength(1);
  for (const row of review.rows) review.edit(row, { selected: false });
  expect(why()).toEqual({ kind: 'empty', ids: [] });
});

it('allows only the reserved address and URL of the generated samples', () => {
  for (const value of ['sample@example.com', 'https://example.com', 'Send to sample@example.com'])
    expect(safe(value)).toBe(true);
  for (const value of [
    'other@example.com',
    'my.sample@example.com',
    'sample@example.com.internal.test',
    'https://example.com.internal.test',
    'https://example.com/orders',
    'https://example.com:8080',
  ])
    expect(safe(value)).toBe(false);
});

it('rejects malformed, oversized or sensitive input and incorrect return types', () => {
  const review = createReview(
    {
      ...plan,
      parameters: [
        {
          name: 'items',
          shape: {
            kind: 'array',
            item: {
              kind: 'record',
              fields: { name: { kind: 'string' }, count: { kind: 'number' } },
            },
          },
        },
      ],
      returns: ['boolean'],
    },
    'check',
    'rev',
  );
  const row = review.rows[0];
  if (!row) throw Error();
  for (const input of [
    '[[{"name":"secret","count":1}]]',
    '[[{"name":"x"}]]',
    '[[{"name":"x","count":1,"extra":0}]]',
    '[[{"name":"x","count":1e999}]]',
    '[undefined]',
    ' '.repeat(5000),
    '[]',
  ]) {
    review.edit(row, { input, expected: 'true' });
    expect(review.confirm()).toBeUndefined();
  }
  review.edit(row, { input: '[[{"name":"test","count":0}]]', expected: '0' });
  expect(review.confirm()).toBeUndefined();
  review.edit(row, { expected: 'false' });
  expect(review.confirm()?.cases).toHaveLength(1);
});

it('validates every nested result field and normalizes approved records', () => {
  const review = createReview(
    {
      ...plan,
      returns: ['record'],
      resultShape: {
        kind: 'record',
        fields: { count: { kind: 'number' }, items: { kind: 'array', item: { kind: 'string' } } },
      },
      cases: [{ kind: 'base', rule: 0, input: '[1]', expectedJson: '{"count":1,"items":["a"]}' }],
    },
    'summary',
    'rev',
  );
  const row = review.rows[0];
  if (!row) throw Error();
  expect(review.confirm()?.cases[0]?.expected).toBe('{"count":1,"items":["a"]}');
  for (const expected of [
    '[]',
    '{"count":1}',
    '{"count":1,"items":[false]}',
    '{"count":1,"items":["secret"]}',
    '{"count":1,"items":[],"unreviewed":true}',
  ]) {
    review.edit(row, { expected });
    expect(review.confirm()).toBeUndefined();
  }
  review.edit(row, { expected: '{"items":[],"count":0}' });
  expect(review.confirm()?.cases[0]?.expected).toBe('{"count":0,"items":[]}');
});

it('accepts declared alternatives, omitted optional fields and free-form JSON only within limits', () => {
  const typed: TestPlan = {
    ...plan,
    parameters: [
      {
        name: 'row',
        shape: {
          kind: 'union',
          options: [
            {
              kind: 'record',
              fields: { id: { kind: 'string' }, note: { kind: 'string' } },
              optional: ['note'],
            },
            { kind: 'null' },
          ],
        },
      },
      { name: 'counts', shape: { kind: 'map', item: { kind: 'number' } } },
      { name: 'extra', shape: { kind: 'json' } },
    ],
    returns: ['record', 'array', 'null'],
  };
  const check = (input: unknown, expected: unknown = null) =>
    assessReview(typed, [
      {
        id: 'M1',
        selected: true,
        input: JSON.stringify(input),
        expected: JSON.stringify(expected),
        note: '',
        edited: true,
      },
    ]).ready;
  expect(check([{ id: 'a' }, { x: 1 }, { any: [1, null, 'b'] }], { total: 1 })).toBe(true);
  expect(check([null, {}, 'text'], [1])).toBe(true);
  for (const input of [
    [{ note: 'missing id' }, {}, 1],
    [{ id: 'a', other: 1 }, {}, 1],
    [null, { x: 'text' }, 1],
    [null, [], 1],
    [null, {}, { password: 'x' }],
    [null, {}, 'https://orders.example.com'],
  ])
    expect(check(input), JSON.stringify(input)).toBe(false);
  expect(check([null, {}, 1], 'text')).toBe(false);
  expect(check([null, {}, 1], { token: 'x' })).toBe(false);
});

it('accepts a text result without quotes and shows it the same way', () => {
  const text: TestPlan = { ...plan, returns: ['string'] };
  for (const [typed, stored] of [
    ['￥1', '"￥1"'],
    ['50', '"50"'],
    ['true', '"true"'],
    ['"￥1"', '"￥1"'],
    ['""', '""'],
    ['  ', ''],
  ] as const)
    expect(answer(typed, text)).toBe(stored);
  expect(shown('"￥1"', text)).toBe('￥1');
  expect(shown('"50"', text)).toBe('50');
  // Quotes stay when the plain text would mean something else.
  expect(shown('""', text)).toBe('""');
  expect(shown('" a"', text)).toBe('" a"');
  expect(shown('"50"', plan)).toBe('"50"');
  expect(answer('50', plan)).toBe('50');
  expect(answer('abc', { ...plan, returns: ['number'] })).toBe('abc');
  for (const value of ['"￥1"', '"50"', '""', '" a"', '"null"', '50', 'null'])
    expect(answer(shown(value, plan), plan)).toBe(value);
});

it('lists the fields that decide the result and groups a long run of equal records', () => {
  const orders: TestPlan = { ...plan, reads: ['status', 'quantity'] };
  const order = (status: string, quantity: number) => ({ id: 'sample', status, quantity });
  const lines = (value: unknown) => inputRows(JSON.stringify([value]), orders);
  expect(lines([])).toEqual([]);
  expect(lines([order('open', 2), { id: 'sample', status: 'open' }])).toEqual([
    { cells: ['open', '2'], count: 1 },
    { cells: ['open', '—'], count: 1 },
  ]);
  expect(lines(order('open', 2))).toEqual([{ cells: ['open', '2'], count: 1 }]);
  expect(lines([...Array.from({ length: 5 }, () => order('open', 1)), order('done', 1)])).toEqual([
    { cells: ['open', '1'], count: 5 },
    { cells: ['done', '1'], count: 1 },
  ]);
  expect(lines([order('x'.repeat(200), 1)])?.[0]?.cells[0]).toHaveLength(61);
  expect(lines([5])).toBeUndefined();
  expect(inputRows('[[', orders)).toBeUndefined();
  expect(inputRows('[1]', plan)).toBeUndefined();
  expect(callText('fee', '[50, true, "a"]')).toBe('fee(50, true, "a")');
  expect(callText('fee', '[50')).toBe('fee([50)');
});

it('keeps an approval while a note is written and adds a case at the end on request', () => {
  const review = createReview(plan, 'sum', 'rev');
  const [row] = review.rows;
  if (!row) throw Error();
  const locked = review.confirm();
  review.edit(row, { note: 'Ask the owner' });
  expect(review.locked).toBe(locked);
  expect(review.add(true)).toBe(review.rows.at(-1));
  expect(review.locked).toBeUndefined();
});
