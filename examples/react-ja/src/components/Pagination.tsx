interface PaginationProps {
  readonly page: number;
  readonly total: number;
  readonly pageSize: number;
  readonly onChange: (page: number) => void;
}

export function Pagination({ page, total, pageSize, onChange }: PaginationProps) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  if (lastPage === 1) return null;
  const pages = Array.from({ length: lastPage }, (_, index) => index + 1);

  return (
    <nav className="pagination" aria-label="ページ切り替え">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        前へ
      </button>
      {pages.map((value) => (
        <button
          key={value}
          type="button"
          aria-current={value === page ? 'page' : undefined}
          onClick={() => onChange(value)}
        >
          {value}
        </button>
      ))}
      <button type="button" disabled={page >= lastPage} onClick={() => onChange(page + 1)}>
        次へ
      </button>
    </nav>
  );
}
