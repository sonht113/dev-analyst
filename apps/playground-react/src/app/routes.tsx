import { lazy } from 'react';
import { DashboardPage } from '@/pages/DashboardPage';
import { OrderDetailPage } from '@/pages/OrderDetailPage';
import { OrdersPage } from '@/pages/OrdersPage';
import type { Route } from '@/shared/router';

const CustomersPage = lazy(() => import('@/pages/CustomersPage'));
const CustomerDetailPage = lazy(() => import('@/pages/CustomerDetailPage'));
const InventoryPage = lazy(() => import('@/pages/InventoryPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const LabPage = lazy(() => import('@/pages/LabPage'));

/** Everyday pages load with the app. Less frequent pages load on demand. */
export const routes: readonly Route[] = [
  { path: '/', title: 'ダッシュボード', page: DashboardPage },
  { path: '/orders', title: '注文', page: OrdersPage },
  { path: '/orders/:id', title: '注文詳細', page: OrderDetailPage },
  { path: '/customers', title: '顧客', page: CustomersPage },
  { path: '/customers/:id', title: '顧客詳細', page: CustomerDetailPage },
  { path: '/inventory', title: '在庫', page: InventoryPage },
  { path: '/settings', title: '設定', page: SettingsPage },
  { path: '/lab', title: '検証ラボ', page: LabPage },
];
