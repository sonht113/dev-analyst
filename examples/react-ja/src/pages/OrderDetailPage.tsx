import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { AsyncStatus } from '../components/AsyncStatus';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import { useAsync } from '../hooks/useAsync';
import { errorMessage } from '../lib/http';
import { cancelOrder, getOrder } from '../services/orders';
import { formatDateTime, formatYen } from '../utils/format';

function wasJustCreated(state: unknown): boolean {
  return (
    typeof state === 'object' && state !== null && 'created' in state && state.created === true
  );
}

export function OrderDetailPage() {
  const { orderId } = useParams();
  const id = Number(orderId);
  const location = useLocation();
  const { data: order, loading, error, reload } = useAsync((signal) => getOrder(id, signal), [id]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  async function handleCancel() {
    setBusy(true);
    setActionError('');
    try {
      await cancelOrder(id);
      reload();
    } catch (cause) {
      setActionError(errorMessage(cause));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (!order)
    return (
      <section>
        <Link to="/orders">← 注文履歴へ戻る</Link>
        <AsyncStatus loading={loading} error={error} onRetry={reload} />
      </section>
    );

  return (
    <section>
      <Link to="/orders">← 注文履歴へ戻る</Link>

      {wasJustCreated(location.state) && (
        <p className="alert alert--success" role="status">
          ご注文ありがとうございます。注文番号は #{order.id} です。
        </p>
      )}
      {actionError && (
        <p className="alert alert--error" role="alert">
          {actionError}
        </p>
      )}

      <div className="card">
        <div className="page-header">
          <h1>注文 #{order.id}</h1>
          <StatusBadge status={order.status} />
        </div>
        <p className="muted">
          {formatDateTime(order.createdAt)}・担当：{order.createdBy}
          {order.couponCode && `・クーポン：${order.couponCode}`}
        </p>

        <table className="table">
          <thead>
            <tr>
              <th>商品</th>
              <th>単価</th>
              <th>数量</th>
              <th>小計</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => (
              <tr key={line.productId}>
                <td>
                  <Link to={`/products/${line.productId}`}>{line.name}</Link>
                </td>
                <td>{formatYen(line.price)}</td>
                <td>{line.quantity}</td>
                <td>{formatYen(line.price * line.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="summary">
          <dt>商品小計</dt>
          <dd>{formatYen(order.subtotal)}</dd>
          {order.discount > 0 && (
            <>
              <dt>クーポン割引</dt>
              <dd>−{formatYen(order.discount)}</dd>
            </>
          )}
          <dt>消費税</dt>
          <dd>{formatYen(order.tax)}</dd>
          <dt>送料</dt>
          <dd>{order.shipping === 0 ? '無料' : formatYen(order.shipping)}</dd>
          <dt className="summary__total">合計</dt>
          <dd className="summary__total">{formatYen(order.total)}</dd>
        </dl>

        {order.status === 'pending' ? (
          <button type="button" className="button--danger" onClick={() => setConfirming(true)}>
            この注文をキャンセル
          </button>
        ) : (
          <p className="muted">
            {order.status === 'shipped'
              ? 'この注文は発送済みのため、キャンセルできません。'
              : 'この注文はキャンセル済みです。'}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title="注文のキャンセル"
        message="この注文をキャンセルしますか？この操作は取り消せません。"
        confirmLabel="キャンセルする"
        danger
        busy={busy}
        onConfirm={handleCancel}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}
