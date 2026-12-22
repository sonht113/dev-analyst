import { memo } from 'react';
import { OrderStatusBadge, orderTotal, type Order } from '@/entities/order';
import { formatDate, formatMoney } from '@/shared/lib';
import { Link } from '@/shared/router';
import { Avatar, Button } from '@/shared/ui';

interface OrderRowProps {
  order: Order;
  selected: boolean;
  onToggle: (id: number) => void;
  onEdit: (order: Order) => void;
}

export const OrderRow = memo(function OrderRow({
  order,
  selected,
  onToggle,
  onEdit,
}: OrderRowProps) {
  return (
    <tr data-testid={`order-row-${order.id}`} className={selected ? 'selected' : undefined}>
      <td>
        <input
          aria-label={`注文を選択: ${order.id}`}
          type="checkbox"
          checked={selected}
          onChange={() => onToggle(order.id)}
        />
      </td>
      <td>
        <Link className="order-number" to={`/orders/${order.id}`}>
          #{order.id}
        </Link>
        <p className="muted">
          {order.product}
          {order.priority && <span className="priority">● 優先</span>}
        </p>
      </td>
      <td>
        <div className="customer">
          <Avatar name={order.customer} />
          <div>
            <strong>{order.customer}</strong>
            <small>サンプル顧客 · 日本</small>
          </div>
        </div>
      </td>
      <td className="muted">{formatDate(order.date)}</td>
      <td>
        <strong>{formatMoney(orderTotal(order))}</strong>
        <p className="muted">{order.quantity} 点</p>
      </td>
      <td>
        <OrderStatusBadge status={order.status} />
      </td>
      <td>
        <Button size="small" aria-label={`注文を編集: ${order.id}`} onClick={() => onEdit(order)}>
          編集
        </Button>
      </td>
    </tr>
  );
});
