import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AsyncStatus } from '../components/AsyncStatus';
import { Pagination } from '../components/Pagination';
import { StockBadge } from '../components/StatusBadge';
import { useCart } from '../context/CartContext';
import { useAsync } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { getProducts } from '../services/products';
import type { Category, Product, ProductSort } from '../types';
import { CATEGORY_LABELS, formatYen } from '../utils/format';

const SORT_LABELS: Record<ProductSort, string> = {
  recommended: 'おすすめ順',
  'price-asc': '価格の安い順',
  'price-desc': '価格の高い順',
  name: '名前順',
};
const CATEGORIES: readonly Category[] = ['audio', 'peripheral', 'display', 'storage'];
const SORTS: readonly ProductSort[] = ['recommended', 'price-asc', 'price-desc', 'name'];

export function ProductListPage() {
  const [params, setParams] = useSearchParams();
  const category = CATEGORIES.find((item) => item === params.get('category')) ?? '';
  const sort = SORTS.find((item) => item === params.get('sort')) ?? 'recommended';
  const page = Math.max(1, Number(params.get('page')) || 1);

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

  return (
    <section>
      <div className="page-header">
        <h1>商品一覧</h1>
        {data && <span className="muted">{data.total}件</span>}
      </div>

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

      {notice && (
        <p className="alert alert--success" role="status">
          {notice}
        </p>
      )}

      <AsyncStatus loading={loading} error={error} onRetry={reload} />

      {data && !loading && data.items.length === 0 && (
        <div className="card empty">
          <p>条件に一致する商品はありません。</p>
          <button
            type="button"
            onClick={() => {
              setKeyword('');
              setParams({}, { replace: true });
            }}
          >
            条件をクリア
          </button>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <ul className="product-grid">
            {data.items.map((product) => {
              const inCart = quantityInCart(product.id);
              const soldOut = product.stock === 0;
              const reachedLimit = inCart >= product.stock;
              return (
                <li key={product.id} className="card product">
                  <span className="product__category">{CATEGORY_LABELS[product.category]}</span>
                  <Link to={`/products/${product.id}`} className="product__name">
                    {product.name}
                  </Link>
                  <span className="product__price">{formatYen(product.price)}</span>
                  <StockBadge stock={product.stock} />
                  {inCart > 0 && <span className="muted">カートに{inCart}点</span>}
                  <button
                    type="button"
                    className="button--primary"
                    disabled={soldOut || reachedLimit}
                    onClick={() => handleAdd(product)}
                  >
                    {soldOut ? '在庫切れ' : reachedLimit ? '在庫上限です' : 'カートに追加'}
                  </button>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={data.page}
            total={data.total}
            pageSize={data.pageSize}
            onChange={(next) => updateParams({ page: String(next) }, false)}
          />
        </>
      )}
    </section>
  );
}
