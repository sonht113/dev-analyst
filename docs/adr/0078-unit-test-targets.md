# ADR 0078 · Find test targets from a selected JSX element

Accepted on 2026-12-23 for [Unit Test Phase 1](../unit-test-plan.md). [ADR 0090](0090-pure-module-data-and-calls.md) and [ADR 0091](0091-module-load-and-library-selects.md) revise which module data, calls and types a target may use.

## Context

One shared button can approve or cancel orders. A matching name or a file search cannot tell which callback or condition belongs to the selected button. Running project code to discover the answer could also trigger application behavior.

## Decision

Use the existing controls view and expanded inspection. An optional `tests` request on `component.request` carries their IDs. The server verifies the client, route, mapped component, revision, placement and live selection. It follows the selected JSX and source definitions, including prop bindings at a resolved call site. It returns ambiguous caller locations for review. It never accepts a target file or test command from this action.

The server visits up to 48 scopes and eight links per path. The analyzer worker checks up to eight declarations using the closed TypeScript host. It checks for synchronous named exports, supported parameter and return types, helper dependencies and observable side effects. The check is conservative. Static links are verified, suitability is inferred and unsupported paths remain unresolved. A local closure belongs to the component even when it calls an independently testable function.

For each target module the worker checks up to four adjacent test names of the same language family and a bounded ancestor search for the nearest readable package manifest and workspace root. All reads use the existing source policy. An exact symbol import and a direct call provide distinct evidence. Collection, coverage and actual results remain unknown.

The server revalidates source hashes and resolution evidence. It issues ephemeral target IDs, filters source excerpts with the preview policy and enforces the message budget. The inspector keeps selection state in memory and discards obsolete replies. Opening Tests does not invoke an AI provider, write files, load a runner or submit application actions.

## Consequences

The feature works offline in the IDE on React + Vite and Next.js client components. Unknown exports, dynamic code, private sources and missing metadata may prevent a suggestion. Cases, expected values and draft generation remain later phases. No persistent test index or new public package is required.
