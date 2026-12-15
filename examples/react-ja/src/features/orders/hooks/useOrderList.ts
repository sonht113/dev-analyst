import type { OrderAction } from '../types';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { useAsync } from '../../../hooks/useAsync';
import { errorMessage } from '../../../lib/http';
import { cancelOrder, getOrders, shipOrder } from '../../../services/orders';
import type { OrderStatus } from '../../../types';

const STATUSES: readonly OrderStatus[] = ['pending', 'shipped', 'cancelled'];

export function useOrderList() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const status: OrderStatus | '' = STATUSES.find((item) => item === params.get('status')) ?? '';
  const {
    data: orders,
    loading,
    error,
    reload,
  } = useAsync((signal) => getOrders(status, signal), [status]);
  const [action, setAction] = useState<OrderAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function selectStatus(next: OrderStatus | '') {
    setParams(next ? { status: next } : {}, { replace: true });
  }

  async function handleConfirm() {
    if (!action || busy) return;
    setBusy(true);
    try {
      if (action.kind === 'cancel') {
        await cancelOrder(action.order.id);
        setMessage(`注文 #${action.order.id} をキャンセルしました。`);
      } else {
        await shipOrder(action.order.id);
        setMessage(`注文 #${action.order.id} を発送済みにしました。`);
      }
      reload();
    } catch (cause) {
      setMessage(errorMessage(cause));
    } finally {
      setBusy(false);
      setAction(null);
    }
  }

  return {
    user,
    status,
    orders,
    loading,
    error,
    reload,
    action,
    setAction,
    busy,
    message,
    selectStatus,
    handleConfirm,
  };
}
