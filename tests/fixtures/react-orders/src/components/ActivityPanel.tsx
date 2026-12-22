export function ActivityPanel({ items }: { items: readonly string[] }) {
  return (
    <section className="card" id="activity">
      <div className="section-heading">
        <h2>最近の操作</h2>
        <span className="muted">現在のセッション</span>
      </div>
      <div className="activity">
        {items.map((item, index) => (
          <article className="activity-item" key={index + item}>
            <span className="activity-dot" />
            <div>
              {item}
              <small>架空のデータ · ディスクへの保存なし</small>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
