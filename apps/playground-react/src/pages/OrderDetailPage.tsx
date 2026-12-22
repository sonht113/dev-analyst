import { OrderEditForm, OrderTimeline, useOrders } from '@/features/orders';
import { Link, useRouter, type RouteParams } from '@/shared/router';
import { Card, EmptyState, PageHeader, Skeleton } from '@/shared/ui';

export function OrderDetailPage({ params }: { params: RouteParams }) {
  const { orders, loading } = useOrders();
  const { navigate } = useRouter();
  const order = orders.find((item) => String(item.id) === params.id);
  if (!order && loading) return <Skeleton rows={5} />;
  if (!order)
    return (
      <EmptyState
        title="注文が見つかりません"
        description="一覧から注文を選び直してください。"
        action={
          <Link className="btn" to="/orders">
            注文一覧へ戻る
          </Link>
        }
      />
    );
  return (
    <>
      <PageHeader title={`注文 #${order.id}`} description="配送前に内容を確認してください。">
        <Link className="btn" to="/orders">
          ← 注文一覧へ
        </Link>
      </PageHeader>
      <div className="bottom-grid">
        <Card>
          <Card.Header title="注文内容" />
          <Card.Body>
            <OrderEditForm key={order.id} order={order} onClose={() => navigate('/orders')} />
          </Card.Body>
        </Card>
        <Card>
          <Card.Header title="進行状況" />
          <Card.Body>
            <OrderTimeline status={order.status} />
          </Card.Body>
        </Card>
      </div>
    </>
  );
}
