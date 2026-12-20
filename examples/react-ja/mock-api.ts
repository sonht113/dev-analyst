import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';
import type {
  Category,
  DashboardSummary,
  Order,
  OrderLine,
  OrderStatus,
  Product,
  ProductPage,
  ProductSort,
  SalesReportRow,
  Session,
  User,
} from './src/types.ts';
import { calculateTotals } from './src/utils/pricing.ts';
import { assessShipment, MAX_ORDERS, MIN_ORDERS } from './src/features/orders/shipment.ts';

/**
 * 開発／プレビュー用のモックAPI。データはサーバーのメモリ内だけに保持される。
 * 認証は `Authorization: Bearer demo-<ユーザーID>` 形式の疑似トークン。
 */

interface Account extends User {
  readonly password: string;
}

const ACCOUNTS: readonly Account[] = [
  { id: 1, name: '山田 太郎', email: 'admin@example.jp', role: 'admin', password: 'password123' },
  { id: 2, name: '佐藤 花子', email: 'staff@example.jp', role: 'staff', password: 'password123' },
];

const COUPONS: Readonly<Record<string, number>> = { WELCOME10: 0.1, VIP20: 0.2 };
const PAGE_SIZE = 6;
const BODY_LIMIT = 16_384;
const CATEGORIES: readonly Category[] = ['audio', 'peripheral', 'display', 'storage'];
const SORTS: readonly ProductSort[] = ['recommended', 'price-asc', 'price-desc', 'name'];

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function seedProducts(): Product[] {
  return [
    {
      id: 101,
      name: 'ワイヤレスイヤホン Pro',
      category: 'audio',
      price: 18800,
      stock: 12,
      description: 'ノイズキャンセリング対応の完全ワイヤレスイヤホン。',
    },
    {
      id: 102,
      name: 'Bluetoothスピーカー',
      category: 'audio',
      price: 6980,
      stock: 0,
      description: '防水仕様のポータブルスピーカー。',
    },
    {
      id: 103,
      name: 'USBマイク',
      category: 'audio',
      price: 9800,
      stock: 3,
      description: 'オンライン会議に最適なコンデンサーマイク。',
    },
    {
      id: 201,
      name: '機械式キーボード',
      category: 'peripheral',
      price: 14800,
      stock: 8,
      description: '静音赤軸を採用した日本語配列キーボード。',
    },
    {
      id: 202,
      name: 'ゲーミングマウス',
      category: 'peripheral',
      price: 7480,
      stock: 25,
      description: '軽量設計の高精度マウス。',
    },
    {
      id: 203,
      name: 'USB-Cハブ 7in1',
      category: 'peripheral',
      price: 4980,
      stock: 2,
      description: 'HDMI・SDカード・USB-A に対応したハブ。',
    },
    {
      id: 204,
      name: 'ウェブカメラ フルHD',
      category: 'peripheral',
      price: 5980,
      stock: 0,
      description: 'オートフォーカス対応のウェブカメラ。',
    },
    {
      id: 301,
      name: '27インチ 4Kモニター',
      category: 'display',
      price: 49800,
      stock: 5,
      description: 'sRGB 99% の高画質モニター。',
    },
    {
      id: 302,
      name: 'モバイルモニター 15.6インチ',
      category: 'display',
      price: 22800,
      stock: 1,
      description: 'USB-C 一本で接続できる薄型モニター。',
    },
    {
      id: 303,
      name: 'モニターアーム',
      category: 'display',
      price: 8980,
      stock: 14,
      description: 'ガス圧式のシングルモニターアーム。',
    },
    {
      id: 401,
      name: '外付けSSD 1TB',
      category: 'storage',
      price: 12800,
      stock: 20,
      description: '最大 1,050MB/秒 の高速転送。',
    },
    {
      id: 402,
      name: 'microSDカード 256GB',
      category: 'storage',
      price: 3980,
      stock: 40,
      description: '4K動画の撮影にも対応。',
    },
    {
      id: 403,
      name: 'NAS 2ベイ',
      category: 'storage',
      price: 34800,
      stock: 0,
      description: '家庭やオフィスのデータ共有に。',
    },
  ];
}

function createOrder(
  id: number,
  createdBy: string,
  lines: OrderLine[],
  couponCode: string | null,
  status: OrderStatus,
  createdAt: string,
): Order {
  const rate = couponCode ? (COUPONS[couponCode] ?? 0) : 0;
  return { id, createdAt, createdBy, status, couponCode, lines, ...calculateTotals(lines, rate) };
}

function line(product: Product | undefined, quantity: number): OrderLine {
  if (!product) throw new Error('Unknown seed product');
  return { productId: product.id, name: product.name, price: product.price, quantity };
}

