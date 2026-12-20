import { http } from '../lib/http';
import type { CreateOrderInput, Order, OrderStatus } from '../types';

export async function getOrders(status: OrderStatus | '', signal?: AbortSignal): Promise<Order[]> {
  const { data } = await http.get<Order[]>('/orders', {
    params: { status: status || undefined },
    signal,
  });
  return data;
}

export async function getOrder(id: number, signal?: AbortSignal): Promise<Order> {
  const { data } = await http.get<Order>(`/orders/${id}`, { signal });
  return data;
}

export async function createOrder(input: CreateOrderInput): Promise<Order> {
  const { data } = await http.post<Order>('/orders', input);
  return data;
}

export async function cancelOrder(id: number): Promise<Order> {
  const { data } = await http.patch<Order>(`/orders/${id}`, { status: 'cancelled' });
  return data;
}

/** 管理者のみ実行可能 */
export async function shipOrder(id: number): Promise<Order> {
  const { data } = await http.patch<Order>(`/orders/${id}`, { status: 'shipped' });
  return data;
}

export async function shipOrders(orderIds: readonly number[]): Promise<Order[]> {
  const { data } = await http.post<Order[]>('/orders/ship', { orderIds });
  return data;
}
