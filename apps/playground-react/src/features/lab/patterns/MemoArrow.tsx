import { memo } from 'react';

export const MemoArrow = memo(({ label }: { label: string }) => (
  <button type="button" className="small" data-sample="memo">
    {label}
  </button>
));
MemoArrow.displayName = 'MemoArrow';
