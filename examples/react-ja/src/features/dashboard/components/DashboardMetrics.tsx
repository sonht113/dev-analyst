import type { DashboardSummary } from '../../../types';
import { formatYen } from '../../../utils/format';
export function DashboardMetrics({ data }: { readonly data: DashboardSummary }) {
  return (
    <div className="stats">
      <div className="stat">
        <span className="stat__label">売上合計</span>
        <strong>{formatYen(data.totalSales)}</strong>
      </div>
      <div className="stat">
        <span className="stat__label">注文数</span>
        <strong>{data.orderCount}件</strong>
      </div>
      <div className="stat">
        <span className="stat__label">未処理の注文</span>
        <strong className={data.pendingCount > 0 ? 'text-warning' : undefined}>
          {data.pendingCount}件
        </strong>
      </div>
      <div className="stat">
        <span className="stat__label">在庫切れ商品</span>
        <strong>{data.outOfStock}点</strong>
      </div>
    </div>
  );
}
