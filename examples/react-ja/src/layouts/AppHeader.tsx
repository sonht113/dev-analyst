import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../utils/format';
export function AppHeader() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  function handleLogout() {
    signOut();
    navigate('/login', { replace: true });
  }
  return (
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
  );
}
