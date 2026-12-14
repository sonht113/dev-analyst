import { describe, expect, it } from 'vitest';
import type { ComponentCondition, ComponentEffect } from '@sonht113/core';
import { groupConditions, isMinor } from './component-view.js';

const source = { file: 'src/App.tsx', start: null, end: null };
const condition = (change: Partial<ComponentCondition>): ComponentCondition => ({
  kind: 'condition',
  effect: 'disabled',
  target: '<button>',
  branch: 'when',
  expression: 'busy',
  parts: null,
  notes: [],
  source,
  ...change,
});
const effect = (change: Partial<ComponentEffect>): ComponentEffect => ({
  type: 'state',
  text: 'setBusy(true)',
  owner: null,
  when: null,
  moment: 'start',
  response: null,
  affects: [],
  source,
  ...change,
});

describe('component view grouping', () => {
  it('joins conditions on the same expression and keeps the direction of each', () => {
    const groups = groupConditions([
      condition({}),
      condition({ effect: 'text', target: '同期', branch: 'unless' }),
      condition({ effect: 'part', expression: '!busy' }),
      condition({ expression: 'count > 3' }),
    ]);
    expect(
      groups.map(({ expression, members }) => [expression, members.map((item) => item.positive)]),
    ).toEqual([
      ['busy', [true, false, false]],
      ['count > 3', [true]],
    ]);
  });
  it('reads a negated list as the opposite effect', () => {
    const parts = { operator: 'all' as const, negated: true, items: ['a', 'b'] };
    const [group, ...others] = groupConditions([
      condition({ expression: '!ready', parts }),
      condition({ effect: 'part', expression: 'ready', parts: { ...parts, negated: false } }),
      condition({ effect: 'text', expression: 'ready', branch: 'unless', parts }),
    ]);
    expect(others).toEqual([]);
    // Disabled unless the list holds; shown when it holds.
    expect(group?.members.map((item) => item.positive)).toEqual([false, true, true]);
  });
  it('never joins filters, whose expressions read different items', () => {
    const filter = condition({ effect: 'filter', expression: 'item.active' });
    expect(groupConditions([filter, { ...filter, target: 'other' }])).toHaveLength(2);
  });
  it('treats only unread flags and cleared fields as minor', () => {
    for (const text of ['setBusy(true)', "setNotice('')", 'setItem(null)', 'reset()'])
      expect(isMinor(effect({ text }))).toBe(true);
    for (const change of [
      { text: 'setOrders(result.orders)' },
      { text: "setNotice('保存しました')" },
      { text: 'setSelected([])' },
      { text: 'setPage(1)' },
      { affects: ['Dialog'] },
      { type: 'api' as const, text: 'GET /api' },
    ])
      expect(isMinor(effect(change))).toBe(false);
  });
});
