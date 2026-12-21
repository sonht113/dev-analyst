import { describe, expect, it } from 'vitest';
import type { OrderStatus } from '../../types';
import { assessShipment, suggestShipment } from './shipment';

function order(id: number, total: number, status: OrderStatus = 'pending') {
  return { id, total, status };
}

describe('assessShipment', () => {
  it.each([0, 1, 2, 3, 4])('checks batch size %i', (count) => {
    const orders = Array.from({ length: count }, (_, i) => order(i + 1, 1000));
    expect(assessShipment(orders)).toMatchObject({
      count,
      eligible: count === 2 || count === 3,
      overCount: count > 3,
    });
  });

  it('allows the exact limit and rejects an extra yen', () => {
    expect(assessShipment([order(1, 45000), order(2, 55000)])).toMatchObject({
      eligible: true,
      total: 100000,
      overBudget: false,
    });
    expect(assessShipment([order(1, 45001), order(2, 55000)])).toMatchObject({
      eligible: false,
      total: 100001,
      overBudget: true,
    });
  });

  it('requires distinct pending orders', () => {
    const first = order(1, 5000);
    for (const other of [first, order(2, 800, 'cancelled'), order(3, 800, 'shipped')]) {
      expect(assessShipment([first, other]).eligible).toBe(false);
    }
  });
});

describe('suggestShipment', () => {
  it('selects up to three cheapest pending orders, breaking ties by id without reordering the table', () => {
    const orders = [
      order(5, 900),
      order(4, 600),
      order(3, 600),
      order(2, 600),
      order(1, 10, 'shipped'),
    ];
    expect(suggestShipment(orders)).toEqual([2, 3, 4]);
    expect(orders.map(({ id }) => id)).toEqual([5, 4, 3, 2, 1]);
  });

  it('stops at the budget and never suggests a single order', () => {
    expect(suggestShipment([order(1, 50000), order(2, 50000), order(3, 60000)])).toEqual([1, 2]);
    expect(suggestShipment([order(1, 50000), order(2, 50001)])).toEqual([]);
  });
});
