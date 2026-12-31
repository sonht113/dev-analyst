# ADR 0081 · Save and run a reviewed Vitest draft

Accepted 2026-12-23. Extends [ADR 0080](0080-vitest-draft.md) with two optional local actions after generation.

## Decision

Only a checked, server-generated draft can enter a five-minute session tied to one active Inspector client. The server retains the code, path and source validation. A WebSocket grant opens a review on the separate loopback bridge origin. The review displays the exact file, code and available action. A one-use decision key stays inside that frame. Each state transition requires a user-activated form submission from the bridge origin. Host, origin, frame destination, content length and fields are checked. The browser cannot supply file content, paths, Vitest options or commands.

- `source.writeTests` permits exclusive creation of the sibling `.test.ts` file under workspace policy. A different existing file blocks both operations. The watcher preserves the writer's selection for the matching content hash during the five-second write window. Other clients and caches receive normal invalidation.
- `source.runTests` permits a separate approval for a saved file matching the draft. Revalidate dependencies, target and file before running and before reporting results. A new test can satisfy its own previously missing path. Other missing paths still invalidate the draft.
- Resolve Vitest locally, start Node directly and use a temporary configuration with one literal include, Node environment, one thread worker, a minimal environment and a 30-second limit. One operation runs per bridge. Disconnect, review expiry and shutdown cancel active runs. Remove temporary configuration and JSON report after execution.
- Accept only a matching suite path, complete case IDs, pass/fail statuses and consistent process exit. Display case outcomes, line numbers and elapsed time. Keep raw output, errors and stack traces out of the page and AI requests.

Approval uses the [source review visibility guard](0047-in-page-source-review.md). The button stays disabled until the form is visible and stable, with a short confirmation code fallback. The frame checks focus and trusted clicks before submitting. This reduces the risk of a hidden or obscured approval.

## Consequences

Both permissions default off. Use only with trusted local dependencies and application code. Running Vitest executes imports with developer privileges and can have side effects. No sandbox or type-check guarantee is implied. Aliases declared outside tsconfig, setup files, DOM environments and custom Vitest configurations may require manual execution. Copy remains available for merging into existing tests. See [configuration](../configuration.md#vitest-drafts) and [testing](../testing.md#ide-test-targets).

## Update · 2026-12-29 · One approval

[ADR 0098](0098-one-approval-to-save-and-run.md) replaces the separate approval for running a file that was just saved. With `source.runTests`, approving the file saves and runs it. Running a file again and checking fault detection still need their own approval. The permissions and all checks above are unchanged.

Under [ADR 0099](0099-keep-target-during-new-analysis.md), an action that the user approved no longer ends when the browser analyses the element again. It still ends when its page closes or when the source, a dependency or the test file changes.

## Update · 2026-12-31 · Project aliases in every run

The temporary configuration now reads the `paths` and `baseUrl` of the project's tsconfig, including extended and directly referenced files, for function tests as well as component tests. Automatic JSX applies to both, because a function can import a file that contains JSX. The Jest configuration receives the same aliases as `moduleNameMapper` and `modulePaths`. Before this, a function with an alias import always ended with an incomplete result.

Aliases declared only in the Vite or Vitest configuration, setup files and custom environments are still not read. Those tests may need a manual run.
