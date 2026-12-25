# ADR 0037: Vite 7.1 and later are supported

## Status

Accepted on 2026-12-15 by owner request. Widens the Vite range of [ADR 0033](0033-framework-version-ranges.md), which found Vite 7.3.0 and 7.3.8 failing. No new framework is added.

## Context

The React + Vite packages required Vite `^8.3.5`. ADR 0033 recorded two Vite 7 failures: a 500 with a `base` other than `/` and a cache that stayed open after the server closed. The owner asked whether Vite 7.1 and later can work.

## Decision

`vite-plugin`, `cli` and `server` accept `vite` `^7.1.0 || ^8.3.5`. Three product changes make this pass:

- Vite 7 removes the `base` from an import before it resolves it. The plugin now resolves the mapping runtime under both `<base>/__devanalyst/mapping-runtime.js` and `/__devanalyst/mapping-runtime.js`. This was the 500 with a custom `base`.
- Vite 7 has no `closeServer` hook and does not wait for the HTTP server's `close` event. The plugin wraps `server.close` and then closes its own integration, which is idempotent, so the cache is closed when `server.close()` resolves. Vite 8 still uses `closeServer`.
- `pnpm test:versions` pairs Vite 7 with `@vitejs/plugin-react` 5.2.0, because version 6 targets Vite 8 (`Package subpath './internal' is not defined by "exports"`).

Three fixes were in tests, not in the product:

- Vite 7 treats `server.port: 0` as unset and uses 5173, so the integration tests ask the OS for a free port. With 5173 taken, Vite 7 logged "port in use", which the debug-sink test turned into a failure.
- Vite 7 fails on a root reached through macOS's `/var` symlink (`/private/var`), with or without DevAnalyst, so the bridge test fixture uses the canonical path.
- Vite 8 appends `?t=<timestamp>` to a re-imported runtime after the module was pruned; Vite 7 does not. The test requires the timestamp only on Vite 8.

## Results on 2026-12-15 (macOS arm64, Node 26.13.1)

| Set                            | Result                                         |
| ------------------------------ | ---------------------------------------------- |
| Vite 7.1.0, plugin-react 5.2.0 | passed: 51 integration tests, 60 browser tests |
| Vite 7.3.8, plugin-react 5.2.0 | passed: 51 integration tests, 60 browser tests |

Before the product changes the 7.3.8 set had 8 and then 11 failing integration tests and one failing browser test (a real Vite restart). The Vite 8 sets are unchanged and must still pass.

## Consequences

- Vite 7.2.x and the other 7.1.x and 7.3.x releases are inside the range but were not run. Vite 7.0 and earlier stay excluded.
- A host on Vite 7 now gets one Vite: `server` accepts the host's version instead of installing Vite 8.
- The Full verification workflow runs both Vite 7 sets next to the Vite 8 and Next sets.
- Added on 2026-12-25: Vite 7 compiles with esbuild and has no `resolve.tsconfigPaths`, so it ignored both options that the [test runner](0081-vitest-actions.md) wrote for component tests. The runner now reads the version of the Vite that the project's Vitest loads. Below version 8 it sets the esbuild JSX option and resolves tsconfig `paths` that point inside the project.
- The published `0.1.0-beta.4` keeps the Vite 8 range until the next release.
