import type { ReactNode } from 'react';

export type Tone = 'pending' | 'approved' | 'shipped' | 'cancelled';

export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`status ${tone}`}>{children}</span>
);
