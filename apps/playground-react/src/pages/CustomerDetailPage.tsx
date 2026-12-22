import { fetchCustomers } from '@/entities/customer';
import { OrderStatusBadge, orderTotal, type Order } from '@/entities/order';
import { CustomerProfile } from '@/features/customers';
import { useOrders } from '@/features/orders';
import { useResource } from '@/shared/hooks';
import { formatMoney } from '@/shared/lib';
import { Link, type RouteParams } from '@/shared/router';
import { Card, DataTable, EmptyState, ErrorBanner, PageHeader, Skeleton } from '@/shared/ui';
import type { Column } from '@/shared/ui';

const columns: readonly Column<Order>[] = [
  {
    id: 'order',
    header: '注文',
    cell: (order) => (
      <Link className="order-number" to={`/orders/${order.id}`}>
        #{order.id}
      </Link>
    ),
  },
  { id: 'product', header: '商品', cell: (order) => order.product },
  { id: 'total', header: '金額', cell: (order) => formatMoney(orderTotal(order)) },
  {
    id: 'status',
    header: 'ステータス',
    cell: (order) => <OrderStatusBadge status={order.status} />,
  },
];

export default function CustomerDetailPage({ params }: { params: RouteParams }) {
  const customers = useResource(fetchCustomers);
  const { orders } = useOrders();
  if (customers.error) return <ErrorBanner message={customers.error} onRetry={customers.reload} />;
  if (!customers.data) return <Skeleton rows={5} />;
  const customer = customers.data.find((item) => item.id === params.id);
  if (!customer)
    return (
      <EmptyState
        title="顧客が見つかりません"
        description="一覧から顧客を選び直してください。"
        action={
          <Link className="btn" to="/customers">
            顧客一覧へ戻る
          </Link>
        }
      />
    );
  return (
    <>
      <PageHeader title={customer.name} description="顧客情報と注文履歴を確認できます。">
        <Link className="btn" to="/customers">
          ← 顧客一覧へ
        </Link>
      </PageHeader>
      <div className="bottom-grid">
        <CustomerProfile customer={customer} />
        <Card>
          <Card.Header title="注文履歴" />
          <DataTable
            label="顧客の注文履歴"
            rows={orders.filter((order) => order.customerId === customer.id)}
            columns={columns}
            rowKey={(order) => order.id}
            empty={<EmptyState title="注文はありません" description="まだ注文が届いていません。" />}
          />
        </Card>
      </div>
    </>
  );
}
