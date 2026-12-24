# 0086 · Local drafts, screen limits and Playwright steps

Accepted · 2026-12-24

## Context

The application under test can produce the wrong result. Using an inferred expectation as the sole oracle risks preserving the bug. Provider access should be optional for a deterministic assertion. Real screens also have conditional controls, shared component implementations and context dependencies.

## Decisions

Allow a confirmed preview request to choose a strict local template. Revalidate the selection, source graph, reviewed JSON, import resolution and output. Generate names locally, return a ready draft with a null destination and skip the AI preview, grant and provider. The existing AI flow still requires explicit opt-in and dispatch. Both paths retain the same separate file and execution approvals. Changing cases invalidates confirmation. An independent review removes inferred expectations while preserving manual edits.

For eligible named React buttons, allow only fixed provider and mock switches. Do not accept module names, paths or code from the browser. Use a new store and query client per test. Mock fetch and the default Axios import before loading the subject. Mocks supply empty successful JSON and cover neither arbitrary transports nor application-specific authentication. These tests execute trusted project code. They offer no network sandbox.

Keep at most twelve local Playwright click or visibility steps for five minutes after the last addition. Adding a step never activates a control. Accept an explicitly entered static test ID only if it uniquely matches the selected public element. Otherwise require correction. With the input empty, use a bounded structural path. Capture no labels, URLs or field values. Keep steps out of storage, logs, bridge traffic and AI.

For shared components, use order evidence only for one matched parent, exact counts and compatible host order. Conditional direct siblings may share one JSX container. Exclude repeated callbacks. Follow up to four verified direct hook returns to a mutation and keep the relationship inferred. Surface bounded reasons for partial results. Memoize request and return lookups within one semantic model. Limit the browser LRU to 32 snapshots and 1,200 items.

## Consequences

Provider packages, jsdom, Playwright, fixtures and application setup belong to the host. Generated assertions test the supplied examples. A passing draft cannot validate the business rule itself. Changing DOM order can break structural locators. The floating IDE tries to avoid the selection without overwriting saved geometry. A small viewport can still force overlap.
