import { Link } from 'react-router-dom';
import { StatusBadge } from '../../../components/StatusBadge';
import type { Order, Role } from '../../../types';
import { formatDateTime, formatYen } from '../../../utils/format';
import type { OrderAction } from '../types';
import { OrderActions } from './OrderActions';
export function OrderTable({
  orders,
  role,
  onAction: setAction,
  busy,
  selection,
}: {
  readonly orders: readonly Order[];
  readonly role: Role | undefined;
  readonly onAction: (action: OrderAction) => void;
  readonly busy: boolean;
  readonly selection?: {
    readonly ids: readonly number[];
    readonly onToggle: (id: number) => void;
  };
}) {
  return (
    <table className="table orders-table">
      <thead>
        <tr>
          {selection && <th scope="col">選択</th>}
          <th>注文番号</th>
          <th>金額</th>
          <th>状態</th>
          <th>注文日時</th>
          <th>担当者</th>
          <th>点数</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr key={order.id} className={selection?.ids.includes(order.id) ? 'order-selected' : ''}>
            {selection && (
              <td>
                <input
                  type="checkbox"
                  aria-label={`注文 #${order.id} を選択`}
                  checked={selection.ids.includes(order.id)}
                  disabled={busy || order.status !== 'pending'}
                  onChange={() => selection.onToggle(order.id)}
                />
              </td>
            )}
            <td>
              <Link to={`/orders/${order.id}`}>#{order.id}</Link>
            </td>
            <td>{formatYen(order.total)}</td>
            <td>
              <StatusBadge status={order.status} />
            </td>
            <td>{formatDateTime(order.createdAt)}</td>
            <td>{order.createdBy}</td>
            <td>{order.lines.reduce((sum, line) => sum + line.quantity, 0)}点</td>
            <td>
              <OrderActions order={order} role={role} onAction={setAction} busy={busy} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
