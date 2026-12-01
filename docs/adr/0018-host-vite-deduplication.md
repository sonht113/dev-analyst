# ADR 0018 — Use the consumer's Vite on the React + Vite path

Status: accepted by explicit owner request (React + Vite scope only).

## Problem

`0.1.0-beta.1` pinned `vite: 8.3.5` in the runtime `dependencies` of `@sonht113/server` and `@sonht113/cli`. A registry consumer using Vite 8.3.8 received two Vite copies (`pnpm why vite` reported 8.3.5 and 8.3.8), `@sonht113/vite-plugin` resolved in two peer variations, and `devanalyst dev` started the package's Vite instead of the project's. Shared libraries (`zod`, `ws`, `picomatch`, `magic-string`) were also exact pins that could not deduplicate with the consumer's copies.

## Decision

- `@sonht113/cli` declares `vite: ^8.3.5` as a **peer dependency**, so `devanalyst dev`/`doctor` run and report the consumer's Vite. Vite stays a pinned development dependency for repository builds and tests.
- `@sonht113/server` keeps Vite as a runtime dependency with the range `^8.3.5`, so package managers can reuse the host's Vite. This keeps the Next.js path, which has no Vite of its own, behaving the same. `loadConfiguration` imports Vite lazily, only when a `devanalyst.config.ts` exists.
- Shared runtime libraries use caret ranges. The analyzer keeps TypeScript on a tilde range (`~6.0.3`) for stable AST behavior. Vue compiler, Next, Vue and Nuxt manifests are unchanged in this decision.
- `scripts/verify-packages.mjs` rejects an exact Vite pin in published runtime dependencies and requires the CLI's Vite peer.

The eight React-path packages (`core`, `inspector`, `analyzer`, `ai`, `cache`, `server`, `vite-plugin`, `cli`) are prepared as `0.1.0-beta.2`. `next-plugin`, `vue-plugin` and `nuxt-module` stay at `0.1.0-beta.1` and are not part of this release. `examples/react-ja` is a standalone, all-Japanese React app outside the workspace that installs the beta from the public registry.

## Analyzer fix found through the example

Running `devanalyst analyze` on `examples/react-ja` found no API calls through `http.post(...)` when the client was `export const http = axios.create(...)` in another module. Only `fetch` calls were reported. `axiosClient` followed only declarations in the same file. It now follows the imported alias to its declaration, including `export default axios.create(...)`, while applying the existing constant and mutation checks. Unit tests cover named and default imported clients and reject a non-Axios imported object.

## Remaining work

Next.js and Nuxt consumers still install Vite through `@sonht113/server`. Removing it needs a Vite-free configuration loader that is tested on those paths. Narrow framework peer ranges and the analyzer's unconditional Vue compiler dependency are also deferred.
