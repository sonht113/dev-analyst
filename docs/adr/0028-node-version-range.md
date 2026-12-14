# ADR 0028: Supported Node.js range and CI split

## Status

Accepted on 2026-12-14 by owner decision.

## Context

The packages required `^22.22.3 || ^24.15.0` since the first commit, with no recorded reason for either minimum. The range refused Node 26, an LTS release, and earlier Node 22 and 24 releases. Every push also ran all checks on two Node versions, which took about six and a half minutes; browser E2E and independent builds were most of it.

## Decision

Packages and the workspace accept `^22.13.0 || >=24.0.0`.

- 22.13.0 is the first Node 22 release that provides `node:sqlite` without a flag. The persistent cache needs it.
- Node 23 is excluded: it is past end of life and its early releases lack unflagged `node:sqlite`.
- There is no upper bound, as with Vite. A future Node release can be installed before it has been tested here. If one breaks, fix it or exclude that release.

The `CI` workflow runs lint, typecheck, unit/integration tests, builds and package checks on Node 24 for every push. The manual `Full verification` workflow adds independent builds and browser E2E on Node 22.13.0, 24 and 26, and is required before a release.

## Evidence

Local runs on macOS arm64 with the source of this change:

| Node    | Unit/integration | Browser E2E                                  |
| ------- | ---------------- | -------------------------------------------- |
| 22.0.0  | 61 failed        | Not run                                      |
| 22.12.0 | 7 failed         | Not run                                      |
| 22.13.0 | 431 passed       | 61 passed                                    |
| 22.23.2 | 431 passed       | 61 passed                                    |
| 24.0.0  | 431 passed       | 61 passed                                    |
| 24.15.0 | 431 passed       | 61 passed in two of three runs, one failed 1 |
| 26.13.1 | 431 passed       | 61 passed                                    |

## Consequences

- A defect that only browser E2E can find now surfaces at full verification instead of at the push. Skipping that step before a release would publish without it.
- The published betas keep their original range until the next release.