function seedOrders(products: readonly Product[]): Order[] {
  const find = (id: number) => products.find((product) => product.id === id);
  return [
    createOrder(
      1007,
      '佐藤 花子',
      [line(find(101), 3)],
      'VIP20',
      'pending',
      '2026-12-03T15:30:00+09:00',
    ),
    createOrder(
      1006,
      '山田 太郎',
      [line(find(301), 1)],
      null,
      'pending',
      '2026-12-02T12:10:00+09:00',
    ),
    createOrder(
      1005,
      '山田 太郎',
      [line(find(103), 1)],
      null,
      'pending',
      '2026-12-01T09:20:00+09:00',
    ),
    createOrder(
      1001,
      '山田 太郎',
      [line(find(301), 1), line(find(303), 1)],
      null,
      'shipped',
      '2026-11-25T10:15:00+09:00',
    ),
    createOrder(
      1002,
      '佐藤 花子',
      [line(find(202), 2)],
      'WELCOME10',
      'shipped',
      '2026-11-27T14:40:00+09:00',
    ),
    createOrder(
      1003,
      '佐藤 花子',
      [line(find(402), 3)],
      null,
      'pending',
      '2026-11-29T09:05:00+09:00',
    ),
    createOrder(
      1004,
      '山田 太郎',
      [line(find(101), 1), line(find(203), 1)],
      'VIP20',
      'cancelled',
      '2026-11-30T18:20:00+09:00',
    ),
  ];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toUser({ id, name, email, role }: Account): User {
  return { id, name, email, role };
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const chunk of request) {
    body += String(chunk);
    if (body.length > BODY_LIMIT) throw new HttpError(413, 'リクエストが大きすぎます');
  }
  try {
    return body ? JSON.parse(body) : {};
  } catch {
    throw new HttpError(400, 'JSON の形式が正しくありません');
  }
}

