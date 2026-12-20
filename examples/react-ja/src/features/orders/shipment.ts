import type { Order } from '../../types';

export const MIN_ORDERS = 2;
export const MAX_ORDERS = 3;
export const SHIPMENT_LIMIT = 100_000;

type ShipmentOrder = Pick<Order, 'id' | 'status' | 'total'>;

// 一括発送の上限は値引き・税・送料を反映した請求額で判定する。
export function assessShipment(orders: readonly ShipmentOrder[]) {
  const count = orders.length;
  const total = orders.reduce((sum, order) => sum + order.total, 0);
  const overCount = count > MAX_ORDERS;
  const overBudget = total > SHIPMENT_LIMIT;
  const eligible =
    count >= MIN_ORDERS &&
    !overCount &&
    !overBudget &&
    orders.every((order) => order.status === 'pending') &&
    new Set(orders.map((order) => order.id)).size === count;
  return { count, total, overCount, overBudget, eligible };
}

// 少額順なら予算内で最大件数を選べる。同額の場合は注文番号順。
export function suggestShipment(orders: readonly ShipmentOrder[]): number[] {
  const pending = orders
    .filter((order) => order.status === 'pending')
    .sort((a, b) => a.total - b.total || a.id - b.id);
  const ids: number[] = [];
  let total = 0;
  for (const order of pending) {
    if (ids.length === MAX_ORDERS || total + order.total > SHIPMENT_LIMIT) break;
    ids.push(order.id);
    total += order.total;
  }
  return ids.length >= MIN_ORDERS ? ids : [];
}
