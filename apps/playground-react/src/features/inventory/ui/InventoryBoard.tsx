import { useState } from 'react';
import type { Product } from '@/entities/product';
import { EmptyState, ErrorBanner, Skeleton } from '@/shared/ui';
import { useInventory } from '../model/useInventory';
import { ProductCard } from './ProductCard';
import { RestockDialog } from './RestockDialog';
import { StockFilterBar } from './StockFilterBar';

export function InventoryBoard() {
  const { visible, status, error, reload, filter, setFilter, saving, restock } = useInventory();
  const [target, setTarget] = useState<Product | null>(null);
  async function handleRestock(product: Product, amount: number) {
    if (await restock(product.id, amount)) setTarget(null);
  }
  if (status === 'loading') return <Skeleton rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  return (
    <>
      <StockFilterBar value={filter} onChange={setFilter} />
      {visible.length ? (
        <div className="product-grid">
          {visible.map((product) => (
            <ProductCard key={product.id} product={product} onRestock={setTarget} />
          ))}
        </div>
      ) : (
        <EmptyState
          title="該当する商品がありません"
          description="別の在庫状況を選択してください。"
        />
      )}
      {target && (
        <RestockDialog
          product={target}
          saving={saving}
          onSubmit={(amount) => void handleRestock(target, amount)}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  );
}
