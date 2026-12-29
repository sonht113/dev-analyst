import type { ReviewedCases, TestPlan } from '@devanalyst/core';
import { assessReview } from '@devanalyst/inspector/test-review';

/** Repeats the browser's validation. Undefined unless every case is already in its approved form. */
export function reviewedCases(plan: TestPlan, rows: ReviewedCases) {
  const { ready, cases } = assessReview(
    plan,
    rows.map((row) => ({ ...row, selected: true, note: '', edited: true })),
  );
  const unchanged =
    ready &&
    cases.length === rows.length &&
    rows.every(
      (row, i) =>
        cases[i]?.input === row.input &&
        cases[i].expected === row.expected &&
        !(row.id.startsWith('R') && Number(row.id.slice(1)) > plan.cases.length),
    );
  return unchanged ? cases : undefined;
}
