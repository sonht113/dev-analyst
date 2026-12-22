import type { FormEvent } from 'react';
import type { Order } from '@/entities/order';
import { Button } from '@/shared/ui';
import { useOrderForm } from '../model/useOrderForm';
import { OrderSummary } from './OrderSummary';

export function OrderEditForm({ order, onClose }: { order: Order; onClose: () => void }) {
  const form = useOrderForm(order, onClose);
  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void form.submit();
  }
  return (
    <>
      <OrderSummary order={order} quantity={form.quantity} />
      <form onSubmit={handleSubmit}>
        <label className="field">
          数量
          <input
            aria-label="数量"
            type="number"
            min="1"
            max="99"
            required
            value={form.quantity}
            disabled={form.locked}
            onChange={(event) => form.setQuantity(Number(event.target.value))}
          />
        </label>
        <label className="field">
          配送メモ
          <textarea
            aria-label="配送メモ"
            maxLength={500}
            value={form.note}
            disabled={form.locked}
            onChange={(event) => form.setNote(event.target.value)}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.priority}
            disabled={form.locked}
            onChange={(event) => form.setPriority(event.target.checked)}
          />
          優先配送にする
        </label>
        <p className="muted">承認待ちの注文のみ編集できます。デモ内のデータはすべて架空です。</p>
        <div className="drawer-actions">
          <Button disabled={form.saving} onClick={onClose}>
            閉じる
          </Button>
          <Button variant="primary" type="submit" disabled={form.locked || !form.valid}>
            {form.saving ? '保存中…' : '変更を保存'}
          </Button>
        </div>
      </form>
    </>
  );
}
