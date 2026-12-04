# ADR 0021 — Reuse analysis workers and trim analysis overhead

Status: accepted by explicit owner request to optimize the React path (2026-12-01).

## Measurements that motivated the change

On [`examples/react-ja`](../../examples/react-ja/README.md) (21 JSX modules, about 2,100 lines), with macOS arm64, Node 22.23.2 and Vite 8.4.0, a Playwright run logged in, opened the product list and waited 8 seconds. Before values come from 3 runs and after values from 12 runs, all on one machine. These are measurements, not benchmarks.

- Dev-server CPU for that run was 3.1–3.3 s with the published `0.1.0-beta.2`, against 0.2 s without DevAnalyst.
- CPU profiles showed that every analysis job started a new worker thread, and each new worker spent about 200–230 ms of CPU loading TypeScript and Zod. That was usually more than the analysis itself (about 30–160 ms).
- On the main thread, about 64% of JSX instrumentation time (87 of 137 ms) was `ts.transpileModule`. It parsed and emitted every module a second time only to report syntax errors.
- `contains` graph edges repeated the first 2 KB of the module text as evidence on every edge. For `CartPage.tsx` that was 467 KB of a 946 KB result.

## Decision

1. **Worker pool.** `createWorkerAnalyzer` reuses warm workers.
   - A worker runs one job at a time. Messages carry a request id.
   - At most one idle worker is kept. It is unreferenced, so it never keeps the process alive.
   - An idle worker is released after 30 s, and a worker is replaced after 64 jobs.
   - Cancellation, timeouts, errors and failed results still terminate the worker, because CPU-bound AST work cannot be interrupted.
   - The server, the inspection service and `devanalyst analyze` close their pools on shutdown.
   - `stats()` exposes how many workers were spawned and how many are idle.
2. **Syntax diagnostics without re-emitting.** Instrumentation gets syntactic diagnostics from the already parsed source file through a single-file `ts.createProgram` host (`noLib`, `noResolve`). A unit test checks that the result matches `ts.transpileModule` on valid and malformed TSX/JSX inputs.
3. **Smaller `contains` evidence.** A `contains` edge cites the contained declaration's own source reference and its first source line (at most 240 characters), instead of the module's first 2 KB. Evidence still comes from real source text at the cited location.

## Results (same setup)

| Measure                                          | beta.2      | After                                   |
| ------------------------------------------------ | ----------- | --------------------------------------- |
| Dev-server CPU during the run                    | 3.1–3.3 s   | 1.45–1.72 s (2 outlier runs: 2.2–2.4 s) |
| Alt+Click until analysis is ready                | 57–113 ms   | 49–151 ms (no change beyond noise)      |
| Instrumenting 21 JSX modules, cold / warm median | 108 / 32 ms | 45 / 11 ms                              |
| `CartPage.tsx` analysis result                   | 946 KB      | 554 KB                                  |
| `ProductListPage.tsx` analysis result            | 837 KB      | 501 KB                                  |

Dev-server RSS was noisy: 217–397 MB after, against 264–316 MB before. One warm worker holds roughly one TypeScript heap until it has been idle for 30 s.

## Not changed

- The browser runtime (about 140 KB, unminified, loaded on every page) and eager loading of TypeScript when the plugin is imported. Instrumentation needs TypeScript on the first JSX request anyway, so loading it lazily would only move the cost.
- Finding payloads (about 370 KB for `CartPage.tsx`) have no single dominant duplicate left.
- Mapping coverage: elements rendered by library components, such as React Router `<Link>`, are still `NOT_INSTRUMENTED` under [ADR 0006](0006-react-source-mapping.md).
