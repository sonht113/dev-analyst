import type { OrderStatus } from '../../../types';
import { ORDER_STATUS_LABELS } from '../../../utils/format';
const STATUSES: readonly OrderStatus[] = ['pending', 'shipped', 'cancelled'];
export function OrderStatusFilter({
  status,
  onChange: selectStatus,
}: {
  readonly status: OrderStatus | '';
  readonly onChange: (status: OrderStatus | '') => void;
}) {
  return (
    <div className="tabs" role="group" aria-label="注文ステータス">
      <button
        type="button"

        aria-pressed={status === ''}
        onClick={() => selectStatus('')}
      >
        すべて
      </button>
      {STATUSES.map((item) => (
        <button
          key={item}
          type="button"

          aria-pressed={status === item}
          onClick={() => selectStatus(item)}
        >
          {ORDER_STATUS_LABELS[item]}
        </button>
      ))}
    </div>
  );
}
