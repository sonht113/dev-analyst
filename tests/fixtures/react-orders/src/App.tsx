import { useEffect, useMemo, useRef, useState } from 'react';

import { ActivityPanel } from './components/ActivityPanel.js';
import { BulkActions } from './components/BulkActions.js';
import { DemoOptions } from './components/DemoOptions.js';
import { ErrorBanner } from './components/ErrorBanner.js';
import { InspectorLab } from './components/InspectorLab.js';
import { OrderDrawer } from './components/OrderDrawer.js';
import { OrderFilters } from './components/OrderFilters.js';
import { OrderTable } from './components/OrderTable.js';
import { PageHeading } from './components/PageHeading.js';
import { Pagination } from './components/Pagination.js';
import { Sidebar } from './components/Sidebar.js';
import { StatsCards } from './components/StatsCards.js';
import { StatusBreakdown } from './components/StatusBreakdown.js';
import { Topbar } from './components/Topbar.js';
import { createOrders, type Order, type OrderCommand } from './services/demo-data.js';
import { getOrders, saveOrder } from './services/orders.js';

const pageSize = 6;

export default function Home() {
  const [orders, setOrders] = useState(createOrders),
    [query, setQuery] = useState(''),
    [status, setStatus] = useState('all'),
    [sort, setSort] = useState('id'),
    [page, setPage] = useState(1),
    [selectedIds, setSelectedIds] = useState<number[]>([]),
    [editing, setEditing] = useState<Order | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [failure, setFailure] = useState(false),
    [role, setRole] = useState('reviewer');
  const [activity, setActivity] = useState([
    '36件のサンプル注文を読み込みました',
    '18件の注文が確認待ちです',
    '詳細を開いてフォームとボタンの条件を確認できます',
  ]);
  const operation = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    const generation = ++operation.current;
    void getOrders(false, controller.signal)
      .then((result) => {
        if (generation === operation.current) setOrders(result.orders);
      })
      .catch(() => {
        if (!controller.signal.aborted && generation === operation.current)
          setError(
            'デモAPIから読み込めませんでした。サンプルデータは表示できます。再読み込みしてください。',
          );
      });
    return () => {
      controller.abort();
      operation.current++;
    };
  }, []);
  const filtered = useMemo(
    () =>
      orders
        .filter(
          (order) =>
            (status === 'all' || order.status === status) &&
            `${order.id} ${order.customer} ${order.product}`
              .toLowerCase()
              .includes(query.toLowerCase()),
        )
        .sort((a, b) =>
          sort === 'amount' ? b.quantity * b.unitPrice - a.quantity * a.unitPrice : a.id - b.id,
        ),
    [orders, status, query, sort],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize)),
    currentPage = Math.min(page, pages),
    visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selected = orders.filter((order) => selectedIds.includes(order.id));
  const canApprove =
    role === 'reviewer' &&
    selected.length > 0 &&
    selected.every((order) => order.status === 'pending') &&
    !busy;
  function changed() {
    setPage(1);
    setSelectedIds([]);
  }
  function toggle(id: number) {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
    );
  }
  function togglePage() {
    const all = visible.every((order) => selectedIds.includes(order.id));
    setSelectedIds((ids) =>
      all
        ? ids.filter((id) => !visible.some((order) => order.id === id))
        : [...new Set([...ids, ...visible.map((order) => order.id)])],
    );
  }
  async function execute(command: OrderCommand, description: string) {
    if (busy || (command.action !== 'refresh' && role !== 'reviewer')) return;
    setBusy(true);
    setError('');
    setNotice('');
    const generation = ++operation.current;
    try {
      const result = await saveOrder(command, failure);
      if (generation !== operation.current) return;
      setOrders(result.orders);
      setSelectedIds([]);
      setEditing(null);
      setNotice(description);
      setActivity((items) => [description, ...items].slice(0, 5));
    } catch {
      if (generation === operation.current)
        setError(
          failure
            ? 'デモAPIで503エラーを再現しています。「再試行」で通常のデータを読み込めます。'
            : 'リクエストを完了できませんでした。データを再読み込みしてから再試行してください。',
        );
    } finally {
      if (generation === operation.current) setBusy(false);
    }
  }
  async function reload(force = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    if (force) setFailure(false);
    const generation = ++operation.current;
    try {
      const result = await getOrders(force ? false : failure);
      if (generation === operation.current) {
        setOrders(result.orders);
        setNotice('デモAPIのデータを同期しました。');
      }
    } catch {
      if (generation === operation.current)
        setError('デモデータを読み込めません。エラー再現を解除するか「再試行」を押してください。');
    } finally {
      if (generation === operation.current) setBusy(false);
    }
  }
  function approve() {
    if (canApprove)
      void execute(
        { action: 'approve', ids: selectedIds },
        `${selectedIds.length}件の注文を承認しました。`,
      );
  }
  function clearFilters() {
    setQuery('');
    setStatus('all');
    changed();
  }
  return (
    <div className="demo-shell">
      <Sidebar orderCount={orders.length} />
      <main className="demo-main">
        <Topbar />
        <PageHeading orders={filtered} busy={busy} onReload={() => void reload()} />
        <InspectorLab busy={busy} onNotice={setNotice} onError={setError} />
        {error && <ErrorBanner message={error} busy={busy} onRetry={() => void reload(true)} />}
        {notice && !error && (
          <div role="status" className="notice">
            ✓ {notice}
          </div>
        )}
        <StatsCards orders={orders} />
        <section className="card" id="orders" aria-labelledby="orders-title" aria-busy={busy}>
          <OrderFilters
            total={filtered.length}
            query={query}
            status={status}
            sort={sort}
            onQueryChange={(value) => {
              setQuery(value);
              changed();
            }}
            onStatusChange={(value) => {
              setStatus(value);
              changed();
            }}
            onSortChange={(value) => {
              setSort(value);
              setPage(1);
            }}
          />
          <BulkActions
            selectedCount={selected.length}
            canApprove={canApprove}
            readOnly={role !== 'reviewer'}
            onApprove={approve}
          />
          <OrderTable
            orders={visible}
            selectedIds={selectedIds}
            onToggle={toggle}
            onTogglePage={togglePage}
            onOpen={setEditing}
            onClearFilters={clearFilters}
          />
          <Pagination
            page={currentPage}
            pages={pages}
            pageSize={pageSize}
            total={filtered.length}
            onMove={(offset) => setPage((value) => value + offset)}
          />
          <DemoOptions
            role={role}
            failure={failure}
            busy={busy}
            onRoleChange={setRole}
            onFailureChange={setFailure}
            onReset={() => void execute({ action: 'reset' }, '36件のサンプル注文を復元しました。')}
          />
        </section>
        <div className="bottom-grid">
          <StatusBreakdown orders={orders} />
          <ActivityPanel items={activity} />
        </div>
        <p className="footer-note">
          DevAnalyst ·
          架空の注文データと同一オリジンのAPIを使用し、状態はメモリ内で管理します。外部サービスには接続しません。
        </p>
      </main>
      {editing && (
        <OrderDrawer
          key={editing.id}
          order={editing}
          busy={busy}
          readOnly={role !== 'reviewer'}
          onClose={() => setEditing(null)}
          onSave={(command) => execute(command, `注文 #${editing.id}を更新しました。`)}
        />
      )}
    </div>
  );
}
