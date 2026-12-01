import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/http';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FieldErrors {
  email?: string;
  password?: string;
}

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!email) errors.email = 'メールアドレスを入力してください。';
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'メールアドレスの形式が正しくありません。';
  if (!password) errors.password = 'パスワードを入力してください。';
  else if (password.length < 8) errors.password = 'パスワードは8文字以上で入力してください。';
  return errors;
}

function redirectTarget(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state) {
    if (typeof state.from === 'string' && state.from.startsWith('/')) return state.from;
  }
  return '/';
}

export function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validate(email.trim(), password);
    setErrors(nextErrors);
    setSubmitError('');
    if (nextErrors.email || nextErrors.password) return;

    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      navigate(redirectTarget(location.state), { replace: true });
    } catch (error) {
      setSubmitError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemoAccount(demoEmail: string) {
    setEmail(demoEmail);
    setPassword('password123');
    setErrors({});
  }

  return (
    <div className="login">
      <form className="card login__form" onSubmit={handleSubmit} noValidate>
        <h1>販売管理システム</h1>
        <p className="muted">アカウント情報を入力してログインしてください。</p>

        <label>
          メールアドレス
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(errors.email)}
          />
        </label>
        {errors.email && <p className="field-error">{errors.email}</p>}

        <label>
          パスワード
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(errors.password)}
          />
        </label>
        {errors.password && <p className="field-error">{errors.password}</p>}

        {submitError && (
          <p className="alert alert--error" role="alert">
            {submitError}
          </p>
        )}

        <button type="submit" className="button--primary" disabled={submitting}>
          {submitting ? 'ログイン中…' : 'ログイン'}
        </button>

        <div className="demo-accounts">
          <p className="muted">デモアカウント（パスワード：password123）</p>
          <button type="button" onClick={() => fillDemoAccount('admin@example.jp')}>
            管理者で入力
          </button>
          <button type="button" onClick={() => fillDemoAccount('staff@example.jp')}>
            スタッフで入力
          </button>
        </div>
      </form>
    </div>
  );
}
