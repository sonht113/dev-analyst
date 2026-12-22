import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';

interface Router {
  path: string;
  navigate: (to: string) => void;
}
const RouterContext = createContext<Router | null>(null);

function subscribe(notify: () => void): () => void {
  window.addEventListener('popstate', notify);
  return () => window.removeEventListener('popstate', notify);
}
function navigate(to: string): void {
  if (to === window.location.pathname) return;
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const path = useSyncExternalStore(subscribe, () => window.location.pathname);
  const router = useMemo(() => ({ path, navigate }), [path]);
  return <RouterContext value={router}>{children}</RouterContext>;
}

export function useRouter(): Router {
  const router = useContext(RouterContext);
  if (!router) throw new Error('useRouter must be used inside RouterProvider.');
  return router;
}
