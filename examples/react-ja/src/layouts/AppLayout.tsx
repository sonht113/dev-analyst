import { Outlet } from 'react-router-dom';
import { Suspense } from 'react';
import { AppHeader } from './AppHeader';
import { Sidebar } from './Sidebar';
import { Breadcrumbs } from './Breadcrumbs';
export function AppLayout() {
  return (
    <div className="layout">
      <a className="skip-link" href="#main-content">
        本文へ移動
      </a>
      <AppHeader />
      <Sidebar />
      <main className="content" id="main-content" tabIndex={-1}>
        <Breadcrumbs />
        <Suspense fallback={<p role="status">画面を読み込み中…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
