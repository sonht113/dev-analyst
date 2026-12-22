import { orderTotal, statusLabels, type Order } from '@/entities/order';
import { downloadCsv } from '@/shared/lib';

/** Notes stay out of the export. */
export function exportOrders(orders: readonly Order[]): void {
  downloadCsv(
    'demo-orders.csv',
    ['注文番号', '顧客', '商品', '数量', '合計金額', 'ステータス'],
    orders.map((order) => [
      order.id,
      order.customer,
      order.product,
      order.quantity,
      orderTotal(order),
      statusLabels[order.status],
    ]),
  );
}
