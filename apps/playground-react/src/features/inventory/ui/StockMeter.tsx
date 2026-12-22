import { stockLevel, type Product } from '@/entities/product';
import { formatPercent } from '@/shared/lib';
import { ProgressBar } from '@/shared/ui';

export function StockMeter({ product }: { product: Product }) {
  const level = stockLevel(product);
  const ratio = product.stock / product.capacity;
  return (
    <div className={`stock ${level}`}>
      <div className="stock-label">
        <span>
          在庫 {product.stock} / {product.capacity}
        </span>
        <span>{formatPercent(ratio)}</span>
      </div>
      <ProgressBar value={ratio} label={`${product.name}の在庫`} />
      {level === 'empty' && <small>在庫切れです。補充してください。</small>}
      {level === 'low' && <small>在庫が少なくなっています。</small>}
    </div>
  );
}
