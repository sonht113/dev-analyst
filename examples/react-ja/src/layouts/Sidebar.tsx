import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
function navClass({ isActive }: { readonly isActive: boolean }): string {
  return isActive ? 'nav__link nav__link--active' : 'nav__link';
}
export function Sidebar() {
  const { user } = useAuth();
  const { count } = useCart();
  return (
    <nav className="nav" aria-label="メインメニュー">
      <NavLink to="/" end className={navClass}>
        ダッシュボード
      </NavLink>
      <NavLink to="/products" className={navClass}>
        商品一覧
      </NavLink>
      <NavLink to="/cart" className={navClass}>
        カート
        {count > 0 && <span className="badge">{count}</span>}
      </NavLink>
      <NavLink to="/orders" className={navClass}>
        注文履歴
      </NavLink>
      {user?.role === 'admin' && (
        <NavLink to="/reports" className={navClass}>
          売上レポート
        </NavLink>
      )}
      <NavLink to="/settings" className={navClass}>
        設定
      </NavLink>
    </nav>
  );
}
