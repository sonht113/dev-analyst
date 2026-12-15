import type { FormEvent } from 'react';
import type { Coupon } from '../../../types';
export function CouponForm({
  coupon,
  couponInput,
  couponMessage,
  checkingCoupon,
  setCouponInput,
  handleRemoveCoupon,
  handleApplyCoupon,
}: {
  readonly coupon: Coupon | null;
  readonly couponInput: string;
  readonly couponMessage: string;
  readonly checkingCoupon: boolean;
  readonly setCouponInput: (value: string) => void;
  readonly handleRemoveCoupon: () => void;
  readonly handleApplyCoupon: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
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
  );
}
