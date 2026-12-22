export type OrderStatus = 'pending' | 'approved' | 'shipped' | 'cancelled';
export const orderStatuses: readonly OrderStatus[] = [
  'pending',
  'approved',
  'shipped',
  'cancelled',
];
export interface Order {
  id: number;
  customerId: string;
  customer: string;
  productId: string;
  product: string;
  quantity: number;
  unitPrice: number;
  status: OrderStatus;
  priority: boolean;
  note: string;
  date: string;
}
/** Fields that can change while an order waits for approval. */
export interface OrderPatch {
  quantity: number;
  note: string;
  priority: boolean;
}
export const statusLabels: Record<OrderStatus, string> = {
  pending: '承認待ち',
  approved: '承認済み',
  shipped: '配送済み',
  cancelled: 'キャンセル済み',
};
