# ADR 0082 · Review additions to an existing Vitest file

Accepted 2026-12-23. Extends [local Vitest actions](0081-vitest-actions.md).

## Decision

Keep `source.writeTests` create-only. The independent `source.mergeTests` permission defaults off. The server prefers the generated sibling `.test.ts`. If discovery finds exactly one other sibling using Vitest, the same relative import also works for `.spec.ts`, `.test.tsx` and `.spec.tsx`. The review identifies the selected path. Browser requests cannot supply paths or code.

The analyzer inspects TypeScript syntax locally. Named imports and aliases are reused, missing bindings receive unused names, and a separate suite gets a unique label. Existing test contents are never added to the AI request.

For direct calls with literal arguments and a single assertion, compare exact scalar expectations across `toBe`, `toEqual`, `toStrictEqual`, `toBeNull()` and a single literal in `toBeOneOf`. Preserve value types. A match skips the new case. A contradictory exact expectation takes precedence over a match and blocks the merge. `toBeUndefined()` and `toBeNaN()` specify values outside the current review domain, so they can only signal conflicts.

When only the inputs match, retain the new assertion and show its ID for review. This includes truthiness, partial checks, ranges, approximations, negation and dynamic expectations. Complex fixtures, dynamic inputs and multiple assertions require manual review. Generated assertions still use `toBe`.

The isolated approval frame displays only the proposed addition and skipped IDs. The server preserves the original UTF-8 prefix and newline convention. It rejects invalid syntax, unfamiliar runners, links, disallowed paths and files above 256 KiB after merging. Approval binds one unchanged original and one addition. The existing [source edit](0047-in-page-source-review.md) commit procedure stages the result, preserves permissions and validates the snapshot before rename. Only a successful save advances the expected digest of this test file.

## Consequences

Running still requires `source.runTests` and separate confirmation. Vitest executes the entire selected file with local user privileges. The reporter checks the new suite and case titles, maps new assertions to actual file lines, and counts existing passes, failures and skips separately. Repeated case IDs in other suites cannot satisfy new assertions. Results require a consistent process exit. Project setup, aliases and environment restrictions from ADR 0081 still apply. There is no automatic replacement of existing expectations or deletion of tests.

## Update · 2026-12-29 · Run a file that already has every case

A review whose cases all exist in the file used to end without an action, so those tests could not be run from the Inspector. With `source.runTests`, that review now offers the same separate run approval. Nothing is written.

- The frame shows the whole existing file instead of the draft, because that file is what runs. It stays on the isolated bridge origin, and the page and AI requests never receive it. The file must still match the reviewed contents before the run and before its result is shown.
- The analyzer records the assertion line and the suite and test titles of each matching test. A case passes or fails only when those titles are fixed strings and match exactly one result. A repeated, computed or skipped title leaves the case without a result, and the totals of the whole file are still shown.
- Fault detection follows the same rules as for a merged file.

## Update · 2026-12-29 · Change a generated expectation

[ADR 0098](0098-one-approval-to-save-and-run.md) replaces two statements above. Approving a merge also runs the file when `source.runTests` is on. A new expectation now replaces the old one in a test that DevAnalyst generated, if that is the only test with an exact result for the input. The approval page shows both texts. Tests written by hand are still never changed or deleted, and a contradiction with one still blocks the merge.
