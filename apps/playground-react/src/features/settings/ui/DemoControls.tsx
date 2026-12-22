import { useOrders } from '@/features/orders';
import { RoleSelect, useSession } from '@/features/session';
import { Button, Switch } from '@/shared/ui';

export function DemoControls() {
  const { canEdit, failure, setFailure } = useSession();
  const { reset, saving } = useOrders();
  return (
    <div className="switch-list">
      <div className="switch-row">
        <div>
          <strong>デモの権限</strong>
          <p className="muted">閲覧者に切り替えると、編集と承認が無効になります。</p>
        </div>
        <RoleSelect />
      </div>
      <Switch
        label="APIエラーを再現"
        description="デモAPIがすべてのリクエストに503を返します。"
        checked={failure}
        onChange={setFailure}
      />
      <div className="switch-row">
        <div>
          <strong>サンプルデータ</strong>
          <p className="muted">注文と在庫を最初の状態に戻します。</p>
        </div>
        <Button busy={saving} disabled={!canEdit} onClick={reset}>
          デモをリセット
        </Button>
      </div>
    </div>
  );
}
