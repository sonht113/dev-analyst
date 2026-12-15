import { Link } from 'react-router-dom';
import type { CartItem } from '../../../context/CartContext';
import { formatYen } from '../../../utils/format';
export function CartLines({
  items,
  setQuantity,
  remove,
}: {
  readonly items: readonly CartItem[];
  readonly setQuantity: (id: number, quantity: number) => void;
  readonly remove: (id: number) => void;
}) {
  return (
    <div className="card table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th>商品</th>
            <th>単価</th>
            <th>数量</th>
            <th>小計</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.productId}>
              <td>
                <Link to={`/products/${item.productId}`}>{item.name}</Link>
              </td>
              <td>{formatYen(item.price)}</td>
              <td>
                <div className="stepper">
                  <button
                    type="button"
                    aria-label="数量を減らす"
                    disabled={item.quantity <= 1}
                    onClick={() => setQuantity(item.productId, item.quantity - 1)}
                  >
                    −
                  </button>
                  <span>{item.quantity}</span>
                  <button
                    type="button"
                    aria-label="数量を増やす"
                    disabled={item.quantity >= item.stock}
                    onClick={() => setQuantity(item.productId, item.quantity + 1)}
                  >
                    ＋
                  </button>
                </div>
              </td>
              <td>{formatYen(item.price * item.quantity)}</td>
              <td>
                <button
                  type="button"
                  className="button--danger"
                  onClick={() => remove(item.productId)}
                >
                  削除
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
