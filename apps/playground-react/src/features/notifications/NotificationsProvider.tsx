import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react';

export interface Notice {
  id: number;
  tone: 'success' | 'error';
  message: string;
}
interface State {
  nextId: number;
  toasts: readonly Notice[];
  history: readonly Notice[];
}
type Action =
  { type: 'added'; tone: Notice['tone']; message: string } | { type: 'dismissed'; id: number };

const initial: State = {
  nextId: 4,
  toasts: [],
  history: [
    { id: 3, tone: 'success', message: '36件のサンプル注文を読み込みました' },
    { id: 2, tone: 'success', message: '18件の注文が確認待ちです' },
    { id: 1, tone: 'success', message: '在庫が少ない商品を確認してください' },
  ],
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'added': {
      const notice = { id: state.nextId, tone: action.tone, message: action.message };
      return {
        nextId: state.nextId + 1,
        toasts: [notice, ...state.toasts].slice(0, 3),
        history: [notice, ...state.history].slice(0, 8),
      };
    }
    case 'dismissed':
      return { ...state, toasts: state.toasts.filter((toast) => toast.id !== action.id) };
  }
}

interface Notifications {
  toasts: readonly Notice[];
  history: readonly Notice[];
  success: (message: string) => void;
  failure: (message: string) => void;
  dismiss: (id: number) => void;
}
const NotificationsContext = createContext<Notifications | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const value = useMemo(
    () => ({
      toasts: state.toasts,
      history: state.history,
      success: (message: string) => dispatch({ type: 'added', tone: 'success', message }),
      failure: (message: string) => dispatch({ type: 'added', tone: 'error', message }),
      dismiss: (id: number) => dispatch({ type: 'dismissed', id }),
    }),
    [state],
  );
  return <NotificationsContext value={value}>{children}</NotificationsContext>;
}

export function useNotifications(): Notifications {
  const notifications = useContext(NotificationsContext);
  if (!notifications)
    throw new Error('useNotifications must be used inside NotificationsProvider.');
  return notifications;
}
