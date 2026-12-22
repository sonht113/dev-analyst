import { http } from '@/shared/api';
import { isCount, isRecord, isText, listOf } from '@/shared/lib';
import { orderStatuses, type Order, type OrderPatch } from './model';

function isOrder(value: unknown): value is Order {
  return (
    isRecord(value) &&
    isCount(value['id']) &&
    isText(value['customerId']) &&
    isText(value['customer']) &&
    isText(value['productId']) &&
    isText(value['product']) &&
    isCount(value['quantity'], 99) &&
    isCount(value['unitPrice']) &&
    orderStatuses.some((status) => status === value['status']) &&
    typeof value['priority'] === 'boolean' &&
    isText(value['note'], 500) &&
    isText(value['date'], 10)
  );
}
const decode = (value: unknown) => listOf(value, 'orders', isOrder);

export async function fetchOrders(signal?: AbortSignal) {
  return decode(await http.get('/api/orders', signal));
}
export async function approveOrders(ids: readonly number[]) {
  return decode(await http.post('/api/orders/approve', { ids }));
}
export async function shipOrders(ids: readonly number[]) {
  return decode(await http.post('/api/orders/ship', { ids }));
}
export async function cancelOrders(ids: readonly number[]) {
  return decode(await http.post('/api/orders/cancel', { ids }));
}
export async function updateOrder(id: number, patch: OrderPatch) {
  return decode(await http.patch(`/api/orders/${id}`, patch));
}
export async function resetDemo() {
  return decode(await http.post('/api/demo/reset', {}));
}
