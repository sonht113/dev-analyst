export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  capacity: number;
}
export type StockLevel = 'empty' | 'low' | 'enough';

export function stockLevel(product: Product): StockLevel {
  if (product.stock === 0) return 'empty';
  return product.stock / product.capacity < 0.25 ? 'low' : 'enough';
}
