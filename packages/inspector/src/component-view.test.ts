import { describe, expect, it } from 'vitest';
import type { ComponentAction, ComponentCondition, ComponentEffect } from '@devanalyst/core';
import { groupConditions, isMinor, successOutcome, numericTranslation } from './component-view.js';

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
  payload: null,
  goesTo: null,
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
  describe('what an action does when its request succeeds', () => {
    const action = (effects: ComponentEffect[]): ComponentAction => ({
      kind: 'action',
      event: 'onClick',
      target: 'button',
      label: null,
      handler: 'save',
      when: null,
      effects,
      limited: false,
      source,
    });
    const api = effect({ type: 'api', text: 'POST /api/orders' });
    it('keeps branch-specific outcomes out of the shared success summary', () => {
      const cancel = effect({ text: 'showCancelled()', moment: 'after', when: 'cancel' });
      const ship = effect({ text: 'showShipped()', moment: 'after', when: '!cancel' });
      expect(successOutcome(action([api, cancel, ship]))).toBeUndefined();
    });
    it('prefers a navigation, then a visible change, then another step', () => {
      const go = effect({ type: 'navigation', text: '/orders', moment: 'after', goesTo: 'Orders' });
      const shown = effect({ text: 'setOrders(rows)', moment: 'after', affects: ['Table'] });
      const other = effect({ type: 'side-effect', text: 'alert(1)', moment: 'after' });
      expect(successOutcome(action([api, other, shown, go]))).toBe(go);
      expect(successOutcome(action([api, other, shown]))).toBe(shown);
      expect(successOutcome(action([api, other]))).toBe(other);
    });
    it('ignores minor steps, steps that run before the request ends, and actions without a request', () => {
      expect(
        successOutcome(action([api, effect({ text: 'setBusy(false)', moment: 'after' })])),
      ).toBe(undefined);
      expect(
        successOutcome(action([api, effect({ type: 'navigation', text: '/a', moment: 'error' })])),
      ).toBeUndefined();
      expect(
        successOutcome(action([effect({ type: 'navigation', text: '/a', moment: 'after' })])),
      ).toBeUndefined();
    });
  });
});

it('fills a single unambiguous numeric placeholder locally and refuses unrelated runtime strings', () => {
  const item = {
    kind: 'text' as const,
    id: 'a',
    component: 'App',
    source,
    text: '合計: {count} 件',
  };
  const screen = {
    language: 'vi' as const,
    state: 'READY' as const,
    completed: 1,
    total: 1,
    error: null,
    version: 1,
    texts: new Map([['a', { id: 'a', text: 'Tổng cộng {count} mục', origin: 'ai' as const }]]),
  };
  expect(numericTranslation('合計: 12 件', [item], screen)?.text).toBe('Tổng cộng 12 mục');
  expect(numericTranslation('合計: 12 件', [item, { ...item, id: 'b' }], screen)).toBeNull();
  expect(numericTranslation('合計: user12 件', [item], screen)).toBeNull();
  expect(numericTranslation('合計: 12 件です', [item], screen)).toBeNull();
});
