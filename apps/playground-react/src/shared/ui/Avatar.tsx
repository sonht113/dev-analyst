import { memo } from 'react';

export const Avatar = memo(({ name, label }: { name: string; label?: string }) => (
  <span className="avatar" aria-label={label}>
    {name.slice(0, 1)}
  </span>
));
Avatar.displayName = 'Avatar';
