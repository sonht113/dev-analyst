# Framework integrations

DevAnalyst supports React + Vite and Next.js + React. Phase 11 added Next.js + React to React + Vite, by explicit owner authorization ([ADR 0013](adr/0013-framework-adapters.md)). Vue 3 + Vite and Nuxt 4 support was removed on 2026-12-01 ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)). The MIT beta uses `@sonht113/*` ([ADR 0017](adr/0017-mit-beta-publication.md)); see [release status and installation](releasing.md) before installing from npm. Add the corresponding integration as a development dependency. Workspace consumers use `workspace:*` and build prerequisites with `pnpm build:packages` first.

## Verified envelope

| Target          | Tested versions                                                          | Development startup                            | Source mapping                   |
| --------------- | ------------------------------------------------------------------------ | ---------------------------------------------- | -------------------------------- |
| React + Vite    | Vite 7.1.0, 7.3.8, 8.3.5 and 8.4.2, React 19.3.1                         | Existing `devanalyst()` Vite plugin            | Safe intrinsic JSX public refs   |
| Next.js + React | Next 15.5.0, 15.5.29, 16.4.6 and 16.5.1, React 19; Webpack and Turbopack | Public custom development server wrapper below | JSX/TSX compiled for the browser |

Verification uses native compilers/servers, Chromium, source evidence, HMR and route-aware workers, plus native production builds and servers. See [executed checks](phase-11-validation.md). Compatibility beyond the tested version envelope is unverified. The Next peer range is `^15.5.0 || ^16.4.6` with React `^19.0.0`; Vite is `^7.1.0 || ^8.3.5` ([ADR 0037](adr/0037-vite-7-support.md)). `pnpm test:versions` repeats the checks at these versions ([ADR 0033](adr/0033-framework-version-ranges.md)). React 18.3 works with Vite 8 but is not officially supported, and Vite 7.0 and earlier are not supported. No server-only execution or full framework semantic coverage is claimed.

## Next.js

Register the compiler configuration helper:

```ts
// next.config.ts
import { withDevAnalyst } from '@sonht113/next-plugin';
export default withDevAnalyst({ reactStrictMode: true });
```

Include the client bootstrap once in the App Router root layout:

```tsx
import { DevAnalystClient } from '@sonht113/next-plugin/client';
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        <DevAnalystClient />
        {children}
      </body>
    </html>
  );
}
```

Use the public development wrapper in a development-only script:

```js
// dev.mjs
import process from 'node:process';
import { startNextDevelopment } from '@sonht113/next-plugin';
const server = await startNextDevelopment({
  root: process.cwd(),
  port: 3000,
  bundler: 'turbopack', // or 'webpack'
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    void server.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}
```

Set `dev` to `node dev.mjs`; retain native `next build` and `next start` for production. No manual bridge process, token, socket path or port coordination is needed. The wrapper owns and removes its private compiler channel; it uses fixed loopback HTTP and one instance per process. Native `next dev` without the wrapper is deliberately uninstrumented. Never use the development wrapper as a production server.

Workspace `.tsx`/`.jsx` files that Next compiles for the browser receive safe React instrumentation. `'use client'` is needed only where Next itself needs it ([ADR 0026](adr/0026-next-browser-module-graph.md)). A Server Component's DOM remains UNKNOWN; putting a client child beneath a server page does not expose the server page. A module used by both sides is mapped only where the client renders it. `'use server'` and `server-only` modules are excluded from browser-origin behavior tracing; their dependency hashes can invalidate caches without publishing their bodies as client facts. Shared source references still establish only static relationships.

The tested setup uses App Router, root base path, local HTTP, native macOS and the listed bundlers. Compiler IPC targets native macOS/Linux; Linux execution awaits CI. Pages Router, Edge runtime, Windows compiler IPC, HTTPS/proxy/remote hosting, custom `basePath`/`assetPrefix`/`distDir`, static export, standalone output and third-party compiler pipelines are unverified. Existing conflicting Turbopack TSX/JSX rules are preserved with a fixed warning and mapping disabled; use an unmodified loader configuration. Production Webpack and Turbopack builds remain native and exclude instrumentation.

## Configuration, diagnosis and recovery

Both integrations share [typed configuration, consent, shortcuts, depth, exclusions, debug and editor safeguards](configuration.md). Import `defineConfig` from the installed integration (`@sonht113/vite-plugin` or `@sonht113/next-plugin`). React + Vite uses the Vite mode; Next selects the `development` environment. Config changes require restart. Next source defaults include `app/**`, `src/**`, `pages/**`. Extend includes explicitly for authorized local packages. Mandatory sensitive exclusions still apply.

`devanalyst status --url http://127.0.0.1:<app-port>` reads the same credential-free diagnostics for every target. `devanalyst dev` and its project/plugin `doctor` checks remain Vite-specific; start Next through its documented integration. Offline `analyze` currently defaults to React; use the public analyzer API with `framework: 'next-react'` for explicit framework analysis. Do not interpret a Vite-only doctor result as evidence that a Next integration is broken.

If mapping is UNKNOWN, check whether a Server Component renders the element, source allowlist, current revision and dev startup first. Invalid configuration leaves the host usable and reports `INVALID_CONFIG` through diagnostics. If the bridge cannot bind, use a free loopback port and restart. If Next compiler IPC is unavailable, check native OS/temp-directory permissions; the host runs with mapping unavailable. Correct syntax and reload after failed compilation. Source links still require a current registry identity, allowed canonical file and exact one-based position before `code` or `cursor` is invoked; no browser file-read RPC is introduced.

Claude remains opt-in, with path consent, source/hash checks, no-tools subprocess enforcement, secret filtering and bounded context. Shared SQLite cache policy includes the selected framework so incompatible adapter results cannot be reused. Live authenticated model success remains unverified.

## Repository journeys

Run `pnpm dev:react` or `pnpm dev:next`. Each realistic playground includes source-backed interaction, services, conditions and dynamic navigation. Next includes server/client boundary examples.

`pnpm exec playwright test tests/e2e/frameworks.spec.ts --workers=1` covers new development integrations. `pnpm exec vitest run tests/active/integration/production-frameworks.test.ts` covers native production exclusion. Root aggregate commands include all nine packages and two apps. Tests create and remove only owned temporary copies. See [testing policy](testing.md) for the complete checks and remaining product gates.
