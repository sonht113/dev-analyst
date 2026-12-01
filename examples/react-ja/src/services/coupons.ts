import { authHeaders } from '../lib/http';
import type { Coupon } from '../types';

/** クーポンを確認する。存在しない場合は null を返す。 */
export async function findCoupon(code: string): Promise<Coupon | null> {
  const response = await fetch(`/api/coupons/${encodeURIComponent(code.trim())}`, {
    headers: authHeaders(),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('クーポンの確認に失敗しました。');
  const coupon: Coupon = await response.json();
  return coupon;
}
