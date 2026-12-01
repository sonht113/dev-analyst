import { useMemo, useState } from 'react';
import { AsyncStatus } from '../components/AsyncStatus';
import { useAsync } from '../hooks/useAsync';
import { getSalesReport } from '../services/reports';
import { CATEGORY_LABELS, formatYen } from '../utils/format';

type SortKey = 'revenue' | 'quantity';

/** 管理者専用：カテゴリー別の売上（キャンセル分を除く） */
export function ReportsPage() {
  const { data, loading, error, reload } = useAsync((signal) => getSalesReport(signal), []);
  const [sortKey, setSortKey] = useState<SortKey>('revenue');

  const rows = useMemo(() => {
    const list = [...(data ?? [])].sort((a, b) => b[sortKey] - a[sortKey]);
    const totalRevenue = list.reduce((sum, row) => sum + row.revenue, 0);
    return list.map((row) => ({
      ...row,
      share: totalRevenue === 0 ? 0 : Math.round((row.revenue / totalRevenue) * 100),
    }));
  }, [data, sortKey]);

  const totalRevenue = rows.reduce((sum, row) => sum + row.revenue, 0);

  return (
    <section>
      <div className="page-header">
        <h1>売上レポート</h1>
        <label>
          並び替え
          <select
            value={sortKey}
            onChange={(event) =>
              setSortKey(event.target.value === 'quantity' ? 'quantity' : 'revenue')
            }
          >
            <option value="revenue">売上金額</option>
            <option value="quantity">販売数</option>
          </select>
        </label>
      </div>

      <AsyncStatus loading={loading} error={error} onRetry={reload} />

      {data && (
        <div className="card">
          <p>
            売上合計（税抜・割引前）：<strong>{formatYen(totalRevenue)}</strong>
          </p>
          <table className="table">
            <thead>
              <tr>
                <th>カテゴリー</th>
                <th>販売数</th>
                <th>売上金額</th>
                <th>構成比</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.category}>
                  <td>{CATEGORY_LABELS[row.category]}</td>
                  <td>{row.quantity}点</td>
                  <td>{formatYen(row.revenue)}</td>
                  <td>
                    <div className="bar" aria-label={`${row.share}%`}>
                      <span style={{ width: `${row.share}%` }} />
                    </div>
                    {row.share}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {totalRevenue === 0 && <p className="muted">集計対象の売上はまだありません。</p>}
        </div>
      )}
    </section>
  );
}
