import { isPending, orderTotal, type Order } from '@/entities/order';
import { formatMoney } from '@/shared/lib';
import { Link } from '@/shared/router';
import { Card, EmptyState } from '@/shared/ui';

function QueueItem({ order }: { order: Order }) {
  return (
    <li className="queue-item">
      <div>
        <Link className="order-number" to={`/orders/${order.id}`}>
          #{order.id}
        </Link>
        <span>{order.customer}</span>
      </div>
      {order.priority && <span className="priority">● 優先</span>}
      <strong>{formatMoney(orderTotal(order))}</strong>
    </li>
  );
}

export function ReviewQueueCard({
  orders,
  limit = 5,
}: {
  orders: readonly Order[];
  limit?: number;
}) {
  const queue = orders
    .filter(isPending)
    .sort((a, b) => Number(b.priority) - Number(a.priority) || a.id - b.id)
    .slice(0, limit);
  return (
    <Card>
      <Card.Header
        title="確認が必要な注文"
        action={
          <Link className="btn small" to="/orders">
            すべて見る
          </Link>
        }
      />
      {queue.length ? (
        <ul className="queue">
          {queue.map((order) => (
            <QueueItem key={order.id} order={order} />
          ))}
        </ul>
      ) : (
        <EmptyState
          title="確認待ちの注文はありません"
          description="新しい注文が届くとここに表示されます。"
        />
      )}
    </Card>
  );
}
