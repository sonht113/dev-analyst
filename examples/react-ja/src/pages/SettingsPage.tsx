import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { ROLE_LABELS } from '../utils/format';

interface Preferences {
  readonly emailNotification: boolean;
  readonly stockAlert: boolean;
  readonly weeklyReport: boolean;
}

const DEFAULT_PREFERENCES: Preferences = {
  emailNotification: true,
  stockAlert: true,
  weeklyReport: false,
};

function isPreferences(value: unknown): value is Preferences {
  return (
    typeof value === 'object' &&
    value !== null &&
    'emailNotification' in value &&
    typeof value.emailNotification === 'boolean' &&
    'stockAlert' in value &&
    typeof value.stockAlert === 'boolean' &&
    'weeklyReport' in value &&
    typeof value.weeklyReport === 'boolean'
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const [saved, setSaved] = useLocalStorage(
    'example-preferences',
    DEFAULT_PREFERENCES,
    isPreferences,
  );
  const [draft, setDraft] = useState<Preferences>(saved);
  const [message, setMessage] = useState('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 2000);
    return () => window.clearTimeout(timer);
  }, [message]);

  function toggle(key: 'emailNotification' | 'stockAlert' | 'weeklyReport') {
    setDraft((current) => ({ ...current, [key]: !current[key] }));
  }

  function handleSave() {
    setSaved(draft);
    setMessage('設定を保存しました。');
  }

  function handleReset() {
    setDraft(DEFAULT_PREFERENCES);
  }

  if (!user) return null;

  return (
    <section>
      <h1>設定</h1>

      <div className="card">
        <h2>プロフィール</h2>
        <dl className="profile">
          <dt>氏名</dt>
          <dd>{user.name}</dd>
          <dt>メールアドレス</dt>
          <dd>{user.email}</dd>
          <dt>権限</dt>
          <dd>{ROLE_LABELS[user.role]}</dd>
        </dl>
      </div>

      <div className="card">
        <h2>通知設定</h2>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={draft.emailNotification}
            onChange={() => toggle('emailNotification')}
          />
          注文があったらメールで通知する
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={draft.stockAlert}
            disabled={!draft.emailNotification}
            onChange={() => toggle('stockAlert')}
          />
          在庫が少なくなったら通知する
        </label>
        {user.role === 'admin' && (
          <label className="checkbox">
            <input
              type="checkbox"
              checked={draft.weeklyReport}
              onChange={() => toggle('weeklyReport')}
            />
            週次売上レポートを受け取る（管理者のみ）
          </label>
        )}

        <div className="dialog__actions">
          <button type="button" onClick={handleReset}>
            初期値に戻す
          </button>
          <button type="button" className="button--primary" disabled={!dirty} onClick={handleSave}>
            保存
          </button>
        </div>
        {message && (
          <p className="alert alert--success" role="status">
            {message}
          </p>
        )}
      </div>

      {user.role === 'admin' ? (
        <div className="card">
          <h2>管理者メニュー</h2>
          <Link to="/reports">売上レポートを見る</Link>
        </div>
      ) : (
        <p className="muted">管理者メニューは管理者のみ利用できます。</p>
      )}
    </section>
  );
}
