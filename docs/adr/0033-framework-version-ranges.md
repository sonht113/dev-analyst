# ADR 0033: Framework version ranges follow repeated tests

## Status

Accepted on 2026-12-15 by owner request. Widens the Next.js and React versions of [ADR 0013](0013-framework-adapters.md). No new framework is added.

## Context

`next-plugin` accepted only Next `~16.4.6` and React `~19.3.1`. `create-next-app@latest` installs Next 16.5, so a new application could not install the plugin.

## Decision

- `next-plugin` accepts `next` `^15.5.0 || ^16.4.6` and `react` `^19.0.0`. `vite-plugin`, `cli` and `server` keep `vite` `^8.3.5`.
- `pnpm test:versions` copies the repository, replaces the framework versions and runs the existing browser and production tests against the built packages. The manual Full verification workflow runs it too. A range is widened only after its set passes.
- Next 15 uses nested condition keys in Turbopack rules and ignores the `condition` field of Next 16. The plugin writes the syntax of the installed version. Without this, Next 15 instrumented Server Components and answered 500.

## Results on 2026-12-15 (macOS arm64, Node 26.13.1)

| Set                                   | Result                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------- |
| Next 15.5.0 with React 19.0.0         | passed: 2 production builds, 7 browser tests                           |
| Next 15.5.29 and 16.5.1, React 19.3.1 | passed: 2 production builds, 7 browser tests each                      |
| Vite 8.4.2 with React 18.3.1          | 48 integration tests passed; 59 of 60 browser tests passed, twice      |
| Vite 7.3.0 and 7.3.8                  | failed: 500 with a `base` other than `/`, cache still open after close |

The one browser failure was not specific to React 18: the same bridge test also failed once on the repository baseline with React 19. A trace showed Vite sending a full reload for the fixture's `index.html` and `main.tsx`, which the test writes just before it starts Vite; macOS reports those writes late. The test now requests the fixture files and waits for a quiet watcher before opening the page. A full browser run after that change was stopped by owner request, so the fix is not verified by repeated runs. React 18 stays unlisted as supported until a full set passes.

In the last repeat of the Next sets on 2026-12-15, Next 15.5.29 had a development server that did not answer within 90 seconds while the run was unusually slow, and the Next 16.5.1 installation was aborted by `ECONNRESET` from the registry. Neither repeat reached a product assertion. The Full verification workflow runs all sets again. Vite 7 also lacks the `closeServer` hook that the plugin uses for its lifecycle.

## Consequences

Caret ranges admit later minor releases that were not tested yet. Next 16.0 to 16.4.5 stay excluded because they were not tested. The limits of the Next integration, such as App Router only, do not change.
