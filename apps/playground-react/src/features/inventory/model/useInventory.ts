import { useState } from 'react';
import { fetchProducts, restockProduct, stockLevel, type StockLevel } from '@/entities/product';
import { useNotifications } from '@/features/notifications';
import { useResource } from '@/shared/hooks';

export type StockFilter = StockLevel | 'all';

export function useInventory() {
  const products = useResource(fetchProducts);
  const { success, failure } = useNotifications();
  const [filter, setFilter] = useState<StockFilter>('all');
  const [saving, setSaving] = useState(false);
  const visible = (products.data ?? []).filter(
    (product) => filter === 'all' || stockLevel(product) === filter,
  );
  async function restock(id: string, amount: number) {
    setSaving(true);
    try {
      products.replace(await restockProduct(id, amount));
      success(`在庫を${amount}点追加しました。`);
      return true;
    } catch {
      failure('在庫を追加できませんでした。');
      return false;
    } finally {
      setSaving(false);
    }
  }
  return {
    visible,
    status: products.status,
    error: products.error,
    reload: products.reload,
    filter,
    setFilter,
    saving,
    restock,
  };
}
