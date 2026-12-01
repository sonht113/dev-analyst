import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import type { Product } from '../types';

export interface CartItem {
  readonly productId: number;
  readonly name: string;
  readonly price: number;
  readonly stock: number;
  readonly quantity: number;
}

type CartAction =
  | { readonly type: 'add'; readonly product: Product; readonly quantity: number }
  | { readonly type: 'setQuantity'; readonly productId: number; readonly quantity: number }
  | { readonly type: 'remove'; readonly productId: number }
  | { readonly type: 'clear' };

const CART_KEY = 'example-cart';

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** 数量は常に 1〜在庫数 の範囲に収める。在庫切れ商品は追加しない。 */
export function cartReducer(state: readonly CartItem[], action: CartAction): CartItem[] {
  switch (action.type) {
    case 'add': {
      const { product, quantity } = action;
      if (product.stock === 0) return [...state];
      const existing = state.find((item) => item.productId === product.id);
      if (!existing)
        return [
          ...state,
          {
            productId: product.id,
            name: product.name,
            price: product.price,
            stock: product.stock,
            quantity: clamp(quantity, 1, product.stock),
          },
        ];
      return state.map((item) =>
        item.productId === product.id
          ? {
              ...item,
              stock: product.stock,
              quantity: clamp(item.quantity + quantity, 1, product.stock),
            }
          : item,
      );
    }
    case 'setQuantity':
      return state.map((item) =>
        item.productId === action.productId
          ? { ...item, quantity: clamp(action.quantity, 1, item.stock) }
          : item,
      );
    case 'remove':
      return state.filter((item) => item.productId !== action.productId);
    case 'clear':
      return [];
  }
}

function isCartItem(value: unknown): value is CartItem {
  return (
    typeof value === 'object' &&
    value !== null &&
    'productId' in value &&
    typeof value.productId === 'number' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'price' in value &&
    typeof value.price === 'number' &&
    'stock' in value &&
    typeof value.stock === 'number' &&
    'quantity' in value &&
    typeof value.quantity === 'number'
  );
}

function loadCart(): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isCartItem) : [];
  } catch {
    return [];
  }
}

interface CartValue {
  readonly items: readonly CartItem[];
  readonly count: number;
  readonly add: (product: Product, quantity?: number) => void;
  readonly setQuantity: (productId: number, quantity: number) => void;
  readonly remove: (productId: number) => void;
  readonly clear: () => void;
}

const CartContext = createContext<CartValue | null>(null);

export function CartProvider({ children }: { readonly children: ReactNode }) {
  const [items, dispatch] = useReducer(cartReducer, undefined, loadCart);

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
  }, [items]);

  const value = useMemo<CartValue>(
    () => ({
      items,
      count: items.reduce((sum, item) => sum + item.quantity, 0),
      add: (product, quantity = 1) => dispatch({ type: 'add', product, quantity }),
      setQuantity: (productId, quantity) => dispatch({ type: 'setQuantity', productId, quantity }),
      remove: (productId) => dispatch({ type: 'remove', productId }),
      clear: () => dispatch({ type: 'clear' }),
    }),
    [items],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart は CartProvider の内側で使用してください');
  return value;
}
