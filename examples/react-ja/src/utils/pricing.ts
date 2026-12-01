import type { OrderTotals } from '../types.ts';

/** 消費税率（10%） */
export const TAX_RATE = 0.1;
/** この金額（割引後・税抜）以上で送料無料 */
export const FREE_SHIPPING_THRESHOLD = 5000;
export const SHIPPING_FEE = 500;

interface PricedLine {
  readonly price: number;
  readonly quantity: number;
}

/** 小計 → クーポン割引 → 消費税 → 送料 の順に計算する。 */
export function calculateTotals(lines: readonly PricedLine[], couponRate = 0): OrderTotals {
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const discount = Math.floor(subtotal * couponRate);
  const taxable = subtotal - discount;
  const tax = Math.floor(taxable * TAX_RATE);
  const shipping = subtotal === 0 || taxable >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
  return { subtotal, discount, tax, shipping, total: taxable + tax + shipping };
}
