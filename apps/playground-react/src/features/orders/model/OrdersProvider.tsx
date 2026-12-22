import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import {
  approveOrders,
  cancelOrders,
  fetchOrders,
  resetDemo,
  shipOrders,
  updateOrder,
  type Order,
  type OrderPatch,
} from '@/entities/order';
import { useNotifications } from '@/features/notifications';
import { initialOrders, ordersReducer } from './ordersReducer';

interface OrdersStore {
  orders: readonly Order[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  reload: () => Promise<void>;
  approve: (ids: readonly number[]) => Promise<boolean>;
  ship: (ids: readonly number[]) => Promise<boolean>;
  cancel: (ids: readonly number[]) => Promise<boolean>;
  update: (id: number, patch: OrderPatch) => Promise<boolean>;
  reset: () => Promise<boolean>;
}
const OrdersContext = createContext<OrdersStore | null>(null);
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'リクエストを完了できませんでした。';

/** Single owner of the order list. Late responses never replace a newer result. */
export function OrdersProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(ordersReducer, initialOrders);
  const { success, failure } = useNotifications();
  const latest = useRef(0);

  const load = useCallback(async (signal?: AbortSignal) => {
    const request = ++latest.current;
    dispatch({ type: 'load' });
    try {
      const orders = await fetchOrders(signal);
      if (request === latest.current) dispatch({ type: 'received', orders });
    } catch (error) {
      if (!signal?.aborted && request === latest.current)
        dispatch({ type: 'failed', error: messageOf(error) });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const save = useCallback(
    async (request: () => Promise<readonly Order[]>, description: string) => {
      const id = ++latest.current;
      dispatch({ type: 'save' });
      try {
        const orders = await request();
        if (id === latest.current) dispatch({ type: 'received', orders });
        success(description);
        return true;
      } catch (error) {
        if (id === latest.current) dispatch({ type: 'failed', error: messageOf(error) });
        failure('変更を保存できませんでした。');
        return false;
      }
    },
    [success, failure],
  );

  const store = useMemo<OrdersStore>(
    () => ({
      orders: state.orders,
      loading: state.phase === 'loading',
      saving: state.phase === 'saving',
      error: state.error,
      reload: () => load(),
      approve: (ids) => save(() => approveOrders(ids), `${ids.length}件の注文を承認しました。`),
      ship: (ids) => save(() => shipOrders(ids), `${ids.length}件の注文を発送しました。`),
      cancel: (ids) => save(() => cancelOrders(ids), `${ids.length}件の注文をキャンセルしました。`),
      update: (id, patch) => save(() => updateOrder(id, patch), `注文 #${id}を更新しました。`),
      reset: () => save(() => resetDemo(), '36件のサンプル注文を復元しました。'),
    }),
    [state, load, save],
  );
  return <OrdersContext value={store}>{children}</OrdersContext>;
}

export function useOrders(): OrdersStore {
  const store = useContext(OrdersContext);
  if (!store) throw new Error('useOrders must be used inside OrdersProvider.');
  return store;
}
