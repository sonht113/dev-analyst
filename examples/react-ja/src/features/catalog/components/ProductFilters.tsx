import type { Category, ProductSort } from '../../../types';
import { CATEGORY_LABELS } from '../../../utils/format';
import { CATEGORIES, SORTS, SORT_LABELS } from '../options';
export function ProductFilters({
  keyword,
  category,
  sort,
  onKeywordChange: setKeyword,
  onFilterChange: updateParams,
}: {
  readonly keyword: string;
  readonly category: Category | '';
  readonly sort: ProductSort;
  readonly onKeywordChange: (value: string) => void;
  readonly onFilterChange: (changes: Record<string, string>) => void;
}) {
  return (
    <div className="toolbar">
      <input
        type="search"
        placeholder="商品名・説明で検索"
        aria-label="キーワード検索"
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
      />
      <select
        aria-label="カテゴリー"
        value={category}
        onChange={(event) => updateParams({ category: event.target.value })}
      >
        <option value="">すべてのカテゴリー</option>
        {CATEGORIES.map((item) => (
          <option key={item} value={item}>
            {CATEGORY_LABELS[item]}
          </option>
        ))}
      </select>
      <select
        aria-label="並び替え"
        value={sort}
        onChange={(event) => updateParams({ sort: event.target.value })}
      >
        {SORTS.map((item) => (
          <option key={item} value={item}>
            {SORT_LABELS[item]}
          </option>
        ))}
      </select>
    </div>
  );
}
