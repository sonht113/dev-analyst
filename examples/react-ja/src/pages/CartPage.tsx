import { Link } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatYen } from '../utils/format';
import { useCheckout } from '../features/checkout/hooks/useCheckout';
import { CartLines } from '../features/checkout/components/CartLines';
import { CouponForm } from '../features/checkout/components/CouponForm';
import { CheckoutSummary } from '../features/checkout/components/CheckoutSummary';
export function CartPage() {
  const {
    items,
    setQuantity,
    remove,
    couponInput,
    setCouponInput,
    coupon,
    couponMessage,
    checkingCoupon,
    confirming,
    setConfirming,
    submitting,
    orderError,
    totals,
    handleApplyCoupon,
    handleRemoveCoupon,
    handleCheckout,
  } = useCheckout();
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

      <CartLines items={items} setQuantity={setQuantity} remove={remove} />

      <div className="checkout">
        <CouponForm
          coupon={coupon}
          couponInput={couponInput}
          couponMessage={couponMessage}
          checkingCoupon={checkingCoupon}
          setCouponInput={setCouponInput}
          handleRemoveCoupon={handleRemoveCoupon}
          handleApplyCoupon={handleApplyCoupon}
        />

        <CheckoutSummary
          totals={totals}
          submitting={submitting}
          onCheckout={() => setConfirming(true)}
        />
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
