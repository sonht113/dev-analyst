import { Button } from './Button';

export function ErrorBanner({
  message,
  busy = false,
  onRetry,
}: {
  message: string;
  busy?: boolean;
  onRetry: () => void;
}) {
  return (
    <div role="alert" aria-label="デモAPIエラー" className="error-banner">
      <p>{message}</p>
      <Button busy={busy} onClick={onRetry}>
        再試行
      </Button>
    </div>
  );
}
