import type { Order } from '../services/demo-data.js';
import { exportOrders } from '../services/orders.js';

export function PageHeading({
  orders,
  busy,
  onReload,
}: {
  orders: readonly Order[];
  busy: boolean;
  onReload: () => void;
}) {
  return (
    <section className="page-heading">
      <div>
        <h1>注文管理センター</h1>
        <p className="muted">ひとつのワークスペースで注文の確認と処理を行えます。</p>
      </div>
      <div className="heading-actions">
        <button type="button" disabled={busy} onClick={() => exportOrders(orders)}>
          ↓ CSVを出力
        </button>
        <button className="primary" type="button" disabled={busy} onClick={onReload}>
          ↻ {busy ? '読み込み中…' : 'データを同期'}
        </button>
      </div>
    </section>
  );
}
