import type { Customer } from '@/entities/customer';
import { formatDate } from '@/shared/lib';
import { Avatar, Card } from '@/shared/ui';
import { RankBadge } from './RankBadge';

export function CustomerProfile({ customer }: { customer: Customer }) {
  return (
    <Card>
      <Card.Header title="顧客情報" action={<RankBadge rank={customer.rank} />} />
      <Card.Body>
        <div className="customer">
          <Avatar name={customer.name} />
          <div>
            <strong>{customer.name}</strong>
            <small>{customer.region}</small>
          </div>
        </div>
        <dl className="facts">
          <dt>取引開始日</dt>
          <dd>{formatDate(customer.since)}</dd>
          <dt>連絡先</dt>
          <dd data-private>デモ用の非公開情報</dd>
        </dl>
      </Card.Body>
    </Card>
  );
}
