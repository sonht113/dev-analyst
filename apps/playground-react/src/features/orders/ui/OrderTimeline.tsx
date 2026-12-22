import type { OrderStatus } from '@/entities/order';
import { cx } from '@/shared/lib';

const steps = [
  { status: 'pending', label: '注文を受け付けました' },
  { status: 'approved', label: '担当者が承認しました' },
  { status: 'shipped', label: '商品を発送しました' },
] as const;

export function OrderTimeline({ status }: { status: OrderStatus }) {
  if (status === 'cancelled')
    return <p className="timeline-cancelled">この注文はキャンセルされました。</p>;
  const reached = steps.findIndex((step) => step.status === status);
  return (
    <ol className="timeline">
      {steps.map((step, index) => (
        <li key={step.status} className={cx(index <= reached && 'done')}>
          {step.label}
        </li>
      ))}
    </ol>
  );
}
