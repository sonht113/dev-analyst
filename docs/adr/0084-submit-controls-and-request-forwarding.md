# 0084 · Inspecting submit controls and tracing forwarded requests

Accepted · 2026-12-24

## Context

A pointer can hit a button's icon, text or decorative layer. The source of that child may describe only presentation. A form can handle submission in a different component. Shared request helpers and mutation hooks can hide the service call.

## Decision

Preserve the original selection. In the IDE, offer explicit selection of a mapped native button and its containing submit form. Check privacy, connectivity, mapping and native form ownership again on activation. Use the existing selection lifecycle and clear the previous test review. Never invoke the application action.

[Component analysis](../static-analysis.md) recognizes one local React Query wrapper and a narrow class-based Axios forwarding pattern. Mark forwarded request effects as inferred. Inspect only the existing authorized TypeScript program. Retain the source of the service call and omit wrapper callback effects that cannot be established. A named Axios error helper does not provide request evidence.

The browser validates late Tests replies and discards them if the selection was cancelled. A reply cannot satisfy an unrelated active request. For malformed frames the browser closes with application code 4008 so the existing reconnect lifecycle can run. The server's policy violation code remains 1008.

## Limits

Unmapped third-party controls can lack shortcuts. A source trace does not establish that the browser submitted the form, that validation passed or that a given URL reached a server. Aliasing, dynamic overrides, interceptors and runtime configuration can change the outcome. No credentials, form values or network responses are required.
