# ADR 0056 — Source evidence for AI at the selected JSX site

## Context

The [first Codex evaluation](../beta9-codex-validation.md) reproduced missing parent callbacks, effects and render branches. The controls projection could reach those sources. The explanation and Chat paths used only the file analysis and shared an explanation cache across placements.

## Decision

Expanded inspection can include the same structural ancestors and instance counts used by the component view. Node resolves the mapped JSX range and matches a control on the current screen. Counts can disambiguate repeated direct siblings only when all render once. A private, conflicting, ambiguous or truncated caller set cannot select a parent for AI. Selection identity in the browser and the explanation cache includes placement. The server fingerprints the included ranges and instruction, checks dependency hashes, missing paths and aliases, and rechecks after inference.

The analyzer records bounded source coordinates for declarations, handler chains, state dependents and reducer branches. Node can include another layout when it shares the same effect locations. A sibling controlled by a matching state declaration can explain a later dialog. Its handler body is outside the selected action. A simple role equality on a control and a matching NavLink can be compared to a literal React Router guard for the same role and path. These are static candidates. No frontend evidence establishes server authorization or successful execution.

Explicit selection and follow-ups share one source reader. The provider checks configuration, file access, revision, excerpt identity and budgets independently. Optional ranges may be omitted. If the selected range or its mount is unavailable the existing local evidence path remains subject to provider checks. No raw DOM text, form values, source-edit grants or browser-supplied code are added. Hover cannot start inference.

## Consequences

Only opt-in providers see these additional excerpts. Restrict permitted paths to files suitable for transmission. Conservative matching can leave gaps in explanations. [Live tests](../testing.md#kiểm-tra-bằng-codex-thật) use an authenticated provider separately from offline regression checks. [ADR 0055](0055-selected-action-evidence.md) remains the basis for local analysis.
