import type { Category, ProductSort } from '../../types';
export const SORT_LABELS: Record<ProductSort, string> = {
  recommended: 'おすすめ順',
  'price-asc': '価格の安い順',
  'price-desc': '価格の高い順',
  name: '名前順',
};
export const CATEGORIES: readonly Category[] = ['audio', 'peripheral', 'display', 'storage'];
export const SORTS: readonly ProductSort[] = ['recommended', 'price-asc', 'price-desc', 'name'];
