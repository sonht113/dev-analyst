export function Sidebar({ orderCount }: { orderCount: number }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">DA</span>DevAnalyst
      </div>
      <div className="workspace">
        <strong>注文管理ワークスペース</strong>日本 · テスト環境
      </div>
      <div>
        <p className="nav-label">ワークスペース</p>
        <nav aria-label="ワークスペース内の移動">
          <a className="active" href="#orders">
            <span className="nav-symbol">▤</span>注文
            <span className="count-badge">{orderCount}</span>
          </a>
          <a href="#insights">
            <span className="nav-symbol">▥</span>概要
          </a>
          <a href="#activity">
            <span className="nav-symbol">◷</span>操作履歴
          </a>
        </nav>
      </div>
      <div className="sidebar-foot">
        <strong>操作の流れを確認</strong>絞り込み → 選択 → 承認
        <br />
        サンプルデータのみを使用し、実際のアカウントは使用しません。
      </div>
    </aside>
  );
}
