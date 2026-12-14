# ADR 0026 — Map the Next.js browser module graph

Status: accepted by explicit owner request (2026-12-14). Replaces the explicit `'use client'` requirement of [ADR 0013](0013-framework-adapters.md) for the Next.js target.

## Context

Only files containing `'use client'` were mapped. Next.js needs that directive only at the boundary, so most client components in a real application do not have it. With component hover ([ADR 0025](0025-component-hover-card.md)) their output was attributed to the nearest mapped parent, which named the wrong component.

## Decision

- The bundler decides what is client code. The mapping loader is registered only for browser compilations: the non-server compiler in webpack, and the documented `condition: 'browser'` rule in Turbopack. Every workspace `.tsx`/`.jsx` module it receives can be mapped, with or without a directive.
- The server compilation is no longer instrumented. Refs do not appear in server HTML, so hydration is unaffected.
- The adapter still rejects syntax that only server modules contain: `'use server'` files, `server-only` imports, async components and Pages Router data functions. These report `SERVER_BOUNDARY`. The check is a second line of defense and does not prove that a module is client code.
- Files under `node_modules` are skipped before the compiler channel. Workspace access policy applies as before.

## Verification

E2E journeys on webpack and Turbopack render one shared module from both a Server Component and a client parent. The client instance maps to its own file and component. The server instance, the server heading and a server element passed as children stay `UNKNOWN`. State survives an edit to a child without a directive, and no page or console error occurs. The Next playground uses ordinary child components without directives.

## Consequences

- Applications do not need extra directives for mapping.
- Hovering a server element inside a client component still shows that client component's card, because ownership falls back to the nearest mapped ancestor.
- Callers of the public `createFrameworkAdapter('next-react')` API must pass only modules compiled for the browser.
