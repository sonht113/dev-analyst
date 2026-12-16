# 0042. Manual QA cases and explicit Claude drafts

Accepted 2026-12-16

## Context

One update to React state rarely constitutes an independent manual test. Testers need setup, actions and grouped outcomes. Static evidence cannot prove that an application meets its specification.

## Decision

Generate cases locally from the same ordered control list used for business flow summaries. Separate branch guards and distinguish error handling from normal continuation and cleanup. Group updates that share a guard and phase. Keep source references and technical expressions available. Manual results live in the open inspector only. Clipboard export uses the selected wording and the tester's results.

Only an explicit rewrite button can request one Claude draft. The browser sends structural identity, the current snapshot ID, the case index and language. Node reproduces the case from the filtered controls delivered to that client. It validates the route, component and retained run, checks source and AI permissions, and checks the hashes of referenced files. Because expressions can include imported terms, all script origins in that analysis must pass both path policies. Only the label, event, scenario, language and source conditions or effects travel to Claude. The existing read-only CLI invocation, budgets, secret screening and strict response schema apply. A client can request at most ten drafts per minute and one at a time.

## Consequences

No live test is run. Confirm business expectations separately. Unrecognized expressions can remain technical. AI wording is labeled INFERRED and can be reverted. A failed or denied request leaves local cases usable. A new analysis or a closed selection can discard pending work and notes. Users should copy results before leaving the component. See the [inspector guide](../inspector-ui.md).
