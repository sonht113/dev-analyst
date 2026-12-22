import { orderStatuses, statusLabels, type Order } from '../services/demo-data.js';

export function StatusBreakdown({ orders }: { orders: readonly Order[] }) {
  return (
    <section className="card" id="insights">
      <div className="section-heading">
        <h2>ステータス別の内訳</h2>
        <span className="muted">デモデータから集計</span>
      </div>
      <div className="pipeline">
        {orderStatuses.map((value) => {
          const total = orders.filter((order) => order.status === value).length;
          return (
            <div className="pipeline-row" key={value}>
              <span>{statusLabels[value]}</span>
              <div className="bar-track">
                <span className="bar-fill" style={{ width: (total / orders.length) * 100 + '%' }} />
              </div>
              <strong>{total}</strong>
            </div>
          );
        })}
      </div>
    </section>
  );
}
