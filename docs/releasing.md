# DevAnalyst beta releases

## npm scope migration

The workspace uses `@devanalyst/*` from [beta.10](#010-beta10) onward ([ADR 0061](adr/0061-npm-organization-scope.md)). The [beta.9 publication](#010-beta9) covers nine packages under the original `@sonht113/*` scope. Earlier eleven-package reports predate [the removal of Vue and Nuxt](adr/0020-remove-vue-and-nuxt.md).

Treat the new names as separate packages and check trusted publishing for each one. The GitHub owner in the [workflow settings](#automated-publication-trusted-publishing) remains `sonht113`. If initial publication requires manual authentication, use the [manual procedure](#validation-and-publication).

Once the new packages are available, replace the old direct dependencies and all matching imports together, including `devanalyst.config.ts`, Vite or Next configuration, Next's dev server and the `/client` entry. Reinstall to update the lockfile. The CLI remains `devanalyst`. Existing applications can stay on the original packages until they migrate.

## 0.1.0-beta.13

**Published on 2027-01-03 (UTC+7)** from [commit `c23accf`](https://github.com/sonht113/dev-analyst/commit/c23accf8b595992e48793e5e236e8c25989d9640) after all 30 [Full verification jobs](https://github.com/sonht113/dev-analyst/actions/runs/52992630341) passed. All nine `@devanalyst/*` packages are on npm, with both `latest` and `beta` pointing to `0.1.0-beta.13`. See the [GitHub prerelease](https://github.com/sonht113/dev-analyst/releases/tag/v0.1.0-beta.13) and [npm version checks](frameworks.md#phiên-bản-trên-npm).

The [Release workflow](https://github.com/sonht113/dev-analyst/actions/runs/53335885259) published the packages with npm trusted publishing and set `latest`. npm refused the workflow's `beta` tag updates with `E403`. The maintainer authenticated with the npm CLI and moved `beta` for all nine packages. Public registry checks confirmed both tags, all nine archive digests and provenance referencing the release tag and commit.

An isolated copy of [`examples/react-ja`](../examples/react-ja/README.md) installed from npm with strict peer checks on Windows, using Node 24.22.1 and Vite 8.4.6. The CLI printed `0.1.0-beta.13`. Type checking, 20 unit tests, nine Chromium tests and the production exclusion check passed.

The [changelog](../CHANGELOG.md) lists the changes. A function is tested on one screen with one approval ([ADR 0098](adr/0098-one-approval-to-save-and-run.md)), and the open function stays while other files are saved ([ADR 0099](adr/0099-keep-target-during-new-analysis.md)). A trial on an application with 1,067 TSX files found seven faults, all fixed here. At least five of them exist in beta.12: JSX with type arguments that fails to load, elements without a mapping after 512 JSX files, function tests that import through a tsconfig alias, missing callers of shared buttons in AI answers, and searchable Ant Design selects that do not lead to their source.

Package names, peer dependency ranges and permission names stay the same, so upgrading from beta.12 needs no configuration change. Three differences are visible after an upgrade:

- With `source.runTests` on, one approval saves the test file and runs it. Earlier versions asked for each step. Turn `source.runTests` off to save only.
- With `source.mergeTests` on, changing an expected result updates the test that DevAnalyst generated for that case. Tests written by hand are never edited.
- **Ask AI why it fails** also sends the source of the tested function and the helpers and constants it uses, within `ai.permittedPaths`. Nothing is sent before the user sends the question, and the results, errors and logs of the run stay on the machine ([ADR 0022](adr/0022-conversational-follow-ups.md)).

Known issue, also in beta.12: with Next.js on webpack, analysis fails with `SOURCE_MAPPING_UNAVAILABLE` after the development server restarts. Webpack takes unchanged modules from its cache, so the new server never receives their mapping. Source locations still open. Delete the `.next` folder before starting, or use Turbopack, which the setup guide selects and which is not affected.

Other limits are in [remaining limitations](remaining-limitations.md).

## 0.1.0-beta.12

**Published on 2026-12-29** from [commit 69e6f4d](https://github.com/sonht113/dev-analyst/commit/69e6f4d) (tag `v0.1.0-beta.12`), after all 30 Full verification jobs passed on that commit. All nine active packages move from `0.1.0-beta.11` to `0.1.0-beta.12`, and both `latest` and `beta` point to it.

The Release workflow uploaded all nine packages through [trusted publishing](#automated-publication-trusted-publishing) and created the [GitHub Release](https://github.com/sonht113/dev-analyst/releases/tag/v0.1.0-beta.12). These are the first `@devanalyst/*` versions with npm provenance, and each attestation names the tagged commit. The packages took up to about six minutes to appear on the registry after the upload. The workflow moved `latest` only, so the owner moved `beta` with `npm dist-tag add` afterwards.

Checked against the public registry on macOS with Node 26.13.1: the React example passed type checking, 20 unit tests, nine Chromium tests and the production exclusion check on Vite 8.4.6. A new Next.js 16.5.1 application opened the clicked button and showed its inferred request under Turbopack and webpack, and its production build contained no inspector code or local paths. No live AI request was made.

The [changelog](../CHANGELOG.md) lists the changes. Requests in the Business tab state how certain their address is ([ADR 0097](adr/0097-request-trace-evidence.md)), approved answers can be compared with source ([ADR 0096](adr/0096-approved-rule-comparison.md)), and a slow or failed analysis recovers without another selection ([ADR 0095](adr/0095-slow-analysis-recovery.md)). Package names, peer dependency ranges and permissions stay the same, so upgrading from beta.11 needs no configuration change. Two differences are visible after an upgrade:

- Requests whose base address comes from an environment variable are now inferred and show the variable name. Earlier versions showed the path alone. Static results in the persistent cache are computed again.
- Next.js applications now follow the `bridge` section of `devanalyst.config.ts`, which was ignored before. Check its port and retry settings if the file has one.

Known limits are in [remaining limitations](remaining-limitations.md).

## 0.1.0-beta.11

**Published on 2026-12-28** from [commit 11de5fd](https://github.com/sonht113/dev-analyst/commit/11de5fd) (tag `v0.1.0-beta.11`), after all 30 Full verification jobs passed on that commit. All nine active packages move from `0.1.0-beta.10` to `0.1.0-beta.11`, and both `latest` and `beta` point to it.

The Release workflow did not upload the packages. Its first attempt stopped at `@devanalyst/core` with `E404` on `npm publish`, which npm also returns when the publisher lacks permission. The packages were then published outside the workflow. The second attempt found all nine versions, skipped them and created the [GitHub Release](https://github.com/sonht113/dev-analyst/releases/tag/v0.1.0-beta.11). These versions therefore have no npm provenance attestation. Check the [trusted publisher settings](#automated-publication-trusted-publishing) of each `@devanalyst/*` package before the next release.

Checked against the public registry on macOS with Node 26.13.1: every published `dist` file and README matches the tagged source or a local build of it. The React example passed type checking, 20 unit tests, nine Chromium tests and the production exclusion check on Vite 8.4.6. A new Next.js 16.4.6 application mapped a client button to its source line under Turbopack and webpack, and its production build contained no bridge code or local paths. No live AI request was made.

The [changelog](../CHANGELOG.md) lists the changes. The main addition is the [Tests tab](adr/0086-local-tests-and-screen-limits.md), which drafts tests from source without AI. Writing, merging and running tests each need their own permission, off by default ([configuration](configuration.md)). Peer dependency ranges and package names stay the same, and every new permission defaults to off, so upgrading from beta.10 needs no configuration change. Projects that enable AI without choosing a model get different defaults. Claude edits use `opus` instead of `sonnet`. Codex uses `gpt-6-luna` for translation and background work and `gpt-6.2-sol` for explanations and chat, instead of `gpt-6.3-astra`. Set the [models by task](configuration.md#models-by-task) to keep the previous choice. The [Tester mode](adr/0065-developer-inspector.md) is gone from the inspector.

Known limits are in [remaining limitations](remaining-limitations.md). An element selected during a slow analysis can leave the Source tab empty until it is selected again.

## 0.1.0-beta.10

The owner authorized publication of the nine active packages under `@devanalyst/*` on 2026-12-20. The npm registry confirmed that `sonht113` owns the organization. The release uses the [existing beta tag policy](adr/0034-beta-as-latest.md) and retains the MIT license. Check [npm tags](frameworks.md#phiên-bản-trên-npm) before installing. The original packages remain available under their existing names.

## 0.1.0-beta.1

The owner authorized a first public beta under the MIT license. Version **`0.1.0-beta.1` is published and verified on npm** for all eleven active packages under `@sonht113/*`, with public access and the `beta` tag. The release source is [commit 94bc580](https://github.com/sonht113/dev-analyst/commit/94bc580). Root and playground manifests stay private. Preparation and successful archive checks alone are not proof of publication.

The owner selected the personal npm scope `@sonht113/*` after the `devanalyst` organization check returned `Scope not found`. The authenticated npm account was `sonht113`. See [ADR 0017](adr/0017-mit-beta-publication.md) for this historical choice.

Pre-publication validation on Node 22.23.2 / pnpm 10.33.0 passed: eleven independent builds, `pnpm check` (361 unit/integration tests, lint/typecheck, four app builds and archive/CLI checks), and 60 Chromium E2E tests. An isolated consumer installed all eleven candidate archives with strict peers, imported their public entries, rejected a private subpath, served instrumented React and browser runtimes without Vite errors, and built production without inspector markers. Its installed CLI printed `0.1.0-beta.1`. Local archive overrides were used only in that temporary consumer, not published manifests. Registry publication/installation remain separate checks below.

## Verified registry outcome

All eleven package/version records returned HTTP 200 with `beta: 0.1.0-beta.1`, MIT licensing and resolved internal dependency versions. A fresh consumer installed the four integrations and CLI directly from public npm with no local tarballs or overrides; all eleven package imports resolved, private subpaths were blocked, the installed CLI printed the beta version, real React/Vite runtime serving produced zero errors, and its production build excluded inspector markers.

Eight registry archive checksums exactly matched local candidates. For `server`, `vite-plugin` and `next-plugin`, every file matched except byte ordering in `package.json`; parsed metadata was identical. Initial cached 404/`0.0.0-stage` responses cleared as npm processed the new packages; the staged-package queue was empty when checked.

npm's first-publication processing also assigned `latest` to this same prerelease despite publication with `--tag beta`. A cleanup attempt using the authenticated dist-tag command returned HTTP 400 without removing it. The final verified state is **both `beta` and `latest` point to `0.1.0-beta.1`** for all eleven packages. No stable version was published. Use an explicit `@beta` or `@0.1.0-beta.1` in installation instructions; a future stable/latest release remains a separate owner decision.

## 0.1.0-beta.2 (published and verified)

The eight React + Vite path packages (`core`, `inspector`, `analyzer`, `ai`, `cache`, `server`, `vite-plugin`, `cli`) are **published as `0.1.0-beta.2`** with the `beta` tag. The release source is [commit 6aa5b9e](https://github.com/sonht113/dev-analyst/commit/6aa5b9e). The CLI now uses the consumer's Vite through a peer dependency. Runtime Vite and shared libraries use ranges instead of exact pins, and the analyzer recognizes Axios clients imported from another module. See [ADR 0018](adr/0018-host-vite-deduplication.md). `next-plugin`, `vue-plugin` and `nuxt-module` remain at `0.1.0-beta.1` and are not part of this release.

Before publication: a consumer with Vite 8.4.0 that installed the local beta.2 archives had a single Vite, and `devanalyst doctor` reported 8.4.0. With the published beta.1, the same consumer had two Vites (8.3.5 and 8.4.0), and doctor reported 8.3.5.

Publication: an agent-run publish stopped at npm's 2FA (`EOTP`), with nothing uploaded. The account uses browser-based 2FA, which npm shows only in an interactive terminal. The owner then ran `node scripts/publish-packages.mjs --release-tag v0.1.0-beta.2` from their own terminal and approved 2FA in the browser. The registry recorded analyzer, ai, cache and server at 04:40 UTC on 2026-12-01. `vite-plugin`/`cli`, then `inspector` and `core`, became visible about 1–4 minutes later as npm finished processing.

Verified registry outcome (2026-12-01):

- All eight `0.1.0-beta.2` records exist with MIT licensing. `beta` points to `0.1.0-beta.2`. `latest` still points to `0.1.0-beta.1` and was not moved. Internal dependencies resolve to `0.1.0-beta.2`. `cli` and `vite-plugin` declare `vite: ^8.3.5` as a peer. `server` uses `vite: ^8.3.5`, and shared libraries use ranges.
- A fresh copy of [`examples/react-ja`](../examples/react-ja/README.md) installed from the public registry (lockfile with registry integrity hashes, no archives or overrides). It resolved `@sonht113/vite-plugin` and `@sonht113/cli` `0.1.0-beta.2` with **a single Vite 8.4.0**. The CLI printed `0.1.0-beta.2`, and `devanalyst doctor` reported `viteVersion: 8.4.0`. The app typechecked.
- `devanalyst analyze` reported Axios calls through the shared `axios.create` client, e.g. `VERIFIED POST /api/orders` with baseURL `/api`, and `INFERRED` for template-literal endpoints. The Vite 8.4.0 dev server served the inspector runtime and instrumented JSX, and bridge status was `ready`. The production build contained no `__devanalyst` markers.
- Not run for this release: browser E2E and a manual Alt+Click session.

## 0.1.0-beta.9

All nine active packages were [published to npm](https://github.com/sonht113/dev-analyst/actions/runs/50484686043) on 2026-12-19 from [`v0.1.0-beta.9`](https://github.com/sonht113/dev-analyst/tree/v0.1.0-beta.9) at [`381099b`](https://github.com/sonht113/dev-analyst/commit/381099b8c901b3a3d0034f346a8abffd83415b56).

**Both `latest` and `beta` were verified at `0.1.0-beta.9` for all nine packages on 2026-12-19.** The workflow published with `latest`. A maintainer then moved `beta` from `0.1.0-beta.8` because the trusted publisher lacked permission to change dist-tags. The npm dist-tag endpoint and public package metadata agreed for every package. Use `@0.1.0-beta.9` on both the CLI and the framework plugin to pin this release.

[CI](https://github.com/sonht113/dev-analyst/actions/runs/50482888741), [Full verification](https://github.com/sonht113/dev-analyst/actions/runs/50482888769) and the [dry run](https://github.com/sonht113/dev-analyst/actions/runs/50482903124) passed. Full verification covered Node.js 22.13.0, 24 and 26 and six framework configurations. The Vite 7.3.8 job passed on rerun after a browser navigation was aborted during a server restart. The separate [tag CI](https://github.com/sonht113/dev-analyst/actions/runs/50484686019) passed on rerun after a temporary directory cleanup failed.

A fresh npm consumer installed all nine packages with strict peer checks. Archive hashes matched registry metadata, the consumer lockfile and the provenance subjects. Provenance referenced the release tag and commit. Public imports, private subpath rejection, internal versions, CLI version, Vite development instrumentation and production exclusion passed. The independent React example passed type checking, 11 unit tests, five Chromium tests and production exclusion checks across 16 assets.

- [First inspection](adr/0058-first-inspection.md) warms shared analysis workers and avoids duplicate validation across tabs. After a save, [indexing](adr/0059-hmr-index.md) prioritizes changed JSX sites. The [React + Vite measurements](beta9-performance.md) cover one and four tabs on Windows with AI disabled.
- [Reviewed edits](adr/0060-edit-filter-jsx.md) support eligible form containers and component definitions. Password fields and direct control targets stay blocked. When a valid target has no usable references, the inspector switches to Selection.
- The [React playground](playgrounds.md#save-local-codex-settings) can load local Codex preferences from an ignored environment file. AI and source editing remain opt-in.

## 0.1.0-beta.8

All nine active `@sonht113/*` packages were [published on npm](https://github.com/sonht113/dev-analyst/actions/runs/50243354518) on 2026-12-18. At publication, both `beta` and `latest` pointed to `0.1.0-beta.8` for every package. The [release tag](https://github.com/sonht113/dev-analyst/tree/v0.1.0-beta.8) points to [`8fed415`](https://github.com/sonht113/dev-analyst/commit/8fed41591d358487b98b3f051c917decd0175f4c).

[CI](https://github.com/sonht113/dev-analyst/actions/runs/50241797213) and [Full verification](https://github.com/sonht113/dev-analyst/actions/runs/50241797214) passed on that commit. The matrix covered Node.js 22.13.0, 24 and 26 and all six Vite and Next.js configurations. The [documentation deployment](https://github.com/sonht113/dev-analyst/actions/runs/50241797247) also passed.

A clean consumer installed all nine packages from npm with strict peer checks. Archive hashes matched the public registry, the consumer lockfile and the provenance subjects. Each provenance record referenced the tagged commit. Public imports, blocked private source paths and internal versions passed. A separate install of the React example passed type checking, 11 unit tests, five Chromium tests and production exclusion checks on 16 assets.

Install matching versions of the CLI and your framework integration. Use `@0.1.0-beta.8` to pin this version or `@beta` to follow the beta channel. The [workspace playgrounds](playgrounds.md#review-a-source-edit) include a walkthrough.

- The [IDE preview](inspector-ui.md#ide-preview) separates Developer and Tester tools. The overview includes an interactive component tree. The [Business tab](adr/0052-business-flow.md) links each action to source evidence. The minimized popup can be moved, and source blocks provide syntax highlighting and a copy button.
- [CLI routing](adr/0043-cli-provider-routing.md) adds opt-in Codex support on macOS and [Windows x64](adr/0048-windows-codex.md), manual selection and automatic fallback.
- [Reviewed source edits](inspector-ui.md#sửa-với-ai) add per-request model, effort and context choices, cancellation, inline and side-by-side comparisons, draft refinement, explicit approval and guarded undo. Choose a [specific edit target](adr/0053-edit-targets.md), such as the title prop of a single card, then [compare or restore drafts](adr/0051-diff-refinement.md) locally. Editing defaults to off. Each proposal stays with the chosen provider.

See [verification results](progress.md#beta8-release-checks--2026-12-18) and [review limits](diff-review-plan.md).

## 0.1.0-beta.7

All nine active `@sonht113/*` packages were published as `0.1.0-beta.7` on 2026-12-16. The public npm registry confirmed provenance and both `beta` and `latest` at this version for all nine packages. The root and both playgrounds remain private.

[Full verification](https://github.com/sonht113/dev-analyst/actions/runs/49844439886) passed on commit [`f9f11c5`](https://github.com/sonht113/dev-analyst/commit/f9f11c5) for Node.js 22.13.0, 24 and 26 and all six Vite and Next.js configurations. On Windows, 517 unit and integration tests passed on Node.js 22.13.0 and 72 Chromium E2E tests passed on Node.js 24.22.1.

After the [npm release](https://github.com/sonht113/dev-analyst/actions/runs/49847044571), a clean consumer installed the nine packages from npm with strict peers. The lockfile integrity hashes matched the registry for all nine packages. Checks covered public imports, internal versions, blocked private imports, the CLI version, offline glossary, manual QA, flow and API impact in Chromium, and inspector exclusion from the Vite production build.

- Inspect hidden or disabled controls, trace callbacks through custom hooks and distinguish a separate confirmation from a request in the [component popup](inspector-ui.md#công-cụ-phân-tích-mã-nguồn).
- Generate manual QA cases, record results locally and export to Markdown or TSV. [Optional Claude rewrites](claude-code.md#viết-lại-ca-kiểm-thử) use only one selected case's source facts. Claude checks use a simulated CLI.
- Search for API references across recent analyses in the current tab. Results separate actions that may send requests from components that may consume the data.
- Use [project terminology](configuration.md#project-glossary) for offline Vietnamese and English translations of Japanese source labels.

## 0.1.0-beta.6 (published)

All nine active `@sonht113/*` packages were published as `0.1.0-beta.6` on 2026-12-16. The public registry confirmed provenance and both `beta` and `latest` at `0.1.0-beta.6` for every package. Use `@beta` to follow the beta channel or `@0.1.0-beta.6` to pin this release.

The release tag points to `5eec8f5`. Full verification passed on Node.js 22.13.0, 24 and 26 and covered all six Vite and Next framework configurations. See [Full verification](https://github.com/sonht113/dev-analyst/actions/runs/49753895285) and the [npm publication workflow](https://github.com/sonht113/dev-analyst/actions/runs/49755401411).

- A pinned popup can be moved with its six-dot handle or arrow keys. It stays in place during page scrolling and fits within the viewport when resized. See the [inspector guide](inspector-ui.md#di-chuyển-popup-đã-ghim).
- The popup uses local fonts, smoother size changes and fades, and follows the system reduced-motion setting.
- Native Windows changes cover Next compiler IPC, SQLite cache permissions, editor paths and Claude subprocess handling. The tested framework versions on Windows are Vite 8.3.5 and Next 16.4.6 with both bundlers. Editor and Claude tests use owned executables. See [ADR 0040](adr/0040-native-windows.md).
- Windows checkouts can run `pnpm lint` with either LF or CRLF within each file. Git uses LF for new checkouts.

## 0.1.0-beta.5 (published)

The npm registry check on 2026-12-16 confirmed that all nine active packages have `latest` at `0.1.0-beta.5` and `beta` at `0.1.0-beta.3`. The [Git release tag](https://github.com/sonht113/dev-analyst/tree/v0.1.0-beta.5) points to `7768008`. Vite and CLI peer metadata allows `^7.1.0 || ^8.3.5` ([ADR 0037](adr/0037-vite-7-support.md)); Next declares `^15.5.0 || ^16.4.6` with React `^19.0.0`. This release improves React element mapping, action summaries and translation ([ADR 0038](adr/0038-hover-coverage-api-first-actions-and-layout-translation.md)). The registry check covered versions, dist-tags and peer metadata.

## 0.1.0-beta.4 (published and verified)

All nine packages were **published as `0.1.0-beta.4`** with the `latest` tag. For this historical release, install by exact version. It adds an AI status line in the terminal and popup ([ADR 0036](adr/0036-ai-status-line.md)), sends same-file declarations with explanations and translates texts chosen by a literal condition ([ADR 0035](adr/0035-declarations-and-conditional-texts.md)). A new file that is written again within the same notification batch is now reported as added, not changed. The Git tag `v0.1.0-beta.4` marks the released `master` commit.

Publication: the first release published by the trusted-publishing workflow. CI and Full verification had passed on the tagged commit. The first attempt failed with `E404` on `PUT` for `core`, which is how npm reports a publisher it does not accept; nothing was uploaded. After the owner corrected the npm settings, **Re-run failed jobs** published all nine with provenance.

Verification after publication (macOS, Node 24.15.0, pnpm 12.23.0):

- Registry: all nine packages have `latest` at `0.1.0-beta.4`, carry provenance, and depend on each other at `0.1.0-beta.4`.
- A fresh copy of `examples/react-ja`, pinned to `0.1.0-beta.4` with `@sonht113/*` exempt from pnpm's minimum release age, installed from the public registry, typechecked and built with no DevAnalyst markers in `dist`. With AI enabled, bridge status was `ready` and the terminal reported that AI was ready.
- `examples/react-ja` installed with `0.1.0-beta.4` and driven in Chromium with Claude enabled: the status line, the per-element translation of the conditional button text and the declarations in the evidence appeared. The follow-up "when is this button disabled" cited the declarations in 4 of 5 attempts. The first attempt reported `AI_INVALID_OUTPUT`; it did not reproduce in four later attempts or in four direct provider calls, and its cause is unknown.
- Not run for this release: a manual Alt+Click session by a person.

## 0.1.0-beta.3 (published and verified)

All nine packages are **published as `0.1.0-beta.3`**, and both `latest` and `beta` point to it ([ADR 0034](adr/0034-beta-as-latest.md)), so installation needs no tag. It contains the component popup, screen translation, follow-up questions, a model per AI task, Zed support, Node.js `^22.13.0 || >=24.0.0`, any compatible Claude Code version and the wider Next range ([ADR 0033](adr/0033-framework-version-ranges.md)). The Git tag `v0.1.0-beta.3` marks the released `master` commit.

Publication: the owner ran `node scripts/publish-packages.mjs --release-tag v0.1.0-beta.3` on 2026-12-15 in an interactive terminal, with one browser 2FA confirmation per package. One run stopped with `E403` ("cannot publish over the previously published versions") on `core`, which an earlier run had already published: the registry lookup that decides what to skip can return stale data shortly after a publish. Nothing was overwritten, and a later run published the rest. Prefer the trusted-publishing workflow below for future releases; it needs no 2FA per package.

Verification after publication, in fresh applications installed from the public registry (macOS arm64, Node 26.13.1):

- Registry: all nine packages have `latest` and `beta` at `0.1.0-beta.3`.
- React + Vite (`create-vite` React TypeScript template, Vite 8.4.3): no `ERESOLVE`, `npm audit` found 0 vulnerabilities, `devanalyst doctor` reported a valid configuration and compatible Claude Code 2.1.347, the bridge connected, Alt+Click showed `src/App.tsx:19:11`, and the production build contains no DevAnalyst code.
- Next.js (`create-next-app@latest`, Next 16.5.1, React 19.3.1): no `ERESOLVE`, `npm audit` found 0 vulnerabilities, the bridge connected and Alt+Click showed `page.tsx` with Turbopack and with Webpack, and the production build contains no DevAnalyst code.

The repeated browser and framework-version runs before release were incomplete; see [ADR 0033](adr/0033-framework-version-ranges.md). Whether the Full verification workflow ran on `master` is not recorded here.

## Automated publication (trusted publishing)

Releases are published by [`.github/workflows/release.yml`](../.github/workflows/release.yml) through npm trusted publishing (GitHub Actions OIDC). No npm token or one-time password is used. See [ADR 0019](adr/0019-trusted-publishing.md).

**One-time setup per package** on npmjs.com (Package → Settings → Trusted publishing → GitHub Actions):

| Field                | Value         |
| -------------------- | ------------- |
| Organization or user | `sonht113`    |
| Repository           | `dev-analyst` |
| Workflow filename    | `release.yml` |
| Environment name     | `npm`         |
| Allowed actions      | `npm publish` |

Configure all nine packages listed under [Release contents](#release-contents). Values are case-sensitive and are not validated on save. A new configuration expires if no publish succeeds within 2 days. After a verified publish, set Publishing access to "Require two-factor authentication and disallow tokens".

**Releasing:**

1. Bump the versions of the packages to release and add a dated entry to [CHANGELOG.md](../CHANGELOG.md). Use `## [version] - YYYY-MM-DD`, the existing category headings and one line per list item. Commit the changes and get them onto `master` with passing CI.
2. Wait for **Full verification** to pass on the commit to be tagged. GitHub Actions starts it when package manifests or the workflow change on `master`. You can also start it manually in Actions. This workflow covers browser E2E and independent builds across the Node.js test matrix. Browser tests run in four parts per configuration. **Re-run failed jobs** repeats only the failed part. Pushing the tag does not start CI; the Release workflow runs those checks itself.
3. Optional rehearsal: Actions → Release → Run workflow with the tag (always a dry run).
4. Set `RELEASE_TAG` to the new approved Git tag, including its `v` prefix. Tag that `master` commit and push the tag.

   ```sh
   git tag "$RELEASE_TAG"
   git push origin "$RELEASE_TAG"
   ```

The workflow refuses tags whose commit is not in `master`. It runs lint, typecheck, unit/integration tests and package verification, then publishes in dependency order the packages whose version equals the tag. Already published versions are skipped, so a failed run can be re-run. Any other unpublished version fails the run. Afterwards, verify both `latest` and `beta` and install from the public registry in a separate consumer. If npm denies dist-tag access, a signed-in package maintainer can run the `npm dist-tag add` commands printed by the workflow.

To rehearse locally, run `node scripts/publish-packages.mjs --release-tag "$RELEASE_TAG" --dry-run`.

After a successful tag publication, the Release workflow creates a [GitHub Release](https://github.com/sonht113/dev-analyst/releases) with the notes from the tagged commit. Versions with a prerelease suffix are marked as pre-releases. Re-running the workflow keeps an existing GitHub Release. The manual rehearsal validates the changelog entry and previews npm publication. If the announcement job fails after npm succeeds, re-run the failed job.

Preview the exact release notes locally with `node scripts/release-notes.mjs "$RELEASE_TAG"`. The same changelog also powers the [website history](https://sonht113.github.io/dev-analyst/changelog/).

After publication, install the integration you need.

```sh
pnpm add -D @devanalyst/vite-plugin
# Or: @devanalyst/next-plugin. CLI is optional: @devanalyst/cli.
```

## Release contents

Publish the nine active packages `core`, `inspector`, `analyzer`, `ai`, `cache`, `server`, `vite-plugin`, `next-plugin` and `cli` together. Internal dependencies remain `workspace:*` in source; pnpm converts them to exact release versions in archives. Each package includes its README, MIT license, public JavaScript/declarations/maps and the source files needed by those maps. Package metadata links to the repository, package directory and issue tracker.

The published `@sonht113/vue-plugin` and `@sonht113/nuxt-module` `0.1.0-beta.1` remain on npm but are discontinued: Vue and Nuxt support was removed on 2026-12-01 ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)), and they receive no further development or releases.

This is a compatibility-limited beta. Versions before `0.1.0-beta.3` do not include conversational follow-ups ([ADR 0022](adr/0022-conversational-follow-ups.md)). Live authenticated Claude quality, wider performance/accessibility validation and full product/release acceptance remain pending. Do not advertise general framework/OS support beyond [the tested framework guide](frameworks.md). Claude remains opt-in and requires the documented compatible native CLI. Existing privacy controls and development-only production exclusion remain required.

## Validation and publication

Use Node.js `^22.13.0 || >=24.0.0` and pnpm `10.33.0`. Run these checks sequentially; the independence checker deletes generated package outputs:

```sh
pnpm install --frozen-lockfile
pnpm test:independent
pnpm check
pnpm test:e2e
```

`test:packages` packs every package, verifies README/license/export targets, rejects test/build-state/local configuration/cache artifacts and checks that workspace dependencies were rewritten. Verify installation from the candidate archives in a separate consumer outside this workspace before publication. CLI `--version` reads installed package metadata, including prerelease suffixes.

Only the nine approved package manifests are publishable (`private: false`). Root and playground manifests remain private. Commit the reviewed release source and metadata. Use the [automated workflow](#automated-publication-trusted-publishing) by default. Manual fallback, from a clean `master` branch: first inspect the dry run, then publish:

```sh
node scripts/publish-packages.mjs --release-tag "$RELEASE_TAG" --dry-run
node scripts/publish-packages.mjs --release-tag "$RELEASE_TAG"
```

Follow npm's interactive authentication/2FA flow when required; never store tokens or one-time codes in source or release logs. If a publication partially succeeds, inspect registry versions and retry only missing package versions. Do not overwrite published versions. Verify every `latest` and `beta` tag and install an integration from the public registry in a separate consumer before reporting success.

Future releases increment the version. A stable release needs a separate decision and must replace the package `publishConfig.tag` deliberately. This manual beta release does not authorize automated publication from arbitrary branches or changes to unrelated product features.
