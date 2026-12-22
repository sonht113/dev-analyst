import { Suspense } from 'react';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { matchRoute, useRouter } from '@/shared/router';
import { ErrorBoundary, Skeleton } from '@/shared/ui';
import { AppShell } from './layout/AppShell';
import { AppProviders } from './providers/AppProviders';
import { routes } from './routes';

function RouteOutlet() {
  const { path } = useRouter();
  const match = matchRoute(routes, path);
  const Page = match?.route.page;
  return (
    <AppShell title={match?.route.title ?? 'ページが見つかりません'}>
      <ErrorBoundary resetKey={path}>
        <Suspense fallback={<Skeleton rows={6} />}>
          {Page ? <Page params={match.params} /> : <NotFoundPage />}
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}

export default function App() {
  return (
    <AppProviders>
      <RouteOutlet />
    </AppProviders>
  );
}
