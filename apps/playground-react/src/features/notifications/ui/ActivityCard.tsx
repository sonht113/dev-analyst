import { Card } from '@/shared/ui';
import { useNotifications } from '../NotificationsProvider';

export function ActivityCard() {
  const { history } = useNotifications();
  return (
    <Card>
      <Card.Header title="最近の操作" note="現在のセッション" />
      <div className="activity">
        {history.map((item) => (
          <article className="activity-item" key={item.id}>
            <span className="activity-dot" />
            <div>
              {item.message}
              <small>架空のデータ · ディスクへの保存なし</small>
            </div>
          </article>
        ))}
      </div>
    </Card>
  );
}
