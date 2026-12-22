import { useSession } from '@/features/session';
import { Avatar } from '@/shared/ui';

function Breadcrumbs({ title }: { title: string }) {
  return (
    <div className="breadcrumbs">
      ワークスペース <span> / </span>
      <strong>{title}</strong>
    </div>
  );
}

export function Topbar({ title }: { title: string }) {
  const { canEdit, failure } = useSession();
  return (
    <header className="topbar">
      <Breadcrumbs title={title} />
      <div className="topbar-right">
        {failure && <span className="demo-pill warning">● エラー再現中</span>}
        <span className="demo-pill">● サンプルデータ</span>
        <span className="muted">{canEdit ? '承認担当者' : '閲覧者'}</span>
        <Avatar name="デモ" label="デモユーザー" />
      </div>
    </header>
  );
}
