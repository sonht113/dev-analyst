# 0083 · Client testing and scoped edits

Accepted · 2026-12-24

## Context

A shared button can delegate through a hook and a context callback to a request wrapper. The selection may also identify independently testable functions or a reusable button. Reviewers need to distinguish static evidence, approved expectations, local observations and runner output.

## Decision

Follow a uniquely matched context value and invoked callback arguments within bounded call paths. Keep the relationship inferred. Resolve simple literal paths passed to fetch wrappers. Ambiguity, reassignment and unsupported expressions limit the trace. See [static analysis](../static-analysis.md).

Extend the [review](0079-unit-test-review.md) with bounded JSON shapes and explicitly typed async results. The local generator awaits supported async calls and uses strict structural equality for arrays and records. For eligible named React button exports it renders synthetic props in jsdom and checks the disabled property and callback count. Other component cases remain descriptive.

The [draft grant](0080-vitest-draft.md) binds the runner as well as the payload. Vitest remains the default. A Jest unit draft uses a distinct sibling, the workspace Jest and a fixed TypeScript transformer. Only Vitest unit drafts support [merging](0082-vitest-merge.md). The [approval frame](0081-vitest-actions.md) runs the exact saved file under local user privileges. It can report V8 coverage for the selected source file. Temporary reports are removed and only numeric summaries and known case IDs enter the result UI. An explicit action prepares an editable follow-up question from failed case IDs and bounded synthetic data. Sending it uses existing Chat consent and source policy. No automatic correction or runner output goes to a provider.

The browser can monitor a selected public element for 60 seconds. Retain at most 20 events in memory. Match same-origin fetch and XHR resource timings against static paths. Observe only allowlisted boolean attributes. Avoid request interception, component internals, form values and persistent recording. Generate a copyable Playwright check from a structural selector and supported flags. The user supplies the page URL and setup.

Extend [Structured Edit](0070-draft-quality.md) to four explicit static JSX attributes across at most two authorized files. The bridge resolves opaque IDs to ranges and file hashes. The provider returns literal changes and cannot choose a path. Review shows the file for every change. Paired edits use syntax checks and skip single-file semantic diagnostics. Apply and undo lock both paths in-process, verify both contents and use guarded per-file replacement. The selection must remain current up to the first write. After that rename, the approved pair survives selection invalidation from hot reload while the service remains active. If the second write fails, restore the first only when it still contains our change. Report an incomplete rollback explicitly.

## Consequences

Filesystem replacement is atomic per file. A concurrent external save or process failure can leave a partial pair. Runtime matches do not prove a particular click caused a request. A generated Playwright check depends on the chosen layout and initial state. Coverage describes one run and one file. The isolated runners may require manual configuration for project-specific transforms or dependencies. All workflows remain development-only, with no backend execution or package publication.
