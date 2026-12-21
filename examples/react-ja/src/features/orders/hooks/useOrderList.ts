import axios from 'axios';
import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { useAsync } from '../../../hooks/useAsync';
import { errorMessage } from '../../../lib/http';
import { cancelOrder, getOrders, shipOrder, shipOrders } from '../../../services/orders';
import type { OrderStatus } from '../../../types';
import { assessShipment, suggestShipment } from '../shipment';
import type { OrderAction } from '../types';

type ListAction =
  OrderAction | { readonly kind: 'batch'; readonly ids: number[]; readonly total: number };

export function useOrderList(status: OrderStatus | '') {
  const { user } = useAuth();
  const {
    data: orders,
    loading,
    error,
    reload,
  } = useAsync((signal) => getOrders(status, signal), [status]);
  const [action, setAction] = useState<ListAction | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const pending = orders?.filter((order) => order.status === 'pending') ?? [];
  const selected = pending.filter((order) => selectedIds.includes(order.id));
  const shipment = assessShipment(selected);
  const suggestedIds = suggestShipment(pending);

  function selectOrders(ids: number[]) {
    if (busy || action || user?.role !== 'admin') return;
    setMessage('');
    setActionError('');
    setSelectedIds(ids);
  }

  function toggleOrder(id: number) {
    selectOrders(
      selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id],
    );
  }

  function reviewShipment() {
    if (user?.role !== 'admin' || !shipment.eligible || busy || action) return;
    setAction({ kind: 'batch', ids: selected.map((order) => order.id), total: shipment.total });
  }

  async function handleConfirm() {
    if (!action || busy) return;
    if (action.kind === 'batch' && user?.role !== 'admin') return;
    setMessage('');
    setActionError('');
    setBusy(true);
    try {
      if (action.kind === 'batch') {
        const shipped = await shipOrders(action.ids);
        setMessage(`${shipped.length}件の注文を一括発送しました。`);
      } else if (action.kind === 'cancel') {
        await cancelOrder(action.order.id);
        setMessage(`注文 #${action.order.id} をキャンセルしました。`);
      } else {
        await shipOrder(action.order.id);
        setMessage(`注文 #${action.order.id} を発送済みにしました。`);
      }
      setSelectedIds([]);
      reload();
    } catch (cause) {
      setActionError(errorMessage(cause));
      if (axios.isAxiosError(cause) && cause.response?.status === 409) {
        setSelectedIds([]);
        reload();
      }
    } finally {
      setBusy(false);
      setAction(null);
    }
  }

  return {
    user,
    orders,
    loading,
    error,
    reload,
    action,
    setAction,
    busy,
    message,
    actionError,
    selectedIds,
    shipment,
    suggestedIds,
    pendingCount: pending.length,
    selectOrders,
    toggleOrder,
    reviewShipment,
    handleConfirm,
  };
}
