import { KpiGrid, PipelineCard, ProductRankingCard, ReviewQueueCard } from '@/features/dashboard';
import { ActivityCard } from '@/features/notifications';
import { useOrders } from '@/features/orders';
import { Button, ErrorBanner, PageHeader } from '@/shared/ui';

export function DashboardPage() {
  const { orders, loading, error, reload } = useOrders();
  return (
    <>
      <PageHeader title="ダッシュボード" description="注文と在庫の状況をまとめて確認できます。">
        <Button variant="primary" busy={loading} onClick={reload}>
          ↻ {loading ? '読み込み中…' : 'データを同期'}
        </Button>
      </PageHeader>
      {error && <ErrorBanner message={error} busy={loading} onRetry={reload} />}
      <KpiGrid orders={orders} />
      <div className="bottom-grid">
        <ReviewQueueCard orders={orders} />
        <PipelineCard orders={orders} />
        <ProductRankingCard orders={orders} />
        <ActivityCard />
      </div>
    </>
  );
}
