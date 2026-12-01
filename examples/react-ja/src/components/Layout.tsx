import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { ROLE_LABELS } from '../utils/format';

function navClass({ isActive }: { readonly isActive: boolean }): string {
  return isActive ? 'nav__link nav__link--active' : 'nav__link';
}

export function Layout() {
  const { user, signOut } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();

  function handleLogout() {
    signOut();
    navigate('/login', { replace: true });
  }

  return (
    <div className="layout">
      <header className="topbar">
        <span className="topbar__brand">販売管理システム</span>
        {user && (
          <div className="topbar__user">
            <span>{user.name}</span>
            <span className={`role role--${user.role}`}>{ROLE_LABELS[user.role]}</span>
            <button type="button" onClick={handleLogout}>
              ログアウト
            </button>
          </div>
        )}
      </header>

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

      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
