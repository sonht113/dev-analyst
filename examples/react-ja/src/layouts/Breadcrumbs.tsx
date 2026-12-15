import { Link, useLocation } from 'react-router-dom';
const LABELS: Readonly<Record<string, string>> = {
  products: '商品一覧',
  orders: '注文履歴',
  cart: 'カート',
  reports: '売上レポート',
  settings: '設定',
};
export function Breadcrumbs() {
  const { pathname } = useLocation();
  const [section, detail] = pathname.split('/').filter(Boolean);
  if (!section) return null;
  return (
    <nav className="breadcrumbs" aria-label="パンくずリスト">
      <Link to="/">ホーム</Link>
      <span aria-hidden="true">/</span>
      {detail ? (
        <>
          <Link to={`/${section}`}>{LABELS[section] ?? 'ページ'}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">詳細 #{detail}</span>
        </>
      ) : (
        <span aria-current="page">{LABELS[section] ?? 'ページが見つかりません'}</span>
      )}
    </nav>
  );
}
