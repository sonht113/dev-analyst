import { Link } from 'react-router-dom';
import { StatusBadge } from '../../../components/StatusBadge';
import type { Order } from '../../../types';
import { formatDateTime, formatYen } from '../../../utils/format';
export function RecentOrders({ orders }: { readonly orders: readonly Order[] }) {
  return (
    <div className="card">
      <div className="page-header">
        <h2>最近の注文</h2>
        <Link to="/orders">すべて表示</Link>
      </div>
      {orders.length === 0 ? (
        <p className="muted">注文はまだありません。</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>注文番号</th>
              <th>注文日時</th>
              <th>担当者</th>
              <th>金額</th>
              <th>状態</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>
                  <Link to={`/orders/${order.id}`}>#{order.id}</Link>
                </td>
                <td>{formatDateTime(order.createdAt)}</td>
                <td>{order.createdBy}</td>
                <td>{formatYen(order.total)}</td>
                <td>
                  <StatusBadge status={order.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
