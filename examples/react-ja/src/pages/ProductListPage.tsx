import { useState } from 'react';
import { AsyncStatus } from '../components/AsyncStatus';
import { Pagination } from '../components/Pagination';
import { useProductCatalog } from '../features/catalog/hooks/useProductCatalog';
import { ProductFilters } from '../features/catalog/components/ProductFilters';
import { ProductResults } from '../features/catalog/components/ProductResults';
export function ProductListPage() {
  const {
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
    clearFilters,
  } = useProductCatalog();
  const [view, setView] = useState<'grid' | 'table'>('grid');
  return (
    <section>
      <div className="page-header">
        <h1>商品一覧</h1>
        {data && <span className="muted">{data.total}件</span>}
      </div>
      <ProductFilters
        keyword={keyword}
        category={category}
        sort={sort}
        onKeywordChange={setKeyword}
        onFilterChange={updateParams}
      />
      <div className="toolbar" role="group" aria-label="表示形式">
        <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
          カード表示
        </button>
        <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>
          テーブル表示
        </button>
      </div>
      {notice && (
        <p className="alert alert--success" role="status">
          {notice}
        </p>
      )}
      <AsyncStatus loading={loading} error={error} onRetry={reload} />
      {data &&
        !loading &&
        !error &&
        (data.items.length === 0 ? (
          <div className="card empty">
            <p>条件に一致する商品はありません。</p>
            <button type="button" onClick={clearFilters}>
              条件をクリア
            </button>
          </div>
        ) : (
          <>
            <ProductResults
              products={data.items}
              view={view}
              quantityInCart={quantityInCart}
              onAdd={handleAdd}
            />
            <Pagination
              page={data.page}
              total={data.total}
              pageSize={data.pageSize}
              onChange={(next) => updateParams({ page: String(next) }, false)}
            />
          </>
        ))}
    </section>
  );
}
