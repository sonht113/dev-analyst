import { Button } from './Button';

export function Pagination({
  page,
  pages,
  pageSize,
  total,
  onMove,
}: {
  page: number;
  pages: number;
  pageSize: number;
  total: number;
  onMove: (offset: number) => void;
}) {
  return (
    <div className="pagination">
      <span>
        表示 {total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)} / {total} 件
      </span>
      <div className="pagination-controls">
        <Button size="small" disabled={page <= 1} onClick={() => onMove(-1)}>
          ← 前へ
        </Button>
        <span>
          ページ {page} / {pages}
        </span>
        <Button size="small" disabled={page >= pages} onClick={() => onMove(1)}>
          次へ →
        </Button>
      </div>
    </div>
  );
}
