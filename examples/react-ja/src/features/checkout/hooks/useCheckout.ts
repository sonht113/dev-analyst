import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../../../context/CartContext';
import { errorMessage } from '../../../lib/http';
import { findCoupon } from '../../../services/coupons';
import { createOrder } from '../../../services/orders';
import type { Coupon } from '../../../types';
import { calculateTotals } from '../../../utils/pricing';

export function useCheckout() {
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

  return {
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
  };
}
