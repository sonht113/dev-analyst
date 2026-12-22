import { activeRevenue, countByStatus, type Order } from '@/entities/order';
import { formatMoney } from '@/shared/lib';
import { StatCard } from '@/shared/ui';

export function KpiGrid({ orders }: { orders: readonly Order[] }) {
  return (
    <section className="cards" aria-label="注文の集計">
      <StatCard
        icon="▤"
        title="注文総数"
        value={orders.length}
        note="デモセッションのサンプルデータ"
      />
      <StatCard
        icon="◷"
        title="承認待ち"
        value={countByStatus(orders, 'pending')}
        note="処理前に内容を確認してください"
      />
      <StatCard
        icon="✓"
        title="配送完了"
        value={countByStatus(orders, 'shipped')}
        note="現在の注文ステータスに基づく集計"
      />
      <StatCard
        icon="¥"
        title="有効な注文の合計金額"
        value={formatMoney(activeRevenue(orders))}
        note="キャンセル済みの注文を除く"
      />
    </section>
  );
}
