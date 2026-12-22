import { countByStatus, orderStatuses, statusLabels, type Order } from '@/entities/order';
import { Card, ProgressBar } from '@/shared/ui';

export function PipelineCard({ orders }: { orders: readonly Order[] }) {
  return (
    <Card>
      <Card.Header title="ステータス別の内訳" note="デモデータから集計" />
      <div className="pipeline">
        {orderStatuses.map((status) => {
          const total = countByStatus(orders, status);
          return (
            <div className="pipeline-row" key={status}>
              <span>{statusLabels[status]}</span>
              <ProgressBar
                value={orders.length ? total / orders.length : 0}
                label={statusLabels[status]}
              />
              <strong>{total}</strong>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
