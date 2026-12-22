import { Badge } from '@/shared/ui';
import { statusLabels, type OrderStatus } from '../model';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={status}>{statusLabels[status]}</Badge>;
}
