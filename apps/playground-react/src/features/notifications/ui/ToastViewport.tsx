import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '@/shared/lib';
import { useNotifications, type Notice } from '../NotificationsProvider';

function Toast({ notice, onDismiss }: { notice: Notice; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(notice.id), 6000);
    return () => clearTimeout(timer);
  }, [notice.id, onDismiss]);
  return (
    <div className={cx('toast', notice.tone)} role={notice.tone === 'error' ? 'alert' : 'status'}>
      <span>{notice.message}</span>
      <button type="button" aria-label="通知を閉じる" onClick={() => onDismiss(notice.id)}>
        ×
      </button>
    </div>
  );
}

export function ToastViewport() {
  const { toasts, dismiss } = useNotifications();
  return createPortal(
    <div className="toasts">
      {toasts.map((notice) => (
        <Toast key={notice.id} notice={notice} onDismiss={dismiss} />
      ))}
    </div>,
    document.body,
  );
}
