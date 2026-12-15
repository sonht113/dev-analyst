import { AsyncStatus } from '../components/AsyncStatus';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { getDashboard } from '../services/dashboard';
import { DashboardMetrics } from '../features/dashboard/components/DashboardMetrics';
import { DashboardAlerts } from '../features/dashboard/components/DashboardAlerts';
import { RecentOrders } from '../features/dashboard/components/RecentOrders';

function greeting(hour: number): string {
  if (hour < 11) return 'おはようございます';
  if (hour < 18) return 'こんにちは';
  return 'こんばんは';
}

export function DashboardPage() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync((signal) => getDashboard(signal), []);

  return (
    <section>
      <div className="page-header">
        <h1>ダッシュボード</h1>
        <button type="button" onClick={reload} disabled={loading}>
          更新
        </button>
      </div>
      <p className="muted">
        {greeting(new Date().getHours())}、{user?.name}さん。
      </p>

      <AsyncStatus loading={loading && !data} error={error} onRetry={reload} />

      {data && (
        <>
          <DashboardMetrics data={data} />
          <DashboardAlerts data={data} role={user?.role} />
          <RecentOrders orders={data.recentOrders} />
        </>
      )}
    </section>
  );
}
