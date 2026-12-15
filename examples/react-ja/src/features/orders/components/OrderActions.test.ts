import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OrderActions } from './OrderActions';
import type { Order, OrderStatus, Role } from '../../../types';

function render(status: OrderStatus, role: Role, busy = false) {
  const order: Order = {
    id: 1,
    createdAt: '2026-12-16T00:00:00Z',
    createdBy: '担当者',
    status,
    couponCode: null,
    lines: [],
    subtotal: 0,
    discount: 0,
    tax: 0,
    shipping: 0,
    total: 0,
  };
  return renderToStaticMarkup(
    createElement(OrderActions, { order, role, busy, onAction: () => undefined }),
  );
}
describe('order action permissions', () => {
  it('allows administrators to ship pending orders', () => {
    expect(render('pending', 'admin')).toContain('発送済みにする');
  });
  it('allows staff cancellation but hides shipping', () => {
    expect(render('pending', 'staff')).toContain('キャンセル');
    expect(render('pending', 'staff')).not.toContain('発送済みにする');
  });
  it.each(['shipped', 'cancelled'] as const)('hides mutations for %s orders', (status) => {
    expect(render(status, 'admin')).not.toContain('<button');
  });
  it('disables both actions while submitting', () => {
    expect(render('pending', 'admin', true).match(/disabled/g)).toHaveLength(2);
  });
});
