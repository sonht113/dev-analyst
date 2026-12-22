import { exportOrders, OrderBoard, useOrderFilters, useOrders } from '@/features/orders';
import { Button, ErrorBanner, PageHeader } from '@/shared/ui';

export function OrdersPage() {
  const { orders, loading, saving, error, reload } = useOrders();
  const filters = useOrderFilters(orders);
  const busy = loading || saving;
  return (
    <>
      <PageHeader
        title="注文管理センター"
        description="ひとつのワークスペースで注文の確認と処理を行えます。"
      >
        <Button disabled={busy} onClick={() => exportOrders(filters.filtered)}>
          ↓ CSVを出力
        </Button>
        <Button variant="primary" disabled={busy} onClick={reload}>
          ↻ {loading ? '読み込み中…' : 'データを同期'}
        </Button>
      </PageHeader>
      {error && <ErrorBanner message={error} busy={busy} onRetry={reload} />}
      <OrderBoard filters={filters} />
    </>
  );
}
