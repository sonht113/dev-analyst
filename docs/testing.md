# DevAnalyst testing and acceptance

## IDE test targets

For the [function screen and its single approval](adr/0098-one-approval-to-save-and-run.md), build packages and run `pnpm exec vitest run packages/inspector/src/unit-panel.test.ts packages/inspector/src/test-review.test.ts packages/analyzer/src/vitest-draft.test.ts packages/server/src/test-actions.test.ts packages/server/src/test-runner.test.ts`. Check that one approval saves and runs, that a source or file change between the two stops the run, that a generated expectation is updated in place and that a test written by hand is never changed. `pnpm test:e2e --workers=1 --grep "Unit Test"` covers the same flow in Chromium with a real Vitest run.

For [callback form tests](adr/0094-callback-form-tests.md), build packages and run `pnpm exec vitest run packages/analyzer/src/static-values.test.ts packages/analyzer/src/form-cases.test.ts packages/server/src/test-targets.test.ts packages/server/src/draft-parts.test.ts packages/server/src/test-runner.test.ts tests/active/integration/form-draft`. The integration files start Vitest once per deliberate fault, with up to three processes at a time in each file. Run `pnpm test:e2e --workers=1 --grep "Local form test"` for the complete Chromium flow.

For [rule and branch gaps](adr/0093-rule-and-branch-gaps.md), build packages and run `pnpm exec vitest run packages/inspector/src/requirements.test.ts packages/server/src/branch-coverage.test.ts packages/server/src/test-runner.test.ts packages/server/src/test-actions.test.ts`. Check the exact case partition, duplicate merge handling, rejected ranges, mismatched source and stale dependencies. Run `pnpm test:e2e --workers=1 --grep "specification|injected faults"` for the Chromium journeys. A passing assertion covers two imported examples while one deselected example and one unanswered example remain visible. The uncovered branch links to the original TypeScript file.

For [approved rule comparison](adr/0096-approved-rule-comparison.md), build packages and run `pnpm exec vitest run packages/analyzer/src/case-comparison.test.ts packages/inspector/src/comparison-panel.test.ts packages/inspector/src/component-client.test.ts` and `pnpm exec vitest run tests/active/integration/screen.test.ts -t "binds Tests"`. The analyzer tests also execute each fixture and compare the real result with the inferred one. Run `pnpm test:e2e tests/e2e/frameworks.spec.ts -g "compares approved rules"` for the browser flow with a real Vitest run.

For [request traces](adr/0097-request-trace-evidence.md), run `pnpm exec vitest run packages/analyzer/src/api-trace.test.ts packages/inspector/src/request-trace.test.ts packages/inspector/src/component-client.test.ts packages/server/src/flow-context.test.ts`. The analyzer file presses the same button in every case, sends the request through real Axios with a stubbed transport and compares it with the static result. A case that shows a wrong address as `VERIFIED` fails. After a package build, run `pnpm test:e2e tests/e2e/frameworks.spec.ts -g "one shared button"` for four handlers behind one shared button in Chromium.

The [M0 baseline](p0-baseline.md) documents the opt-in P0 benchmark modes, the approved rule examples and the proposed component interactions.

The merge checks below cover equivalent scalar matchers, typed conflicts, dynamic expectations and input-only matches. Chromium verifies that `toEqual(0)` and `toStrictEqual(0)` each suppress a duplicate, while `toBeFalsy()` keeps the exact zero assertion and displays its case ID for review.

For [Vitest merging](adr/0082-vitest-merge.md), run `pnpm exec vitest run packages/analyzer/src/vitest-draft.test.ts packages/server/src/test-actions.test.ts` after the package build. Check alias reuse, collisions, duplicates, conflicting expectations, opt-in, replay and changes during review. Run `pnpm test:e2e --workers=1 --grep "Unit Test merges"` to verify the original file prefix, skipped R1, an existing failing R3 with a different suite and the separate report for the new assertions.

For [saving and running Vitest drafts](adr/0081-vitest-actions.md), run `pnpm exec vitest run packages/server/src/test-actions.test.ts` after building packages. Check origin, gesture, replay, stale dependencies, path exclusions, existing files and inconsistent reports. Run `pnpm test:e2e --workers=1 --grep "Unit Test writes"` against temporary React playground copies. These scenarios use a fixture AI provider and real Vitest. They verify approval, cancellation, exact file bytes, exclusion of an unrelated failing test, both R3 outcomes and external edits. For [a new analysis during a review](adr/0099-keep-target-during-new-analysis.md), run `pnpm exec vitest run packages/inspector/src/tests-panel.test.ts` and `pnpm test:e2e --workers=1 --grep "keeps the cases"`. A failed browser test in `frameworks.spec.ts` writes `bridge-events.txt` beside its screenshot, with event names, states, error codes and fixture paths only.

Run `pnpm build:packages`, then `pnpm exec vitest run packages/analyzer/src/test-targets.test.ts packages/inspector/src/component-client.test.ts tests/active/integration/screen.test.ts` and `pnpm test:e2e --workers=1 --grep "Unit Test"`. The React playground should distinguish the revenue card from adjacent counts and the approval button from shipping. Check the client approval prop on both Next.js bundlers before and after a parent change. Keep AI off and assert that inspecting a button sends no business POST. Production exclusion checks run in the regular integration suite.

For [case review](adr/0079-unit-test-review.md), also run `pnpm exec vitest run packages/inspector/src/test-review.test.ts`. The Chromium group above covers editing R3 from 250 to 50, retaining source evidence, resolving conflicts, changing targets, copying component checks and dropping edited cases when a helper or caller changes without modifying the selected JSX.

For [Vitest drafts](adr/0080-vitest-draft.md), run `pnpm exec vitest run packages/ai/src/router.test.ts tests/active/integration/screen.test.ts vitest-draft.test.ts -t "test names|binds Tests|Vitest draft"` after the package build. The AI tests use fake CLIs. The isolated Vitest fixture runs the first four reviewed revenue cases against the original function and three deliberately defective copies. It also changes R3 to 50 and checks that only that case fails with 250. An expected failure of the nested process is accepted only after inspecting the individual assertions. The Chromium group checks toolbar availability, keyboard focus, panel scrolling, a narrow viewport, the elapsed timer, explicit dispatch, the exact provider payload, copying and cancellation.

## IDE source reader

After rebuilding the packages, run `pnpm exec vitest run packages/server/src/navigation-sync.test.ts tests/active/integration/mapping.test.ts` and `pnpm test:e2e --workers=1 --grep 'immediate navigation after save|source edits that fail to compile|IDE source history|follows the approval prop'`. The immediate navigation scenario changes the button title, opens a fresh client without a sleep and checks the mounted title, both revisions and displayed JSX. Exercise both Next.js bundlers. Keep tests for a failed compilation and recovery on the same live document.

For [navigation during saves](adr/0075-navigation-after-save.md), record the elapsed time from completing the write to seeing the matching JSX as well as the time from pointer down to the same frame. The latter misses time spent loading the document. Include the initial compilation and record any missing or mismatched revision separately.

