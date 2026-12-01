import type { OrderStatus } from '../types';
import { ORDER_STATUS_LABELS } from '../utils/format';

export function StatusBadge({ status }: { readonly status: OrderStatus }) {
  return <span className={`status status--${status}`}>{ORDER_STATUS_LABELS[status]}</span>;
}

export function StockBadge({ stock }: { readonly stock: number }) {
  if (stock === 0) return <span className="stock stock--out">在庫切れ</span>;
  if (stock <= 3) return <span className="stock stock--low">残りわずか（{stock}点）</span>;
  return <span className="stock">在庫あり</span>;
}
