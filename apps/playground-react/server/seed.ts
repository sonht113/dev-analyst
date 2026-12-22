import type { Customer } from '../src/entities/customer/model';
import type { Order, OrderStatus } from '../src/entities/order/model';
import type { Product } from '../src/entities/product/model';

/** Synthetic data only. No name, amount or note belongs to a real person or company. */
export const customers: readonly Customer[] = [
  { id: 'c-01', name: '青空ストア', region: '東京', rank: 'gold', since: '2021-04-12' },
  { id: 'c-02', name: 'さくらスタジオ', region: '京都', rank: 'silver', since: '2022-01-20' },
  { id: 'c-03', name: 'ひかりマーケット', region: '大阪', rank: 'gold', since: '2020-09-03' },
  { id: 'c-04', name: '東京デザイン', region: '東京', rank: 'regular', since: '2024-06-18' },
  { id: 'c-05', name: 'なみ工房', region: '福岡', rank: 'silver', since: '2023-02-07' },
  { id: 'c-06', name: 'くも書店', region: '札幌', rank: 'regular', since: '2025-03-25' },
];

export function createProducts(): Product[] {
  return [
    {
      id: 'p-01',
      name: 'メカニカルキーボード',
      category: '入力機器',
      price: 12800,
      stock: 64,
      capacity: 120,
    },
    {
      id: 'p-02',
      name: 'ワイヤレスマウス',
      category: '入力機器',
      price: 4900,
      stock: 18,
      capacity: 150,
    },
    {
      id: 'p-03',
      name: '27インチモニター',
      category: '表示機器',
      price: 32800,
      stock: 0,
      capacity: 40,
    },
    {
      id: 'p-04',
      name: 'デスクライト',
      category: 'デスク用品',
      price: 6400,
      stock: 52,
      capacity: 80,
    },
    {
      id: 'p-05',
      name: 'USB-Cハブ',
      category: '周辺機器',
      price: 8900,
      stock: 21,
      capacity: 100,
    },
    {
      id: 'p-06',
      name: 'スタジオヘッドホン',
      category: '音響機器',
      price: 15800,
      stock: 33,
      capacity: 60,
    },
  ];
}

export function createOrders(): Order[] {
  const states: readonly OrderStatus[] = [
    'pending',
    'approved',
    'shipped',
    'pending',
    'cancelled',
    'pending',
  ];
  const products = createProducts();
  return Array.from({ length: 36 }, (_, index) => {
    const customer = customers[index % 6];
    const product = products[index % 6];
    return {
      id: 42 + index,
      customerId: customer?.id ?? 'c-01',
      customer: customer?.name ?? 'サンプル顧客',
      productId: product?.id ?? 'p-01',
      product: product?.name ?? 'サンプル商品',
      quantity: (index % 4) + 1,
      unitPrice: product?.price ?? 1000,
      status: states[index % 6] ?? 'pending',
      priority: index % 5 === 0,
      note: '営業時間内に配送してください。',
      date: `2026-11-${String(16 - (index % 12)).padStart(2, '0')}`,
    };
  });
}
