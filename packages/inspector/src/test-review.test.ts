import { expect, it } from 'vitest';
import type { TestPlan } from '@devanalyst/core';
import { assessReview, createReview, safe } from './test-review.js';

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
