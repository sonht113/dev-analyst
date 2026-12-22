import { useState } from 'react';
import type { Order } from '@/entities/order';

export function useOrderSelection(orders: readonly Order[]) {
  const [ids, setIds] = useState<readonly number[]>([]);
  const selected = orders.filter((order) => ids.includes(order.id));
  function toggle(id: number) {
    setIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }
  function toggleAll(visible: readonly Order[]) {
    const page = visible.map((order) => order.id);
    const all = page.every((id) => ids.includes(id));
    setIds((current) =>
      all ? current.filter((id) => !page.includes(id)) : [...new Set([...current, ...page])],
    );
  }
  return { ids, selected, toggle, toggleAll, clear: () => setIds([]) };
}
