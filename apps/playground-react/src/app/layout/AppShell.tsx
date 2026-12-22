import type { ReactNode } from 'react';
import { ToastViewport } from '@/features/notifications';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="demo-shell">
      <Sidebar />
      <main className="demo-main">
        <Topbar title={title} />
        {children}
        <p className="footer-note">
          架空のデータと同一オリジンのAPIを使用し、状態はメモリ内で管理します。外部サービスには接続しません。
        </p>
      </main>
      <ToastViewport />
    </div>
  );
}
