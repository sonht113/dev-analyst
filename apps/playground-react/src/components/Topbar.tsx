export function Topbar() {
  return (
    <header className="topbar">
      <div className="breadcrumbs">
        ワークスペース <span> / </span>
        <strong>注文</strong>
      </div>
      <div className="topbar-right">
        <span className="demo-pill">● サンプルデータ</span>
        <span className="muted">日本・東京</span>
        <span className="avatar" aria-label="デモユーザー">
          HT
        </span>
      </div>
    </header>
  );
}
