import { Link } from '@/shared/router';
import { EmptyState } from '@/shared/ui';

export function NotFoundPage() {
  return (
    <EmptyState
      title="ページが見つかりません"
      description="URLを確認するか、ダッシュボードへ戻ってください。"
      action={
        <Link className="btn" to="/">
          ダッシュボードへ戻る
        </Link>
      }
    />
  );
}
