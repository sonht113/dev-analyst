import { useState, type FormEvent } from 'react';
import type { Product } from '@/entities/product';
import { Button, Dialog, TextField } from '@/shared/ui';

export function RestockDialog({
  product,
  saving,
  onSubmit,
  onClose,
}: {
  product: Product;
  saving: boolean;
  onSubmit: (amount: number) => void;
  onClose: () => void;
}) {
  const room = product.capacity - product.stock;
  const [amount, setAmount] = useState(Math.min(10, room));
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= room;
  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (valid && !saving) onSubmit(amount);
  }
  return (
    <Dialog title="在庫を補充" eyebrow={product.name} locked={saving} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <TextField
          label="追加する数量"
          hint={`最大 ${room} 点まで追加できます。`}
          type="number"
          min={1}
          max={room}
          value={amount}
          disabled={saving}
          onChange={(event) => setAmount(Number(event.target.value))}
        />
        <div className="drawer-actions">
          <Button disabled={saving} onClick={onClose}>
            閉じる
          </Button>
          <Button variant="primary" type="submit" busy={saving} disabled={!valid}>
            補充する
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
