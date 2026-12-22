import { useState } from 'react';

export function usePagination<T>(items: readonly T[], pageSize: number) {
  const [requested, setRequested] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requested, pages);
  return {
    page,
    pages,
    pageSize,
    total: items.length,
    visible: items.slice((page - 1) * pageSize, page * pageSize),
    move: (offset: number) => setRequested(Math.min(pages, Math.max(1, page + offset))),
    reset: () => setRequested(1),
  };
}
