# ADR 0080 · Generate a reviewed Vitest draft

Accepted 2026-12-23 for [Unit Test Phase 3](../unit-test-plan.md). Extends [ADR 0079](0079-unit-test-review.md).

## Context

The developer can approve a result that differs from the current implementation. The test must preserve that choice exactly. AI can help label the cases but has no authority over executable statements or business expectations.

## Decision

Use a separate `ai.generateTests` permission, disabled by default. Keep target discovery and local case review available independently. For a supported named TypeScript export, offer Vitest only. Require a format choice when local evidence leaves the runner unknown or includes another runner.

The toolbar action opens a local preview without requiring the source details panel. The final send button explicitly selects Vitest and authorizes dispatch. Preview sends reviewed IDs, argument lists and expected scalar values to the local bridge. The bridge checks the active inspection, server-issued target, source hashes, plan, types, size and permissions. An independent AI source reader verifies the declaration. The inspector displays the exact JSON data, byte count, provider, model and proposed adjacent file. Notes, existing tests, paths and runtime values are outside the prompt.

Store a single-use random grant in the live view with the reviewed data, target, graph, destination and request digest. Expire it after two minutes. Generate consumes the grant and repeats validation. Reject stale state before inference and discard late results. Use the configured QA destination with existing read-only CLI controls, no fallback and no automatic retry. Cancellation aborts pending work. A request already sent to a provider cannot be recalled.

Limit responses to a suite name and one title per confirmed ID. Emit one `it` per case in review order. This keeps a direct link to an individual assertion. Node serializes literals, builds the relative module import, resolves it against the verified target in an isolated TypeScript host and checks the complete syntax tree. Reject unsupported imports, extra statements, modified assertions or missing cases. Do not persist prompts, cases or drafts in DevAnalyst caches.

## Consequences

The preview shows syntax and target import checks, incomplete type checking and **Not run**. Resolution assumes placement beside the module and does not establish the application's runner configuration, dependency availability or full type compatibility. The developer checks for import and name conflicts before merging. The Inspector stops at Copy. Only the repository's controlled [fixture](../../tests/active/integration/vitest-draft.test.ts) writes and runs example drafts.

The deterministic renderer also works with local titles in the fixture. AI adds descriptive names only. The value of those names relative to local labels needs a developer evaluation with authorized providers.
