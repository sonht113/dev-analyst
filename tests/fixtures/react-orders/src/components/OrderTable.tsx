import type { Order } from '../services/demo-data.js';
import { OrderRow } from './OrderRow.js';

function EmptyOrders({ onClearFilters }: { onClearFilters: () => void }) {
  return (
    <div className="empty-state">
      <strong>該当する注文がありません</strong>
      <p>別のキーワードやステータスで検索してください。</p>
      <button type="button" onClick={onClearFilters}>
        絞り込みを解除
      </button>
    </div>
  );
}

export function OrderTable({
  orders,
  selectedIds,
  onToggle,
  onTogglePage,
  onOpen,
  onClearFilters,
}: {
  orders: readonly Order[];
  selectedIds: readonly number[];
  onToggle: (id: number) => void;
  onTogglePage: () => void;
  onOpen: (order: Order) => void;
  onClearFilters: () => void;
}) {
  return (
    <div className="table-scroll">
      <table aria-label="注文一覧">
        <thead>
          <tr>
            <th>
              <input
                aria-label="このページの注文をすべて選択"
                type="checkbox"
                checked={
                  orders.length > 0 && orders.every((order) => selectedIds.includes(order.id))
                }
                onChange={onTogglePage}
              />
            </th>
            <th>注文</th>
            <th>顧客</th>
            <th>作成日</th>
            <th>金額</th>
            <th>ステータス</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <OrderRow
              key={order.id}
              order={order}
              selected={selectedIds.includes(order.id)}
              onToggle={onToggle}
              onOpen={onOpen}
            />
          ))}
        </tbody>
      </table>
      {!orders.length && <EmptyOrders onClearFilters={onClearFilters} />}
    </div>
  );
}
