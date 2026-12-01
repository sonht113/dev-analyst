import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AsyncStatus } from '../components/AsyncStatus';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { errorMessage } from '../lib/http';
import { cancelOrder, getOrders, shipOrder } from '../services/orders';
import type { Order, OrderStatus } from '../types';
import { formatDateTime, formatYen, ORDER_STATUS_LABELS } from '../utils/format';

const STATUSES: readonly OrderStatus[] = ['pending', 'shipped', 'cancelled'];

type PendingAction = { readonly kind: 'cancel' | 'ship'; readonly order: Order };

export function OrderListPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = STATUSES.find((item) => item === params.get('status')) ?? '';
  const {
    data: orders,
    loading,
    error,
    reload,
  } = useAsync((signal) => getOrders(status, signal), [status]);
  const [action, setAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function selectStatus(next: OrderStatus | '') {
    setParams(next ? { status: next } : {}, { replace: true });
  }

  async function handleConfirm() {
    if (!action) return;
    setBusy(true);
    try {
      if (action.kind === 'cancel') {
        await cancelOrder(action.order.id);
        setMessage(`注文 #${action.order.id} をキャンセルしました。`);
      } else {
        await shipOrder(action.order.id);
        setMessage(`注文 #${action.order.id} を発送済みにしました。`);
      }
      reload();
    } catch (cause) {
      setMessage(errorMessage(cause));
    } finally {
      setBusy(false);
      setAction(null);
    }
  }

  return (
    <section>
      <h1>注文履歴</h1>

      <div className="tabs" role="tablist" aria-label="注文ステータス">
        <button
          type="button"
          role="tab"
          aria-selected={status === ''}
          onClick={() => selectStatus('')}
        >
          すべて
        </button>
        {STATUSES.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={status === item}
            onClick={() => selectStatus(item)}
          >
            {ORDER_STATUS_LABELS[item]}
          </button>
        ))}
      </div>

      {message && (
        <p className="alert alert--info" role="status">
          {message}
        </p>
      )}
      <AsyncStatus loading={loading} error={error} onRetry={reload} />

      {orders && !loading && (
        <div className="card">
          {orders.length === 0 ? (
            <p className="muted">該当する注文はありません。</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>注文番号</th>
                  <th>注文日時</th>
                  <th>担当者</th>
                  <th>点数</th>
                  <th>金額</th>
                  <th>状態</th>
                  <th>操作</th>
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
                    <td>{order.lines.reduce((sum, line) => sum + line.quantity, 0)}点</td>
                    <td>{formatYen(order.total)}</td>
                    <td>
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="actions">
                      {order.status === 'pending' && user?.role === 'admin' && (
                        <button type="button" onClick={() => setAction({ kind: 'ship', order })}>
                          発送済みにする
                        </button>
                      )}
                      {order.status === 'pending' && (
                        <button
                          type="button"
                          className="button--danger"
                          onClick={() => setAction({ kind: 'cancel', order })}
                        >
                          キャンセル
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <ConfirmDialog
        open={action !== null}
        title={action?.kind === 'ship' ? '発送処理' : '注文のキャンセル'}
        message={
          action?.kind === 'ship'
            ? `注文 #${action.order.id} を発送済みにします。よろしいですか？`
            : `注文 #${action?.order.id ?? ''} をキャンセルします。在庫は元に戻ります。`
        }
        confirmLabel={action?.kind === 'ship' ? '発送済みにする' : 'キャンセルする'}
        danger={action?.kind === 'cancel'}
        busy={busy}
        onConfirm={handleConfirm}
        onCancel={() => setAction(null)}
      />
    </section>
  );
}
