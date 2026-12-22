import { money, statusLabels, type Order } from '../services/demo-data.js';

export function OrderRow({
  order,
  selected,
  onToggle,
  onOpen,
}: {
  order: Order;
  selected: boolean;
  onToggle: (id: number) => void;
  onOpen: (order: Order) => void;
}) {
  return (
    <tr data-testid={'order-row-' + order.id} className={selected ? 'selected' : ''}>
      <td>
        <input
          aria-label={'注文を選択: ' + order.id}
          type="checkbox"
          checked={selected}
          onChange={() => onToggle(order.id)}
        />
      </td>
      <td>
        <button className="small quiet order-number" type="button" onClick={() => onOpen(order)}>
          #{order.id}
        </button>
        <p className="muted">
          {order.product}
          {order.priority && <span className="priority">● 優先</span>}
        </p>
      </td>
      <td>
        <div className="customer">
          <span className="avatar">{order.customer.slice(0, 1)}</span>
          <div>
            <strong>{order.customer}</strong>
            <small>サンプル顧客 · 日本</small>
          </div>
        </div>
      </td>
      <td className="muted">{order.date}</td>
      <td>
        <strong>{money(order.quantity * order.unitPrice)}</strong>
        <p className="muted">{order.quantity} 点</p>
      </td>
      <td>
        <span className={'status ' + order.status}>{statusLabels[order.status]}</span>
      </td>
      <td>
        <button
          className="small"
          type="button"
          aria-label={'注文の詳細: ' + order.id}
          onClick={() => onOpen(order)}
        >
          詳細 ↗
        </button>
      </td>
    </tr>
  );
}
