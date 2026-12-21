import { useSearchParams } from 'react-router-dom';
import { AsyncStatus } from '../components/AsyncStatus';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { OrderStatusFilter } from '../features/orders/components/OrderStatusFilter';
import { OrderTable } from '../features/orders/components/OrderTable';
import { ShipmentPanel } from '../features/orders/components/ShipmentPanel';
import { useOrderList } from '../features/orders/hooks/useOrderList';
import type { OrderStatus } from '../types';
import { formatYen } from '../utils/format';

const STATUSES: readonly OrderStatus[] = ['pending', 'shipped', 'cancelled'];

export function OrderListPage() {
  const [params, setParams] = useSearchParams();
  const status = STATUSES.find((item) => item === params.get('status')) ?? '';
  return (
    <section>
      <h1>注文履歴</h1>
      <OrderStatusFilter
        status={status}
        onChange={(next) => setParams(next ? { status: next } : {}, { replace: true })}
      />
      <OrderResults key={status} status={status} />
    </section>
  );
}

function OrderResults({ status }: { readonly status: OrderStatus | '' }) {
  const {
    user,
    orders,
    loading,
    error,
    reload,
    action,
    setAction,
    busy,
    message,
    actionError,
    selectedIds,
    shipment,
    suggestedIds,
    pendingCount,
    selectOrders,
    toggleOrder,
    reviewShipment,
    handleConfirm,
  } = useOrderList(status);
  const batchEnabled = user?.role === 'admin' && pendingCount > 0;
  const confirmation =
    action?.kind === 'batch'
      ? {
          title: '一括発送の確認',
          message: `注文 ${action.ids.map((id) => '#' + id).join('、')}（${action.ids.length}件・合計${formatYen(action.total)}）を発送済みにします。よろしいですか？`,
          label: '発送を確定する',
        }
      : action?.kind === 'ship'
        ? {
            title: '発送処理',
            message: `注文 #${action.order.id} を発送済みにします。よろしいですか？`,
            label: '発送済みにする',
          }
        : {
            title: '注文のキャンセル',
            message: `注文 #${action?.order.id ?? ''} をキャンセルします。在庫は元に戻ります。`,
            label: 'キャンセルする',
          };
  return (
    <>
      {message && (
        <p className="alert alert--info" role="status">
          {message}
        </p>
      )}
      {actionError && (
        <p className="alert alert--error" role="alert">
          {actionError}
        </p>
      )}
      <AsyncStatus loading={loading} error={error} onRetry={reload} />

      {orders && !loading && !error && (
        <>
          {batchEnabled && (
            <ShipmentPanel
              shipment={shipment}
              pendingCount={pendingCount}
              canSuggest={suggestedIds.length > 0}
              busy={busy}
              onSuggest={() => selectOrders(suggestedIds)}
              onClear={() => selectOrders([])}
              onReview={reviewShipment}
            />
          )}
          <div className="card">
            {orders.length === 0 ? (
              <p className="muted">該当する注文はありません。</p>
            ) : (
              <div className="table-scroll">
                <OrderTable
                  orders={orders}
                  role={user?.role}
                  onAction={setAction}
                  busy={busy}
                  selection={batchEnabled ? { ids: selectedIds, onToggle: toggleOrder } : undefined}
                />
              </div>
            )}
          </div>
        </>
      )}

      <ConfirmDialog
        open={action !== null}
        title={confirmation.title}
        message={confirmation.message}
        confirmLabel={confirmation.label}
        danger={action?.kind === 'cancel'}
        busy={busy}
        onConfirm={handleConfirm}
        onCancel={() => setAction(null)}
      />
    </>
  );
}
