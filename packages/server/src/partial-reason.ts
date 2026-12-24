import type { ComponentUpdate, ScreenAnalysisResult } from '@devanalyst/core';

export function partialReason(
  result: ScreenAnalysisResult,
  limited: boolean,
): ComponentUpdate['reason'] {
  if (result.diagnostics.includes('FILE_LIMIT')) return 'fileBudget';
  if (result.diagnostics.includes('TIME_LIMIT')) return 'timeBudget';
  if (result.completion === 'partial') return 'analysisBudget';
  return limited ? 'resultBudget' : undefined;
}
