import type { OrderTotals } from '../../../types';
import { formatYen } from '../../../utils/format';
import { FREE_SHIPPING_THRESHOLD } from '../../../utils/pricing';
export function CheckoutSummary({
  totals,
  submitting,
  onCheckout,
}: {
  readonly totals: OrderTotals;
  readonly submitting: boolean;
  readonly onCheckout: () => void;
}) {
  const untilFreeShipping = FREE_SHIPPING_THRESHOLD - (totals.subtotal - totals.discount);
  return (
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
      <button type="button" className="button--primary" disabled={submitting} onClick={onCheckout}>
        注文を確定する
      </button>
    </div>
  );
}
