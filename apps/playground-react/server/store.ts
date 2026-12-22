import type { Order, OrderStatus } from '../src/entities/order/model';
import { createOrders, createProducts, customers } from './seed';

export interface Reply {
  status: number;
  body: unknown;
}
const fail = (status: number, message: string): Reply => ({ status, body: { message } });
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function idsOf(body: unknown): number[] | null {
  const ids = isRecord(body) ? body['ids'] : undefined;
  if (!Array.isArray(ids) || !ids.length || ids.length > 36) return null;
  const valid = ids.filter((id): id is number => Number.isSafeInteger(id));
  return valid.length === ids.length && new Set(ids).size === ids.length ? valid : null;
}

/** Which statuses each command accepts, and the status that it sets. */
const transitions: Record<string, { from: readonly OrderStatus[]; to: OrderStatus }> = {
  approve: { from: ['pending'], to: 'approved' },
  ship: { from: ['approved'], to: 'shipped' },
  cancel: { from: ['pending', 'approved'], to: 'cancelled' },
};

/** Process-local demo data. No database, credentials or external requests. */
export function createDemoStore() {
  let orders = createOrders();
  let products = createProducts();
  const orderList = (): Reply => ({ status: 200, body: { orders } });

  function move(command: string, body: unknown): Reply {
    const rule = Object.hasOwn(transitions, command) ? transitions[command] : undefined;
    if (!rule) return fail(404, '操作が見つかりません。');
    const ids = idsOf(body);
    if (!ids) return fail(400, '有効な注文を1〜36件選択してください。');
    const selected = orders.filter((order) => ids.includes(order.id));
    if (selected.length !== ids.length) return fail(404, '注文が見つかりません。');
    if (selected.some((order) => !rule.from.includes(order.status)))
      return fail(409, '現在のステータスではこの操作を行えません。');
    orders = orders.map((order) =>
      ids.includes(order.id) ? { ...order, status: rule.to } : order,
    );
    return orderList();
  }

  function update(id: number, body: unknown): Reply {
    const current = orders.find((order) => order.id === id);
    if (!current) return fail(404, '注文が見つかりません。');
    if (current.status !== 'pending') return fail(409, '承認待ちの注文のみ編集できます。');
    if (!isRecord(body)) return fail(400, 'デモのリクエストが無効です。');
    const { quantity, note, priority } = body;
    if (
      typeof quantity !== 'number' ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99 ||
      typeof note !== 'string' ||
      note.length > 500 ||
      typeof priority !== 'boolean'
    )
      return fail(400, '数量は1〜99、メモは500文字以内で入力してください。');
    const next: Order = { ...current, quantity, note, priority };
    orders = orders.map((order) => (order.id === id ? next : order));
    return orderList();
  }

  function restock(body: unknown): Reply {
    const id = isRecord(body) ? body['id'] : undefined;
    const amount = isRecord(body) ? body['amount'] : undefined;
    const product = products.find((item) => item.id === id);
    if (!product) return fail(404, '商品が見つかりません。');
    if (
      typeof amount !== 'number' ||
      !Number.isInteger(amount) ||
      amount < 1 ||
      product.stock + amount > product.capacity
    )
      return fail(400, '保管上限を超えない数量を入力してください。');
    const next = { ...product, stock: product.stock + amount };
    products = products.map((item) => (item.id === id ? next : item));
    return { status: 200, body: { products } };
  }

  return {
    handle(method: string, path: string, body: unknown): Reply {
      if (method === 'GET') {
        if (path === '/api/orders') return orderList();
        if (path === '/api/products') return { status: 200, body: { products } };
        if (path === '/api/customers') return { status: 200, body: { customers } };
      }
      const order = /^\/api\/orders\/(\d{1,6})$/.exec(path);
      if (method === 'PATCH' && order) return update(Number(order[1]), body);
      const command = /^\/api\/orders\/([a-z]+)$/.exec(path);
      if (method === 'POST' && command) return move(command[1] ?? '', body);
      if (method === 'POST' && path === '/api/products/restock') return restock(body);
      if (method === 'POST' && path === '/api/demo/reset') {
        orders = createOrders();
        products = createProducts();
        return orderList();
      }
      return fail(404, 'デモAPIにこの操作はありません。');
    },
  };
}
