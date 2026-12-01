import { http } from '../lib/http';
import type { Category, Product, ProductPage, ProductSort } from '../types';

export interface ProductQuery {
  readonly q: string;
  readonly category: Category | '';
  readonly sort: ProductSort;
  readonly page: number;
}

export async function getProducts(query: ProductQuery, signal?: AbortSignal): Promise<ProductPage> {
  const { data } = await http.get<ProductPage>('/products', {
    params: {
      q: query.q || undefined,
      category: query.category || undefined,
      sort: query.sort,
      page: query.page,
    },
    signal,
  });
  return data;
}

export async function getProduct(id: number, signal?: AbortSignal): Promise<Product> {
  const { data } = await http.get<Product>(`/products/${id}`, { signal });
  return data;
}
