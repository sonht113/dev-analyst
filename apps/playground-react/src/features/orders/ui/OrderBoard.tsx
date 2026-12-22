import { useState } from 'react';
import type { Order } from '@/entities/order';
import { usePagination } from '@/shared/hooks';
import { Pagination, Skeleton } from '@/shared/ui';
import { useOrders } from '../model/OrdersProvider';
import type { useOrderFilters } from '../model/useOrderFilters';
import { useOrderSelection } from '../model/useOrderSelection';
import { BulkActions } from './BulkActions';
import { OrderEditDrawer } from './OrderEditDrawer';
import { OrderTable } from './OrderTable';
import { OrderToolbar } from './OrderToolbar';

/** Combines filters, selection and paging. Each part stays usable on its own. */
export function OrderBoard({ filters }: { filters: ReturnType<typeof useOrderFilters> }) {
  const { orders, loading, saving } = useOrders();
  const selection = useOrderSelection(orders);
  const pagination = usePagination(filters.filtered, 6);
  const [editing, setEditing] = useState<Order | null>(null);
  function changed() {
    selection.clear();
    pagination.reset();
  }
  return (
    <section
      className="card"
      id="orders"
      aria-labelledby="orders-title"
      aria-busy={loading || saving}
    >
      <OrderToolbar
        total={filters.filtered.length}
        query={filters.query}
        status={filters.status}
        sort={filters.sort}
        onQueryChange={(query) => {
          filters.setQuery(query);
          changed();
        }}
        onStatusChange={(status) => {
          filters.setStatus(status);
          changed();
        }}
        onSortChange={filters.setSort}
      />
      <BulkActions selected={selection.selected} onDone={selection.clear} />
      {loading && !orders.length ? (
        <Skeleton rows={6} />
      ) : (
        <OrderTable
          orders={pagination.visible}
          selectedIds={selection.ids}
          onToggle={selection.toggle}
          onToggleAll={() => selection.toggleAll(pagination.visible)}
          onEdit={setEditing}
          onClearFilters={filters.clear}
        />
      )}
      <Pagination
        page={pagination.page}
        pages={pagination.pages}
        pageSize={pagination.pageSize}
        total={pagination.total}
        onMove={pagination.move}
      />
      {editing && (
        <OrderEditDrawer key={editing.id} order={editing} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}
