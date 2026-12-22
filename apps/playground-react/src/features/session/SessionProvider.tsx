import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { simulateFailure } from '@/shared/api';

export type Role = 'reviewer' | 'viewer';
interface Session {
  role: Role;
  canEdit: boolean;
  failure: boolean;
  setRole: (role: Role) => void;
  setFailure: (enabled: boolean) => void;
}
const SessionContext = createContext<Session | null>(null);

/** Demo permissions. This is a UI simulation, not server authorization. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>('reviewer');
  const [failure, setFailureState] = useState(false);
  const session = useMemo(
    () => ({
      role,
      canEdit: role === 'reviewer',
      failure,
      setRole,
      setFailure: (enabled: boolean) => {
        simulateFailure(enabled);
        setFailureState(enabled);
      },
    }),
    [role, failure],
  );
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider.');
  return session;
}
