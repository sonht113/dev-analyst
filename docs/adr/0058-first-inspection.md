# ADR 0058 · Preparing workers for the first inspection

Accepted on 2026-12-19 for beta.9. This amends the initial idle worker limit in [ADR 0021](0021-analysis-performance.md).

## Observation

An early selection can need both a file analysis and a component graph before either worker has loaded TypeScript. One trace of the React playground also showed six workers starting while the visible file set grew. The browser sent index batches 200 ms apart and the server started preparing each new set after 150 ms.

## Decision

When page pre-analysis is available, the first authenticated route outside the exclusions can start two workers for an unused server pool. They load analyzer modules only. This starts no source analysis, AI work or access to application files. Neither server setup nor HMR waits for them. All tabs share the pool. Further routes and reconnects cannot repeat the warmup. After work finishes the pool retains at most one idle worker. The 30-second idle expiry, job limits, termination after module loading and cancellation behavior remain in place.

The screen service waits 275 ms after a batch adds files. This combines consecutive additions while preserving immediate requests for a selected component. Each tab skips a queue boost for a matching element, kind and revision already marked READY unless background AI is queued. An explicit inspection still checks its dependencies before showing a cached result. Page snapshots copy each flat record independently.

## Trade-offs

A route with no subsequent analysis can temporarily consume two TypeScript heaps and the CPU to load them. A standalone background batch waits an extra 125 ms. The [measurements](../beta9-performance.md) cover a local React + Vite demo, with separate cold sessions and concurrent tabs.
