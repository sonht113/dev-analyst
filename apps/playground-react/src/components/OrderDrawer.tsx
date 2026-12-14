import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { money, statusLabels, type Order, type OrderCommand } from '../services/demo-data.js';

export function OrderDrawer({
  order,
  busy,
  readOnly,
  onClose,
  onSave,
}: {
  order: Order;
  busy: boolean;
  readOnly: boolean;
  onClose: () => void;
  onSave: (command: OrderCommand) => Promise<void>;
}) {
  const [quantity, setQuantity] = useState(order.quantity),
    [note, setNote] = useState(order.note),
    [priority, setPriority] = useState(order.priority);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    (
      container.current?.querySelector<HTMLElement>('input:not(:disabled)') ??
      container.current?.querySelector<HTMLElement>('button:not(:disabled)')
    )?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && !busy) {
      event.stopPropagation();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const elements = event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)',
    );
    const first = elements[0],
      last = elements[elements.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!readOnly && order.status === 'pending' && quantity >= 1 && quantity <= 99 && !busy)
      void onSave({ action: 'update', ids: [order.id], quantity, note, priority });
  }
  return (
    <div
      className="drawer-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        ref={container}
        onKeyDown={keyboard}
      >
        <div className="drawer-head">
          <div>
            <p className="muted">注文詳細</p>
            <h2 id="drawer-title">注文 #{order.id}</h2>
          </div>
          <button type="button" aria-label="詳細を閉じる" disabled={busy} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="drawer-summary">
          <span>{order.customer}</span>
          <strong>{money(quantity * order.unitPrice)}</strong>
          <span>{order.product}</span>
          <p>
            <span className={'status ' + order.status}>{statusLabels[order.status]}</span>
          </p>
        </div>
        <form onSubmit={submit}>
          <label className="field">
            数量
            <input
              aria-label="数量"
              type="number"
              min="1"
              max="99"
              required
              value={quantity}
              disabled={busy || readOnly || order.status !== 'pending'}
              onChange={(event) => setQuantity(Number(event.target.value))}
            />
          </label>
          <label className="field">
            配送メモ
            <textarea
              aria-label="配送メモ"
              maxLength={500}
              value={note}
              disabled={busy || readOnly || order.status !== 'pending'}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={priority}
              disabled={busy || readOnly || order.status !== 'pending'}
              onChange={(event) => setPriority(event.target.checked)}
            />
            優先配送にする
          </label>
          <p className="muted">承認待ちの注文のみ編集できます。デモ内のデータはすべて架空です。</p>
          <div className="drawer-actions">
            <button type="button" disabled={busy} onClick={onClose}>
              キャンセル
            </button>
            <button
              className="primary"
              type="submit"
              disabled={
                busy || readOnly || order.status !== 'pending' || quantity < 1 || quantity > 99
              }
            >
              {busy ? '保存中…' : '変更を保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
