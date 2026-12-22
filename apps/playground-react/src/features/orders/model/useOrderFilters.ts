import { useMemo, useState } from 'react';
import { orderTotal, type Order, type OrderStatus } from '@/entities/order';
import { useDebouncedValue } from '@/shared/hooks';

export type StatusFilter = OrderStatus | 'all';
export type OrderSort = 'id' | 'amount' | 'date';

const comparators: Record<OrderSort, (a: Order, b: Order) => number> = {
  id: (a, b) => a.id - b.id,
  amount: (a, b) => orderTotal(b) - orderTotal(a),
  date: (a, b) => b.date.localeCompare(a.date) || a.id - b.id,
};

export function useOrderFilters(orders: readonly Order[]) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<OrderSort>('id');
  const settledQuery = useDebouncedValue(query);
  const filtered = useMemo(() => {
    const words = settledQuery.trim().toLowerCase();
    return orders
      .filter((order) => status === 'all' || order.status === status)
      .filter((order) =>
        `${order.id} ${order.customer} ${order.product}`.toLowerCase().includes(words),
      )
      .sort(comparators[sort]);
  }, [orders, settledQuery, status, sort]);
  function clear() {
    setQuery('');
    setStatus('all');
  }
  return { query, status, sort, filtered, setQuery, setStatus, setSort, clear };
}
