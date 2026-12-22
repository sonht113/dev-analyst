import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '@/shared/hooks';
import { cx } from '@/shared/lib';

export function Dialog({
  title,
  eyebrow,
  placement = 'center',
  locked = false,
  onClose,
  children,
}: {
  title: string;
  eyebrow?: string;
  placement?: 'center' | 'side';
  locked?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const close = () => {
    if (!locked) onClose();
  };
  const { container, onKeyDown } = useFocusTrap(close);
  return createPortal(
    <div
      className={cx('drawer-backdrop', placement === 'center' && 'centered')}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        className={placement === 'side' ? 'drawer' : 'dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={container}
        onKeyDown={onKeyDown}
      >
        <div className="drawer-head">
          <div>
            {eyebrow && <p className="muted">{eyebrow}</p>}
            <h2 id={titleId}>{title}</h2>
          </div>
          <button type="button" aria-label="閉じる" disabled={locked} onClick={close}>
            ×
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
