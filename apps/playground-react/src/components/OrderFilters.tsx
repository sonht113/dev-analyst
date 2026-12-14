import { statusLabels } from '../services/demo-data.js';

export function OrderFilters({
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
  status: string;
  sort: string;
  onQueryChange: (query: string) => void;
  onStatusChange: (status: string) => void;
  onSortChange: (sort: string) => void;
}) {
  return (
    <div className="toolbar">
      <div className="toolbar-title">
        <h2 id="orders-title">すべての注文</h2>
        <span className="count-badge">{total}</span>
      </div>
      <div className="filters">
        <label className="search">
          <input
            aria-label="注文を検索"
            placeholder="注文番号・顧客名・商品名で検索…"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </label>
        <select
          aria-label="ステータスで絞り込み"
          value={status}
          onChange={(event) => onStatusChange(event.target.value)}
        >
          <option value="all">すべてのステータス</option>
          {Object.entries(statusLabels).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="注文の並び順"
          value={sort}
          onChange={(event) => onSortChange(event.target.value)}
        >
          <option value="id">注文番号の昇順</option>
          <option value="amount">金額の高い順</option>
        </select>
      </div>
    </div>
  );
}
