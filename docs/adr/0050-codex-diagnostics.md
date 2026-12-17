# 0050. Codex compatibility and explicit diagnostics

Accepted 2026-12-17. Extends [direct launch](0049-codex-direct-launch.md) and [Windows isolation](0048-windows-codex.md).

## Compatibility

Keep a per-platform list of tested native releases. On Windows x64 it contains `0.177.3` and `0.177.4`. On macOS it stays at `0.177.4`. The launcher, credential handling, disabled features and strict stream decoder remain mandatory. Auto-updates can change behavior even within a patch series.

Check a bounded three-part version line and exact option names in `exec --help`. Reject a failed process, malformed banner, unlisted release or missing flag before login. Only the recognized numeric version and names from the required flag list are eligible for display. Discovery failure cannot enter the capability cache. See the [compatibility check](../testing.md#native-windows-codex-compatibility) before admitting a new release.

## Diagnostics

The readiness API adds optional `diagnostics` for Codex. Vite doctor uses the effective plugin settings and returns this object under `routing.providers.codex`. It includes the operating system, architecture, tested versions, login source category, missing flag names, stage timings in milliseconds, cache observations, probe attempt and recovery guidance. A reused cache entry can be in progress. Separate CLI invocations start with empty caches. No path, account identifier, credential, prompt, model response or arbitrary CLI output belongs in the report. Keep this diagnostic data out of the browser protocol.

Ordinary doctor and the Inspector check button perform no inference. Only the explicit `doctor --probe-codex` option adds a Codex model check to the CLI. It requires effective AI and Codex consent, uses the configured model, and sends fixed translation instructions, a response schema and one synthetic Japanese greeting. It can consume quota. It uses the same isolated execution, time and output limits as a normal translation. DevAnalyst issues one invocation without retries or provider fallback. The probe accepts a single validated translation with the requested identifier. A probe establishes structured response capability for that invocation. Translation quality, future quota and other models remain unknown.

A successful login alone leaves `nonInteractive` at `unverified`. Failed inference can leave `authenticated` true. A failed explicit probe returns a nonzero exit code even if another provider is usable. The probe creates no bridge and cannot change the verification state of a running dev server. The Next.js integration can use the Node readiness API. Project doctor remains Vite-specific.

## Verification

The integration suite covers default and explicit doctor behavior, AI disabled, unknown versions and sanitized output. Tests also cover imprecise flag matches, cache reuse, a failed probe with valid login and production exclusion. [Progress](../progress.md) records the native checks and their limits.
