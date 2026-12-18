# ADR 0054 — Hybrid business analysis with progressive scope

Direction accepted on 2026-12-18. Implementation and release milestones remain proposed in the [master plan](../master-plan.md).

## Context

The selected JSX file can identify a callback prop while a page-level analysis can also resolve its caller. A tester can mistake a control disappearing from one layout for the loss of a feature that exists in another layout. Developers, testers and business analysts need to see which facts refer to a definition, a call site, a particular selection or a whole workflow.

## Decision

Use deterministic source analysis as the shared basis for technical findings, business explanations, QA cases and future Japanese/Vietnamese documentation. Extend the existing analysis incrementally from an element to a page, then a workflow and finally application-wide queries. Do not scan the whole repository at startup. Bound traversal, validate source revisions, cancel obsolete work and disclose missing coverage.

AI may explain permitted evidence and suggest relationships to investigate. The analyzer must independently establish each proposed static relationship before reporting it as verified. Keep inferences and unknowns visible. Unavailable providers must leave local analysis usable. The existing [provider permissions](0043-cli-provider-routing.md), [runtime translation trigger](0044-runtime-translation-button.md) and [reviewed edit controls](0045-reviewed-source-edits.md) remain in effect.

Future runtime recording starts only when the user presses Record. Keep observations scoped to that session and distinct from source confidence. A request observed after a click does not establish causality. Do not infer that an unobserved branch is impossible. Recording grants no additional permission to persist or transmit data. Existing route and mapping services continue to support inspection independently of recording.

## Consequences

Each view must preserve the scope and provenance of the relationships it uses. Shared findings can support different presentations and must survive provider failures. Compare the same cases with AI off, controlled providers and, when permitted, authenticated providers. Prioritize business understanding before expanding editing capabilities.

The [framework scope](../frameworks.md#verified-envelope) stays unchanged. Backend analysis needs a separate decision. This ADR does not activate recording, broaden file access, change package contracts or authorize a release.
