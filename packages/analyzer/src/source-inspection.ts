import type { Evidence } from '@devanalyst/core';
export interface SourceInspectionOrigin {
  readonly siteId: string;
  readonly private: boolean;
  readonly literal: { readonly text: string; readonly evidence: Evidence } | null;
  /** Every text a conditional element can show when all branches are source literals. */
  readonly variants?: { readonly texts: readonly string[]; readonly evidence: Evidence };
}
