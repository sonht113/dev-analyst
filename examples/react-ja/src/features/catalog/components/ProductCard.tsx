import { Link } from 'react-router-dom';
import { StockBadge } from '../../../components/StatusBadge';
import type { Product } from '../../../types';
import { CATEGORY_LABELS, formatYen } from '../../../utils/format';
import { AddToCartButton } from './AddToCartButton';
export function ProductCard({
  product,
  inCart,
  onAdd: handleAdd,
}: {
  readonly product: Product;
  readonly inCart: number;
  readonly onAdd: (product: Product) => void;
}) {
  return (
    <li className="card product">
      <span className="product__category">{CATEGORY_LABELS[product.category]}</span>
      <Link to={`/products/${product.id}`} className="product__name">
        {product.name}
      </Link>
      <span className="product__price">{formatYen(product.price)}</span>
      <StockBadge stock={product.stock} />
      {inCart > 0 && <span className="muted">カートに{inCart}点</span>}
      <AddToCartButton product={product} inCart={inCart} onAdd={handleAdd} />
    </li>
  );
}
