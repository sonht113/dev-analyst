import { countByStatus } from '@/entities/order';
import { useOrders } from '@/features/orders';
import { NavItem } from './NavItem';

function Workspace() {
  return (
    <div className="workspace">
      <strong>注文管理ワークスペース</strong>日本 · テスト環境
    </div>
  );
}

export function Sidebar() {
  const { orders } = useOrders();
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">DA</span>DevAnalyst
      </div>
      <Workspace />
      <div>
        <p className="nav-label">ワークスペース</p>
        <nav aria-label="ワークスペース内の移動">
          <NavItem to="/" symbol="▥">
            ダッシュボード
          </NavItem>
          <NavItem to="/orders" symbol="▤" badge={countByStatus(orders, 'pending')}>
            注文
          </NavItem>
          <NavItem to="/customers" symbol="◉">
            顧客
          </NavItem>
          <NavItem to="/inventory" symbol="▦">
            在庫
          </NavItem>
          <NavItem to="/settings" symbol="⚙">
            設定
          </NavItem>
          <NavItem to="/lab" symbol="✦">
            検証ラボ
          </NavItem>
        </nav>
      </div>
      <div className="sidebar-foot">
        <strong>操作の流れを確認</strong>絞り込み → 選択 → 承認
        <br />
        サンプルデータのみを使用し、実際のアカウントは使用しません。
      </div>
    </aside>
  );
}
