import { useState } from 'react';
import { fetchCustomers } from '@/entities/customer';
import { CustomerTable } from '@/features/customers';
import { useOrders } from '@/features/orders';
import { useResource } from '@/shared/hooks';
import { ErrorBanner, PageHeader, SearchInput, Skeleton } from '@/shared/ui';

export default function CustomersPage() {
  const customers = useResource(fetchCustomers);
  const { orders } = useOrders();
  const [query, setQuery] = useState('');
  const visible = (customers.data ?? []).filter((customer) =>
    `${customer.name} ${customer.region}`.includes(query.trim()),
  );
  return (
    <>
      <PageHeader title="顧客" description="顧客ごとの注文数と取引額を確認できます。">
        <SearchInput
          label="顧客を検索"
          placeholder="顧客名・地域で検索…"
          value={query}
          onChange={setQuery}
        />
      </PageHeader>
      {customers.error && <ErrorBanner message={customers.error} onRetry={customers.reload} />}
      {customers.status === 'loading' && <Skeleton rows={6} />}
      {customers.status === 'ready' && (
        <section className="card">
          <CustomerTable customers={visible} orders={orders} />
        </section>
      )}
    </>
  );
}
