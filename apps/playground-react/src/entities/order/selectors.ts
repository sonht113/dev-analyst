import type { Order, OrderStatus } from './model';

export const orderTotal = (order: Order) => order.quantity * order.unitPrice;
export const isPending = (order: Order) => order.status === 'pending';

export function countByStatus(orders: readonly Order[], status: OrderStatus): number {
  return orders.filter((order) => order.status === status).length;
}
export function activeRevenue(orders: readonly Order[]): number {
  return orders
    .filter((order) => order.status !== 'cancelled')
    .reduce((total, order) => total + orderTotal(order), 0);
}
