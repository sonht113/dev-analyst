import { useMemo } from 'react';
import { orderTotal, type Order } from '@/entities/order';
import { formatMoney } from '@/shared/lib';
import { Card, ProgressBar } from '@/shared/ui';

function rank(orders: readonly Order[]) {
  const totals = new Map<string, number>();
  for (const order of orders)
    if (order.status !== 'cancelled')
      totals.set(order.product, (totals.get(order.product) ?? 0) + orderTotal(order));
  return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 5);
}

export function ProductRankingCard({ orders }: { orders: readonly Order[] }) {
  const ranking = useMemo(() => rank(orders), [orders]);
  const top = ranking[0]?.[1] ?? 1;
  return (
    <Card>
      <Card.Header title="商品別の売上" note="上位5件" />
      <div className="pipeline ranking">
        {ranking.map(([product, total]) => (
          <div className="ranking-row" key={product}>
            <span>{product}</span>
            <strong>{formatMoney(total)}</strong>
            <ProgressBar value={total / top} label={product} />
          </div>
        ))}
      </div>
    </Card>
  );
}
