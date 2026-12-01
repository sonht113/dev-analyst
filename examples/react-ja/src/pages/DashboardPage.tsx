import { Link } from 'react-router-dom';
import { AsyncStatus } from '../components/AsyncStatus';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { getDashboard } from '../services/dashboard';
import { formatDateTime, formatYen } from '../utils/format';

function greeting(hour: number): string {
  if (hour < 11) return 'おはようございます';
  if (hour < 18) return 'こんにちは';
  return 'こんばんは';
}

export function DashboardPage() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync((signal) => getDashboard(signal), []);

  return (
    <section>
      <div className="page-header">
        <h1>ダッシュボード</h1>
        <button type="button" onClick={reload} disabled={loading}>
          更新
        </button>
      </div>
      <p className="muted">
        {greeting(new Date().getHours())}、{user?.name}さん。
      </p>

      <AsyncStatus loading={loading && !data} error={error} onRetry={reload} />

      {data && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat__label">売上合計</span>
              <strong>{formatYen(data.totalSales)}</strong>
            </div>
            <div className="stat">
              <span className="stat__label">注文数</span>
              <strong>{data.orderCount}件</strong>
            </div>
            <div className="stat">
              <span className="stat__label">未処理の注文</span>
              <strong className={data.pendingCount > 0 ? 'text-warning' : undefined}>
                {data.pendingCount}件
              </strong>
            </div>
            <div className="stat">
              <span className="stat__label">在庫切れ商品</span>
              <strong>{data.outOfStock}点</strong>
            </div>
          </div>

          {data.outOfStock > 0 && (
            <div className="alert alert--warning">
              在庫切れの商品が{data.outOfStock}点あります。
              <Link to="/products">商品一覧で確認する</Link>
            </div>
          )}

          {data.pendingCount > 0 && user?.role === 'admin' && (
            <div className="alert alert--info">
              未処理の注文があります。
              <Link to="/orders?status=pending">発送処理へ進む</Link>
            </div>
          )}

          <div className="card">
            <div className="page-header">
              <h2>最近の注文</h2>
              <Link to="/orders">すべて表示</Link>
            </div>
            {data.recentOrders.length === 0 ? (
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
                  {data.recentOrders.map((order) => (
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
        </>
      )}
    </section>
  );
}