CI runs `pnpm check` in two jobs, for pull requests and `master` only. Full verification divides the browser tests among four jobs with `pnpm test:e2e --fully-parallel --shard=1/4`, and the Vite sets with `pnpm test:versions vite-8-latest --shard=1/4`. Each job still uses one worker. A shard starts in the middle of a spec file with a fresh server, so a test must not depend on an edit made by an earlier test. To repeat a failed shard, run the same command locally with the same number.

Run `pnpm check` first, then `pnpm test:e2e`. For a focused repeat after the build, run `pnpm test:e2e --workers=1 --grep 'selected call sites agree|fits each panel width|follows the approval prop|IDE localizes source|IDE full file|IDE source history|approval guards'`. The width test covers 320, 375, 540, 760 and 1100 CSS pixels in light and dark themes across English, Vietnamese and Japanese. Check actual browser zoom at 200% separately. Follow Save to its handler, find `probeOrders`, dismiss search, follow the link and verify the highlighted API statement is visible. Accessible names and keyboard checks do not establish screen reader usability.

For the [stage 5 comparison](source-mini-ide-plan.md#kết-quả-đợt-5), run one server and one benchmark at a time. Use identical playground copies, browser version and viewport. Separate already analyzed JSX from first selection after changing the source revision. Record misses separately and use nearest-rank p50 and p95 on successful trials. Keep the two Next.js bundlers separate.

For observation with users, alternate which build each participant sees first. At a 540 px panel width, select pending order 42 and inspect the bulk approval button. Ask the reader to identify the role condition, locate the function issuing the request and return to the original JSX. Record time per task, outcome, wrong choices, scrolls and points of confusion, including tasks that cannot be completed. Keep human observations separate from automated timings.

Run `pnpm test` for the source model, preview validation, production exclusions and bridge tests. After building, run `pnpm exec playwright test tests/e2e/analysis-ui.spec.ts tests/e2e/frameworks.spec.ts --grep 'IDE|Business tab|selected call sites|approval guards|real mapping|server output stays|Quick edit'` for a focused Chromium check. Include both Next.js bundlers. Verify the selected JSX, guard, handler and API locations, unavailable evidence, keyboard and pointer resizing, rapid selection, expansion and Quick Edit isolation. The [measurement notes](source-mini-ide-plan.md#kết-quả-đợt-02) distinguish cached rendering from explicit preview work.

Run `pnpm exec vitest run packages/inspector/src/source-panel.test.ts` for late answers in the source reader. Each test controls when a preview resolves, so it needs no repeats. It covers an interrupted listing behind a full file, focus on a replaced symbol, and facts that arrive after another position was chosen.

For the [component listing](adr/0076-component-listing.md), run `pnpm exec vitest run tests/active/integration/screen.test.ts -t 'enclosing component'` and `pnpm exec playwright test tests/e2e/frameworks.spec.ts --grep 'whole component|fits each panel'`. They cover a static element, nested components, streamed listings, blocked blocks, foreign clients and routes, an ended selection, movement within one component without another request, and the marked element after resizing.

The [navigation contract](adr/0073-source-navigation.md) is covered by analyzer, event, history and screen service tests. Run `pnpm exec playwright test tests/e2e/frameworks.spec.ts --grep 'IDE source history|approval guards|selected call sites|compact IDE hover'` to exercise the three-file approval path, prop aliases, ambiguous mounts, keyboard navigation, scrolling, local search, history branching, HMR on either tab and both Next.js clients. The HMR fixture mounts the child under a mapped parent element so that the parent file is in the inspected graph.

Run `pnpm exec playwright test tests/e2e/frameworks.spec.ts --grep 'IDE full file|compact IDE hover|approval guards'` to check the [file preview](adr/0074-source-file-view.md) with both Next.js bundlers and Vite. Cover the default-off state, trusted activation, multi-frame Unicode, return to the selected line, local search, tab changes and a private marker after a long public prefix. The last case must deliver zero code frames. Screen integration tests cover expiry, replay, client, route, snapshot, selection, dependency changes and revocation. Client tests reject corrupt, incomplete or reordered transfers.

## Inspector regression coverage

The shared translation test in `analysis-ui.spec.ts` prepares a screen with a controlled CLI and restarts Vite with AI disabled. It compares the compact preview, Overview and Business, toggles the original by keyboard, switches to a target without cached results and back, and checks the active step, zoom, source pane and inference count. Unit tests cover glossary precedence, provider resets, stale frames, source invalidation and language isolation.

The [localized inspector](inspector-ui.md#vị-trí-jsx-và-chẩn-đoán) tests switch display language during an active selection. They verify the JSX file link, translated labels and fixed notes, keyboard disclosure, selection reset, stable filter values, provider call count and narrow viewport layout. Unit tests cover unknown states, unchanged expressions and editor messages.

[Overview](adr/0067-contextual-overview.md) tests cover exact JSX matches, field bindings and exclusions. The browser fixtures exercise redaction, navigation, keyboard disclosures, translation deduplication and mock provider counts. React playground checks cover both directions of the pinned state change, a narrow viewport, row filtering, slicing and option sources. Next.js fixtures check selected API evidence under webpack and Turbopack.

[Task provider tests](adr/0066-task-provider-routing.md) use CLI fixtures. The router suite checks manual overrides, reversed fallback, cooldowns, disabled providers, stale settings revisions and edit pinning. The Chromium analysis suite checks the notification, two-tab settings, chat recipients, project defaults and cached attribution after a server restart.

Provider tests for beta.8 run with `pnpm test`. The router suite covers explicit grants, cooldown and recovery, CLI failures, cancellation and rejected output. macOS and Windows x64 run executable fixtures under the actual OS restrictions. Other platforms verify Codex is unavailable. The bridge and Chromium suites check sanitized status and switching during a React session. Production scans cover routing, Codex and sandbox markers. See [ADR 0043](adr/0043-cli-provider-routing.md).

The independent `examples/react-ja` consumer has its own `pnpm test`, `pnpm test:e2e` and `pnpm test:production` commands. They cover feature stock/role guards, commerce workflows, error/retry, mobile containment, exact nested-component mapping and production asset exclusion against the installed npm plugin. They are outside root aggregate commands; see the [example guide](../examples/react-ja/README.md#kiểm-thử-tự-động) and [ADR 0039](adr/0039-react-ja-feature-architecture.md). AI stays disabled in that fixture.

Active verification covers React/Vite and Next/React (Webpack and Turbopack). Vue/Vite and Nuxt/Vite verification was removed with their support on 2026-12-01 ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)). Nine library packages and two applications participate. Historical phase results below, including [Phase 11 validation](phase-11-validation.md), retain their original scope; the [framework guide](frameworks.md) describes current support.

## Native Windows Codex compatibility

Use a trusted native CLI on Windows x64 with a private NTFS temporary directory. Build packages, then run the [standalone verification script](../scripts/verify-codex-windows.mjs). It uses the CLI from PATH by default. Pass one absolute executable path to test a second installation without changing PATH.

```powershell
pnpm build:packages
node scripts/verify-codex-windows.mjs
```

The script creates a temporary profile, dummy file login and empty project. It redirects the CLI model provider to an ephemeral loopback HTTP fixture inside this test process. It verifies zero inference requests for discovery, one for the explicit probe, one for a synthetic translation, capability reuse and removal of request directories. The ordinary test suite uses controlled executables and requires no Codex account.

For a candidate release, update the platform list locally, review the CLI options and stream events, and run this check and the sandbox regression suite before retaining it. Keep unsupported versions rejected. Record model checks separately since the local fixture cannot establish real account access. See [ADR 0050](adr/0050-codex-diagnostics.md).

## Reviewed source edits

Run `pnpm test:e2e --grep "Quick edit"` for [on-demand translation](adr/0071-quick-edit-translation.md). Count provider calls starting before the compact popup opens. With an uncached source label, coding must be the first inference. Check keyboard activation, translation without Explain, memory reuse and persistent reuse after restart. Verify that prepared screen labels are usable while selected translation is deferred.

For [coding P2](adr/0070-draft-quality.md), run `pnpm test` and `pnpm test:e2e --grep "Draft checks|Structured Edit"`. Cover a new and a resolved error at equal totals, an unchanged error shifted between two edits, unsupported dependencies, stale revisions, overlapping spans and mismatched IDs. Check that approval stays available with new errors. Compare fixture stdin with the single selected numeric hint, restore the earlier draft and verify that selections reset. Check approval and undo of two attributes together.

To reproduce the controlled comparison in PowerShell after `pnpm build:packages`, run the following in a fresh terminal.

```powershell
$env:DEVANALYST_MODE_BENCH = '1'
pnpm exec vitest run tests/active/integration/coding-modes.test.ts --disableConsoleIntercept --silent=false --reporter=verbose
```

Each available provider uses a controlled executable with one warm-up followed by four rotated rounds. Record the median of the four rounded durations for each mode and the expected UTF-8 user JSON size. Codex requires a supported sandbox. The fixed response cannot measure model quality, billed tokens or end-to-end performance. See [workspace results](ai-coding-analysis.md#p2--chất-lượng-bản-sửa).

For [Visual Coding P1](adr/0069-visual-coding.md), run `pnpm test` and `pnpm test:e2e --grep "Quick edit|source edit"`. Cover direct text, escaped attributes, ambiguous callers, looped JSX, private controls, out-of-policy and stale revisions, mismatched structured IDs, extra keys and duplicate changes. Check the exact first prompt against the fixture stdin. With AI disabled, verify no CLI calls, explicit approval, hot reload and guarded undo. Local review must reject a forged refinement. On Windows the Claude fixture checks repeated authentication, changed executable identity and fresh diagnostics. Run `pnpm test:e2e --grep "IDE shares cached screen labels|keeps local values"` for disabled editing and separate local and AI drafts, including a source path excluded from AI.

For [coding P0](adr/0068-coding-priority-and-budget.md), run `pnpm exec vitest run packages/ai/src/claude.test.ts packages/ai/src/router.test.ts packages/server/src/source-edit.test.ts` after building packages. The six target/reference byte pairs from [the analysis](ai-coding-analysis.md#23-chỉnh-tiếp-có-thể-thất-bại-dù-bản-đầu-thành-công) use repeated quoted JSX attributes. Two refinements fit. Four stop before any new CLI process. The threshold depends on JSON escaping. Queue tests cover ordering, aging, cancellation and timeout.

Run `pnpm test:e2e --grep "Quick edit|source edit"` to include direct entry, deferred Explain, isolated review, stage timings, local and provider balances, blocked refinement, approval and undo. For the timing comparison, use a Claude fixture with a 300 ms delay and concurrency one. Submit coding alone, immediately after translation and Explain, then immediately after Explain alone. Rotate the order over three rounds, record the interval between `queued` and `context` and await all tasks before each new case. Report completion order separately from elapsed times.

The edit range tests check cross-file props, aliases, literal values, card-level sibling matching and ambiguous, private, spread or dynamic props. The quick edit browser test uses a controlled provider to switch between the handler, definition, call and prop, check the impact warning, preserve drafts and apply a title edit to one of three cards after approval. It checks syntax colors in light and dark themes, source line numbers and exact fragment text. Browser tests verify per-block clipboard contents, keyboard activation, handling of clipboard rejection and preservation of context choices.

From the repository root, run the following commands with Chromium installed.

```sh
pnpm test
pnpm test:e2e --grep "source edit"
```

For a manual check, follow the [playground walkthrough](playgrounds.md#review-a-source-edit). The provider tests check consent, source hashes, path restrictions, secret screening and bounded structured output. Use the Source controls to preview the component and related files, remove a reference and verify the requested model, effort and exact CLI input. Router fixtures also check pinned requests on quota exhaustion. The writer tests cover stale selections, changed references, later saves, hard links, concurrent approvals, CRLF and syntax. Chromium checks Enter, progress, cancellation of a delayed CLI, retry in the same inspection, the isolated iframe, single-tab review, visibility and click guards, full-screen controls, keyboard rejection, approval, HMR and undo against temporary React files and approval on Next with both bundlers. Diff unit tests cover line numbering, escaping and bounded comparisons. CLI fixtures produce deterministic replacements.

In both IDE and classic layouts, the `source edit closes` browser tests check closing only the edit controls by button, repeated trigger or Escape. They also cover IME composition, return focus, per-range drafts, cancellation while waiting and clearing drafts at the end of the selection.

The version tests compare v1 and v2, restore either draft without a provider call, preserve unsent input, verify the deadline and request count, and reject stale approval after a concurrent save. The compact and Business journeys check readable prerequisites, source expressions and searches using original, translated and component names.

For [versioned review](adr/0051-diff-refinement.md), verify that both layouts reconstruct the same two sources, including uneven runs and blank lines. Check the 375 px fallback, keyboard and IME behavior, preservation of unsent text, cancellation and retry, original-to-v2 comparison, rejection of old keys, quota and sensitive input handling, the shared request limit, source invalidation and undo after HMR. Use controlled CLI responses for repeatability. Record authenticated testing separately. For measurements, time server rendering and browser layout separately for short, long and comparison-limited excerpts, recording browser and hardware conditions.

## Chạy test suite của repository

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:packages
```

Cài Chromium rồi chạy E2E:

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

Các package cần được build trước khi chạy Playwright trực tiếp. Test tạo và dọn owned temporary app fixtures; không cần mở hai playground thủ công cho E2E.

Muốn quan sát cửa sổ browser trong bộ framework:

```sh
pnpm build:packages
pnpm exec playwright test tests/e2e/frameworks.spec.ts --headed
```

Hoặc chỉ kiểm tra native production exclusion:

```sh
pnpm exec vitest run tests/active/integration/production-frameworks.test.ts
```

Root Playwright config dùng Chromium, một worker và không lưu network trace để tránh persist bootstrap credentials. Headed E2E tự đóng browser/fixtures khi test kết thúc; dùng [Playwright MCP](browser-tooling.md) nếu muốn tiếp tục thao tác sau demo.

Khi cần xác minh build từng package từ sạch:

```sh
pnpm test:independent
```

**Dừng dev servers/watchers trước bước này.** Lệnh chủ động xóa generated package outputs và không được chạy đồng thời với build, tests hoặc app đang dùng chúng.

## Commands

| Command                             | Purpose                                                                                                                                       |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`    | Install the twelve active workspace projects, including the root                                                                              |
| `pnpm lint`                         | ESLint on active code, dependency boundaries, and formatting                                                                                  |
| `pnpm typecheck`                    | Build declaration prerequisites and check active libraries, tooling/tests, and both apps                                                      |
| `pnpm test`                         | Build packages and run all active Vitest unit/integration tests                                                                               |
| `pnpm test:unit`                    | Unit tests, excluding active integration files                                                                                                |
| `pnpm test:integration`             | Real Vite/bridge, CLI/consumer startup, and production builds                                                                                 |
| `pnpm build`                        | Build nine libraries and both playgrounds                                                                                                     |
| `pnpm test:independent`             | Build each active library with generated outputs removed first                                                                                |
| `pnpm test:packages`                | Public exports, private path rejection, declarations/maps, local archives, CLI smoke checks                                                   |
| `pnpm test:e2e`                     | Chromium route/inspector/privacy/keyboard, React HMR, lifecycle, retry, restart, and teardown tests                                           |
| `pnpm test:smoke`                   | All unit/integration tests followed by Chromium E2E                                                                                           |
| `pnpm benchmark:beta9`              | [Measure screen analysis, SQLite and the React + Vite inspector](beta9-performance.md) with AI disabled                                       |
| `pnpm benchmark:beta9 --startup`    | Measure six fresh servers, temporary project copies and Chromium sessions with AI disabled                                                    |
| `pnpm benchmark:beta9 --tabs`       | Measure paired and four-tab selections, then alternate between two controls with AI disabled                                                  |
| `pnpm benchmark:beta9 --hmr`        | Measure 20 edits to a temporary demo copy with AI disabled                                                                                    |
| `pnpm benchmark:beta9 --hmr-tabs`   | Measure 20 edits across four tabs, waiting for the matching revision in every tab with AI disabled                                            |
| `pnpm benchmark:beta9 --codex-luna` | Opt in to one real Codex explanation of the demo Save action using gpt-6-luna at low effort. Sends permitted demo evidence and may cost money |

The root `tsconfig.json` extends `tsconfig.tools.json` and references the nine active package projects directly. Editors can therefore discover the same strict tooling/test configuration checked by `pnpm typecheck`, including Node types and browser runtime globals. Files outside each package's production `include` (such as unit tests) join this root project rather than an inferred editor project. The separate `tsconfig.packages.json` still controls library-only builds.

Install Chromium with `pnpm exec playwright install chromium`. Integration/E2E need permission to bind local loopback ports and launch browser/subprocesses. Use the environment's authorized test runner; document unavailable checks rather than substituting mocks or weakening assertions. Do not run the independence checker concurrently with builds/watchers.

Beta release preparation extends `test:packages` to inspect actual archives for the package README, MIT license, all declared export targets, resolved workspace dependency versions and exclusion of local configuration/cache data. CLI unit/package checks compare `--version` with the installed manifest, including prerelease suffixes. Follow [the release procedure](releasing.md) for an isolated consumer installation and registry verification; local packaging alone is not evidence of publication.

## Phase 02 coverage

- Core contracts: loopback-only settings, bounded ports/resources/retries, bootstrap endpoint/credential validation, route metadata, existing finding/error/logger rules.
- Real workspace files: allowlists, mandatory sensitive-file exclusion, traversal/absolute paths, file/directory symlink escape, canonical excluded targets, bounded reads.
- Real Vite/WebSocket integration: runtime injection, credential-free HTML/module/snapshots, authenticated Origin/token checks, unsupported RPC/invalid JSON/version/route rejection, binary/rate/payload/connection limits, connection/disconnection, file changes, observer isolation, base paths, disabled config, port conflicts/fallback, restart/token rotation, and shutdown.
- Actual consumer and CLI subprocesses: `npm run dev` starts the configured bridge, CLI dev lifecycle and port release, doctor without services, missing config, production refusal, and safe errors.
- Production: real React application build and controlled Vite builds, including a custom development build mode, exclude DevAnalyst runtime markers/endpoints/local paths.
- Chromium against real React + Vite: server-acknowledged routes for all navigation APIs without document reload, sanitized metadata and preserved history state, React Fast Refresh preserving counter state, source notices, reconnect/stop, page lifecycle suspension, native navigation errors, bootstrap outage retries, and actual Vite restart.

Network tracing is disabled to avoid persisting bootstrap credentials; failures can retain fixture screenshots. Browser fixtures are owned temporary copies under the React app, allowing dependency resolution without changing user source. Tests remove only those fixtures. The outage test injects bootstrap failures specifically for error recovery; successful integration, routes, HMR, restart, and production tests use the real feature.

## Phase 03 coverage

`tests/active/integration/mapping.test.ts` also captures the Vite logger during real client import warmup at `/` and `/app/`, asserts no pre-transform errors for the mapping runtime, and verifies both warmed module code and guarded HTTP runtime responses. This catches middleware-only runtime serving that can pass browser tests while emitting missing-file errors in the dev terminal.

The inspector also captures frame load in observed parent documents so a newly loaded same-origin document can receive its first inspection before debounced subtree discovery. A deterministic load-handler regression supplements native Playwright frame clicks; see [CI follow-up](ci-watcher-validation.md).

Pinned panel tests exercise dragging after Pin and Alt+Click, arrow keys, host clicks, page scrolling, switching to details, viewport bounds, unpinning and Escape during capture. Chromium also sends touch input with reduced motion enabled to check cancellation and a subsequent drag.

The separate `tests/e2e/inspector.spec.ts` fixture runs with real React + Vite and the injected runtime, alongside the Phase 02 bridge suite. It covers passive/modifier hover, nested selection, disabled controls, SVG, pin/copy/close, keyboard/context menus/focus restoration, normal links/forms/typing/right-click, bounded/private metadata, same-origin nested frames/open shadows, scrolling/resizing/layout changes, host CSS isolation and event boundaries, dynamic React/SPA/HMR, disconnect/reconnect, clipboard/DOM-read failure and recovery, passive-tooltip tab order, focus preservation after returning to host inputs and stop cleanup. Attribute-policy unit tests verify forbidden fields are never requested. Real production-build tests continue to check inspector exclusion.

A controlled 2,000-node DOM checks metadata bounds; a 1,000-event hover burst checks geometry coalescing and records its dispatch duration in `hover-measurement.json` under ignored test results. This is a synthetic local responsiveness observation, not a full application benchmark or the future cached-analysis target. A screenshot is retained for visual inspection of the isolated panel. Tests do not claim full accessible-name calculation, manual assistive-technology validation, arbitrary rotated iframe geometry, cross-origin internals, closed roots or other browser-engine coverage. See [Phase 03 validation](phase-03-validation.md).

## Phase 04 coverage

`packages/analyzer/src/instrumentation.test.ts` checks source ranges, lexical owners, deterministic IDs, fragments/conditionals/lists/memo/class/SVG, source-map positions, identifier/directive preservation, safe skips and limits. `packages/inspector/src/mapping-runtime.test.ts` exercises committed-node registration, identity, ref cleanup/StrictMode cycles, stale/ambiguous/tag/detached outcomes and untrusted manifest validation.

`tests/active/integration/mapping.test.ts` uses actual Vite transforms to verify map composition, namespaced module resolution/protection, disabled/SSR exclusion and real workspace policy/symlink/upstream-rewrite handling. `tests/e2e/mapping.spec.ts` copies the complex React source fixtures from `tests/fixtures/react-mapping/` into an owned temporary workspace. A sibling local package sits outside its Vite app root; aliases and explicit workspace includes make it eligible. Chromium checks exact source evidence, stable keyed rows, nested/memo/class/lazy/portal/render-prop patterns, native refs/unknowns, DOM clones, SPA/HMR, syntax-error invalidation/recovery and equivalence with an uninstrumented Vite baseline. The fixture records transform duration diagnostics as an ignored JSON artifact.

The mapping browser fixture explicitly uses the native fs.watch backend on macOS too. Simulated saves are separated beyond the pinned watcher coalescing window; syntax-error recovery waits for a real failed compilation response and asserts state/no-reload preservation. The bridge source-change test waits for the target watched entry before writing. See [CI watcher follow-up](ci-watcher-validation.md) for hosted failure evidence and the reproduced race.

Production tests check additional mapping markers. TypeScript/MagicString are Node-only production dependencies of analyzer; trace-mapping is a test dependency. No historical framework fixture is touched. See [Phase 04 validation](phase-04-validation.md) for results, timing observations and limits.

## Phase 05 coverage

`packages/analyzer/src/engine.test.ts` uses actual temporary source files to check parsing, declaration/export/prop structure, condition polarity, callback/import/barrel tracing, known API/router/hook/state/effect patterns, shadowing/mutation/dynamic uncertainty, guarded JSONC/config aliases, canonical symlink/import/call cycles, limits and cancellation. No application code is evaluated. Existing workspace-policy tests continue through Vite's public-package compatibility re-export.

`tests/active/integration/analysis.test.ts` imports the real analyzer package and loads mixed TSX/TS/JS/JSX workspace fixtures. It asserts precise API evidence, actual selected-subject → handler → service → API graph reachability, source-only confidence, no execution of source/config payloads and snapshot refresh. Metrics are written to a controlled temporary JSON artifact. The mapping E2E suite additionally passes a browser-selected source reference into the Node engine and verifies React state remains unchanged.

Run lint after transient fixture suites finish; a concurrently removed fixture can race directory walking. No analysis work is added to runtime startup/hover/HMR. See [Phase 05 validation](phase-05-validation.md) for executed results and measured work; [ADR 0007](adr/0007-static-analysis-engine.md) defines limits and unsupported behavior.

## Windows test environment

Git checks out text files with LF on new clones. For existing Windows checkouts, `pnpm lint` accepts either LF or CRLF within each file and still flags mixed endings. `pnpm format` writes LF as specified by `.editorconfig`. No global Git configuration change is required.

The [Windows Codex tests](adr/0048-windows-codex.md) use a compiled fixture and a temporary profile with a fake login. They check that project reads and writes, access to the original login, modifying the snapshot and launching child processes fail. They also cover a public root, a missing or empty login, cancellation with cleanup, provider switching, translation, QA and edit proposals. [Direct launch tests](../packages/ai/src/codex-windows.test.ts) exercise concurrent reuse, executable changes, handle identity mismatches, replaced and linked credentials, independently shared source files, non-ASCII paths and status transitions. The managed test executable needs a read/execute grant to reopen its own assembly. That grant applies only to the temporary fixture. The browser and bridge tests use controlled responses. No real account is needed.

On native Windows, Vitest uses up to three workers to leave capacity for Next builds and subprocess tests. Test fixtures compile a temporary launcher with the system .NET Framework 4 compiler (`Framework64/v4.0.30319/csc.exe`). The launcher passes quoted arguments and standard streams to Node. Directory junctions exercise real link resolution without elevated symlink permissions. Cache tests inspect ACLs with Windows PowerShell. See [ADR 0040](adr/0040-native-windows.md).

The cancellation regression starts 25 fresh workers in one child process. Its Windows test budget is 90 seconds and the child has its own shorter deadline. Only an explicit `CANCELLED` rejection counts. For file locks, run `pnpm exec vitest run packages/server/src/source-edit.test.ts` and `pnpm test:e2e --workers=1 --grep "Quick edit local permission|Draft checks warn|Structured Edit reviews" --repeat-each=2`. The unit tests inject rename failures and verify that concurrent saves, stale references, staging changes and cancellation prevent a retry from overwriting newer data.

## Phase 06 coverage

`packages/ai/src/claude.test.ts` drives owned executable CLI fixtures with real Node subprocesses. It checks disabled/production behavior, version/auth/probe distinctions, no-tools startup arguments and runtime guards, environment isolation, structured Vietnamese output and resolved source citations, UNKNOWN UI-only translations, source/hash/permission/secret limits, token/output budgets, bounded retry/queue behavior, cancellation/deadlines and process tree termination. The fake CLI emits controlled protocol successes/failures; these tests do not claim live model or authentication success.

`tests/active/integration/ai.test.ts` uses the public analyzer and AI packages, actual React source, fresh AST findings/hashes and actual process transport to a mock CLI. It verifies rendering-guard and call-relation context, source-backed citations, confidence downgrading and unchanged source bytes. Production tests check provider markers remain absent from the real React bundle. The native installed CLI and the documented readiness API are checked separately; successful live inference depends on actual CLI authentication/model entitlement. See [Phase 06 validation](phase-06-validation.md) and [ADR 0008](adr/0008-claude-code-provider.md).

## Phase 07 coverage

Queue tests in `packages/analyzer/src/preanalysis.test.ts` check priority ordering, module/cross-page deduplication, last-subscriber and rapid-navigation cancellation, dependency refresh, stale and late-result rejection, AST-before-AI, AI cancellation, capacity admission, memory/deadline limits and retry suppression. Core tests reject private fields, unbounded batches and inconsistent statuses.

`tests/active/integration/preanalysis.test.ts` uses real worker threads and guarded workspace sources to verify component/dependency indexes, source-backed API findings, hash reuse/refresh, worker cancellation and parent event-loop progress. Authenticated bridge integration rejects forged/unregistered sites and obsolete routes, streams progress and cleans disconnected pages. Production checks forbid pre-analysis runtime/worker/queue markers.

`tests/e2e/preanalysis.spec.ts` uses actual React/Vite/Chromium for automatic collection, button/link/form/menu/tab metadata, private exclusions, repeated shared components, lazy components, dynamic/hash routes, cache reuse, selected uncached priority under a full queue, HMR/state preservation and frame observations. Network traces remain disabled; timing attachments contain only numeric frame observations. See [Phase 07 validation](phase-07-validation.md) for executed results and limitations.

## Phase 08 coverage

Cache unit tests use real SQLite files/workers for restart persistence, page/component/element and translation separation, model/schema/route/runtime key isolation, dependency/missing-file/alias invalidation, stale confidence, generation-checked concurrency, populated transactional migration, malformed/future/unsafe databases, secret exclusions, byte/entry/TTL eviction, row corruption, lock waits and request bounds. Queue tests keep stale data out of current results and preserve fresh analysis when cache operations fail.

`tests/active/integration/cache.test.ts` drives the actual guarded analyzer, SQLite workers and a real subprocess using the existing mocked Claude CLI fixture. It proves AST/AI reuse across composition lifetimes, model-specific AI misses, offline resolver changes, parent event-loop progress and local hit timings. This is not live authenticated inference. Bridge integration denies cache HTTP routes and unsafe public cache placement; production output excludes cache markers. The React/Vite Chromium suite verifies persistence after restart/page entry, real watcher invalidation and exclusion of private fixture values from SQLite. See [Phase 08 validation](phase-08-validation.md).

## Phase 09 coverage

The Business tab journey in `analysis-ui.spec.ts` checks container, subtree and single-control scope, private exclusions, branch labels, keyboard evidence, pan, zoom, window controls and mobile layout. The controlled provider returns while the AI disclosure is collapsed. The test checks diagram scroll position, the status label, the saved preference after reload and source lines for grouped steps. The split view checks cover the 819/820 px boundary, long source lines, independent scrolling, pointer and keyboard resizing, remembered proportions for both layouts, focus restoration, Escape and clearing obsolete code when the action or scope changes. `frameworks.spec.ts` exercises the approval flow with four conditions and three preparation steps at 390 px and checks source-linked steps with AI disabled on both Next.js bundlers. The Business context checks cover a 160% zoom, language changes, tab scroll positions, manually scrolled code across window resizing and the selected API at 790 × 460 and 790 × 320. A React HMR fixture keeps the same control pinned across a parent edit, then changes an endpoint and checks that its former preview disappears. The default AI-enabled browser tests use a controlled CLI. The [opt-in Next.js suite](#kiểm-tra-bằng-codex-thật) uses authenticated Codex.

Source-literal and selected-projection tests cover static/entity/nested text, privacy/dynamic/control exclusions, source provenance, handler/import/API reachability, sibling exclusion and unknown scope. Client reducer tests reject malformed confidence, raw private transmission, stale/late messages and check digest-only selection requests and progressive chunks.

The authenticated bridge verifies selected analysis when automatic page pre-analysis is disabled, forged source rejection and closed input schemas. `tests/e2e/analysis-ui.spec.ts` drives real React/Vite/Chromium, AST workers and SQLite with an owned mock Claude subprocess. It verifies no hover inference, independent fast translation, progressive source/AI findings, source links, copies, call search/confidence filtering, themes/locales/mobile/keyboard, private/runtime exclusion, HMR confidence demotion, provider failure, frame observations and no-repeat inference across dev server restart. Existing inspector tests retain host/SVG/frame/shadow/lazy/selection coverage and now assert the AI-disabled state. Production exclusion covers the new UI/transport/glossary markers. See [Phase 09 validation](phase-09-validation.md).

## Phase 10 coverage

Configuration tests exercise actual trusted TypeScript loading, section/array/environment/inline precedence, mandatory exclusions, safe invalid schema/import/syntax errors, shortcuts and unsafe config entries. Editor tests launch owned `code`/`cursor` executables with exact argument arrays and reject excluded/missing/traversing/symlink sources, invalid positions and stale revisions. CLI subprocess tests cover exclusive setup/no overwrite, doctor validation/Claude reporting, live/stopped/unsafe status, explicit deterministic analysis and populated SQLite clearing.

`tests/e2e/developer-experience.spec.ts` uses real React/Vite/Chromium and the authenticated bridge to verify mode-configured keyboard interaction, exact mapped editor coordinates, preserved application URL, route exclusion and credential-free diagnostics. The analysis UI suite also verifies persisted selected AI is invalidated when analysis depth changes. Existing production, mapping, inspector, cache and provider suites remain required. Owned editor subprocesses prove dispatch/arguments, not installed GUI behavior; live authenticated Claude and installed Windows GUIs remain unverified. See [Phase 10 validation](phase-10-validation.md).

## Phase 11 coverage

Next tests preserve ordinary/production config and conflicting user rules. Owner-only compiler IPC tests enforce permissions, request shape, traversal rejection and cleanup; no live model success is claimed.

`tests/e2e/frameworks.spec.ts` uses real Next/Webpack and Next/Turbopack servers, native navigation/HMR and shared workers. It checks exact files/lines, selected analysis and pre-analysis after dynamic navigation, preserved counter state, Next server UNKNOWN, clean teardown and host usability after invalid config. Timing attachments record local selected/navigation work, not an SLA. `production-frameworks.test.ts` builds and serves both Next bundler configurations with native tools, scans application outputs and verifies development endpoint absence. The original React suites remain regression gates.

Next upstream declarations currently require scoped `skipLibCheck` in the Next playground config; project source remains strict, while core/shared packages keep declaration checks. Do not install unsupported framework builders to satisfy optional vendor declarations. Production checks and exact supported configurations remain required independently of typechecking.

## Interactive hover and commerce follow-up

`inspector.spec.ts` verifies slow gap transfer with stable source/runtime identity, internal scrolling, native text selection, pointer/focus hold, pinning and Escape focus recovery. The AI-enabled mock fixture in `analysis-ui.spec.ts` proves panel entry/focus/scroll do not dispatch inference. Existing ordinary host click/unpin/privacy/HMR/teardown gates remain required.

The React + Vite journeys in `frameworks.spec.ts` copy the frozen app in `tests/fixtures/react-orders`, so their line numbers and the benchmark stay comparable. The two `React playground` journeys copy `apps/playground-react`. They cover each route, lazy pages, order and stock commands, permissions, simulated failure and mobile width, then inspect sources through aliases, barrels, hooks and wrapped components.

Three `frameworks.spec.ts` commerce journeys exercise the actual React Vite middleware and Next Webpack/Turbopack route handlers: filter/pagination, role guards, pending-only edits/approval, 400/409/413/503 responses, retry, CSV contents and mobile layout. The production suites copy the new host API files and retain injection/endpoint exclusion checks. See [follow-up validation](hover-playground-validation.md) for final counts, observations and limitations. Do not run the full E2E/native server suites concurrently with unit integration polling or lint fixture walking.

## Element flow follow-up

The owner-requested [element flow follow-up](element-flow-validation.md) adds real JSX display-expression/declaration tests, action-guard versus rendering-guard projection coverage, public-group/browser-decoder compatibility and a Chromium state-provenance journey. Existing analysis UI tests now assert collapsed technical details and primary flow outcomes before exercising full source/filter controls. Full framework, privacy, production, HMR and host-interaction regressions remain required.

## Complete product acceptance

The single floating analysis switch is covered by real bridge E2E checks for keyboard/mouse state, disconnected page cleanup, no new analysis/bootstrap traffic while off, native Alt+Click/HMR/navigation, lifecycle/reconnect suppression, mobile placement and fresh-route resumption. The inspector regression verifies no hover preview/highlight after disabling active selection, unchanged native cursors/clicks/typing, a frame created while off, and passive hover returning immediately on enable. The mock-Claude UI journey verifies cancellation/late-result isolation during an active selection; each framework mapping journey toggles the shared runtime off/on. Production scanners explicitly reject the control's `analysis-toggle` marker. See [ADR 0016](adr/0016-floating-analysis-toggle.md).

Phase 02 infrastructure, Phase 03 local inspection, Phase 04 safe JSX mapping, Phase 05 static analysis and Phase 06 provider APIs are not completion of the entire product. Every [F01–F18 capability and Definition of Done](implementation-plan.md#definition-of-done) remains required. Later tests must extend mapping, analysis, provider and inspector coverage as those features evolve, and cover live authenticated inference, conversational follow-up/editor journeys, wider failure recovery and measured whole-project performance. Phase 07–09 cover scheduling, persistent caches/invalidation and selected translation/analysis UI within their documented limits.

Current local HTTP support does not establish HTTPS/middleware-mode support. Path guards are not an OS sandbox for future AI subprocesses. Runtime source mapping and provider security must be verified in their own phases. Do not infer product readiness from foundation or route-counter tests.

Never delete failing tests to make CI green, weaken assertions, fabricate evidence, mock the feature under test in its primary integration check, or claim unexecuted tests passed. Run appropriate scoped checks before a phase completes and record commands, environment, results, limitations, and remaining work. Documentation-only changes need formatting/link/scope checks rather than launching runtime suites.

## Future Roadmap

Further framework verification requires new owner authorization. Do not advertise an untested runtime or bundler as supported.

## Component flow and screen translation

`packages/analyzer/src/component-flow.test.ts` checks texts, tree, data origin, conditions, actions, undetermined results and the shared contract. `tests/active/integration/screen.test.ts` runs the screen service with real workers, SQLite and an owned mock Claude process: translation before any hover, reuse after restart, changed texts only, AI off, provider failure, cancellation, message size, target languages and cancelling a worker that is still loading. `analysis-ui.spec.ts` and `inspector.spec.ts` check the popup in Chromium, including no inference on hover, private text, section order, height and navigation between components.

The IDE Overview browser checks cover branch expansion, automatic folding of long translation lists, keyboard selection of repeated elements, private and absent targets, scope during inline text selection, tab changes and mobile width. The editor fixture checks the component declaration coordinates. The Next Webpack and Turbopack mapping journeys also check the inspector component at the root of Overview's tree.

### Beta.9 · Example với package local

Sau khi cài dependencies của workspace và của example độc lập, chạy từ thư mục gốc.

```sh
pnpm build:packages
node examples/react-ja/scripts/test-workspace.mjs
```

Script sao chép fixture vào thư mục tạm, liên kết plugin đã build của workspace, chạy Chromium với AI tắt và dọn bản sao khi kết thúc. Cổng 5186 phải trống. Chạy riêng `pnpm --dir examples/react-ja test:e2e` để kiểm tra bản npm. Hai lệnh dùng cùng cổng nên chạy lần lượt.

| Ca beta.9      | Hành trình có thể chạy lại                                                                          | Đối chứng                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Duyệt đơn      | `approval guards` và `commerce filters` trong [frameworks.spec.ts](../tests/e2e/frameworks.spec.ts) | Chọn đơn chờ duyệt, đổi quyền, kiểm tra bốn điều kiện, guard trong execute và POST.                                      |
| Chi tiết       | `approval guards` và `commerce filters`                                                             | Chọn dòng 42, đường tĩnh giữ biến order, thao tác inspect không gửi POST.                                                |
| 保存           | `Inspector Lab` và `approval guards`                                                                | 3 cho bấm, 4 khóa, 5 ẩn. Đổi tên biến vẫn giữ so sánh. Kiểm tra payload refresh.                                         |
| Thêm giỏ       | [workspace evidence](../examples/react-ja/tests/workspace/evidence.spec.ts)                         | Hai bố cục phải dẫn tới cùng case add. Inspect không thêm hàng, không gán nhánh clear hoặc remove.                       |
| Coupon         | `workspace evidence` và [catalog view](../examples/react-ja/tests/e2e/commerce.spec.ts)             | Kiểm tra handler, phép tính phụ thuộc state và lỗi. Phân biệt mã sai với lỗi dịch vụ bằng hành vi app.                   |
| Đặt hàng       | `workspace evidence` và `catalog view`                                                              | Tách mở, hủy và xác nhận. Đếm POST thực sự trong mock API của example.                                                   |
| Quyền frontend | `workspace evidence` và `staff navigation`                                                          | So sánh menu, truy cập trực tiếp và thao tác gửi hàng. Kiểm tra role trong source của nút, không kết luận quyền backend. |
| Card và Table  | `workspace evidence`                                                                                | Đối chiếu Overview, Business và Source trong cả hai bố cục.                                                              |

Kiểm tra bổ sung bằng `selected call sites` cho hai nơi gọi, cập nhật file cha và reload trên server mới. Các test nói chuyện với provider trong [analysis-ui.spec.ts](../tests/e2e/analysis-ui.spec.ts) dùng CLI fixture. Chúng kiểm tra quyền và dữ liệu truyền đi, không đánh giá chất lượng model thật.

### Kiểm tra bằng Codex thật

Chạy thủ công trên máy đã đăng nhập Codex, có Chromium, dependencies của workspace và example. Ba lệnh dùng tài khoản thật, tiêu hao hạn mức và gửi câu hỏi cùng trích đoạn source được phép từ bản sao tạm của ứng dụng demo. Xem danh sách file trong [script E2E](../tests/e2e/codex-actions.live.mjs). Không bật sửa file qua AI, dịch tự động, văn bản runtime, AI nền hoặc provider dự phòng. Mỗi lệnh tạo server riêng rồi dọn bản sao. Chạy tuần tự để dễ đọc kết quả.

```sh
pnpm build:packages
node tests/e2e/codex-actions.live.mjs react
node tests/e2e/codex-actions.live.mjs ja
node tests/e2e/codex-actions.live.mjs placement
```

- `react` chọn nút duyệt, số đơn và 保存, hỏi tiếp từng nút và kiểm tra các điều kiện gửi POST.
- `ja` chọn nút thêm giỏ trong hai bố cục, áp dụng coupon, mở, hủy, xác nhận và kiểm tra quyền giao hàng. Dùng plugin workspace và API demo.
- `placement` chọn hai nút có cùng nhãn và JSX, kiểm tra endpoint riêng, sau đó thay callback trong file cha của bản sao tạm và chọn lại sau HMR.

Mỗi phản hồi giải thích và Chat phải có trạng thái suy luận đã xác minh, cache miss, dẫn chứng và mức tin cậy tối đa INFERRED. Script kiểm tra từ khóa trong các câu trả lời và chặn lẫn endpoint ở ca HMR. Đánh giá đúng nghĩa, phủ định, điều kiện và giới hạn theo [bảng đối chiếu](beta9-codex-validation.md). Kết quả model có thể thay đổi. Các lệnh này độc lập với `pnpm test:e2e`. Để tránh quét nhầm file tạm, chạy `pnpm check` khi các suite trình duyệt đã dừng.

#### Next.js App Router

Chạy từ thư mục gốc trong phiên đã đăng nhập đúng tài khoản Codex. [Bộ test Next.js](../tests/e2e/next-codex.live.ts) dùng model `gpt-6.3-astra`, tiêu hao hạn mức thật và gửi câu hỏi và trích đoạn source được cấp quyền cho Codex. Xem [cách chọn tài khoản](configuration.md#ai-providers). Cờ kích hoạt chỉ áp dụng cho lệnh này.

```sh
pnpm build:packages
DEVANALYST_LIVE_NEXT_CODEX=1 pnpm exec playwright test frameworks.spec.ts --grep 'Next Codex live'
```

Mỗi bundler chạy bốn kịch bản trên bản sao tạm của playground Next.js. Chỉ cho phép trang client, component, dịch vụ demo và `OrderClient.tsx`. Không bật dịch tự động, AI nền, gửi văn bản runtime, sửa source bằng AI hoặc chuyển provider. Bài test HMR tự sửa file cha trong bản sao. Server Component và phần triển khai API nằm ngoài danh sách gửi cho AI.

- Đối chiếu giải thích và Chat với điều kiện duyệt, chi tiết đơn, số lần gọi API và payload thực tế.
- Mở lại nút 保存 khi tắt cache trên đĩa. Kết quả trong bộ nhớ phải là `fresh` và giữ nguyên lời giải thích. Kiểm tra các mốc 3, 4 và 5.
- Tách hai nơi dùng chung JSX và kiểm tra lại endpoint sau HMR, giữ nguyên trang.
- Vào `/orders/42`. Tiêu đề phía server phải trả `UNKNOWN` và không phát yêu cầu inspector. Nút client phải có bằng chứng, tăng bộ đếm và gửi POST refresh.

Các lượt giải thích mới và Chat phải trả `READY` và `miss`, có trạng thái `inference-verified` và ít nhất một nhận định `INFERRED` kèm file và dòng. Bài test dùng từ khóa trong các câu trả lời kết hợp với kiểm tra hành vi bằng Chromium. Cần đọc câu trả lời khi đánh giá đầy đủ ngữ nghĩa và phủ định. Bộ test mặc định không bật các lượt gọi này.

## Inspector client workflows

After building packages, run `pnpm exec playwright test --workers=1 --grep "Structured Edit|Inspector generates and runs|Unit Test"`. These journeys use fixture AI responses, real local runners and disposable app copies. Coverage needs the matching Vitest V8 provider. Runtime checks verify query omission and stopping observation. Paired write failure and stale undo are exercised in `packages/server/src/source-edit.test.ts`.

## Screen regression benchmark

Run `pnpm benchmark:screen` to check 100 synthetic buttons across five React components and 120 barrel exports. Every run checks JSX coordinates, click handlers, disabled expressions, POST paths and the three loaded files. The integration suite runs the same assertions. Five fresh analyses report a nearest-rank p95 (the slowest of five), total process CPU time and process peak RSS in KiB. Process metrics include test tooling and are unsuitable for attributing memory to one button. Use `DEVANALYST_SCREEN_P95_MS` to enforce a calibrated local ceiling. Without a ceiling, correctness and file bounds are enforced. This fixture measures static analysis only.

The browser test **Local component drafts and Playwright steps** exercises local options and two distinct selections. To exercise the generated spec, use a trusted isolated fixture with React DOM, jsdom, Vitest, the selected dependencies and no live backend. Check both disabled and enabled cases. A mock is only effective for its specified transport. The Playwright script requires its own starting state and TEST_URL.

## Business specification import

Run `pnpm exec vitest run packages/inspector/src/requirements.test.ts` to check both formats, missing fields, conflicts and rule links after edits. After a package build, run `pnpm exec playwright test -g 'imports a specification'`. It uses a temporary React playground copy and real Vitest. The test checks that rule text is absent from bridge messages and provider calls. New browser modules must be registered in the server module map and in both production exclusion tests.

## Unit target suitability

Run `pnpm exec vitest run packages/analyzer/src/test-targets.test.ts` to check the module data and calls accepted by [ADR 0090](adr/0090-pure-module-data-and-calls.md) and [ADR 0091](adr/0091-module-load-and-library-selects.md). It also covers the load and time zone notes, and rejected clock reads, randomness, input changes and live module setup. After a package build, run `pnpm exec playwright test -g 'library select'` to open a rule from inside an Ant Design `Select` in a real browser.

## Fault detection checks

Run `pnpm exec vitest run packages/analyzer/src/mutations.test.ts packages/server/src/test-runner.test.ts` to check the planned changes and all five outcomes with real Vitest, including an infinite loop, a module that fails to load and a replacement that is never imported. After a package build, run `pnpm exec playwright test -g 'injected faults'` to check the separate approval, the report and the unchanged source file.

## Responses per endpoint

Run `pnpm exec vitest run packages/inspector/src/api-fixtures.test.ts packages/analyzer/src/vitest-draft.test.ts tests/active/integration/api-fixtures.test.ts` to check the shared validation, the pinned template and generated files with real Axios, React and jsdom. The integration test includes tables that must fail and a strict type check. After a package build, run `pnpm exec playwright test -g 'answers each endpoint'` to fill in the editor, save and run the file, and confirm that a changed payload fails.

## Protected workflows and component fixtures

After a package build, run `pnpm exec playwright test tests/e2e/frameworks.spec.ts -g 'Local component|Playwright handoff'`. The component cases generate, approve, save and run specs for a checkbox, a text field and a submit form. The handoff case checks an unauthenticated 401 and an authenticated 201 against an isolated loopback endpoint. It exports the click, navigates, imports it, then runs the generated spec in a second browser with synthetic Playwright storage state.

Run `pnpm exec vitest run packages/analyzer/src/control-template.test.ts packages/analyzer/src/vitest-draft.test.ts packages/inspector/src/test-workflow.test.ts packages/analyzer/src/project-paths.test.ts` to check eligibility, mock templates, invalid JSON handoffs and resolution precedence. See [ADR 0087](adr/0087-control-tests-and-workflow-handoff.md).
