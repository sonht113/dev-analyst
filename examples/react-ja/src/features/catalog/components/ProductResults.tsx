import { Link } from 'react-router-dom';
import type { Product } from '../../../types';
import { formatYen } from '../../../utils/format';
import { StockBadge } from '../../../components/StatusBadge';
import { AddToCartButton } from './AddToCartButton';
import { ProductCard } from './ProductCard';
export function ProductResults({
  products,
  view,
  quantityInCart,
  onAdd,
}: {
  readonly products: readonly Product[];
  readonly view: 'grid' | 'table';
  readonly quantityInCart: (id: number) => number;
  readonly onAdd: (product: Product) => void;
}) {
  if (view === 'table')
    return (
      <div className="card table-scroll">
        <table className="table">
          <caption>商品・在庫一覧</caption>
          <thead>
            <tr>
              <th scope="col">商品</th>
              <th scope="col">価格</th>
              <th scope="col">在庫</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id}>
                <td>
                  <Link to={`/products/${product.id}`}>{product.name}</Link>
                </td>
                <td>{formatYen(product.price)}</td>
                <td>
                  <StockBadge stock={product.stock} />
                </td>
                <td>
                  <AddToCartButton
                    product={product}
                    inCart={quantityInCart(product.id)}
                    onAdd={onAdd}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <ul className="product-grid">
      {products.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          inCart={quantityInCart(product.id)}
          onAdd={onAdd}
        />
      ))}
    </ul>
  );
}
