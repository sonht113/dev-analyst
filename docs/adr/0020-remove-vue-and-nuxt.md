# ADR 0020 — Remove Vue and Nuxt support

Status: accepted by explicit owner request (2026-12-01). This supersedes [ADR 0013](0013-framework-adapters.md) for the Vue 3 + Vite and Nuxt 4 targets only. React + Vite and Next.js + React are unchanged.

## Context

The owner decided to focus on React + Vite and Next.js + React. Vue support cost every React user: the analyzer depended on `@vue/compiler-sfc` and `@vue/compiler-dom` unconditionally, which added about 9 MB of Vue/Babel compiler packages to React installs and loaded the Vue compiler when the Vite plugin was imported. The Vue/Nuxt packages, playgrounds and browser tests also made every change and release more expensive.

## Decision

- Delete `packages/vue-plugin`, `packages/nuxt-module`, `apps/playground-vue` and `apps/playground-nuxt`.
- Remove the analyzer's SFC projection and template analysis (`vue-source.ts`, `vue-analysis.ts`), its `@vue/*` dependencies and `instrumentVueSource`. The analyzer parses only TypeScript/JavaScript modules; `.vue` files are no longer accepted by the workspace policy.
- Remove the inspector's `./vue-runtime` export, the `vue-directive-v1` mapping strategy and its revision-merge path, and the Vue hot-update hook in the Vite plugin.
- `FrameworkId` is `'react-vite' | 'next-react'` and `MappingStrategy` is `'compile-time-ref-v1'`. Analyzer options reject `vue-vite` and `nuxt`.
- Workspace, TypeScript references, lint, boundary checks, Vitest, Playwright specs, production-exclusion tests and the lockfile list nine packages and two applications.

The published `@sonht113/vue-plugin` and `@sonht113/nuxt-module` `0.1.0-beta.1` stay on npm unchanged and receive no further releases. Deprecating them on npm is a separate owner decision. The source remains in Git history if Vue or Nuxt support is reconsidered.

## Consequences

- React installs no longer pull the Vue compiler stack, and importing the Vite plugin no longer loads it.
- Unpublished `0.1.0-beta.2` changes to `core`, `inspector` and `analyzer` narrow public types. Consumers of the removed framework ids or the `./vue-runtime` subpath must stay on `0.1.0-beta.1`.
- Historical ADRs, phase validation records and the beta.1 release log still describe Vue and Nuxt as they were at the time.
