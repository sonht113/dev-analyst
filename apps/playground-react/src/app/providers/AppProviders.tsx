import type { ReactNode } from 'react';
import { NotificationsProvider } from '@/features/notifications';
import { OrdersProvider } from '@/features/orders';
import { SessionProvider } from '@/features/session';
import { RouterProvider } from '@/shared/router';

/** The order matters: orders report their results through notifications. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <RouterProvider>
      <SessionProvider>
        <NotificationsProvider>
          <OrdersProvider>{children}</OrdersProvider>
        </NotificationsProvider>
      </SessionProvider>
    </RouterProvider>
  );
}
