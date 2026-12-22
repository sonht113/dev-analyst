import { money, type Order } from '../services/demo-data.js';

function StatCard({
  icon,
  title,
  value,
  note,
}: {
  icon: string;
  title: string;
  value: string | number;
  note: string;
}) {
  return (
    <article className="card kpi">
      <span className="kpi-icon">{icon}</span>
      <div className="kpi-title">{title}</div>
      <div className="kpi-value">{value}</div>
      <span className="kpi-note">{note}</span>
    </article>
  );
}

export function StatsCards({ orders }: { orders: readonly Order[] }) {
  const pending = orders.filter((order) => order.status === 'pending').length,
    shipped = orders.filter((order) => order.status === 'shipped').length;
  const revenue = orders
    .filter((order) => order.status !== 'cancelled')
    .reduce((total, order) => total + order.quantity * order.unitPrice, 0);
  return (
    <section className="cards" aria-label="注文の集計">
      <StatCard
        icon="▤"
        title="注文総数"
        value={orders.length}
        note="デモセッションのサンプルデータ"
      />
      <StatCard icon="◷" title="承認待ち" value={pending} note="処理前に内容を確認してください" />
      <StatCard icon="✓" title="配送完了" value={shipped} note="現在の注文ステータスに基づく集計" />
      <StatCard
        icon="¥"
        title="有効な注文の合計金額"
        value={money(revenue)}
        note="キャンセル済みの注文を除く"
      />
    </section>
  );
}
