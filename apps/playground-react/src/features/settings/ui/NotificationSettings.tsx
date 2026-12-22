import { useState } from 'react';
import { Switch } from '@/shared/ui';

const choices = [
  { id: 'approval', label: '承認依頼', description: '新しい承認依頼が届いたときに通知します。' },
  { id: 'stock', label: '在庫アラート', description: '在庫が少なくなったときに通知します。' },
  { id: 'weekly', label: '週次レポート', description: '毎週月曜日に集計を通知します。' },
] as const;
type Choice = (typeof choices)[number]['id'];

export function NotificationSettings() {
  const [enabled, setEnabled] = useState<Record<Choice, boolean>>({
    approval: true,
    stock: true,
    weekly: false,
  });
  return (
    <div className="switch-list">
      {choices.map(({ id, label, description }) => (
        <Switch
          key={id}
          label={label}
          description={description}
          checked={enabled[id]}
          onChange={(checked) => setEnabled((current) => ({ ...current, [id]: checked }))}
        />
      ))}
    </div>
  );
}
