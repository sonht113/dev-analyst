import { useMemo } from 'react';
import type { Customer } from '@/entities/customer';
import { activeRevenue, type Order } from '@/entities/order';
import { formatDate, formatMoney } from '@/shared/lib';
import { Link } from '@/shared/router';
import { Avatar, DataTable, EmptyState, type Column } from '@/shared/ui';
import { RankBadge } from './RankBadge';

interface CustomerRow extends Customer {
  orders: number;
  revenue: number;
}

const columns: readonly Column<CustomerRow>[] = [
  {
    id: 'name',
    header: '顧客',
    cell: (row) => (
      <div className="customer">
        <Avatar name={row.name} />
        <Link className="order-number" to={`/customers/${row.id}`}>
          {row.name}
        </Link>
      </div>
    ),
  },
  { id: 'region', header: '地域', cell: (row) => row.region },
  { id: 'rank', header: 'ランク', cell: (row) => <RankBadge rank={row.rank} /> },
  { id: 'orders', header: '注文数', cell: (row) => `${row.orders} 件` },
  { id: 'revenue', header: '取引額', cell: (row) => formatMoney(row.revenue) },
  { id: 'since', header: '取引開始日', cell: (row) => formatDate(row.since) },
];

export function CustomerTable({
  customers,
  orders,
}: {
  customers: readonly Customer[];
  orders: readonly Order[];
}) {
  const rows = useMemo(
    () =>
      customers.map((customer) => {
        const own = orders.filter((order) => order.customerId === customer.id);
        return { ...customer, orders: own.length, revenue: activeRevenue(own) };
      }),
    [customers, orders],
  );
  return (
    <DataTable
      label="顧客一覧"
      rows={rows}
      columns={columns}
      rowKey={(row) => row.id}
      empty={
        <EmptyState
          title="該当する顧客がいません"
          description="別のキーワードで検索してください。"
        />
      }
    />
  );
}
