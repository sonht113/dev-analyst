import { InventoryBoard } from '@/features/inventory';
import { PageHeader } from '@/shared/ui';

export default function InventoryPage() {
  return (
    <>
      <PageHeader title="在庫" description="商品ごとの在庫数を確認し、必要な数量を補充できます。" />
      <InventoryBoard />
    </>
  );
}
