import type { Session } from '../types';

const SESSION_KEY = 'example-session';

function isSession(value: unknown): value is Session {
  if (typeof value !== 'object' || value === null) return false;
  if (!('token' in value) || typeof value.token !== 'string') return false;
  if (!('user' in value) || typeof value.user !== 'object' || value.user === null) return false;
  const user = value.user;
  return (
    'id' in user &&
    typeof user.id === 'number' &&
    'name' in user &&
    typeof user.name === 'string' &&
    'role' in user &&
    (user.role === 'admin' || user.role === 'staff')
  );
}

/** ログイン情報はタブを閉じると消える sessionStorage に保存する。 */
export function loadSession(): Session | null {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null');
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}
