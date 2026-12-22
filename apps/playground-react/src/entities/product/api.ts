import { http } from '@/shared/api';
import { isCount, isRecord, isText, listOf } from '@/shared/lib';
import type { Product } from './model';

function isProduct(value: unknown): value is Product {
  return (
    isRecord(value) &&
    isText(value['id']) &&
    isText(value['name']) &&
    isText(value['category']) &&
    isCount(value['price']) &&
    isCount(value['stock']) &&
    isCount(value['capacity'])
  );
}

export async function fetchProducts(signal?: AbortSignal) {
  return listOf(await http.get('/api/products', signal), 'products', isProduct);
}
export async function restockProduct(id: string, amount: number) {
  return listOf(await http.post('/api/products/restock', { id, amount }), 'products', isProduct);
}
