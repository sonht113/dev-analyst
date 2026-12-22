import type { Order } from '@/entities/order';
import { Dialog } from '@/shared/ui';
import { useOrders } from '../model/OrdersProvider';
import { OrderEditForm } from './OrderEditForm';

export function OrderEditDrawer({ order, onClose }: { order: Order; onClose: () => void }) {
  const { saving } = useOrders();
  return (
    <Dialog
      title={`注文 #${order.id}`}
      eyebrow="注文詳細"
      placement="side"
      locked={saving}
      onClose={onClose}
    >
      <OrderEditForm order={order} onClose={onClose} />
    </Dialog>
  );
}
