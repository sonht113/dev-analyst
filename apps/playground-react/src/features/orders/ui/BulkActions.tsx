import { isPending, type Order } from '@/entities/order';
import { useSession } from '@/features/session';
import { useDisclosure } from '@/shared/hooks';
import { Button, ConfirmDialog } from '@/shared/ui';
import { useOrders } from '../model/OrdersProvider';

export function BulkActions({
  selected,
  onDone,
}: {
  selected: readonly Order[];
  onDone: () => void;
}) {
  const { canEdit } = useSession();
  const { approve, cancel, ship, saving } = useOrders();
  const confirmation = useDisclosure();
  const ids = selected.map((order) => order.id);
  const any = selected.length > 0;
  const canApprove = canEdit && any && selected.every(isPending) && !saving;
  const canShip =
    canEdit && any && selected.every((order) => order.status === 'approved') && !saving;
  const canCancel =
    canEdit &&
    any &&
    selected.every((order) => order.status === 'pending' || order.status === 'approved') &&
    !saving;

  async function handleApprove() {
    if (await approve(ids)) onDone();
  }
  async function handleShip() {
    if (await ship(ids)) onDone();
  }
  async function handleCancel() {
    const done = await cancel(ids);
    confirmation.close();
    if (done) onDone();
  }

  return (
    <div className="bulk">
      <span>{any ? `選択中: ${selected.length} 件` : '注文を選択して一括操作を試せます。'}</span>
      {!canEdit && <small>現在の権限では閲覧のみ可能です。</small>}
      <Button variant="primary" size="small" disabled={!canApprove} onClick={handleApprove}>
        選択した注文を承認
      </Button>
      <Button size="small" disabled={!canShip} onClick={handleShip}>
        発送済みにする
      </Button>
      <Button variant="danger" size="small" disabled={!canCancel} onClick={confirmation.open}>
        キャンセル
      </Button>
      {confirmation.opened && (
        <ConfirmDialog
          title="注文をキャンセルしますか？"
          message="キャンセルした注文は、この画面から元に戻せません。"
          confirmLabel="注文をキャンセル"
          busy={saving}
          onConfirm={handleCancel}
          onClose={confirmation.close}
        />
      )}
    </div>
  );
}
