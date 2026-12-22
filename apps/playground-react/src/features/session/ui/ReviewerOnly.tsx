import type { ReactNode } from 'react';
import { useSession } from '../SessionProvider';

/** Renders its children only for a role that can change data. */
export function ReviewerOnly({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { canEdit } = useSession();
  return canEdit ? <>{children}</> : <>{fallback}</>;
}
