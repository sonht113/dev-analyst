import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AsyncStatus } from '../components/AsyncStatus';
import { StockBadge } from '../components/StatusBadge';
import { useCart } from '../context/CartContext';
import { useAsync } from '../hooks/useAsync';
import { getProduct } from '../services/products';
import { CATEGORY_LABELS, formatYen } from '../utils/format';
import { TAX_RATE } from '../utils/pricing';

export function ProductDetailPage() {
  const { productId } = useParams();
  const id = Number(productId);
  const validId = Number.isInteger(id) && id > 0;
  const navigate = useNavigate();
  const { items, add } = useCart();
  const [quantity, setQuantity] = useState(1);

  const {
    data: product,
    loading,
    error,
    reload,
  } = useAsync(
    (signal) =>
      validId ? getProduct(id, signal) : Promise.reject(new Error('商品IDが正しくありません。')),
    [id],
  );

  if (!validId || (error && !product))
    return (
      <section className="card">
        <h1>商品が見つかりません</h1>
        <p className="muted">{error || '商品IDが正しくありません。'}</p>
        <Link to="/products">商品一覧へ戻る</Link>
      </section>
    );

  if (!product) return <AsyncStatus loading={loading} error={error} onRetry={reload} />;

  const inCart = items.find((item) => item.productId === product.id)?.quantity ?? 0;
  const available = product.stock - inCart;
  const canAdd = available > 0 && quantity >= 1 && quantity <= available;

  function handleQuantity(value: string) {
    const parsed = Number.parseInt(value, 10);
    setQuantity(Number.isNaN(parsed) ? 1 : parsed);
  }

  function handleAdd(goToCart: boolean) {
    if (!product || !canAdd) return;
    add(product, quantity);
    setQuantity(1);
    if (goToCart) navigate('/cart');
  }

  return (
    <section>
      <button type="button" className="link-button" onClick={() => navigate(-1)}>
        ← 戻る
      </button>
      <div className="card detail">
        <span className="product__category">{CATEGORY_LABELS[product.category]}</span>
        <h1>{product.name}</h1>
        <p>{product.description}</p>
        <p className="product__price">
          {formatYen(product.price)}
          <span className="muted">
            （税込 {formatYen(Math.floor(product.price * (1 + TAX_RATE)))}）
          </span>
        </p>
        <StockBadge stock={product.stock} />
        {inCart > 0 && <p className="muted">カートに{inCart}点入っています。</p>}

        {available > 0 ? (
          <div className="detail__actions">
            <label>
              数量
              <input
                type="number"
                min={1}
                max={available}
                value={quantity}
                onChange={(event) => handleQuantity(event.target.value)}
              />
            </label>
            {quantity > available && (
              <p className="field-error">購入できるのは最大{available}点までです。</p>
            )}
            <button type="button" disabled={!canAdd} onClick={() => handleAdd(false)}>
              カートに追加
            </button>
            <button
              type="button"
              className="button--primary"
              disabled={!canAdd}
              onClick={() => handleAdd(true)}
            >
              追加して購入手続きへ
            </button>
          </div>
        ) : (
          <p className="alert alert--warning">
            {product.stock === 0
              ? 'この商品は現在在庫切れです。'
              : '在庫数の上限までカートに入っています。'}
          </p>
        )}
      </div>
    </section>
  );
}
