import type { Order } from '@/entities/order';

export interface OrdersState {
  orders: readonly Order[];
  phase: 'loading' | 'ready' | 'saving';
  error: string | null;
}
export type OrdersAction =
  | { type: 'load' }
  | { type: 'save' }
  | { type: 'received'; orders: readonly Order[] }
  | { type: 'failed'; error: string };

export const initialOrders: OrdersState = { orders: [], phase: 'loading', error: null };

export function ordersReducer(state: OrdersState, action: OrdersAction): OrdersState {
  switch (action.type) {
    case 'load':
      return { ...state, phase: 'loading', error: null };
    case 'save':
      return { ...state, phase: 'saving', error: null };
    case 'received':
      return { orders: action.orders, phase: 'ready', error: null };
    case 'failed':
      return { ...state, phase: 'ready', error: action.error };
  }
}
