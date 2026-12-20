import { Link } from 'react-router-dom';
import type { DashboardSummary, Role } from '../../../types';
export function DashboardAlerts({
  data,
  role,
}: {
  readonly data: DashboardSummary;
  readonly role: Role | undefined;
}) {
  return (
    <>
      {data.outOfStock > 0 && (
        <div className="alert alert--warning">
          在庫切れの商品が{data.outOfStock}点あります。
          <Link to="/products">商品一覧で確認する</Link>
        </div>
      )}

      {data.pendingCount > 0 && role === 'admin' && (
        <div className="alert alert--info">
          未処理の注文が{data.pendingCount}件あります。
          <Link to="/orders?status=pending">発送処理へ進む</Link>
        </div>
      )}
    </>
  );
}
