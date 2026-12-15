import type { Product } from '../../../types';
export function AddToCartButton({
  product,
  inCart,
  onAdd: handleAdd,
}: {
  readonly product: Product;
  readonly inCart: number;
  readonly onAdd: (product: Product) => void;
}) {
  const soldOut = product.stock === 0;
  const reachedLimit = inCart >= product.stock;
  return (
    <button
      type="button"
      className="button--primary"
      disabled={soldOut || reachedLimit}
      onClick={() => handleAdd(product)}
    >
      {soldOut ? '在庫切れ' : reachedLimit ? '在庫上限です' : 'カートに追加'}
    </button>
  );
}
