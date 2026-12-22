import { useState } from 'react';
import { isPending, type Order } from '@/entities/order';
import { useSession } from '@/features/session';
import { useOrders } from './OrdersProvider';

/** Form state and rules, kept apart from the markup. */
export function useOrderForm(order: Order, onSaved: () => void) {
  const { update, saving } = useOrders();
  const { canEdit } = useSession();
  const [quantity, setQuantity] = useState(order.quantity);
  const [note, setNote] = useState(order.note);
  const [priority, setPriority] = useState(order.priority);
  const locked = saving || !canEdit || !isPending(order);
  const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= 99;
  async function submit() {
    if (locked || !valid) return;
    if (await update(order.id, { quantity, note, priority })) onSaved();
  }
  return {
    quantity,
    note,
    priority,
    saving,
    locked,
    valid,
    setQuantity,
    setNote,
    setPriority,
    submit,
  };
}
