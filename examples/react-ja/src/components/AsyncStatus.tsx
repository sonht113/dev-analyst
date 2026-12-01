interface AsyncStatusProps {
  readonly loading: boolean;
  readonly error: string;
  readonly onRetry: () => void;
}

/** 読み込み中・エラー時の共通表示。どちらでもなければ何も描画しない。 */
export function AsyncStatus({ loading, error, onRetry }: AsyncStatusProps) {
  if (error)
    return (
      <div className="alert alert--error" role="alert">
        <span>{error}</span>
        <button type="button" onClick={onRetry}>
          再試行
        </button>
      </div>
    );
  if (loading) return <p className="muted">読み込み中…</p>;
  return null;
}
