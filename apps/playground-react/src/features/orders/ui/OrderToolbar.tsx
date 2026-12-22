import { statusLabels, orderStatuses } from '@/entities/order';
import { SearchInput, SelectField, type SelectOption } from '@/shared/ui';
import type { OrderSort, StatusFilter } from '../model/useOrderFilters';

const statusOptions: readonly SelectOption<StatusFilter>[] = [
  { id: 'all', label: 'すべてのステータス' },
  ...orderStatuses.map((id) => ({ id, label: statusLabels[id] })),
];
const sortOptions: readonly SelectOption<OrderSort>[] = [
  { id: 'id', label: '注文番号の昇順' },
  { id: 'amount', label: '金額の高い順' },
  { id: 'date', label: '新しい順' },
];

export function OrderToolbar({
  total,
  query,
  status,
  sort,
  onQueryChange,
  onStatusChange,
  onSortChange,
}: {
  total: number;
  query: string;
  status: StatusFilter;
  sort: OrderSort;
  onQueryChange: (query: string) => void;
  onStatusChange: (status: StatusFilter) => void;
  onSortChange: (sort: OrderSort) => void;
}) {
  return (
    <div className="toolbar">
      <div className="toolbar-title">
        <h2 id="orders-title">すべての注文</h2>
        <span className="count-badge">{total}</span>
      </div>
      <div className="filters">
        <SearchInput
          label="注文を検索"
          placeholder="注文番号・顧客名・商品名で検索…"
          value={query}
          onChange={onQueryChange}
        />
        <SelectField
          label="ステータスで絞り込み"
          value={status}
          options={statusOptions}
          onChange={onStatusChange}
        />
        <SelectField
          label="注文の並び順"
          value={sort}
          options={sortOptions}
          onChange={onSortChange}
        />
      </div>
    </div>
  );
}
