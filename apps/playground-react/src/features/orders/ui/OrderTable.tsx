import type { Order } from '@/entities/order';
import { Button, EmptyState } from '@/shared/ui';
import { OrderRow } from './OrderRow';

export function OrderTable({
  orders,
  selectedIds,
  onToggle,
  onToggleAll,
  onEdit,
  onClearFilters,
}: {
  orders: readonly Order[];
  selectedIds: readonly number[];
  onToggle: (id: number) => void;
  onToggleAll: () => void;
  onEdit: (order: Order) => void;
  onClearFilters: () => void;
}) {
  if (!orders.length)
    return (
      <EmptyState
        title="該当する注文がありません"
        description="別のキーワードやステータスで検索してください。"
        action={<Button onClick={onClearFilters}>絞り込みを解除</Button>}
      />
    );
  return (
    <div className="table-scroll">
      <table aria-label="注文一覧">
        <thead>
          <tr>
            <th>
              <input
                aria-label="このページの注文をすべて選択"
                type="checkbox"
                checked={orders.every((order) => selectedIds.includes(order.id))}
                onChange={onToggleAll}
              />
            </th>
            <th>注文</th>
            <th>顧客</th>
            <th>作成日</th>
            <th>金額</th>
            <th>ステータス</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <OrderRow
              key={order.id}
              order={order}
              selected={selectedIds.includes(order.id)}
              onToggle={onToggle}
              onEdit={onEdit}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
