# 0093 · Imported examples and uncovered source branches

Accepted on 2026-12-27. Extends [ADR 0083](0083-inspector-testing.md), [ADR 0088](0088-business-specification-import.md) and [ADR 0082](0082-vitest-merge.md).

## Context

A suite can pass with unanswered or deselected examples. One assertion may represent several examples. File coverage can include unrelated assertions, especially after merging into an existing suite.

## Decision

Keep the original example IDs, versioned rule labels, answer presence and empty rules in the browser for the current review. Resolve each selected example to the canonical approved case after type validation and deduplication. Count an example as executed only after a validated pass or failure for that case. Show skipped merge duplicates as unknown. Editing or removing a row keeps the gap visible. A successful import replaces this inventory. Rejected imports leave the previous review intact.

The approval frame sends status to its original parent. For completed runs, add the execution timestamp, a partition of the approved IDs into passed, failed and skipped, and bounded branch data. The parent checks origin, frame, active confirmation, exact ID partition and numeric bounds. The report belongs to this review and source revision. Changing the active review, regenerating a draft or invalidating the selection clears results. Rule descriptions remain in browser memory. There is no additional provider payload.

Vitest and Jest write Istanbul JSON and the existing summary into the temporary run directory. Jest includes an inline TypeScript source map. The server checks the allowed source through workspace policy, revalidates the dependency snapshot and saved file around execution, and accepts only the selected source path. Limit the detailed report to 1 MiB and check that branch counters agree with the summary. Use remapped positions, validate ranges against the source, convert columns to one-based UTF-16 and send up to 32 missed positions, with counts of omitted and unmapped branches. Reject ambiguous secondary mappings. The browser binds navigation to the selected file and revision through the existing guarded editor action. Reports are removed in the runner's cleanup path.

## Limits

Branch locations depend on the runner and its remapping. A missing provider, invalid report or missing position must be distinguishable from zero missed branches. The report describes the selected file across the whole run. Per-case branch execution and business correctness require independent evidence. Existing trusted project execution, consent and file permissions still apply.
