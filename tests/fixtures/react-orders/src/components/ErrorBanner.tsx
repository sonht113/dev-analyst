export function ErrorBanner({
  message,
  busy,
  onRetry,
}: {
  message: string;
  busy: boolean;
  onRetry: () => void;
}) {
  return (
    <div role="alert" aria-label="デモAPIエラー" className="error-banner">
      <p>{message}</p>
      <button type="button" disabled={busy} onClick={onRetry}>
        再試行
      </button>
    </div>
  );
}
