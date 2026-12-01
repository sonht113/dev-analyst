import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useCart } from '../context/CartContext';
import { errorMessage } from '../lib/http';
import { findCoupon } from '../services/coupons';
import { createOrder } from '../services/orders';
import type { Coupon } from '../types';
import { formatYen } from '../utils/format';
import { calculateTotals, FREE_SHIPPING_THRESHOLD } from '../utils/pricing';

export function CartPage() {
  const { items, setQuantity, remove, clear } = useCart();
  const navigate = useNavigate();
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [couponMessage, setCouponMessage] = useState('');
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');

  const totals = useMemo(() => calculateTotals(items, coupon?.rate ?? 0), [items, coupon]);
  const untilFreeShipping = FREE_SHIPPING_THRESHOLD - (totals.subtotal - totals.discount);

  async function handleApplyCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!couponInput.trim()) return;
    setCheckingCoupon(true);
    setCouponMessage('');
    try {
      const found = await findCoupon(couponInput);
      setCoupon(found);
      setCouponMessage(
        found
          ? `クーポン「${found.code}」を適用しました（${Math.round(found.rate * 100)}%割引）。`
          : 'クーポンコードが見つかりません。',
      );
    } catch (error) {
      setCouponMessage(errorMessage(error));
    } finally {
      setCheckingCoupon(false);
    }
  }

  function handleRemoveCoupon() {
    setCoupon(null);
    setCouponInput('');
    setCouponMessage('');
  }

  async function handleCheckout() {
    setSubmitting(true);
    setOrderError('');
    try {
      const order = await createOrder({
        lines: items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
        couponCode: coupon?.code ?? null,
      });
      clear();
      navigate(`/orders/${order.id}`, { state: { created: true } });
    } catch (error) {
      setOrderError(errorMessage(error));
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  }

  if (items.length === 0)
    return (
      <section className="card empty">
        <h1>カート</h1>
        <p>カートに商品が入っていません。</p>
        <Link to="/products">商品を探す</Link>
      </section>
    );

  return (
    <section>
      <h1>カート</h1>
      {orderError && (
        <p className="alert alert--error" role="alert">
          {orderError}
        </p>
      )}

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>商品</th>
              <th>単価</th>
              <th>数量</th>
              <th>小計</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.productId}>
                <td>
                  <Link to={`/products/${item.productId}`}>{item.name}</Link>
                </td>
                <td>{formatYen(item.price)}</td>
                <td>
                  <div className="stepper">
                    <button
                      type="button"
                      aria-label="数量を減らす"
                      disabled={item.quantity <= 1}
                      onClick={() => setQuantity(item.productId, item.quantity - 1)}
                    >
                      −
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      aria-label="数量を増やす"
                      disabled={item.quantity >= item.stock}
                      onClick={() => setQuantity(item.productId, item.quantity + 1)}
                    >
                      ＋
                    </button>
                  </div>
                </td>
                <td>{formatYen(item.price * item.quantity)}</td>
                <td>
                  <button
                    type="button"
                    className="button--danger"
                    onClick={() => remove(item.productId)}
                  >
                    削除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="checkout">
        <div className="card">
          <h2>クーポン</h2>
          {coupon ? (
            <div className="coupon-applied">
              <span>
                {coupon.code}（{Math.round(coupon.rate * 100)}%割引）
              </span>
              <button type="button" onClick={handleRemoveCoupon}>
                解除
              </button>
            </div>
          ) : (
            <form className="toolbar" onSubmit={handleApplyCoupon}>
              <input
                aria-label="クーポンコード"
                placeholder="例：WELCOME10"
                value={couponInput}
                onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
              />
              <button type="submit" disabled={checkingCoupon || !couponInput.trim()}>
                {checkingCoupon ? '確認中…' : '適用'}
              </button>
            </form>
          )}
          {couponMessage && <p className="muted">{couponMessage}</p>}
        </div>

        <div className="card summary">
          <h2>ご注文内容</h2>
          <dl>
            <dt>商品小計</dt>
            <dd>{formatYen(totals.subtotal)}</dd>
            {totals.discount > 0 && (
              <>
                <dt>クーポン割引</dt>
                <dd className="text-success">−{formatYen(totals.discount)}</dd>
              </>
            )}
            <dt>消費税（10%）</dt>
            <dd>{formatYen(totals.tax)}</dd>
            <dt>送料</dt>
            <dd>{totals.shipping === 0 ? '無料' : formatYen(totals.shipping)}</dd>
            <dt className="summary__total">合計</dt>
            <dd className="summary__total">{formatYen(totals.total)}</dd>
          </dl>
          {untilFreeShipping > 0 && (
            <p className="muted">あと{formatYen(untilFreeShipping)}で送料無料になります。</p>
          )}
          <button
            type="button"
            className="button--primary"
            disabled={submitting}
            onClick={() => setConfirming(true)}
          >
            注文を確定する
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title="注文の確認"
        message={`合計 ${formatYen(totals.total)} で注文を確定します。よろしいですか？`}
        confirmLabel="確定する"
        busy={submitting}
        onConfirm={handleCheckout}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}
