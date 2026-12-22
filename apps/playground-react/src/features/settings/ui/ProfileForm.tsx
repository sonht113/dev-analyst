import { useRef, useState, type FormEvent } from 'react';
import { useNotifications } from '@/features/notifications';
import { Button, TextField } from '@/shared/ui';

export function ProfileForm() {
  const [name, setName] = useState('デモユーザー');
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const { success } = useNotifications();
  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError('表示名を入力してください。');
      field.current?.focus();
      return;
    }
    setError(null);
    success('プロフィールを保存しました。');
  }
  return (
    <form className="settings-form" onSubmit={handleSubmit}>
      <TextField
        ref={field}
        label="表示名"
        hint="画面上の表示だけを変更します。"
        maxLength={40}
        value={name}
        aria-invalid={error !== null}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField label="デモ用パスワード" type="password" autoComplete="off" />
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <Button variant="primary" type="submit">
        プロフィールを保存
      </Button>
    </form>
  );
}
