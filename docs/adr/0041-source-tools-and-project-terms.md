# 0041. Source tools and project terminology

Accepted 2026-12-16

## Context

A control can be absent from the DOM. An API may be called only after a separate confirmation, and its source may be shared across screens. Teams also need consistent translations of domain terms without a provider.

## Decision

Keep the existing React screen worker and the authenticated component protocol. Collect control guards, source positions, bounded function chains and state declaration fingerprints while visiting source. Send the extra evidence only for explicit tool requests. The browser generates suggested QA rows and filters API references locally. No API request, QA action or application code is executed by these tools.

Project translations are an optional, explicitly named JSON file under the configured workspace. Node validates it once during bridge startup using the workspace access policy and project exclusions. Exact terms take precedence over cached AI answers. Only matched translations travel to the inspector.

## Consequences

Shared declaration fingerprints suggest a possible next interaction. They cannot establish a shared runtime instance, an actual branch or successful execution. Impact search reuses retained screen analyses and their dependency files. Eviction, HMR, disconnected clients, skipped source, dynamic code and analysis budgets limit coverage. See the [inspector guide](../inspector-ui.md) and [configuration](../configuration.md).
