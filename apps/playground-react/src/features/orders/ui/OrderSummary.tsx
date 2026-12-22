import { OrderStatusBadge, type Order } from '@/entities/order';
import { formatMoney } from '@/shared/lib';

export function OrderSummary({ order, quantity }: { order: Order; quantity: number }) {
  return (
    <div className="drawer-summary">
      <span>{order.customer}</span>
      <strong>{formatMoney(quantity * order.unitPrice)}</strong>
      <span>{order.product}</span>
      <p>
        <OrderStatusBadge status={order.status} />
      </p>
    </div>
  );
}
