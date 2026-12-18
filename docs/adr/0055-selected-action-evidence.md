# ADR 0055 — Scope action paths to JSX usage

## Context

A file-local inspection can stop at a prop while the bounded screen graph knows its caller. Different callers can provide different handlers. React Context also allows the same consumer to run under different providers.

## Decision

Use the existing controls projection and JSX ranges for selected actions. Keep file findings available separately. Where usage order cannot disambiguate conflicting handlers, show definition facts and report the ambiguity. Do not use list positions as business identities.

Reuse the bounded effect path for props and hook references. Add two optional fields to the [component contract](../../packages/core/src/component-flow.ts). A candidate provider-to-reducer link has `inferred: true`. A state setter can have up to three `derived` references to memo declarations. The analyzer follows only the [supported static pattern](../static-analysis.md#context-and-reducer-paths) within its authorized graph. Neither a unique provider declaration nor a memo dependency proves execution.

## Consequences

The browser validates the added fields. Source links use the existing guarded editor route. These projections run locally, require no recording, and do not add a file-read request or an AI trigger. Tests use the same JSX under distinct parents, changed parents, ambiguous providers and both catalog layouts. See [ADR 0054](0054-hybrid-business-analysis.md).
