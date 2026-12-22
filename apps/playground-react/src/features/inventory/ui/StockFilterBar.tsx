import { cx } from '@/shared/lib';
import type { StockFilter } from '../model/useInventory';

const filters: readonly { id: StockFilter; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'low', label: '残りわずか' },
  { id: 'empty', label: '在庫切れ' },
  { id: 'enough', label: '十分' },
];

export function StockFilterBar({
  value,
  onChange,
}: {
  value: StockFilter;
  onChange: (value: StockFilter) => void;
}) {
  return (
    <div className="chips" role="group" aria-label="在庫状況で絞り込み">
      {filters.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          className={cx('chip', value === id && 'active')}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
