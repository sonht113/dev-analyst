import { AsyncStatus } from '../components/AsyncStatus';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { OrderStatusFilter } from '../features/orders/components/OrderStatusFilter';
import { OrderTable } from '../features/orders/components/OrderTable';
import { useOrderList } from '../features/orders/hooks/useOrderList';
export function OrderListPage() {
  const {
    user,
    status,
    orders,
    loading,
    error,
    reload,
    action,
    setAction,
    busy,
    message,
    selectStatus,
    handleConfirm,
  } = useOrderList();
  return (
    <section>
      <h1>注文履歴</h1>

      <OrderStatusFilter status={status} onChange={selectStatus} />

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
            <div className="table-scroll">
              <OrderTable orders={orders} role={user?.role} onAction={setAction} busy={busy} />
            </div>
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
