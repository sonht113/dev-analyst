import type { Order, Role } from '../../../types';
import type { OrderAction } from '../types';
export function OrderActions({
  order,
  role,
  onAction,
  busy,
}: {
  readonly order: Order;
  readonly role: Role | undefined;
  readonly onAction: (action: OrderAction) => void;
  readonly busy: boolean;
}) {
  if (order.status !== 'pending') return <span className="muted">操作なし</span>;
  return (
    <div className="actions">
      {role === 'admin' && (
        <button type="button" disabled={busy} onClick={() => onAction({ kind: 'ship', order })}>
          発送済みにする
        </button>
      )}
      <button
        type="button"
        className="button--danger"
        disabled={busy}
        onClick={() => onAction({ kind: 'cancel', order })}
      >
        キャンセル
      </button>
    </div>
  );
}
