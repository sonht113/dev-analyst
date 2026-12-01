import { authHeaders } from '../lib/http';
import type { DashboardSummary } from '../types';

/** ダッシュボードは axios ではなく fetch で取得する（両方の解析を確認するため）。 */
export async function getDashboard(signal?: AbortSignal): Promise<DashboardSummary> {
  const response = await fetch('/api/dashboard', { headers: authHeaders(), signal });
  if (response.status === 401) throw new Error('ログインが必要です。');
  if (!response.ok) throw new Error('ダッシュボードの取得に失敗しました。');
  const summary: DashboardSummary = await response.json();
  return summary;
}
