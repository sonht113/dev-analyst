import { useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useCart } from '../../../context/CartContext';
import { useAsync } from '../../../hooks/useAsync';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { getProducts } from '../../../services/products';
import type { Category, Product } from '../../../types';

import { CATEGORIES, SORTS } from '../options';
export function useProductCatalog() {
  const [params, setParams] = useSearchParams();
  const category: Category | '' = CATEGORIES.find((item) => item === params.get('category')) ?? '';
  const sort = SORTS.find((item) => item === params.get('sort')) ?? 'recommended';
  const rawPage = Number(params.get('page'));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  const [keyword, setKeyword] = useState(params.get('q') ?? '');
  const debouncedKeyword = useDebouncedValue(keyword.trim(), 400);
  const [notice, setNotice] = useState('');
  const { items: cartItems, add } = useCart();

  /** 検索条件を URL に反映する。条件が変わったら1ページ目に戻す。 */
  function updateParams(changes: Record<string, string>, resetPage = true) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (resetPage) next.delete('page');
    setParams(next, { replace: true });
  }

  useEffect(() => {
    if (debouncedKeyword !== (params.get('q') ?? '')) updateParams({ q: debouncedKeyword });
    // キーワード確定時のみ URL を更新する
  }, [debouncedKeyword]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const { data, loading, error, reload } = useAsync(
    (signal) => getProducts({ q: params.get('q') ?? '', category, sort, page }, signal),
    [params.get('q'), category, sort, page],
  );

  function quantityInCart(productId: number): number {
    return cartItems.find((item) => item.productId === productId)?.quantity ?? 0;
  }

  function handleAdd(product: Product) {
    add(product);
    setNotice(`「${product.name}」をカートに追加しました。`);
  }

  return {
    category,
    sort,
    keyword,
    setKeyword,
    notice,
    data,
    loading,
    error,
    reload,
    updateParams,
    quantityInCart,
    handleAdd,
    clearFilters: () => {
      setKeyword('');
      setParams({}, { replace: true });
    },
  };
}
