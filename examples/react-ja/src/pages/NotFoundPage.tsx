import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <section className="card empty">
      <h1>ページが見つかりません</h1>
      <p className="muted">URL が間違っているか、ページが削除された可能性があります。</p>
      <Link to="/">ダッシュボードへ戻る</Link>
    </section>
  );
}