export function mockApi(): Plugin {
  const products = seedProducts();
  const orders = seedOrders(products);
  let nextOrderId = 1008;

  function authenticate(request: IncomingMessage): User {
    const match = /^Bearer demo-(\d+)$/.exec(request.headers.authorization ?? '');
    const account = match ? ACCOUNTS.find((item) => item.id === Number(match[1])) : undefined;
    if (!account)
      throw new HttpError(401, 'ログインの有効期限が切れました。もう一度ログインしてください。');
    return toUser(account);
  }

  function findOrder(id: number): Order {
    const order = orders.find((item) => item.id === id);
    if (!order) throw new HttpError(404, '注文が見つかりません');
    return order;
  }

  function replaceOrder(updated: Order): Order {
    orders.splice(
      orders.findIndex((item) => item.id === updated.id),
      1,
      updated,
    );
    return updated;
  }

  function listProducts(url: URL): ProductPage {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const categoryParam = url.searchParams.get('category') ?? '';
    const category = CATEGORIES.find((item) => item === categoryParam);
    const sort = SORTS.find((item) => item === url.searchParams.get('sort')) ?? 'recommended';
    const filtered = products
      .filter((product) => !category || product.category === category)
      .filter(
        (product) =>
          !q ||
          product.name.toLowerCase().includes(q) ||
          product.description.toLowerCase().includes(q),
      );
    if (sort === 'price-asc') filtered.sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') filtered.sort((a, b) => b.price - a.price);
    if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    const lastPage = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const page = Math.min(Math.max(1, Number(url.searchParams.get('page')) || 1), lastPage);
    return {
      items: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
      total: filtered.length,
      page,
      pageSize: PAGE_SIZE,
    };
  }

  function placeOrder(user: User, input: unknown): Order {
    if (!isRecord(input) || !Array.isArray(input['lines']) || input['lines'].length === 0)
      throw new HttpError(400, 'カートが空です');
    const couponCode = typeof input['couponCode'] === 'string' ? input['couponCode'] : null;
    if (couponCode !== null && COUPONS[couponCode] === undefined)
      throw new HttpError(400, 'クーポンコードが無効です');
    const lines: OrderLine[] = [];
    for (const entry of input['lines']) {
      const productId = isRecord(entry) ? entry['productId'] : undefined;
      const quantity = isRecord(entry) ? entry['quantity'] : undefined;
      const product = products.find((item) => item.id === productId);
      if (!product || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1)
        throw new HttpError(400, '注文内容が正しくありません');
      if (quantity > product.stock)
        throw new HttpError(
          409,
          `「${product.name}」の在庫が不足しています（残り${product.stock}点）`,
        );
      lines.push({ productId: product.id, name: product.name, price: product.price, quantity });
    }
    for (const item of lines) {
      const index = products.findIndex((product) => product.id === item.productId);
      const product = products[index];
      if (product) products[index] = { ...product, stock: product.stock - item.quantity };
    }
    const order = createOrder(
      nextOrderId++,
      user.name,
      lines,
      couponCode,
      'pending',
      new Date().toISOString(),
    );
    orders.unshift(order);
    return order;
  }

  function changeStatus(user: User, order: Order, input: unknown): Order {
    const status = isRecord(input) ? input['status'] : undefined;
    if (order.status !== 'pending') throw new HttpError(409, '未処理の注文のみ変更できます');
    if (status === 'shipped') {
      if (user.role !== 'admin') throw new HttpError(403, '発送処理は管理者のみ実行できます');
      return replaceOrder({ ...order, status: 'shipped' });
    }
    if (status === 'cancelled') {
      for (const item of order.lines) {
        const index = products.findIndex((product) => product.id === item.productId);
        const product = products[index];
        if (product) products[index] = { ...product, stock: product.stock + item.quantity };
      }
      return replaceOrder({ ...order, status: 'cancelled' });
    }
    throw new HttpError(400, '変更できないステータスです');
  }

  function shipBatch(user: User, input: unknown): Order[] {
    if (user.role !== 'admin') throw new HttpError(403, '一括発送は管理者のみ実行できます。');
    const ids: unknown = isRecord(input) ? input['orderIds'] : undefined;
    if (
      !Array.isArray(ids) ||
      ids.length < MIN_ORDERS ||
      ids.length > MAX_ORDERS ||
      !ids.every((id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0) ||
      new Set(ids).size !== ids.length
    ) {
      throw new HttpError(400, '一括発送する注文番号が正しくありません。');
    }
    // 全件を最新の状態で検証してから、一度に反映する。
    const selected = orders.filter((order) => ids.includes(order.id));
    if (selected.length !== ids.length || selected.some((order) => order.status !== 'pending')) {
      throw new HttpError(409, '注文の状態が変わりました。発送せずに一覧を更新します。');
    }
    if (!assessShipment(selected).eligible) {
      throw new HttpError(400, '一括発送の金額上限を超えています。');
    }
    return selected.map((order) => replaceOrder({ ...order, status: 'shipped' }));
  }

  function dashboard(): DashboardSummary {
    const active = orders.filter((order) => order.status !== 'cancelled');
    return {
      totalSales: active.reduce((sum, order) => sum + order.total, 0),
      orderCount: active.length,
      pendingCount: orders.filter((order) => order.status === 'pending').length,
      outOfStock: products.filter((product) => product.stock === 0).length,
      recentOrders: orders.slice(0, 5),
    };
  }

  function salesReport(): SalesReportRow[] {
    return CATEGORIES.map((category) => {
      let quantity = 0;
      let revenue = 0;
      for (const order of orders) {
        if (order.status === 'cancelled') continue;
        for (const item of order.lines) {
          if (products.find((product) => product.id === item.productId)?.category !== category)
            continue;
          quantity += item.quantity;
          revenue += item.price * item.quantity;
        }
      }
      return { category, quantity, revenue };
    });
  }

  async function handle(request: IncomingMessage, url: URL): Promise<[number, unknown]> {
    const method = request.method ?? 'GET';
    const path = url.pathname;

    if (path === '/api/auth/login' && method === 'POST') {
      const input = await readJson(request);
      const email = isRecord(input) ? input['email'] : undefined;
      const password = isRecord(input) ? input['password'] : undefined;
      const account = ACCOUNTS.find((item) => item.email === email && item.password === password);
      if (!account) throw new HttpError(401, 'メールアドレスまたはパスワードが正しくありません');
      const session: Session = { token: `demo-${account.id}`, user: toUser(account) };
      return [200, session];
    }

    const user = authenticate(request);

    if (path === '/api/dashboard' && method === 'GET') return [200, dashboard()];
    if (path === '/api/products' && method === 'GET') return [200, listProducts(url)];

    const productMatch = /^\/api\/products\/(\d+)$/.exec(path);
    if (productMatch && method === 'GET') {
      const product = products.find((item) => item.id === Number(productMatch[1]));
      if (!product) throw new HttpError(404, '商品が見つかりません');
      return [200, product];
    }

    if (path === '/api/orders' && method === 'GET') {
      const status = url.searchParams.get('status');
      return [200, status ? orders.filter((order) => order.status === status) : orders];
    }
    if (path === '/api/orders' && method === 'POST')
      return [201, placeOrder(user, await readJson(request))];
    if (path === '/api/orders/ship' && method === 'POST')
      return [200, shipBatch(user, await readJson(request))];

    const orderMatch = /^\/api\/orders\/(\d+)$/.exec(path);
    if (orderMatch && method === 'GET') return [200, findOrder(Number(orderMatch[1]))];
    if (orderMatch && method === 'PATCH') {
      const input = await readJson(request);
      return [200, changeStatus(user, findOrder(Number(orderMatch[1])), input)];
    }

    const couponMatch = /^\/api\/coupons\/([A-Za-z0-9]+)$/.exec(path);
    if (couponMatch && method === 'GET') {
      const code = (couponMatch[1] ?? '').toUpperCase();
      const rate = COUPONS[code];
      if (rate === undefined) throw new HttpError(404, 'クーポンコードが見つかりません');
      return [200, { code, rate }];
    }

    if (path === '/api/reports/sales' && method === 'GET') {
      if (user.role !== 'admin') throw new HttpError(403, 'このレポートは管理者のみ閲覧できます');
      return [200, salesReport()];
    }

    throw new HttpError(404, 'API が見つかりません');
  }

  const middleware: Connect.NextHandleFunction = (request, response, next) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) {
      next();
      return;
    }
    handle(request, url)
      .then(([status, body]) => send(response, status, body))
      .catch((error: unknown) => {
        if (error instanceof HttpError) send(response, error.status, { message: error.message });
        else send(response, 500, { message: 'サーバーでエラーが発生しました' });
      });
  };

  return {
    name: 'example-mock-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
