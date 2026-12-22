import type { Product } from '@/entities/product';
import { ReviewerOnly } from '@/features/session';
import { formatMoney } from '@/shared/lib';
import { Button } from '@/shared/ui';
import { StockMeter } from './StockMeter';

export function ProductCard({
  product,
  onRestock,
}: {
  product: Product;
  onRestock: (product: Product) => void;
}) {
  const full = product.stock >= product.capacity;
  return (
    <article className="card product-card" data-testid={`product-${product.id}`}>
      <p className="muted">{product.category}</p>
      <h3>{product.name}</h3>
      <strong>{formatMoney(product.price)}</strong>
      <StockMeter product={product} />
      <ReviewerOnly
        fallback={<small className="muted">補充には承認担当者の権限が必要です。</small>}
      >
        <Button size="small" disabled={full} onClick={() => onRestock(product)}>
          在庫を補充
        </Button>
      </ReviewerOnly>
    </article>
  );
}
