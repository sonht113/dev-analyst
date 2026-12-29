# ADR 0095: Recovery from slow and failed analysis

- Status: Accepted
- Date: 2026-12-29

## Context

A selected element waited about six seconds for its analysis. The server then reported a failure while the worker was still running, and nothing told the browser when the result arrived. The Source tab stayed empty until the user selected the element again. Selecting it again did not help after a worker failure, because the page queue never repeated a failed job. A bridge that had used all its reconnection attempts could only be restored by reloading the page.

Part C1 of the [release plan](../p0-release-plan.md) requires a specific message, a retry that works with mouse and keyboard, and no replay of approved actions.

## Decision

1. Keep waiting while the job is queued or running, for up to 30 seconds. A failed job ends the wait at once. Any other state, such as outdated source, still ends it after six seconds. The time reserved for an AI explanation starts after this wait.
2. Repeat a failed job only when the user selects the element again or asks for a retry. Hover and page indexing never repeat it.
3. Show one recovery row in the panel, above the tabs' content. After six seconds it says that analysis is slow and that results will appear by themselves. After a failure, or two seconds of outdated results, it offers **Analyze again**. After the last reconnection attempt it offers **Reconnect**. Privacy, route and mapping limits keep their existing messages and get no retry.
4. A retry sends a new inspection request for the element that is still selected, with its current revision and route. The server validates both as before. Answers to the abandoned request are ignored.
5. Keep the focused button in place while a retry runs. When the row disappears, move focus to the current tab.
6. Never replay an approved action. Writing, merging or running tests, applying or undoing an edit and sending a question still start only from the user's own action.

The server also recognizes its own test file writes for five seconds after the write has finished, instead of five seconds after it started. A stalled disk could otherwise save the file and then discard the review as an outside change.

The Next.js integration now applies the `bridge` section of `devanalyst.config.ts`, as the Vite plugin already did. It previously kept the default port and 12 reconnection attempts whatever the project configured.

## Consequences

A slow result now appears without another click. An abandoned selection still cancels its wait immediately. A worker that never answers occupies its selection for up to 30 seconds before the retry is offered.

While the bridge is still reconnecting, the Source tab has no code to show and the panel says that it is disconnected. After reconnection the current selection is requested again automatically.
