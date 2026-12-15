import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ProductResults } from './ProductResults';
import type { Product } from '../../../types';

const product: Product = {
  id: 1,
  name: 'テスト商品',
  category: 'audio',
  price: 1000,
  stock: 2,
  description: '説明',
};
function render(stock: number, quantity: number, view: 'grid' | 'table') {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(ProductResults, {
        products: [{ ...product, stock }],
        view,
        quantityInCart: () => quantity,
        onAdd: () => undefined,
      }),
    ),
  );
}
describe.each(['grid', 'table'] as const)('%s stock rules', (view) => {
  it('allows adding a product below its stock limit', () => {
    const html = render(2, 1, view);
    expect(html).toContain('カートに追加');
    expect(html).not.toContain('disabled');
    expect(html).toContain('/products/1');
  });
  it('disables unavailable products', () => {
    expect(render(0, 0, view)).toContain('disabled');
    expect(render(0, 0, view)).toContain('在庫切れ');
  });
  it('disables products already at the cart stock limit', () => {
    expect(render(2, 2, view)).toContain('disabled');
    expect(render(2, 2, view)).toContain('在庫上限です');
  });
});
