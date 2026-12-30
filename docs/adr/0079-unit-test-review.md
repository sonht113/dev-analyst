# ADR 0079 · Review source-derived cases in memory

Accepted 2026-12-23 for [Unit Test Phase 2](../unit-test-plan.md). Extends [ADR 0078](0078-unit-test-targets.md).

## Context

Source code can contain the defect being investigated. A useful test needs an independent expectation that a developer can explain and change. Running the selected handler could also trigger a real application action.

## Decision

Only an explicit target selection requests cases. The client submits the current inspection and controls IDs and one target ID from the server's last delivered report. The server revalidates the mapping, placement and hashes, resolves the stored declaration and checks its classification again. The worker analyzes that declaration with strict null checking. It models a restricted subset of syntax over synthetic data. It never loads the application as executable code.

The worker recognizes simple branches, early returns, boolean conditions, literal comparisons, lengths, numeric expressions, named helpers and supported array callbacks. It records rule locations and preserves unknown results as missing values. Input generation is deterministic. The order example uses a fixture template when a filter and reduction involve a record with an enumerated field and numeric quantity and unit price. The modeled expression determines the result. The component table shows hypothetical guard combinations and keeps interaction checks manual.

The browser validates structured JSON arguments and scalar expectations locally. Limits include eight parameters, 32 array entries, 4096 characters per argument list, 16 rule locations and 12 cases. A smaller bridge message budget may trim generated cases. The inspector shows the omitted count. Editing inputs clears the corresponding expectation. User cases take priority, equivalent selected cases merge and different expectations for the same input prevent confirmation.

The confirmed set is a frozen copy of selected arguments and expectations scoped to a target and dependency fingerprint. Each edit invalidates it. Switching targets or losing the inspection discards the review. Ordinary tab switches can retain it on the same source graph. User notes, edits and confirmations stay in browser memory. There is no server endpoint to submit them in this phase.

## Consequences

Suggestions describe inferred behavior and cannot establish correctness, runtime coverage or test success. Unsupported types and expressions need manual review. Developers can copy the component table. Phase 3 still requires separate approval for draft generation and transmission.

## Update · 2026-12-29 · Several functions in one session

[ADR 0098](0098-one-approval-to-save-and-run.md) changes two points for functions. The main button confirms the cases, so there is no separate confirmation. Switching to another function keeps the cases and results of the first one until its source changes or the Inspector closes. [ADR 0099](0099-keep-target-during-new-analysis.md) also keeps them when an unrelated file changes.
