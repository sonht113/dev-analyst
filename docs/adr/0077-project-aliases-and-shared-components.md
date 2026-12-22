# ADR 0077 · Read project aliases and follow shared components to their caller

Accepted on 2026-12-22 by owner decision. Extends [ADR 0007](0007-static-analysis-engine.md) and [ADR 0010](0010-persistent-analysis-cache.md).

## Context

Real projects import through `@/` and render most controls through a shared `Button`. DevAnalyst needed a second copy of every alias, and without it reported a small, seemingly complete result. For a shared button it showed `Button.tsx`, whose handler arrives through `{...rest}`, instead of the code that decides what the button does.

## Aliases

- The Vite plugin translates the resolved `resolve.alias`: strings and `^prefix/` expressions with a target in the workspace. The first matching entry wins, as in Vite. Packages, custom resolvers and other expressions stay unresolved.
- `tsconfig.json` or `jsconfig.json` paths apply to Next.js, to the offline `analyze` command, and to Vite only when `resolve.tsconfigPaths` or a tsconfig paths plugin is active. Extended and directly referenced configurations are included.
- Explicit analyzer options win over detected ones. An explicit `tsconfig` turns off tsconfig detection.
- The trusted development process reads these configuration files even when `source.include` leaves them out, as it already does for the bundler configuration. Only patterns reach the analyzer. An alias never grants read access: every source still passes the workspace policy.
- A project above the analyzer limits keeps the sources nearest to the request and stays `partial`. Following aliases would otherwise have turned a small result into an empty one.

## Shared components

- A spread of the component's own remaining props continues with the attributes of the place that mounts it, in React's order. Handlers, labels, disabled reasons and the surrounding form of a `type="submit"` button come from the caller. An unknown spread, a changed `rest` variable and a private or password caller add nothing.
- The analyzer keeps up to 64 places per component instead of 12.
- Each place records which component's element surrounds it. The writer of `<PageHeader><Button /></PageHeader>` is the page, but the element around the button belongs to `PageHeader`. The server compares this with the document's ancestors.
- Pages without an element of their own join the analysis once the browser has loaded them.
- When several pages use the same header, a page is ruled out if an element that it always renders is absent. The remaining page is accepted only if an element that no other page mounts is present. Otherwise the inspector reports the number of possible places.
- An early selection can wait up to 2 seconds for the page index, only while such pages are indistinguishable.

## Consequences

Source evidence for an explicitly requested AI explanation can now include the caller's file. Existing consent, path and exclusion rules still apply to each file. The document proves a JSX place, not that its handler ran.

A shared wrapper around the shared button resolves only when it has one caller. Next.js projects that select another file through `typescript.tsconfigPath`, and aliases defined only in webpack or Turbopack settings, still need explicit options. A changed tsconfig needs a server restart.
