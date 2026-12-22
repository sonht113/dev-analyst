import type { ReactNode } from 'react';
import { cx } from '@/shared/lib';
import { Link, useRouter } from '@/shared/router';

export function NavItem({
  to,
  symbol,
  badge,
  children,
}: {
  to: string;
  symbol: string;
  badge?: number;
  children: ReactNode;
}) {
  const { path } = useRouter();
  const active = to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`);
  return (
    <Link to={to} className={cx(active && 'active')} aria-current={active ? 'page' : undefined}>
      <span className="nav-symbol" aria-hidden="true">
        {symbol}
      </span>
      {children}
      {badge !== undefined && badge > 0 && <span className="count-badge">{badge}</span>}
    </Link>
  );
}
