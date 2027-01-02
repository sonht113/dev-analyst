# DevAnalyst progress

## Beta.13 published · 2027-01-03 (UTC+7)

All nine `@devanalyst/*` packages are on npm at `0.1.0-beta.13`, with both `latest` and `beta` verified on the public registry. All 30 Full verification jobs passed on `c23accf`. The Release workflow published the packages with provenance and created the GitHub prerelease. The maintainer updated `beta` through the npm CLI. On Windows, the React example installed from npm and passed type checking, 20 unit tests, nine Chromium tests and the production exclusion check. See the [publication record](releasing.md#010-beta13) and the [remaining work before v0.1.0](p0-release-plan.md).

## Beta.13 preparation · 2026-12-31

The preparation commit set all nine packages to `0.1.0-beta.13` and updated the changelog, README, website, package documentation and React example. The [release notes](releasing.md#010-beta13) list what changes on upgrade. The website and Claude guide explain which source **Ask AI why it fails** sends after the trial fixes.

The owner agreed to stop adding features until v0.1.0 and to move the rest of group B to v0.2. The [release plan](p0-release-plan.md) lists the remaining steps.

A clean Next.js application built from the packed archives showed a fault that beta.12 has too. After the development server restarts, webpack serves unchanged modules from its cache, and their analysis fails with `SOURCE_MAPPING_UNAVAILABLE`. A clean start works, removing the webpack cache brings the analysis back, and Turbopack is not affected in three starts in a row. The browser tests always start from an empty folder, so they did not see it. It is not fixed in this release.

On macOS with Node 26.13.1, 1,118 unit and integration tests passed with 17 skips. Three earlier runs had 41, one and three failures while another project used up to four of the eight cores for its own browser tests. No runtime source changed between the runs, most failures were timeouts, and the complete run with two workers, as in Full verification, had none. Lint, type checks, both playground builds, package checks, independent builds, the website build and a publication dry run passed. The React example passed type checking, 20 unit tests, nine Chromium tests and the production exclusion check on Vite 8.4.6 with the packed archives. The Next.js 16.5.3 application opened the clicked buttons, one of them in a component with type arguments, and showed its inferred request under Turbopack and, after a clean start, webpack. Its production JavaScript contained no inspector code or local paths. The browser suite was not rerun, because no runtime source changed after `c41e537`, where all 164 tests passed.

## Trial on a real application · 2026-12-31

DevAnalyst ran on a copy of an administration application with 1,067 TSX files, on Vite 7.3.1 and Ant Design. Three faults appeared and are fixed with regression tests:

- A component with type arguments, such as `<Select<string> />`, produced invalid code. Six files failed to load, and one page could not open.
- A unit test of a function failed when the function imported through a tsconfig alias. Only component tests received the aliases ([ADR 0081](adr/0081-vitest-actions.md)).
- Elements had no mapping after 512 JSX files. The limits on the server and in the browser are higher ([ADR 0006](adr/0006-react-source-mapping.md)).

With AI enabled and the installed Claude Code, translation, test names, a source edit, a local text edit and Undo worked in that copy. So did generating and running tests for a function and a form. Two AI answers were of no use, and both are fixed at the owner's request ([ADR 0022](adr/0022-conversational-follow-ups.md)):

- The explanation and the chat did not receive the caller of a shared button that passes its handler through `{...props}`. They called the action unknown while the panel showed it.
- **Ask AI why it fails** did not send the source of the tested function. It now sends that function and the code it uses. The result of the run stays on the machine.

Asked again in the same copy, Claude described the postal code search with its warnings and results. It also traced the failed case to the value the source returns, and noticed that the expectation contradicts the label.

Two smaller findings from the same trial are also fixed, and both were checked again in that copy with Ant Design 6.2.2:

- **Alt + Click** on a searchable select stopped at its search box, which has no mapping. **Inspect select** is now offered there too ([ADR 0091](adr/0091-module-load-and-library-selects.md)).
- Saving any file just before approving a test still cancels the approval, as decided, but the tab now says why and keeps the reason on screen ([ADR 0099](adr/0099-keep-target-during-new-analysis.md)).

On macOS with Node 26.13.1, 1,118 unit and integration tests passed with 17 skips, and all 164 browser tests passed. Lint, type checks, both playground builds and the package checks passed. An earlier unit run on a heavily loaded machine had two timeouts that did not return in the two later complete runs. The Vite 7 version check, the independent builds and Windows were not run.

## Unit Test keeps its screen · 2026-12-29

Full verification on `6ffaa40` passed all 30 jobs, but two of them only after a rerun. In one, the function screen disappeared while an approved test was being saved and run. The cause was reproduced locally: any new analysis of the selected element, for example after saving an unrelated file, dropped the open function, its cases and the run. They now stay while the source of the function is unchanged, and an approved action finishes ([ADR 0099](adr/0099-keep-target-during-new-analysis.md)). Which event started the new analysis on the runner is still unknown. Failed browser tests now record bridge event names, so the next occurrence should show it.

That record already helped once. The first complete browser run of this fix had one failure: outdated cases stayed on screen after their source had changed. The bridge had refused the new target list as busy because of a request that was already cancelled, and nothing asked again. Both sides are fixed. A second complete run showed that a function could be typed into while its reopened tab was still loading, and the text was lost. It now stays hidden until it is ready. The same refusal could leave the function list empty before this work, which may explain the list that once did not appear within 20 seconds. That is not confirmed, so C2 still watches for it.

The other failed job edited a file with hot reload, and the page kept the old content. It is not related to this change, passed on the rerun and has not been diagnosed.

On macOS with Node 26.13.1, 1,095 unit and integration tests passed with 17 skips. Lint, type checks, both playground builds, the package checks and the website build passed. The last complete browser run passed 163 of 164 tests. The other one opens a Next.js route for the first time and allowed five seconds, but webpack needed about that long to compile it. It does not use the Unit Test tab, and it passed five of five repeats alone. It now waits up to 20 seconds, as for the first page.

Two earlier unit runs shared the machine with other suites and failed. One had two timeouts at a load of about 50 on eight cores. In the other, two processes migrated the same old cache at once, and one fell back to memory. SQLite waits at most 500 ms for a lock, so a loaded machine can cause this, and [ADR 0010](adr/0010-persistent-analysis-cache.md) allows the fallback. That test passed alone six times and in the three later complete runs. Windows, Vite 7 and the independent builds were not run locally.

## Simpler Unit Test tab · 2026-12-29

The owner found the tab too complicated after trying it, and approved a mockup. Testing a function now takes one screen and one approval, which saves and runs the file. Changing an expected result updates the generated test in place, and tests written by hand are never edited. See [ADR 0098](adr/0098-one-approval-to-save-and-run.md) and [the guide](inspector-ui.md#test-một-hàm).

Components and forms already use the single approval button but keep the earlier case screen. Moving them to the new screen is a separate step.

A browser test failed once because the development server did not stop within eight seconds. The same failure had appeared twice before this work. On shutdown the server wrote the whole page index to the cache, one record at a time, which took up to 4.7 seconds in nine traced runs. It now gets at most one second, and nine more runs stopped within 1.6 seconds ([ADR 0010](adr/0010-persistent-analysis-cache.md)).

On macOS with Node 26.13.1, 1,081 unit and integration tests passed with 17 skips, and all 163 browser tests passed. Lint, type checks, both playground builds, package checks and the website build passed.

## Unit Test tab · 2026-12-29

The Tests tab is now named **Unit Test** in all three languages. Trying it by hand in the React playground found two dead ends, now fixed. A disabled **Confirm cases** button gave no reason, and a test file that already had every approved case could not be run ([ADR 0082](adr/0082-vitest-merge.md)). In the same session the function list once did not appear within 20 seconds in two pages opened together. It appeared in 22 later attempts, so the cause is unknown. Watch for it in C2 of the [release plan](p0-release-plan.md).

## Beta.12 published · 2026-12-29

All nine packages are on npm at `0.1.0-beta.12`, and clean React and Next.js applications install and run from the registry. The Release workflow published them with provenance, and both `latest` and `beta` point to this version. See [the publication record](releasing.md#010-beta12). C2, C3 and round D of the [release plan](p0-release-plan.md) remain before v0.1.0.

## Beta.12 preparation · 2026-12-29

The nine packages are at `0.1.0-beta.12` with a dated changelog entry. At the time of writing nothing is tagged or published. The README, website, package documentation and React example already name beta.12. See [the release notes](releasing.md#010-beta12) for the trusted publishing step before the tag and for what changes on upgrade.

Full verification passed all 30 jobs on `76d34d6`, which contains every runtime change of this release. The two scenarios that had failed on `da82600` passed there. The release commit needs its own passing run before the tag.

On macOS with Node 26.13.1, 1,061 unit and integration tests passed with 17 skips. Lint, type checks, both playground builds, package checks, independent builds, the website build and a publication dry run passed. Two clean applications were installed from the packed archives. The React example passed type checking, 20 unit tests, nine Chromium tests and the production exclusion check on Vite 8.4.6. A new Next.js 16.5.1 application showed an inferred request with its environment variable under Turbopack and webpack. Its production build contained no inspector code or local paths. The repository's browser suite was not rerun, because no runtime source changed after `76d34d6`.

## P0 · A2.3, request evidence · 2026-12-29

Each request in a traced action now states how far source supports its method and address, with the call path and the position behind every assumption ([ADR 0097](adr/0097-request-trace-evidence.md)). This completes A2 of the [release plan](p0-release-plan.md).

The new analyzer cases press one real button through different handlers, send the request with real Axios and compare it with the static result. Before the change, ten of 53 cases showed a wrong address as certain, four lacked the base address, two missed a request and two merged concurrent requests. None of the 81 current tests shows a wrong address as certain. In Chromium, four handlers share one button. The three verified addresses matched what the page sent, an environment base appeared by name as inferred, and a request changed by an interceptor was unknown with a link to that interceptor.

In a local copy of the admin application, read with AI off, the 70 screens now list 26 requests instead of 20. All 26 are inferred, because their base address comes from an environment variable that earlier versions left out. Total analysis time rose by about 3%.

On macOS with Node 26.13.1, 1,061 unit and integration tests passed with 17 skips. Lint, type checks, both playground builds, the package checks and all 162 Chromium scenarios passed. A first browser run had one failure: the new status line hid half of the selected code in a 320 px high window. The status now shares the line of the file name. The browser parts that had failed on Vite 7.3.8 and Vite 8.4.2 also passed, with 42 and 46 scenarios. The other version parts, Windows and the independent builds were not run locally.

Full verification on `da82600` passed 29 of 31 jobs. Two browser scenarios failed. In one, a translation group closed itself when the panel updated right after it was opened. That was a product fault and is fixed. In the other, the approved rule comparison read a page that was still reloading after its source file changed, so the test now waits for the reload. Both were reproduced locally, but the cause was not observed on the runner. `master` needs a passing run before beta.12.

## P0 · A2, approved rules against source · 2026-12-29

The Tests review can compare approved answers with the source of a standalone function ([ADR 0096](adr/0096-approved-rule-comparison.md)). A difference names the example, the condition and its position, such as `>` where the rule needs `>=`. Numeric limits without an example are listed. No project code runs and AI is not used. This covers A2.1 and A2.2 of the [release plan](p0-release-plan.md). Tracing a button to its API followed in [A2.3](#p0--a23-request-evidence--2026-12-29).

The owner approved the twelve M0 rules. For REV-OPEN the current code was right and the proposed answer was wrong, so the rule moved to version 2. Direct calls now match 23 of 23 examples. The source comparison matches 16 of them, leaves seven that format percentages or dates as unknown, and reports no difference. The four rules reserved for D have not been run.

In a local copy of the admin application, read with AI off, the comparison could evaluate every suggested case for 52 of 441 eligible functions and some cases for 93.

On macOS with Node 26.13.1, 971 unit and integration tests passed with 17 skips, as did lint, type checks, both playground builds and the package checks. Chromium passed 160 of 161 scenarios. The failing one opened the full file while the component listing was still loading. The listing then replaced the reason for the refusal. No private source was sent. It failed once more in 24 repeats under load and comes from code that this work had not changed. After the fix, 75 repeats under load, a new unit test and 17 related browser scenarios passed. The complete browser suite was not repeated after that fix. Windows, Vite 7 and the independent builds were not run locally.

## C1 recovery and unstable checks · 2026-12-29

A slow or failed analysis no longer leaves the Source tab empty ([ADR 0095](adr/0095-slow-analysis-recovery.md)). The server waits while the worker is still busy, and the panel offers a retry after a failure or a lost connection. With an artificial nine-second delay in the server, the code appeared 9.3 seconds after selection without another click. The work also showed that the Next.js integration ignored the `bridge` section of the configuration file, which is fixed.

Two checks that had failed once on `a3e5981` were traced. Both failures match a stalled disk, which was reproduced locally but not observed on the runner. In the merge scenario, a six-second stall made the server treat its own saved test file as an outside change and discard the review. That was a product fault and is fixed. The cache test expected concurrent writers never to report `CACHE_BUSY`, which [ADR 0010](adr/0010-persistent-analysis-cache.md) allows. It now retries that code only.

On macOS with Node 26.13.1, 955 unit and integration tests passed with 17 skips, and all 160 Chromium scenarios passed. Lint, type checks, both playground builds and the package checks passed. The recovery scenario passed 30 further repeats each on Vite, Next.js webpack and Turbopack. Windows, Vite 7 and the independent builds were not run locally. The three-worker load test in the plan is still open.

## Beta.11 published · 2026-12-28

All nine packages are on npm at `0.1.0-beta.11`, and clean React and Next.js applications install and run from the registry. The Release workflow could not upload them, so they were published outside it. See [the publication record](releasing.md#010-beta11) for the checks and the trusted publishing follow-up.

## Beta.11 preparation · 2026-12-28

The nine packages are at `0.1.0-beta.11` with a dated changelog entry. At the time of writing nothing is tagged or published. The README, website and package documentation introduce the Tests tab, and the install pins name beta.11 ahead of publication. See [the release notes](releasing.md#010-beta11) for what remains before publication and what changes on upgrade.

On macOS with Node 26.13.1, 950 unit and integration tests passed with 17 skips. Lint, type checks, both playground builds, package checks, independent builds, the website build and a publication dry run passed. A clean copy of the React example with the packed CLI and Vite plugin passed type checking, 20 unit tests, nine Chromium tests and the production exclusion check on Vite 8.4.6. The Next plugin archive was not installed in a separate application. The repository's browser suite was not rerun, because no runtime source changed after the [Source tab fix](#source-tab-position--2026-12-28). Full verification covers it on `master`.

## Source tab position · 2026-12-28

The first Full verification after the form work failed in the Source tab under Next.js webpack. The reader lost its place in three ways. A component listing that was interrupted by the full file loaded later and replaced it. A new listing removed the focused symbol, so the next key press did nothing. Facts that arrived after the user had opened another position returned the reader to the element. All three are fixed ([ADR 0076](adr/0076-component-listing.md)), with six tests that control the order of the answers.

The scenario "selected call sites agree" lost key presses in the same way. It failed in 9 of 40 repeats before the fix and passed 40 of 40 after it. The empty Source tab after a slow analysis is a separate problem and remains part of C1.

## P0 · B, callback forms · 2026-12-28

[ADR 0094](adr/0094-callback-form-tests.md) adds component tests for React Hook Form components that pass their values to a callback, including Ant Design dialogs. Source supplies the suggested cases, and the reviewer compares them with the requirement. In a local copy of the admin application, 13 of 14 such dialogs received a passing test without edits, and the tests detected 39 of 39 deliberate faults. From 78 shared elements inside those dialogs, discovery listed the right form every time. It marked 18 results as uncertain because the component is also used elsewhere. These runs called the packages directly. The application was not opened behind its login, and the target of 9 of 12 interactions across two applications has not been measured.

The Chromium scenario exposed three gaps that direct package runs had hidden. A dialog without an element of its own was not found, a draft above the message limit was rejected, and an element selected right after the page opened was matched before the server knew the rest of the page. All three are fixed.

On macOS with Vite 8.3.5, 944 unit and integration tests passed with 17 skips, as did lint, type checks, both playground builds and the package checks. Chromium passed 156 of 157 scenarios, and the form scenario passed six further repeats. The failing scenario reads the page analysis before `App` is ready. An earlier full run failed a different one, which lost a key press in the Source tab after a parent update. Both also fail on unchanged `164ff99`, in 14 of 60 and 9 of 40 repeats, so they predate this work and remain open for part C.

Forms that call an API themselves, search forms and tables are not covered. Vite 7, Windows and Next.js were not rerun.

## P0 · M0 and A1 · 2026-12-27

The [M0 baseline](p0-baseline.md) uses the React playground and react-orders fixture at `6f0ba3b` with AI disabled. The proposed answers awaited QA review at the time. The owner [approved them on 2026-12-29](#p0--a2-approved-rules-against-source--2026-12-29) with one correction. Direct calls matched 20 of 23 examples across eight rules. The three REV-OPEN differences concern when to recognize revenue. Four rules are reserved for D. None of the twelve selected parent interactions matched a component test template. On react-orders the first selection reached the panel in 1,262.5 ms at p95, above the proposed one-second target. Cached p95 stayed below 100 ms across one, two and four tabs. The 60-minute run completed all cycles.

[A1](adr/0093-rule-and-branch-gaps.md) shows which imported examples lack a reviewed result and which V8 branches had zero hits in the selected file. The green Chromium fixture passed one assertion linked to two examples and retained two gaps, one deselected and one unanswered. Chromium verified the uncovered branch link displayed `src/fee.ts:2:3`. The runner tests checked original TypeScript coordinates under both Vitest and Jest and discarded results when the dependency check changed.

On Windows x64 with Node 24.22.1 and pnpm 10.33.0, `pnpm check` passed with 918 tests across 84 files and two skips, both playground builds, checks for all nine packages and CLI smoke tests. The full Chromium suite passed 156 of 156 scenarios with one worker in 14.9 minutes. The later benchmark revision checks also passed lint and TypeScript validation. Real project validation and A2 remain separate.

## Component tests on Vite 7 · 2026-12-25

The Full verification workflow failed on both Vite 7 sets because generated component tests stopped with `React is not defined`. The runner set the JSX transform and tsconfig aliases with options that only Vite 8 has. It now follows the Vite that the project's Vitest loads ([ADR 0037](adr/0037-vite-7-support.md#consequences)). No published version contains the defect. `pnpm test:versions` now includes the runner tests.

Four browser tests also assumed Vite 8 or a page that does not reload, and were corrected. On macOS the runner and integration tests passed with Vite 7.1.0 and 7.3.8. The complete `pnpm test:versions` set passed on 7.3.8 with 149 of 149 browser scenarios. On 7.1.0 it passed 147. Two navigations were aborted because a restarted test server reused port 5173 and the previous page reloaded itself. Each test server in that file now takes its own port, and all 42 of its scenarios passed on 7.1.0 and 8.3.5. The hosted workflow then ran on `d46fbfe`, before the port change. Seven of nine jobs passed, including 7.1.0. The 7.3.8 job had one more aborted navigation of this kind. On Node 26, one Next.js webpack page opened right after a save showed the previous revision.

A second hosted run on `edc9525` confirmed the port change on all three Vite sets and again passed seven of nine jobs. The webpack test failed once more, and a control without DevAnalyst showed that Next.js itself can serve an old or partly written chunk during a rebuild ([ADR 0075](adr/0075-navigation-after-save.md#webpack-in-nextjs)). The other failure was a key press lost while the source reader repainted, because the test did not wait for the previous step. Both tests were corrected without product changes. With one worker, as in the hosted jobs, the webpack test then passed 30 of 30 local repeats. The complete `vite-8-latest` and `vite-7-latest` sets passed on macOS with 149 of 149 browser scenarios each. The hosted workflow has not run on these corrections yet.

With three workers on an overloaded machine, 4 of 60 repeats still ended with an empty source reader. The one traced repeat reported `ANALYSIS_UNAVAILABLE`: a selected element waits about six seconds for its analysis, and the inspector does not fill the reader if the analysis finishes later. The element must be selected again. This limit already existed and was not changed.

## Responses per endpoint · 2026-12-25

[ADR 0092](adr/0092-endpoint-response-tables.md) lets a component draft answer each endpoint separately, in order, and check bodies and call counts. This is the fourth item in the [remaining limitations](remaining-limitations.md) plan. It works with the trial application's own Axios client, but no component in that application matches the current component templates.

## Admin application trial · 2026-12-24

A local copy of a React + Vite admin application ran the new test flow with AI off and no application POST. The original classifier accepted 2 of 677 exported helpers as unit targets. [ADR 0090](adr/0090-pure-module-data-and-calls.md) raised this to 22 and [ADR 0091](adr/0091-module-load-and-library-selects.md) to 446. An earlier entry reported 0 and 8 because its scan omitted the `@/` alias. A postal code formatter completed the Inspector flow from specification to 4 passing cases and 2 of 2 detected faults. That flow used a temporary page with the real modal and sample rows, not an authenticated application route.

The Inspector can now open the due date rule from its Ant Design `Select`. The complete flow passed 10 of 10 cases on a temporary page with the real component.

For a payment due date rule, two typical cases covered 96% of lines and detected 4 of 12 faults. Ten cases detected 10 of 12. An exhaustive comparison over the supported codes found the other two changes equivalent. The limit of 12 left out four more changes. The expectations were provisional and not approved by a product owner.

## Fault detection checks · 2026-12-24

[ADR 0089](adr/0089-fault-detection-checks.md) adds a separately approved check that reruns a passing Vitest file against up to 12 injected faults in one standalone function. In the React playground, a single empty-list case for `activeRevenue` passes and misses all four faults. This is the third item in the [remaining limitations](remaining-limitations.md) plan.

## Business specification import · 2026-12-24

[ADR 0088](adr/0088-business-specification-import.md) adds versioned rules from Markdown or JSON to the Tests review. Generated test titles carry the rule IDs. Incomplete or contradictory specifications are rejected as a whole. In the React playground, a rule that counts only shipped orders exposes that `activeRevenue` also counts pending orders. This is the first item in the [remaining limitations](remaining-limitations.md) plan. Excel import is deferred.

## Control templates and Playwright handoff · 2026-12-24

[ADR 0087](adr/0087-control-tests-and-workflow-handoff.md) extends local component drafts to labelled fields and submit forms, introduces HTTP and network error fixtures, and adds explicit JSON handoff and optional response assertions. A local fixture tests a protected POST across a page load. Screen and test discovery skip lower-priority files after confirming a single-base extensionless TypeScript import.

## Local drafts and screen regression coverage · 2026-12-24

[ADR 0086](adr/0086-local-tests-and-screen-limits.md) covers shared conditional controls, custom mutation hooks, partial-result diagnostics, bounded caches, floating IDE placement, independent expectations, local generation and optional component fixtures. The Tests tab can compose Playwright steps across selections in one document. The [screen benchmark](testing.md#screen-regression-benchmark) uses synthetic cases. User trials, broader project validation and publication remain separate.

## Large React screens · 2026-12-24

[ADR 0085](adr/0085-screen-dependencies-and-library-controls.md) describes bounded named imports, direct Ant Design button mappings, saved submit handlers, guarded service calls and parameterized paths. Coverage includes grouped aliases, late requests for additional exports, forwarded refs and unsupported dynamic expressions.

## Form inspection and service tracing · 2026-12-24

[Form navigation](adr/0084-submit-controls-and-request-forwarding.md) preserves the original selection until the user switches to a mapped button or submit form. Added regression coverage for nested and private content, inferred Axios forwarding, mutation options and Axios error helpers.

## Client testing and controlled edits · 2026-12-24

[ADR 0083](adr/0083-inspector-testing.md) records bounded callback tracing, structured and async results, button component tests, local resource and UI state observation, Playwright generation, V8 summaries, failed-case follow-ups, paired JSX edits and Jest unit runs. The scope is client-side. Live AI authentication and backend analysis are outside these checks.

## Vitest matcher comparison · 2026-12-23

[Merge review](adr/0082-vitest-merge.md) now compares exact scalar results across matchers. Matching inputs with weaker assertions keep their new tests and appear in the preview. On Windows, 29 focused tests and three Chromium merge journeys passed with real Vitest and a fixture provider.

## Inspector Vitest merge · 2026-12-23

[Reviewed additions](adr/0082-vitest-merge.md) use separate permission, an append-only preview and a checked file replacement. The React + Vite Chromium scenario verified a preserved original, one duplicate skipped, seven new passing cases and a separate existing failure with real Vitest and a fixture provider.

On Windows, `pnpm check` passed with 789 tests and two skips. In a temporary React + Vite copy, the Vietnamese Inspector sent the approved synthetic cases for `activeRevenue` to Codex `gpt-6-luna`. The merge preserved the original CRLF test, skipped R1, and appended the other seven cases. Vitest reported seven new passes and one existing pass. The separate fixture journeys covered both `.test.ts` and `.spec.ts`.

## Inspector Vitest actions · 2026-12-23

[Local approval](adr/0081-vitest-actions.md) introduced create-only saves and targeted runs of reviewed drafts. Two Chromium journeys on Windows used temporary React + Vite playground copies, a simulated provider and real Vitest. R3 failed alone with the deliberately conflicting expectation of 50. All eight cases passed with 250. The later merge feature above has a separate permission.

## Unit Test draft workflow · 2026-12-23

The IDE puts the draft action beside case confirmation. It opens a local preview, and the final send action explicitly chooses Vitest. The inspector scrolls within its own panel, shows the current step and elapsed wait, and provides cancellation and copy controls. The source details section remains optional.

On Windows, `pnpm check` passed with 784 Vitest passes and two platform-specific skips. The six focused Chromium journeys passed across React + Vite and both Next.js bundlers. A live React playground check using Codex with `gpt-6-luna` returned a draft for all eight approved `activeRevenue` cases in 11.3 seconds from dispatch. The assertions retained the reviewed values including 50 for R3, and clipboard text matched after line ending normalization. This was one interactive sample. The Inspector did not execute the draft.

## Windows verification · 2026-12-23

The Vite workspace alias test now exercises a real directory junction on Windows. The cancellation test keeps its 25 cold worker starts, checks the cancellation error and bounds the child process separately. Apply and Undo revalidate the source and staged file before retrying a transient Windows rename failure. The verification scripts use the pnpm executable or its Node entry point directly.

On Windows with Node 24.22.1 and pnpm 10.33.0, all nine independent builds passed. `pnpm check` passed with 784 Vitest passes across 74 files, two platform-specific Codex skips and zero failures. Lint, type checking, both production builds, package validation and CLI smoke checks passed. All 131 Chromium tests passed in 12.2 minutes with one worker. The three previously failing Undo journeys also passed twice each in a separate run. These results cover the pinned workspace versions.

## Unit Test Phase 3 · Vitest drafts · 2026-12-23

The IDE [Tests tab](inspector-ui.md#tạo-bản-nháp-vitest) supports opt-in Vitest drafts from confirmed cases. The local preview shows the JSON payload and destination. The configured QA provider names the cases. DevAnalyst constructs each assertion with its approved arguments and expectation, checks the syntax and target import and shows a read-only draft with copy controls. See [ADR 0080](adr/0080-vitest-draft.md).

The controlled fixture passed all four original cases, detected all three deliberate errors and isolated the R3 mismatch when the expected result changed to 50. Automated checks use simulated CLIs. Live provider quality, Linux and application-level type compatibility remain unverified.

On Windows, 13 focused Vitest checks passed with simulated Claude Code and Codex. The six focused Chromium scenarios passed in 1.9 minutes. React + Vite covered the complete draft journey including clipboard fallback and HMR during generation. Next.js webpack and Turbopack covered client target selection and parent invalidation. These timings include fixture startup and test actions.

The aggregate Vitest run recorded 772 passes, two skips, a Windows symlink permission failure and a worker cancellation timeout. The worker test passed separately. Both playground builds, all nine package checks and CLI smoke checks passed.

The full Chromium run recorded 127 passes and four failures. One failure was cleanup of a still-running fake CLI after cancellation. Closing the fixture server before cleanup and bounding file removal retries resolved it in two repeat runs and in the focused group. Three Quick Edit scenarios failed on Undo. Each passed at least once on rerun, with one intermittent failure in three repeats of the diagnostics scenario. Using the same workspace fixture location, the unmodified baseline at `17cfcd5` also reproduced a Windows EPERM on file replacement during Undo.

## Unit Test Phase 2 · Review test cases · 2026-12-23

The IDE [Tests tab](inspector-ui.md#test-một-hàm) now proposes up to 12 cases for a selected target with AI off. The worker uses synthetic fixtures and bounded AST analysis. The inspector keeps inferred expectations visible when the developer supplies different requirements, merges equivalent selected cases, blocks conflicts and invalidates confirmation after changes. Component conditions have a separate table with a copy action. [ADR 0079](adr/0079-unit-test-review.md) describes the worker and browser boundaries. Draft generation remains in Phase 3.

Windows verification included lint, type checking, both playground builds, the nine package checks and CLI smoke checks. The aggregate Vitest run recorded 763 passes and two skips. The existing Vite symbolic link test failed with EPERM on Windows. The final focused analyzer and review run passed 12 tests, and the live selection integration test passed. After narrowing the revision fingerprint to the selected paths and worker dependencies, two repeated React review journeys passed followed by five selected Chromium scenarios across React + Vite and both Next.js bundlers. Linux and the complete browser suite were not run.

A local worker sample for `activeRevenue` returned eight cases each time. The first request took 582 ms and the next three took 19, 16 and 16 ms. These timings exclude screen preparation, server validation and rendering.

## Unit Test Phase 1 · IDE test targets · 2026-12-23

The IDE [Tests tab](inspector-ui.md#kiểm-thử) follows a live JSX selection through mapped call sites, handlers and helpers. The analyzer classifies supported synchronous exports, component logic, hooks and dependencies, and checks adjacent test files and allowed manifests for Vitest or Jest. The server binds requests to the active controls and inspection IDs, rechecks source evidence and bounds the response. [ADR 0078](adr/0078-unit-test-targets.md) records the limits. [Phases 2 and 3](unit-test-plan.md) remain proposals. The tab does not write or run tests or request AI inference.

Windows checks passed for lint, boundaries, type checking, builds of both playgrounds, packaging of nine packages, the CLI smoke check and five selected Chromium scenarios across React + Vite and Next.js with both bundlers. The aggregate Vitest run recorded 755 passes, two skips and the existing Windows symlink permission failure in `packages/vite-plugin/src/aliases.test.ts` (EPERM). After adding a further classifier regression case, all 47 tests across the three affected test files passed in a focused run. Linux and the full browser suite were not run.

A local timing sample for eight React playground declarations took 900 ms on the first worker request and 274, 269 and 261 ms on the next three requests. This measured only `worker.testTargets`, excluding screen preparation, server validation and rendering.

## Tidier Source tab — 2026-12-22

The owner found the technical sections of the IDE Source tab confusing. The tab now has the code reader, **Related locations** and one closed **Diagnostics** section at the end. The AST cards are gone from the IDE. The content source and the points that static analysis could not resolve became rows in Related locations, without repeating conditions that the component analysis already follows to their caller. Diagnostics holds the analysis and cache state, DOM metadata and a raw list with one line per finding. The tab has one editor button and one edit button. Both follow the selected position. The classic layout, the analyzer and the data sent to AI did not change. The [inspector guide](inspector-ui.md#mã-nguồn) describes the tab.

ESLint, formatting, package boundaries, type checking, 740 Vitest tests across 70 files (12 skipped), both application builds, nine package checks and CLI smoke checks passed. The complete Chromium suite passed all 127 scenarios with three workers. AI was disabled for the playground checks, and the edit journeys used a local CLI fixture. No release was made.

## Project aliases and shared components — 2026-12-22

The owner asked DevAnalyst to pick up `@/` aliases by itself and to follow a shared `Button` to its caller. The integrations now read aliases from Vite or tsconfig, and the React playground no longer repeats its alias. For a shared component the inspector shows the caller's handler, label, disabled reasons and submitted form. It also identifies a button handed to another component as children. [ADR 0077](adr/0077-project-aliases-and-shared-components.md) records the rules and limits.

Following aliases exposed a defect: element analysis returned nothing for a project above 64 files. It now keeps the nearest sources and reports a partial result. In a synthetic project with 100 imported components, the finding count went from 0 to 228.

A context callback that does more than dispatch one action still ends without its request, and requests through the playground's HTTP client still lack a URL. A shared wrapper around the shared button resolves only when it has one caller.

ESLint, formatting, package boundaries, type checking, 735 Vitest tests across 70 files (12 skipped), both application builds, nine package checks and CLI smoke checks passed. The complete Chromium suite passed all 127 scenarios with three workers and no retries. An earlier complete run had two failures. One was a wrong expectation in a new journey. The other, the full-file import journey, did not recur in 24 targeted repeats, and its cause was not found. With six workers on an overloaded machine, the Next.js local edit journey failed 3 of 12 repeats; it passed 12 of 12 with three workers. AI was disabled for these checks. No release was made.

## Layered React playground — 2026-12-22

The owner asked for a more complex React playground with more components and a realistic architecture. `apps/playground-react` now follows `app → pages → features → entities → shared` with nine screens, lazy routes, an in-memory API for orders, products and customers, and no new dependency. The [playground guide](playgrounds.md#react-playground) lists the structure and the limits that it exposes. The earlier app moved unchanged, apart from its package name, to `tests/fixtures/react-orders`, where the exact-line journeys and the benchmark still use it.

Analysis of every routed page together covers 120 files and 92 components in 256 ms at the median of 8 local runs, against 18 files, 18 components and 81 ms for the earlier app. It completes within the 128-file limit, with little room left. The whole component can be listed for 89 of the 92 components. The other three contain a password field or a private region.

The work also fixed the component listing for `const Name = memo(() => …)` and `forwardRef`, which omitted `export const`. A regression test fails without the fix.

The new app shows gaps that the earlier app hid. Vite aliases must be repeated in the DevAnalyst configuration. Handlers passed through the rest props of a shared button are not linked to their caller. Element analysis returns nothing after 64 files, and the shared HTTP client hides request URLs. These are recorded as limits and were not changed.

ESLint, package boundaries, type checking, 714 Vitest tests across 67 files (12 skipped), both application builds, nine package checks and CLI smoke checks passed. The complete Chromium suite passed all 124 scenarios with three workers, no skips and no retries, including two new journeys over this app. AI was disabled for these checks. No release was made.

## Component listing in the Source tab — 2026-12-22

After trying the reader, the owner asked for the whole component instead of the JSX opening tag. The IDE now lists the enclosing component, marks the selected element and moves within the listing without another request. The edit form stays closed until requested. [ADR 0076](adr/0076-component-listing.md) records access, privacy fallbacks and limits. In the React playground, the filter bar and demo options show only a part because of literal field values.

ESLint, package boundaries, type checking, 713 Vitest tests across 67 files (12 skipped), both application builds and nine package checks passed. The Chromium suite passed all 122 scenarios with three workers and no skips. Formatting passed for project files. The format command itself reported three files in an unrelated temporary fixture, `apps/playground-next/.devanalyst-framework-rbj0Fu`, which was left in place.

With analysis complete, the time from choosing the Source tab to a frame showing the component was 54.8 ms at the median and 62.9 ms at p95 on React + Vite, and 51.5 and 59.5 ms on Next.js with Turbopack. Each figure covers 20 local trials alternating a heading and a button, with no missing result. No release was made.

## Navigation after a save — 2026-12-22

A page opened immediately after a save can now wait up to 300 ms for the native Vite or Next.js update. [ADR 0075](adr/0075-navigation-after-save.md) records the decision. In the [paired comparison](source-mini-ide-plan.md#đồng-bộ-khi-mở-trang-ngay-sau-khi-lưu), matching JSX went from 28/30 to 30/30 trials on both Vite and webpack and stayed at 30/30 on Turbopack.

A follow-up closed a gap in change detection. The transform read file metadata and content concurrently, so a write between the two reads could record new metadata for old content and skip the wait. Metadata is now read first. A regression test fails with the previous order and passes with the new one. The paired comparison predates this follow-up and was not repeated.

After the follow-up, lint, type checking, 712 Vitest tests across 67 files (12 skipped), both application builds, nine package checks and CLI smoke checks passed. The complete Chromium suite passed all 121 scenarios with three workers, no skips and no retries. A compiler that needs more than 300 ms can still leave a new page without a current binding. No release was made.

## IDE source reader validation — 2026-12-22

Stage 5 covers the development reader in React + Vite and both supported Next.js bundlers. Navigation now distinguishes two calls sharing a range by retaining their original ordinals. Exact token checks cover UTF-16 columns, tabs, CRLF and multi-line excerpts. A double underline marks ambiguous links. New tests exercise malformed preview requests, missing and late transfer frames, parent HMR, keyboard interaction and the [width and language matrix](testing.md#ide-source-reader). The fake provider recorded no additional inference calls during reading and navigation after selection. No live provider was needed.

An initial check overlapping browser tests and benchmarks missed three CLI deadlines and the screen worker cancellation deadline. Isolated `pnpm check` passed lint, type checking, 704 tests across 66 files (12 skipped), production exclusions, both application builds, nine package checks and CLI smoke checks. The first three-worker Chromium run passed 102/103 Vite, 6/7 webpack and 7/8 Turbopack scenarios with no skips. The classic evidence and two Next mapping scenarios passed unchanged on a single-worker repeat. After the underline change the complete rerun passed all 118 scenarios with no skips on the final build, covering 103 React + Vite, 7 Next.js webpack and 8 Next.js Turbopack scenarios.

See [the benchmark](source-mini-ide-plan.md#kết-quả-đợt-5) for paired results and limitations. A preliminary baseline under concurrent load missed two webpack selections. We discarded that timing series and measured each build and bundler separately. On immediate navigation after a source write, the reader showed matching JSX in 28/30 Vite, 29/30 webpack and 30/30 Turbopack trials. Vite and webpack each passed 30/30 further correctness checks with a 750 ms pause before navigation. The [later synchronization change](#navigation-after-a-save--2026-12-22) addresses these misses. Trial times from scripts do not establish usability. A counterbalanced reader study and an actual screen reader session remain open. Full file access remains off by default. No release was made.

## IDE full file preview — 2026-12-22

Stage 4 adds an opt-in read-only view of individual mapped JSX/TSX client files. [ADR 0074](adr/0074-source-file-view.md) documents the shared page trust boundary and the one-use authorization. See [configuration](configuration.md#full-file-preview) for activation and revocation.

The final `pnpm check` passed with 697 Vitest tests passing and 12 skipped across 66 files. It included both application builds, nine local package checks and CLI smoke tests. All 39 selected Chromium scenarios passed. After refining the selected line and preserving verified links in the file, a focused rerun of 10 scenarios passed, including the 2,400-line stress case. See [measurements and limits](source-mini-ide-plan.md#kết-quả-đợt-4) for the React + Vite results. No live AI calls were needed.

## IDE source navigation — 2026-12-22

Stage 3 adds keyboard and pointer navigation to declarations, explicit JSX call-site choices, a 30-position history and literal search in the current excerpt. [ADR 0073](adr/0073-source-navigation.md) describes the snapshot and workspace checks. The React approval path now includes the previously missing prop binding at `App.tsx:193:13`. A parent outside the analyzed graph can still leave a prop unresolved. Whole-file viewing remains outside this change.

All 240 steps in 30 completed React + Vite trials reached the expected content. The p95 for each navigation step was between 34.4 and 35.9 ms, including the frame wait. See the [navigation measurements](source-mini-ide-plan.md#đo-điều-hướng-qua-ba-file) for setup and limitations. Next.js webpack and Turbopack were checked for correctness.

`pnpm check` passed with 692 Vitest tests passing and 12 skipped across 65 files. All 53 selected Chromium tests passed. After adjusting drag selection on focusable tokens, the five navigation cases passed again, including the new selection assertion. Targeted lint, TypeScript checks, 112 inspector tests, the workspace build, all nine local package checks and CLI smoke checks passed again. The browser run was scoped. Tests used disabled AI or controlled fixtures.

## IDE source reader — 2026-12-22

The workspace implements stages 0–2 of the [source reader plan](source-mini-ide-plan.md). The IDE opens matching local JSX and shows related conditions, handlers and effects alongside a read-only preview. File-level findings and filters remain available in a disclosure. See [ADR 0072](adr/0072-source-reader.md). Symbol navigation, history, search and whole-file reads remain outside this change.

Lint, typecheck, build and package checks passed. Vitest passed 686 tests across 64 files with 12 skipped. All 52 selected Chromium tests passed, including React + Vite, Next.js webpack and Turbopack, HMR, partial evidence, block expansion, keyboard resizing, classic and IDE edits. This was a scoped browser run. AI was disabled for measurements and provider tests used fixtures.

In the React approval example, opening cached JSX no longer required scrolling or another click. Over 30 trials, p95 changed from 28.5 to 30.4 ms. Selecting the role condition took 46.5 ms at p95. The caller prop at `App.tsx:193:13` had coordinates but no matching preview block. See the [measurement notes](source-mini-ide-plan.md#kết-quả-đợt-02) for both Next.js bundlers and limits.

## Quick Edit translation — 2026-12-22

Direct Quick Edit now uses available local translations and waits for an explicit request to translate a missing source label with AI. [ADR 0071](adr/0071-quick-edit-translation.md) describes independent translation and explanation requests and the unchanged screen translation policy.

On React + Vite in Chromium, 24 live Codex CLI 0.177.4 trials repeated the 24 trials on `a3bbf9e`. Each configuration ran two rounds of approval, pricing and asynchronous search edits with handler selection, component context, a missing label translation, screen translation off and caching disabled. Median Enter-to-coding-process time fell from 6.44 s to 90 ms. Median Enter-to-visible-diff time fell from 16.77 s to 8.87 s (47.1%). Each new trial recorded one coding inference and no translation or explanation inference, counting from before opening Quick Edit. The earlier trial counter started at Enter. Separate baseline traces captured the earlier translation calls.

| Codex model   | Effort | Median to diff before → after | Passing drafts before → after |
| ------------- | ------ | ----------------------------- | ----------------------------- |
| gpt-6.3-astra | medium | 18.09 s → 10.41 s             | 6/6 → 6/6                     |
| gpt-6.3-astra | low    | 18.41 s → 9.62 s              | 6/6 → 6/6                     |
| gpt-6-luna    | medium | 14.96 s → 8.14 s              | 4/6 → 4/6                     |
| gpt-6-luna    | low    | 13.27 s → 7.79 s              | 5/6 → 4/6                     |

A passing draft cleared a separate strict TypeScript check and all 13 task-specific behavior checks in an offline worker. All four new failures reversed the ownership rule for approval. The trials used synthetic code and discarded every proposal. Service latency and local load varied between runs. Six samples per configuration limit conclusions about model quality. Coding defaults remain unchanged.

## AI Coding P2 — 2026-12-21

The owner authorized [draft quality P2](ai-coding-analysis.md#p2--chất-lượng-bản-sửa) and chose manual approval with warnings for new TypeScript errors. The analyzer compares symbols and diagnostics in memory. Developers can attach selected error codes and draft positions to a refinement. Structured Edit supports up to four checked static attributes in one file with a single approval and undo. [ADR 0070](adr/0070-draft-quality.md) records the analysis limits and privacy rules. Controlled Claude and Codex timings do not establish a benefit for changing the coding defaults. Live task evaluation remains pending authorization. P3–P5 and Business step Chat remain deferred. No package was published.

On Windows with Node 24.22.1 and pnpm 10.33.0, lint, typecheck, both playground builds, all nine package checks and CLI smoke tests passed. The full Vitest run passed 690 tests with two skipped across 63 files. After adding the final snapshot guard, all 124 focused tests passed on rerun. One Claude fixture had timed out during an earlier concurrent run and passed separately. All 18 scoped Chromium tests passed across React + Vite and Next.js with webpack and Turbopack. Both P2 scenarios also passed a second run covering approval and undo with two new TypeScript errors and a grouped attribute edit. No live provider was used.

## AI Coding P1 — 2026-12-21

The owner authorized [Visual Coding P1](ai-coding-analysis.md#p1--visual-coding) and a separate opt-in permission for local editing with AI disabled. Quick Edit suggests existing scopes, shows the first prompt and separates readable references from caller locations. [Local literal edits](configuration.md#local-literal-edits) and a structured single-attribute AI trial share the isolated review and undo flow. Windows Claude briefly reuses successful capability checks. See [ADR 0069](adr/0069-visual-coding.md). This workspace change is unpublished. P2–P5 and Business step Chat were deferred at that point.

Windows checks with Node 24.22.1 and pnpm 10.33.0 passed lint, typecheck, both builds, all nine package checks and CLI smoke tests. Vitest passed 675 tests with two skips. A focused run passed 23 checks including executable identity changes and CRLF indentation. Chromium covered 16 distinct journeys using controlled CLIs. The main run passed 13 of 14, with one unavailable undo after an AI edit on Next Turbopack. That case passed twice in isolation. The cause remains unknown. Both additional permission checks passed. AI-off local review, apply and undo passed on React + Vite and Next.js with both bundlers. No live provider was tested.

## AI Coding P0 — 2026-12-21

The owner authorized [P0 only](ai-coding-analysis.md#p0--ổn-định-luồng-sửa-hiện-tại) after the pause below. Direct Quick Edit defers Explain. Pending coding requests receive priority with aging. The review shows stage timings, input size and separate limits for local submissions and inference launches. [ADR 0068](adr/0068-coding-priority-and-budget.md) records the scope. The change is unpublished. Step-specific Chat and P1–P5 were deferred at that point.

Windows checks with Node 24.22.1 and pnpm 10.33.0 passed lint, typecheck, both playground builds, all nine package checks and CLI smoke tests. The aggregate Vitest run passed 652 tests with two skips. A later targeted run including retry accounting passed 31 tests. Chromium passed 14 selected journeys, including both Next bundlers. [Queue measurements](ai-coding-analysis.md#p0--ổn-định-luồng-sửa-hiện-tại) used a controlled CLI. No live model was tested.

## Deferred AI work — 2026-12-21

The owner initially paused further AI work and later authorized [coding P0](#ai-coding-p0--2026-12-21) plus [Visual Coding P1](#ai-coding-p1--2026-12-21) and [draft quality P2](#ai-coding-p2--2026-12-21). **P1.2 — Ask AI about the selected Business step** remains a proposal. [Chat currently uses the selected element](adr/0022-conversational-follow-ups.md). The following design still needs a decision before implementation.

- **P1.2.1** Add **Ask AI about this step** to the code pane. Open Chat with a removable step label and preserve the draft. Browsing other steps would leave the chosen chat context unchanged. Only sending a question would start a chat request.
- **P1.2.2** Have the server validate the selection, step and source revision. Use only bounded, permitted source evidence and the developer's question. Keep runtime values and API responses private. Require reselection when the source is stale or ambiguous.
- **P1.2.3** Offer two or three local question suggestions for the step type. Choosing a suggestion would fill the draft.
- **P1.2.4** Label turns with their step and let the developer return to it while preserving zoom and the source pane. Prevent history from leaking across steps or providers.

## Shared source translations — 2026-12-21

The [Inspector](inspector-ui.md#nghiệp-vụ) now reuses matching Japanese label translations across the compact preview, Overview, Business and component details. A valid prepared translation remains visible when AI is off. **原文** reveals the selected action's Japanese label without resetting the diagram or requesting inference. Runtime translations stay with their selected element.

Local checks passed lint, typecheck, 634 unit and integration tests (11 skipped), builds for both apps, all nine package checks, 102 Chromium tests and 10 React example tests. Provider tests used controlled CLI fixtures. A separate React playground check with AI disabled confirmed the same cached label in Overview and Business with one selection request.

## Inspector reading position — 2026-12-21

The workspace [Business tab](inspector-ui.md#nghiệp-vụ) keeps the active step in view while zooming and tracks the primary source line across resizing. Language changes restore the matching action and step. Short windows fit the split view into the Inspector body. Per-tab scroll positions belong to the current selection. A refreshed controls snapshot must match the original action and step before its source pane can reopen.

Local verification passed lint, typecheck, 632 unit and integration tests (11 skipped), both builds and nine package checks. The full run passed 101 Chromium tests and 10 React example tests. After the final compact layout adjustment, the three relevant React journeys and both Next.js bundler journeys passed again. AI behavior was tested with a controlled CLI.

## Business diagram and source pane — 2026-12-21

The [Business tab](inspector-ui.md#nghiệp-vụ) displays the selected step beside the diagram at Inspector widths of 820 px and above. Narrower windows stack the panes. Diagram and source scroll independently. The divider supports pointer and keyboard input and keeps separate proportions for each layout in the tab session. Closing the pane returns focus to the selected step.

Local verification passed lint, typecheck, both playground builds and packaging checks for all nine packages. The unit and integration run passed 630 tests with 11 skipped. All 101 Chromium tests and 10 React example tests passed. Checks included the 819/820 px transition and the source pane on Next.js with webpack and Turbopack. The AI tests used a controlled CLI.

## Business diagram and AI disclosure — 2026-12-21

The workspace [Business tab](inspector-ui.md#nghiệp-vụ) opens on a diagram that fits the inspector width at 100% zoom. Larger sets of conditions and consecutive setup steps expand in place with individual source previews. The AI explanation starts collapsed below the diagram. Its summary displays request status and remembers the disclosure preference for the browser tab. Provider dispatch and source permissions are unchanged.

Local verification passed lint, typecheck, both playground builds and packaging checks for all nine packages. The unit and integration run passed 629 tests with 11 skipped. All 101 Chromium tests and 10 React example tests passed. The AI disclosure tests used a controlled CLI.

## Inspector display language and technical information — 2026-12-21

The [workspace IDE](inspector-ui.md#vị-trí-jsx-và-chẩn-đoán) shortens verified JSX locations and groups technical metadata in a disclosure. Vietnamese and Japanese display labels retain the same underlying confidence codes and evidence. The business diagram layout and AI routing are unchanged.

## Contextual Overview — 2026-12-21

[ADR 0067](adr/0067-contextual-overview.md) puts the selected control’s state, source conditions and action path before secondary content. Fields show static bindings, selects include option sources, and tables show component data, filters and available row boundaries. Overview reuses existing analysis and translations. The workspace change is unpublished.

## Provider preferences — 2026-12-21

The workspace adds [per-task provider choices](adr/0066-task-provider-routing.md), a shared chat selector, automatic switch notifications and provider attribution on translations, explanations and chat replies. Chromium with CLI fixtures checked quota fallback, React state preservation and updates across two tabs. Source proposals remain pinned through review. No npm release or live model entitlement is implied.

## Developer inspector — 2026-12-21

[ADR 0065](adr/0065-developer-inspector.md) removes the role picker and manual QA tools from the workspace inspector. The pinned disabled notice follows attribute changes. The DA button can move between corners or be hidden without disabling analysis. The published beta.10 remains unchanged.

## Switching hover previews — 2026-12-20

The workspace supports [plain clicks between mounted components](adr/0064-hover-preview-click.md) in hover previews and pinned panels. Chromium checked the compact IDE and classic views, including two rows of one component, native click handling, same-component selection and positioning after dragging a pinned panel.

## Business step previews — 2026-12-20

The workspace adds [local source previews](adr/0063-flow-source-preview.md) with selected lines and related handlers. Chromium checked API, error and disabled steps, expansion of a 54-line handler and collapse to the 32-line preview. Both catalog layouts of the React example checked the body of the selected cart reducer branch.

## Model settings by task — 2026-12-20

The workspace adds per-provider [model settings](configuration.md#models-by-task) for translation, background analysis, selected explanation, follow-up chat, QA and source edits. [ADR 0062](adr/0062-task-model-settings.md) covers session scope and review pinning. Chromium with CLI fixtures verified the selected chat model, coding defaults, synchronization across two tabs and reset. These checks do not establish access to live models or publish a new npm version.

## npm organization scope — 2026-12-20

The workspace uses `@devanalyst/*` for the nine active libraries, integrations, CLI and release checks. [ADR 0061](adr/0061-npm-organization-scope.md) records the migration. Existing release reports refer to the packages published at the time. The owner authorized [beta.10](releasing.md#010-beta10) under the new names.

On Windows with Node 24.22.1 and pnpm 10.33.0, all nine packages built independently. An isolated consumer installed the nine local archives, imported their public entries, rejected private source imports and generated a Vite configuration with the new scope. Offline npm dry runs checked the archive names only. The npm CLI subsequently confirmed the organization owner.

Lint, typecheck, both playground builds, package checks and 94 Chromium tests passed. Parallel Vitest runs hit timeouts during worker cancellation and cache startup. With `VITEST_MAX_WORKERS=1`, `pnpm test` passed 619 tests with two skipped, using the original timeouts. A copy of the Japanese example using local archives passed typecheck, 11 unit tests, five Chromium tests and the production scan. Its workspace fixture passed all six Chromium tests.

## Beta.9 · [Các phase và điều kiện qua bước](implementation-plan.md#beta9--các-phase-thực-hiện)

### Sửa biểu mẫu ngày 19/12/2026

[Sửa với AI](inspector-ui.md#sửa-với-ai) hỗ trợ khung JSX và định nghĩa component có trường biểu mẫu được phép. Nếu bản xem trước chỉ có vùng đích hợp lệ, Inspector tự chuyển về **Đoạn đang chọn** và thông báo. [ADR 0060](adr/0060-edit-filter-jsx.md) mô tả kiểm tra mã nguồn và giới hạn riêng tư.

Trên Chromium, nút **Xem diff** đã bật ở 15 vị trí từng bị chặn và 5 định nghĩa component trong cả ba cấu hình React + Vite, Next.js webpack và Next.js Turbopack. Trên React + Vite, Codex `gpt-6-luna` mức Low tạo được diff cho định nghĩa `DemoOptions`. Bản thử được từ chối. Kiểm tra ghi file dùng bản sao riêng. Lượt `pnpm check` đạt 615 test, bỏ qua 2. Cả 8 bài E2E liên quan đã qua.

### HMR và chỉ mục ngày 19/12/2026

[Vòng ba](beta9-performance.md#vòng-ba--hmr-và-chỉ-mục-sau-khi-lưu) đo 20 lần ghi mỗi lượt trên React + Vite, AI tắt. Trong bốn lượt sau tối ưu, trung vị cập nhật chỉ mục file vừa sửa còn 170–194 ms với một tab và 163–170 ms khi chờ cả bốn tab. Mốc trước tương ứng là 713–715 ms và 716–729 ms. Độ trễ DOM ít thay đổi. [ADR 0059](adr/0059-hmr-index.md) mô tả cách loại kết quả lỗi thời ngay khi sửa và ưu tiên phiên bản vừa ghi. Sau lần lưu cuối, các mục đã thu thập trên toàn trang đạt READY trong 0,48–1,75 giây.

Kiểm tra vòng ba trên Windows đạt `pnpm check` với 611 test qua, 2 bỏ qua theo nền tảng. Example đạt 6/6. Chromium đạt 90/92 ở lượt đầy đủ, gồm các ca HMR, hai tab, thay node và hoàn tác trong fixture Vite. Bài xem trước dòng trong cây Overview và bài hoàn tác trên Next.js Turbopack lỗi ở lượt này. Chạy riêng 3 lần mỗi bài đạt 6/6 với cùng mã và kỳ vọng. Chưa xác định nguyên nhân hai lỗi gián đoạn.

### Đo và tối ưu hiệu năng ngày 19/12/2026

Vòng hai đo 6 phiên mới trên React + Vite. Thời gian trung vị từ Alt + click đến panel giảm từ 1.150,4 xuống 561,5 ms. Hai lượt mở lại trên 2 tab có p95 60,7–65,3 ms, trên 4 tab là 84,7–87,1 ms. Khi 4 tab đổi nút, p95 là 76,0–80,6 ms. [ADR 0058](adr/0058-first-inspection.md) ghi nhận chi phí nạp worker sớm và cách gom tác vụ. Một lần gọi Codex thật với gpt-6-luna mức low cho 4 nhận định có dẫn nguồn sau 15,76 giây. Xem [phương pháp và phạm vi đo](beta9-performance.md).

Kiểm tra vòng hai trên Windows đạt `pnpm check` với 607 test qua, 2 bỏ qua theo nền tảng, Chromium 91/91 và example 6/6. Hai lượt HMR có p95 cập nhật DOM 66,1–67,8 ms. P95 để chỉ mục sẵn sàng đúng revision tăng lên 1,43–1,64 giây, cần theo dõi thêm.

### Mốc đối chứng sau vòng một

[Benchmark Windows](beta9-performance.md) đo AST trên ba entry và Alt + click qua Chromium với AI tắt. Hai lượt sau tối ưu có p50 khi mở lại nút duyệt là 30,5 và 31,7 ms, so với 60,2 và 61,3 ms trước đó. Cả hai nút trong một tab đều có p95 dưới 100 ms. Với hai tab đồng thời, p95 còn 104,7 và 108,7 ms. Lần mở đầu khi chưa có cache vẫn trên một giây. Kết quả AST cuối mỗi lượt có cùng fingerprint sau khi loại thời gian. P95 của App, nút 保存 và SQLite còn biến động. Xem cách chạy lại bằng `pnpm benchmark:beta9` và giới hạn của từng phép đo trong báo cáo.

Trên Windows với Node 24.22.1 và pnpm 10.33.0, `pnpm check` đạt với 606 test thành công và 2 bỏ qua. Chromium đạt 89/90 ở lượt đầy đủ. Đã tái hiện riêng việc Chromium ghi CRLF khi sao chép đoạn mã nhiều dòng trên Windows, sửa kỳ vọng clipboard theo nền tảng và chạy lại thành công ca duyệt diff, áp dụng và hoàn tác. Example dùng plugin workspace đạt 6/6. Phép đo HMR riêng qua 20 lần sửa ghi nhận p95 cập nhật DOM 61,3 ms và p95 chỉ mục sẵn sàng với revision mới 781,4 ms.

### 9.1 · Mốc đối chiếu ngày 18/12/2026

Hai cây source ở `400545c`, plugin workspace beta.8 với thay đổi cache đang có, Node 26.13.1, pnpm 10.33.0, AI tắt. Dùng [tám tình huống](master-plan.md#5-phạm-vi-đề-xuất-cho-beta9) làm đáp án kỹ thuật. Đo `analyzeScreen` với `screenLimits`, mỗi entry một lần trong cùng tiến trình khi đang chạy kiểm thử khác. Số liệu này chỉ đo AST cục bộ.

| Entry           | File | Thời gian | Quan hệ quan sát trong source                                                                          |
| --------------- | ---: | --------: | ------------------------------------------------------------------------------------------------------ |
| React App       |   18 |    695 ms | Qua `approve → execute → saveOrder`, `setEditing(order) → OrderDrawer`, probe POST có payload refresh. |
| ProductListPage |   18 |    245 ms | Hai nơi gọi AddToCartButton. Điểm dừng ở `add(product)`.                                               |
| CartPage        |   14 |    101 ms | Coupon có success/catch. Mở và hủy chỉ gọi setter. Xác nhận riêng có POST và navigation.               |

Kiểm tra 9.1 đạt. `pnpm check` có 579 test đạt, 11 bỏ qua. Chromium workspace đạt 4/4 với `--grep "commerce filters|Inspector Lab"`, bao gồm Next webpack và Turbopack. Example npm beta.8 đạt 5/5, kể cả coupon 404 và 503, hủy rồi xác nhận đúng một POST. Các bước trình duyệt xác nhận hành vi fixture, chưa chứng minh analyzer tìm đủ quan hệ.

### 9.2 · Nơi gọi và bằng chứng

Source và Business dùng cùng các control theo vị trí JSX. Trường hợp mơ hồ hiện định nghĩa và số ứng viên. `pnpm check` đạt với 579 test, 11 bỏ qua. Chromium đạt 7/7, gồm chọn hai nơi gọi, HMR file cha, khởi động server mới, nguồn cũ, cache sau restart, Business và ba hành trình commerce trên Vite và hai bundler Next.

### 9.3 · Callback, Context và reducer

`pnpm check` đạt với 581 test, 11 bỏ qua. Chromium đạt 10/10 trên workspace, gồm ba cấu hình framework, và 6/6 trên [bản sao example chạy plugin local](testing.md#beta9--example-với-package-local). Test đầu tiên phát hiện đứt liên kết từ nút submit tới form. Sau khi sửa, kiểm tra được tra cứu coupon, setter, phụ thuộc tính tổng và nhánh lỗi. Nút mở và hủy dialog không nhận POST của nút xác nhận. Cả Card và Table có đường tới `dispatch` và `case 'add'`. Nhãn INFERRED áp dụng cho provider ứng viên. Unit test chặn provider lồng nhau, loại action động và vòng gọi.

### 9.4 · Đối chiếu theo vị trí JSX

Đã kiểm tra [tám tình huống và đối chứng](testing.md#beta9--example-với-package-local) trên macOS, Node 26.13.1, pnpm 10.33.0. Điều kiện đơn giản giữ toán hạng của khai báo. Khi đổi bố cục, Tester giới hạn kỳ vọng ẩn theo vị trí JSX. Overview, Business và Source nhận cùng đường gọi cho nút thêm giỏ. Xem [quyết định và giới hạn](adr/0055-selected-action-evidence.md).

| Kiểm tra cuối                | Kết quả                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm check`                 | Lint, typecheck, 583 test đạt, 11 bỏ qua, build hai playground và kiểm tra chín gói cùng CLI đạt.           |
| `pnpm test:e2e`              | Chromium 90/90, một worker, không retry, 5,6 phút. Có React + Vite, Next Webpack và Turbopack.              |
| Example npm beta.8           | Typecheck, 11/11 unit test, 5/5 Chromium. 16 tệp production không có dấu inspector hay đường dẫn workspace. |
| Example với plugin workspace | 6/6 Chromium, có hành trình đối chiếu tab khi tắt AI.                                                       |

Đo lại `analyzeScreen` với cùng entry và giới hạn như 9.1. Mỗi entry 20 lần tuần tự trong một tiến trình sau khi dừng các suite, không dùng cache ứng dụng. p50/p95 theo thứ hạng gần nhất lần lượt là 97,3/126,8 ms cho App, 51,2/61,4 ms cho ProductListPage và 40,1/41,9 ms cho CartPage. Tải máy và số mẫu khác mốc đầu nên không suy ra tốc độ cải thiện. Chưa đo p95 từ click tới panel có cache.

### 9.4 · Kiểm tra lại với Codex thật

Sau [lượt kiểm tra đầu](beta9-codex-validation.md#trước-khi-sửa-phase-94), đã nối giải thích và Chat với các đoạn source của đúng nơi gọi JSX và tách cache theo vị trí. [ADR 0056](adr/0056-selected-ai-context.md) mô tả cách kiểm tra quyền, phiên bản, phạm vi và trường hợp thiếu bằng chứng.

[Đánh giá sau sửa](beta9-codex-validation.md) bao phủ tám tình huống trên React + Vite và kiểm tra thêm hai nút dùng chung JSX sau HMR. Ba [lệnh E2E với Codex](testing.md#kiểm-tra-bằng-codex-thật) đạt, gồm 13 lượt chọn, 8 lượt Chat và một bản nháp QA. `pnpm check` đạt với 588 test thành công và 11 test bỏ qua. Lượt đầu của suite Chromium đạt 88/90. Đã tách hướng dẫn khỏi câu hỏi Chat và kiểm tra lại lỗi chờ biên dịch trang chi tiết trên Next Webpack. Lượt chạy lại đầy đủ đạt 90/90 trong 5,8 phút, giữ nguyên giới hạn thời gian. Example dùng plugin workspace đạt 6/6, bản npm đạt 5/5. Lượt này chỉ đánh giá Codex trên plugin Vite trong workspace. Chưa có xác nhận đáp án của người phụ trách nghiệp vụ. Không thay đổi phiên bản hay phát hành.

Đo riêng `analyzeScreen` sau khi dừng các suite, 20 lần tuần tự mỗi entry, cùng cách tính như lượt trước. p50/p95 lần lượt là 98,8/184,7 ms cho App, 54,8/68,4 ms cho ProductListPage và 42,3/44,1 ms cho CartPage. p95 của App cao hơn mốc 126,8 ms trước sửa. Mẫu nhỏ và không có đối chứng cùng thời điểm nên chưa xác định được nguyên nhân. Số liệu này không bao gồm thời gian chờ Codex.

### 9.4 · Next.js với Codex thật

[Bốn kịch bản trên từng bundler](beta9-codex-validation.md#nextjs-app-router) đạt 4/4 trên Webpack và 4/4 trên Turbopack. Đã kiểm tra luồng duyệt và chi tiết đơn hàng, QA, Inspector Lab, cache bộ nhớ, hai nơi dùng chung JSX sau HMR và ranh giới client/server tại `/orders/42`. Có 14 giải thích mới, 8 lượt Chat, 2 bản nháp QA và 2 lần mở lại từ cache. [Cách chạy](testing.md#nextjs-app-router) dùng plugin workspace và API demo.

Đã đồng nhất cách tạo khóa cache khi thứ tự tìm import thay đổi. Trên macOS, DevAnalyst dùng [phiên Codex đã chọn](adr/0057-macos-codex-login.md) và nhận diện trường hợp workspace hết credit. Quyền backend và chất lượng Codex trên gói npm chưa được kiểm chứng.

Hồi quy sau khi sửa trên macOS, Node 26.13.1 và pnpm 10.33.0. `pnpm check` đạt với 591 test thành công, 11 bỏ qua, build hai playground, kiểm tra chín package và CLI. `pnpm test:e2e` đạt 90/90 trong 5,7 phút. Example dùng plugin workspace đạt 6/6. Ba kết quả hồi quy này được tính riêng với 8 ca Codex thật.

## Beta.8 release checks — 2026-12-18

The [0.1.0-beta.8 release](releasing.md#010-beta8) combines the IDE preview, scoped source edits, draft comparison, business flows and provider updates. The [inspector guide](inspector-ui.md) covers the component tree, minimized window, persistent selection outline and copying highlighted code.

Local verification on macOS with Node.js 26.13.1 and pnpm 10.33.0 passed independent builds for all nine packages and `pnpm check`. Vitest passed 574 tests across 53 files and skipped 11 platform-dependent cases. Chromium passed all 87 E2E tests, including the single-card title edit and the Next.js client edit. These checks used fixtures for AI requests.

The npm dry run covered nine packages. A separate React example installed the local archives, reported CLI version `0.1.0-beta.8`, passed type checking and found no inspector markers or workspace paths in 16 production assets. The website build validated links under both URL prefixes. Chromium reached the scoped edit guide from the homepage at 390 and 1440 pixels.

## Compact IDE preview

The [compact preview](inspector-ui.md#chế-độ-gọn-trong-ide) shows the selected control, static conditions, related state dependencies and grouped page flows. It reuses prepared translations and matching cached purposes, with explicit access to AI Chat.

## Business flow

The beta.8 IDE preview now separates business explanations from technical source findings. The [Business tab](inspector-ui.md#nghiệp-vụ) diagrams one source-backed action at a time with selectable scope and source steps. See [ADR 0052](adr/0052-business-flow.md).

## Diff review

On 2026-12-18, [ADR 0051](adr/0051-diff-refinement.md) extended the isolated review frame with responsive side-by-side comparisons and follow-up instructions. A new version compares the original source with the latest draft, revokes the earlier approval and retains the original deadline. See [coverage and timings](diff-review-plan.md#đo-hiệu-năng). The browser journeys use controlled CLI responses. Authenticated model quality remains unverified.

Local verification on macOS with Node 26.13.1 and pnpm 10.33.0 passed `pnpm check` (557 tests passed, one skipped, both playground builds, nine package checks and CLI smoke checks) and `pnpm test:e2e` (79 Chromium tests passed). The React/Vite flow covers cancellation, retry, quota, source changes, keyboard behavior and approval revocation. Both Next bundlers cover refinement, approval and undo after HMR. The review transport test checks that disconnecting the iframe revokes its decision key.

## Windows Codex compatibility and diagnostics — 2026-12-17

[ADR 0050](adr/0050-codex-diagnostics.md) adds per-platform release checks, exact required flags, diagnostics and an explicit Vite doctor probe. On Windows x64, the [native check](testing.md#native-windows-codex-compatibility) passed with both the installed CLI 0.177.4 and a temporary 0.177.3 executable from the official Windows npm distribution. The latter passed the package SHA-512 integrity check and Windows reported a valid OpenAI signature. Both used a dummy login, synthetic input and a loopback model fixture. No new authenticated inference ran. The earlier live result applies to 0.177.4 only.

Default doctor in the React playground detected the current login on 0.177.4 with both `aiStarted` and `probeAttempted` false. Type checking, both playground builds and packaging checks for nine packages passed. The unit and integration suites passed 562 tests and skipped the case for platforms without a Codex sandbox. Seven targeted Chromium tests passed, covering translation, follow-up questions, provider failure and switching, and reviewed source editing. This run covered Windows x64 only.

## Windows Codex direct launch — 2026-12-17

[ADR 0049](adr/0049-codex-direct-launch.md) removes the executable copy, shares compiled launcher bytes and compatible CLI checks in memory and distinguishes login detection from inference in the terminal and Inspector.

With the native CLI, a dummy login and a loopback HTTP fixture, the first translation took 1,396 ms. The next seven took 1,146–1,593 ms with a median of 1,209 ms. The previous copy-and-compile implementation measured 2,428 ms median in a separate seven-sample run on the same machine. Across the eight new translations the launcher compiled once, version and help ran once each, and login ran eight times. These measurements include local CLI execution and exclude remote model latency.

On Windows 11 x64, Node 24.22.1 and native Codex CLI 0.177.4, one authenticated request to `gpt-6.3-astra` translated `こんにちは` to `Xin chào` in 7.739 s. It used an empty temporary workspace, synthetic text and zero retries. This single observation verifies that path for the tested account and model. It does not establish a latency target or validate other models.

Type checking, the package and playground builds, and packaging checks for all nine packages passed on Windows. The unit and integration suites passed 556 tests. One test for systems without a supported sandbox was skipped. All 30 Chromium tests in `analysis-ui.spec.ts` and `frameworks.spec.ts` passed, including provider fallback and switching with controlled CLI responses. macOS and Linux were not exercised in this run.

## Windows Codex CLI — 2026-12-17

[ADR 0048](adr/0048-windows-codex.md) adds Windows x64 support for the native 0.177.4 CLI. The launcher runs version, help, login and inference with restricted permissions. It uses the file login for the current session, a temporary home and Node's public certificate roots. See the [PowerShell walkthrough](playgrounds.md#codex-on-windows).

On Windows 11 with Node 24.22.1 and pnpm 10.33.0, discovery recognized the installed CLI and the ChatGPT login. A separate restricted catalog check refreshed the model list for the session. The provider and native CLI also completed a synthetic translation against a local HTTP fixture with a dummy login. Two earlier live greeting attempts stopped at an unexpected Code Mode notice and a connection failure. The decoder, DNS access, certificate roots and login selection were subsequently corrected. The subsequent live check is recorded above.

## In-page source review — 2026-12-17

[ADR 0047](adr/0047-in-page-source-review.md) replaces the review tab with an isolated modal frame, progress and cancellation in the composer, inline line diffs, viewport expansion and an undo notification after approval. The [follow-up plan](diff-review-plan.md) covers chat on proposals and side-by-side diffs.

For [d79906d](https://github.com/sonht113/dev-analyst/commit/d79906d03f549c9f6f8fe011d02badc48dc69d7f), a clean snapshot on macOS with Node 24.15.0 and pnpm 10.33.0 passed `pnpm check` (547 tests passed, one platform-specific skip), four Chromium tests matching `source edit` and independent builds of all nine packages. [Linux CI](https://github.com/sonht113/dev-analyst/actions/runs/50068984095) passed. The edit tests used controlled CLI responses. A full page reload removes the undo notification.

## Coding model, effort and context — 2026-12-17

[ADR 0046](adr/0046-coding-model-effort-context.md) adds per-project coding preferences, a local source preview with optional references, and explicit provider/model pinning for each edit. Context uses the selected fragment, its owning component or statically related source. Approval rechecks referenced files before writing the target.

## Reviewed source edits — 2026-12-17

[ADR 0045](adr/0045-reviewed-source-edits.md) records option A and the future designs for immediate edits (B) and agent tasks (C). With explicit edit consent, Source accepts one instruction for a mapped JSX or analysis range. The original review tab was replaced by the [in-page dialog](adr/0047-in-page-source-review.md) for approval, rejection and guarded undo. Browser fixtures exercise React/Vite and both Next bundlers using a controlled CLI. Authenticated model quality remains unverified.

## 0.1.0-beta.8 candidate – 2026-12-17

The owner authorized Claude Code and Codex CLI integration, manual selection and automatic fallback. [ADR 0043](adr/0043-cli-provider-routing.md) records the supported macOS Codex build and runtime controls. The [playgrounds](playgrounds.md) opt in with `DEVANALYST_AI=auto`. npm publication remains pending.

During the earlier provider-switching checks on macOS, lint, type checking, both playground builds, all nine package checks and the CLI smoke test passed. Vitest passed 533 tests and skipped one for other platforms. Chromium passed 73 tests after the inspector fixtures were created before Vite started watching for changes. A separate smoke test simulated a Claude quota failure and used the signed-in Codex CLI to translate a synthetic label. A real Claude quota exhaustion was not tested.

The [IDE preview](inspector-ui.md#ide-preview) is enabled in both playgrounds. Chromium verified role switching, retaining QA notes between views, resizing, docking, restoring layout and returning to the main switch. The first 74-test run passed 71 tests. Three Next.js checks failed after the playground locale changed. Restoring its English default and rerunning all seven Next.js checks passed on webpack and Turbopack.

## Release 0.1.0-beta.7 published — 2026-12-16

The nine active packages are on npm under both `beta` and `latest`. See the [release notes](releasing.md#010-beta7) and [manual QA guide](https://sonht113.github.io/dev-analyst/guide/qa/).

## Manual QA and business flow summaries — 2026-12-16

The popup now groups related outcomes by branch, presents manual test steps and exports the tester's local result and status. Claude can rewrite one explicitly chosen case when enabled. See [ADR 0042](adr/0042-manual-qa.md) and the [inspector guide](inspector-ui.md). Claude testing uses a simulated CLI.

## Source tools and project glossary — 2026-12-16

The component popup includes visibility and restrictions, suggested QA cases, a source flow and a local search of API references in recent analyses. Projects can supply Vietnamese and English terms for source translations. See [ADR 0041](adr/0041-source-tools-and-project-terms.md).

## Hover and callback corrections — 2026-12-16

The first page index preserves a pending hover. Component descriptions have bounded timeout recovery and a manual retry. The analyzer follows shorthand callbacks returned by custom hooks and preserves conditional effects sharing a request path. The inspector matches labels on the hovered control locally. See the [inspector guide](inspector-ui.md) and [architecture](architecture.md#component-hover-card).

## Release 0.1.0-beta.6 published — 2026-12-16

The public registry lists all nine active packages at `0.1.0-beta.6` under both `beta` and `latest`. The README and documentation website describe popup movement and the verified Windows environments. See the [release notes](releasing.md#010-beta6-published).

## Movable pinned inspector — 2026-12-16

The [pinned inspector](inspector-ui.md) now has a six-dot handle for pointer and keyboard movement. Once moved, the panel stays in the viewport during page scrolling and resizing. Unpinning or closing restores automatic placement. Only the handle captures drag gestures, leaving the title selectable and content scrollable.

## Native Windows verification — 2026-12-16

The workspace now runs native Windows CLI fixtures, checks SQLite ACLs, resolves editor and module paths and authenticates Next compiler requests over named pipes ([ADR 0040](adr/0040-native-windows.md)). On Windows with Node 24.22.1 and pnpm 10.33.0, all 504 Vitest tests and 66 Chromium tests passed, including React with Vite 8.3.5 and Next 16.4.6 with webpack and Turbopack. Typecheck and build passed. Claude and editor tests use owned executables. Live Claude authentication and installed Windows GUIs remain unverified. These changes are unpublished.

## Owner-requested realistic React Japanese example — 2026-12-16

`examples/react-ja` now separates its shell, feature components and workflow hooks, lazy-loads authenticated pages and offers shared stock-aware card/table catalog views ([ADR 0039](adr/0039-react-ja-feature-architecture.md)). Scoped validation on Windows, Node 24.22.1: example typecheck/build, ESLint, 11 Vitest tests, five Chromium journeys (including exact nested-action mapping) and a production scan of 16 assets passed. Tests use the installed npm `@sonht113/vite-plugin@0.1.0-beta.2`, React 19.3.1 and Vite 8.4.3, with AI disabled. Root product suites were not run; active workspace membership and product package sources are unchanged. No packages were published.

## Release 0.1.0-beta.4 published — 2026-12-15

The nine packages are published as `0.1.0-beta.4` with the two changes below, through the trusted-publishing workflow. `latest` points to it; moving `beta` needs the owner. See [releasing](releasing.md).

## Owner-requested AI status line — 2026-12-15

The terminal and the popup say whether Claude can be used ([ADR 0036](adr/0036-ai-status-line.md)). Released in `0.1.0-beta.4`.

## Declarations in explanations and conditional texts — 2026-12-15

Explanations and follow-up answers receive the same-file declarations behind the selected expressions, and elements whose text is chosen by a literal condition now have a per-element translation ([ADR 0035](adr/0035-declarations-and-conditional-texts.md)). Released in `0.1.0-beta.4`.

## Release 0.1.0-beta.3 published — 2026-12-15

The Next range is now `^15.5.0 || ^16.4.6` with React `^19.0.0`, verified by the new `pnpm test:versions` ([ADR 0033](adr/0033-framework-version-ranges.md)). Vite 7 failed and stays unsupported. By owner decision the beta is published as `latest` ([ADR 0034](adr/0034-beta-as-latest.md)). All nine packages are published with `latest` and `beta` at `0.1.0-beta.3`, and fresh React + Vite and Next 16.5.1 applications installed from npm were verified; see [releasing](releasing.md).

## Owner-requested model per Claude task — 2026-12-15

Translations default to `haiku` and explanations to `sonnet`; `ai.models` changes either one. The choice follows a live comparison of 99 playground texts in Vietnamese and English with the owner's authenticated CLI. See [ADR 0032](adr/0032-model-per-task.md) for the numbers and limits.

Validation on macOS arm64, Node 26.13.1: `pnpm check` passed (460 unit/integration tests, both playground builds and package checks) and the full Playwright suite passed 64/64. These suites use the mock CLI. Explanation quality was not compared. Nothing was published.

## Owner-requested popup summary and grouping — 2026-12-15

The popup starts with a summary, lists the parts of combined conditions, groups conditions on the same value and splits long actions into phases. All of it is static analysis without AI. See [ADR 0031](adr/0031-popup-summary-and-grouping.md).

Validation on macOS arm64, Node 26.13.1: `pnpm check` passed (454 unit/integration tests, both playground builds and package checks) and the full Playwright suite passed 64/64, including the order approval example in both playgrounds. Nothing was published.

## Owner-requested hover delay, code colors and editor lookup — 2026-12-15

Plain hover waits 2 seconds (`inspector.hoverDelayMs`) and shows a small ring before the popup opens; Alt+hover stays immediate. Every area of a component opens its popup, not only text and controls. Code in the popup has syntax colors, line numbers and file names. The editor button now also finds VS Code, Cursor and Zed inside the macOS application folders, so their shell command is no longer required there, and `editor.command` accepts `zed`. See [ADR 0030](adr/0030-hover-delay-code-view-editor-lookup.md).

Validation on macOS arm64, Node 26.13.1: `pnpm check` passed (448 unit/integration tests, both playground builds and package checks) and the full Playwright suite passed 64/64. The popup button also opened the installed VS Code and Zed; Cursor is covered by fixtures only. Nothing was published.

## Owner-requested translation language — 2026-12-15

The popup and the details view have a **Translate to** list: Vietnamese (default) or English. The choice is remembered in the browser, and each language has its own results and cache. Consent settings are unchanged. AI explanations and follow-up answers remain Vietnamese. See [ADR 0029](adr/0029-translation-language.md).

Validation on macOS arm64, Node 26.13.1: `pnpm check` passed (437 unit/integration tests, both playground builds and package checks) and `pnpm test:e2e` passed 62/62. These use a mock Claude process; English translation has not been run against the real Claude Code CLI. Nothing was published.

## Wider Node.js range and shorter CI — 2026-12-14

The supported range is now `^22.13.0 || >=24.0.0`, which adds Node 26 and older Node 22/24 releases. Pushes run quick checks on Node 24 only; the manual **Full verification** workflow runs everything on Node 22.13.0, 24 and 26 and is required before a release. See [ADR 0028](adr/0028-node-version-range.md) for the per-version results. Nothing was published; the published betas keep their original range.

## Blank page after an interrupted save — 2026-12-14

CI failed twice on Node 22 in the floating-switch E2E test: page analysis stayed at 0. Randomized edit, undo and reload timing reproduced the same symptom locally and showed the application itself was blank. When no module imports `mapping-runtime.js` for a moment, for example while a file is truncated before it is written, Vite prunes it and adds `?t=<digits>` to later imports. The bridge refused every query with 403, so the instrumented module failed to load until the development server restarted. That exact timestamp query is now accepted for this one asset only.

Undoing an edit before the page reported its elements again also left that file's analysis `STALE`. It is now queued again.

Both have regression tests that failed before the fix. The randomized run failed within its first rounds before the fix (it had 0 failures in 40 rounds without the plugin) and had 0 failures in 180 rounds after it. The CI machine's own state was not available, so the link to that failure is inferred from the matching symptom.

Validation on macOS arm64: `pnpm check` passed on Node 22.23.2 and 24.15.0 (431 tests). `pnpm test:e2e` passed 61/61 on Node 22.23.2. On Node 24.15.0 the first run failed one test: the first bridge test read the page during an unexpected navigation. The cause is unknown; it did not recur in 90 isolated runs.

## Owner-requested component hover and Claude version support — 2026-12-14

- Plain hover explains the component around the pointer: prepared translations of its Japanese texts, child tree, data source down to the API and response type, conditions and actions. Opening a screen translates its source texts when AI is enabled; hover starts nothing. See [ADR 0025](adr/0025-component-hover-card.md) and [ADR 0027](adr/0027-component-flow-popup.md).
- Claude Code releases are accepted by capability instead of a version list. A live readiness probe succeeded on 2.1.346 with a synthetic greeting. See [ADR 0024](adr/0024-claude-cli-capability-check.md).
- Fixed a follow-up question failing with `ANALYSIS_UNAVAILABLE` while a cached result was being rechecked. The existing E2E journey had caught it. Also fixed the preview closing itself when the pointer moved from an iframe to the page.
- Split both playground dashboards from one `Home` component into small components. Rendered HTML was identical before and after in 19 captured states per application.
- Fixed Next.js webpack silently leaving client files unmapped. The compiler channel refused every request beyond eight concurrent ones; it now queues up to 256. The component split exposed this, and the commerce E2E journey now covers it.
- Next.js client components no longer need their own `'use client'` to be mapped; the bundler's browser graph decides. Server-rendered elements stay UNKNOWN. See [ADR 0026](adr/0026-next-browser-module-graph.md).
- Fixed a development server crash (`SIGABRT`) when an analysis was cancelled while its worker was still loading. The fault is in Node 24.15's module loader; workers are now stopped only after loading. Earlier intermittent `SIGABRT` failures in E2E runs showed the same stack.
- Updated `ws`, `eslint`, `typescript-eslint` and the transitive `cross-spawn`, `minimatch` and `terser` resolutions. `pnpm audit` reports no known vulnerabilities.

Validation on macOS arm64, Node 24.15.0, pnpm 10.33.0: `pnpm check` passed (429 unit/integration tests, both playground builds and package checks) and `pnpm test:e2e` passed 61/61. With the signed-in Claude Code 2.1.346, the React playground's 104 texts were translated in about 20 seconds and came from the cache after a restart; translation quality was not measured. Nothing was published; the published betas do not include these changes.

## Owner-requested live Claude connection — 2026-12-05

The adapter could not complete live inference with the installed Claude Code 2.1.337. Three causes were found by running the adapter's own arguments: the response schema's draft 2020-12 `$schema` URI was rejected by `--json-schema`; the environment allowlist dropped `USER`, so the CLI could not find the macOS Keychain login (`Not logged in`); and the release was pinned to 2.1.323. The schema URI is now omitted, `USER` is passed when it is a plain account name, and 2.1.337 joins a verified release list. The stream must report the same release as `--version`. See [ADR 0023](adr/0023-claude-cli-2-1-337-compatibility.md).

Live verification on this machine: readiness probe READY (about 3.3 s), then a temporary synthetic Vite app returned a live selected explanation and a live follow-up answer, both READY and INFERRED/UNKNOWN with source citations. Only synthetic source and the typed question were sent. This shows the connection works; it is not a systematic evaluation of answer quality.

## Owner-requested conversational follow-ups (F16) — 2026-12-05

Expanded inspection now has an **Ask about this element** box. A developer's question (1–500 characters) is sent with a new `inspector.ask` bridge message. The answer comes back on a `followup` lane of `inspector.update`. Claude receives only the selected element's revalidated source evidence, the typed question and the last two in-memory exchanges. Answers are capped at INFERRED and cite source. One question runs at a time, with eight per selection and an `ai.timeoutMs` + 10 s deadline. Questions are never cached, persisted or logged. See [ADR 0022](adr/0022-conversational-follow-ups.md) and [usage](inspector-ui.md#follow-up-questions).

Validation on macOS arm64, Node 24.15.0, pnpm 10.33.0 (Node 22.23.2 was not installed): `pnpm check` passed (lint, boundaries, format, typecheck, 364 unit/integration tests, both playground builds and package checks). The full `pnpm test:e2e` run passed 55/55, including the new follow-up journey with the owned Claude CLI fixture. During development, one partial E2E run hit an intermittent Playwright worker `SIGABRT` in unrelated tests. Three later runs did not reproduce it. Live answers were later checked once with synthetic source (see above). The published betas do not include this feature.

The same session also corrected current-scope statements that still listed Vue/Nuxt or unresolved publication policy in `AGENTS.md`, the constitution, the implementation plan, this file and the conversation overview.

## Owner-authorized MIT beta preparation

The owner authorized publication of a public beta, selected MIT, and chose `@sonht113/*` after the original organization was unavailable. Eleven package manifests are prepared at `0.1.0-beta.1`, with public/beta npm metadata, repository links, package READMEs and the root MIT license. The root/playgrounds remain private. npm authenticated `sonht113`, confirming the personal scope owner. Current imports, manifests, tooling filters and setup documentation use this scope; the DevAnalyst product/CLI/configuration identity stays intact. Historical validation/ADR records retain their original scope. Registry publication is not claimed until verified. See [the release procedure](releasing.md) and [ADR 0017](adr/0017-mit-beta-publication.md).

CLI version output now reads installed package metadata instead of a fixed foundation version. Archive checks also validate README/license inclusion, exported targets, rewritten workspace dependencies and exclusion of local configuration/cache artifacts.

Pre-publication validation for `@sonht113/*`: all eleven independent builds, `pnpm check` (361 tests), 60 E2E tests and an isolated archive consumer passed. The consumer verified eleven public imports, private-path rejection, CLI beta version, real React/Vite runtime serving with zero errors and production exclusion. See the release procedure for registry publication status.

**Published:** all eleven `@sonht113/*` packages at `0.1.0-beta.1` were remotely verified with the `beta` tag and MIT license. A fresh public-registry consumer passed the same import/CLI/runtime/production checks without local tarballs or overrides. npm also assigned `latest` to the initial prerelease; its removal attempt returned HTTP 400, so both tags currently point to the beta. No stable version or complete product acceptance is claimed. See [verified release outcome](releasing.md#verified-registry-outcome).

## Vite mapping runtime loading follow-up

Reproduced Vite's `Pre-transform error: Failed to load url /__devanalyst/mapping-runtime.js` at both `/` and `/app/`. The middleware served the runtime correctly, but Vite's import warmup bypassed middleware and tried loading the URL as a file. Client-only `resolveId`/`load` now supply the actual public mapping/Vue runtime exports at the existing URLs, including Vue's relative import. Regression tests capture Vite errors and verify real warmed modules plus HTTP responses; existing endpoint access checks remain in place.

Validation: `pnpm check` passed (361 unit/integration tests, lint/typecheck, four playground builds and package checks), and all 60 E2E tests passed. The actual React playground was also started with its existing configuration on an ephemeral local port: HTML, entry, `App.tsx` and mapping runtime returned HTTP 200, with zero captured Vite errors after client import warmup.

## Owner-requested floating analysis switch

A single floating on/off control now disables all of the tab's hover/selection, page collector and selected analysis, using existing disconnect cancellation for worker/AI subscriptions. Explicit Inspect mode is a panel action/shortcut to avoid confusing selection mode with the master on/off control. Re-enable restores passive hover, reconnects and collects the current route; native cursors, app interaction/HMR and AI consent remain preserved. The control is shared by every integration (four at the time; React/Vite and Next/React after ADR 0020) and resets to enabled on a full reload. See [ADR 0016](adr/0016-floating-analysis-toggle.md) and [usage](inspector-ui.md).

Local validation: `pnpm check` passed (lint, typecheck, 359 unit/integration tests, all playground builds and package checks); `pnpm test:e2e` passed all 60 browser tests, including the single-control/disabled-hover regression. Mobile screenshots were visually checked. An initial aggregate run timed out in the existing AI queue and Next/Webpack production tests; both files then passed standalone (57 tests), followed by the successful full aggregate run. AI cancellation coverage uses the owned mock provider, not live authenticated Claude.

## Owner-requested Japanese playground UI

React, Next, Vue and Nuxt playgrounds now display Japanese navigation, order/status labels, forms, sample data, messages and detail routes with `lang="ja"`. Source literals remain available for Japanese-to-Vietnamese inspection; inspector preferences are independent. Existing framework journeys use the Japanese accessible names and retain HMR/host-behavior checks. See [playground usage](playgrounds.md).

## Owner-requested element flow simplification

The inspector now leads with translation and a compact selected-element flow: rendering guards, display expression/declaration sources, and event outcomes. Technical findings remain collapsed and available for source review. Handler guards no longer become rendering conditions. JSX/Vue display-source extraction and native anchor destinations extend the existing bounded source-only analysis; dynamic/runtime and ultimate API provenance remain explicitly unresolved. See [ADR 0015](adr/0015-element-flow-summary.md), [UI limits](inspector-ui.md) and [follow-up validation](element-flow-validation.md). This does not complete pending product/release work.

Phase 11 was explicitly authorized for Next.js + React, Vue 3 + Vite and Nuxt 4 alongside React + Vite ([ADR 0013](adr/0013-framework-adapters.md)). Vue 3 + Vite and Nuxt 4 were removed on 2026-12-01 ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)); current support is React + Vite and Next.js + React. The complete [18-feature plan](implementation-plan.md) remains required; framework support is limited to [tested configurations](frameworks.md). Earlier phase sections below retain historical delivery context.

## Completed foundation and Phase 02

- Strict TypeScript, package exports/declarations/maps, shared schemas, structured errors/logging, and CLI help/version remain available.
- Vite registers development-only automatic runtime injection and an authenticated `127.0.0.1` bridge. The React fixture starts it through normal `npm run dev`.
- Browser route tracking covers initial state, pushState, replaceState, popstate, and hashchange without terminal-log inference. Queries/history-state/opaque fragments are omitted.
- Connections/disconnections, bounded reconnection, source notices, native React HMR, base paths, port conflicts/fallback, restart/token rotation, graceful shutdown, and credential-free diagnostics are implemented.
- Node workspace access guards enforce allowed paths, sensitive exclusions, canonical containment, file identity/change checks, and size bounds. No file/shell RPC or AI invocation is exposed.
- CLI dev/doctor support configured project startup, production refusal, diagnostics, and signal shutdown. Automatic loading of `devanalyst.config.ts`, editor navigation, and broader CLI utilities remain pending.
- Workspace installation, lockfile importers, root scripts/references, lint/tests, packaging checks, and CI now target seven active packages and the React fixture. No historical application/package source was deleted.

See [Phase 02 validation](phase-02-validation.md) for exact final executed checks. The [Phase 01 snapshot](phase-01-validation.md) remains historical evidence under its previous scope. The earlier documentation-only scope update preserved code/configuration at that time; Phase 02 now implements the separately authorized runtime and operational alignment.

## Completed Phase 03 — Browser Element Inspector

- Passive hover, Alt hover, Alt+Click, explicit Inspect mode and opt-in custom context menu; native app controls and right-click remain functional outside inspection.
- Shadow DOM overlay with multiple client-rectangle highlights, viewport-positioned panel, pin/unpin, close, copy, focus/menu/keyboard controls and system/light/dark styling.
- Bounded visible/Japanese-script text, allowlisted attributes, label candidates and structural DOM metadata. No form values, private/editable subtrees, arbitrary HTML/data/URL attributes, source claims, transport or AI calls.
- Same-origin nested frame and open-shadow content, dynamic React rendering, scrolling/resizing/layout changes, SPA navigation and HMR; loading, copy/error and connection states; full stop cleanup.
- See [Phase 03 validation](phase-03-validation.md) for executed checks and explicit browser/geometry/privacy limits. At Phase 03 delivery source mapping was pending; Phase 04 below adds it. Editor navigation, translation and AI remain pending.

## Completed Phase 04 — Reliable DOM-to-Source Mapping

- Development-only original JSX instrumentation through TypeScript AST/MagicString; authorized file reads, high-resolution source maps, no production or SSR injection.
- Actual committed-node provenance through public React refs/WeakMaps, relative file/range and lexical component evidence, deterministic source IDs and per-DOM runtime identities.
- Nested/reusable/fragment/conditional/list/lazy/memo/class/render-prop/portal fixtures, including an authorized local package outside the Vite app root. Native refs, source semantics and DOM output are compared to an uninstrumented baseline.
- HMR/SPA mapping, revision-aware invalidation including syntax-error edits, bounded diagnostics and explicit UNKNOWN for unsupported/ambiguous/unavailable nodes.
- Existing refs/spreads/custom elements and opaque element transformations are intentionally outside mapped coverage. See [Phase 04 validation](phase-04-validation.md) and [ADR 0006](adr/0006-react-source-mapping.md). At Phase 04 delivery behavior analysis was pending; Phase 05 below adds the bounded engine. Editor actions and AI remain pending.

## Completed Phase 05 — Static Code Analysis Engine

- Node-only `createStaticAnalyzer` with detailed structured findings/graph/diagnostics/metrics and a compatible `Finding[]` adapter. TS/JS/TSX/JSX are parsed and bound through TypeScript without application execution.
- Components/exports, props/JSX relationships, render/visibility/disabled expressions, local/imported/re-exported handlers/callbacks, hooks/state/effects and known React navigation/fetch/Axios patterns carry actual source evidence and distinct VERIFIED/INFERRED/UNKNOWN labels.
- Authorized closed import graph, TypeScript paths/JSONC extends, explicit aliases, canonical cycle handling and configurable resource/cancellation limits. Opaque/dynamic targets and source exclusions stay unknown.
- Workspace policy moves to analyzer with Vite compatibility re-exports; no new browser/bridge RPC, AI call or analysis work in HMR/hover/configureServer. Browser integration tests pass real selected source references to the Node API without changing React state.
- See [Phase 05 validation](phase-05-validation.md), [API guide](static-analysis.md) and [ADR 0007](adr/0007-static-analysis-engine.md). At Phase 05 delivery provider work was pending; Phase 06 below adds the API. Inspector presentation, persistent caching and editor opening still require separate delivery.

## Completed Phase 06 — Claude Code CLI provider API

- Opt-in `createClaudeCodeProvider` implements the existing AIProvider interface plus detailed citations/usage and executable/auth/non-interactive readiness diagnostics. Retains `@devanalyst/*` identity.
- Native CLI 2.1.323 runs with argument arrays, isolated cwd, environment allowlist, no-tools permissions, strict empty MCP, disabled customizations and validated runtime metadata. POSIX process-group cancellation/deadlines, bounded queues/concurrency/context/usage and transient-only retries are implemented.
- Deterministic findings and exact source hashes/ranges form the primary context. Shared workspace guards intersect AI consent; sensitive paths/content are excluded. Output IDs resolve to real evidence, Vietnamese prose is schema-validated, model certainty is capped at INFERRED, and original source/UI text is preserved.
- Actual installed CLI detection and structured auth-error invocation were verified. Both sandboxed and authorized outside-sandbox readiness checks report no available authentication; successful live inference remains unverified. Mocked subprocess integrations exercise structured success/failure behavior without presenting it as live model success.
- See [Phase 06 validation](phase-06-validation.md), [usage](claude-code.md) and [ADR 0008](adr/0008-claude-code-provider.md). Browser result/translation/follow-up UI, persistent cache and editor opening remain pending; Phase 07 below adds background scheduling.

## Completed Phase 07 — Predictive page pre-analysis

- Automatic viewport structural collection, route/hash-path identity, committed lazy component discovery and authenticated server-manifest validation. No DOM text/values or arbitrary file/source/AI requests are transported.
- Shared-module priority queue, cancellable AST worker threads, selected/hovered/interactive ordering, cross-page deduplication, obsolete subscriber cancellation, resource bounds, progressive states and inspector status.
- Dependency-hash-validated in-memory reuse, root/dependency invalidation and conservative topology invalidation. Separate opt-in background Claude consent; only AST uncertainty is eligible and provider failure preserves static results.
- See [usage](preanalysis.md), [ADR 0009](adr/0009-predictive-page-preanalysis.md) and [validation](phase-07-validation.md). Persistent SQLite/layered caches, behavioral/AI result UI and full product acceptance remain pending.

## Completed Phase 08 — Persistent analysis cache

- Worker-owned SQLite in `@devanalyst/cache`, page/component/element scopes, separate code/translation namespaces, provider/model/schema/context keys and generation-checked writes.
- Source/config/hash/missing-import/alias validation across restart, watcher invalidation, explicitly stale UNKNOWN history, bounded eviction/queues and Node inspection/clearing controls. Invalid databases are preserved with memory fallback diagnostics.
- The composition reuses valid AST and AI results without another provider invocation. Source privacy is allowlisted; cache HTTP access/public-output placement is denied.
- See [cache usage](persistent-cache.md), [ADR 0010](adr/0010-persistent-analysis-cache.md) and [validation](phase-08-validation.md). Rich analysis/translation/follow-up UI, editor navigation and release gates remain pending; no authenticated live AI success is claimed.

## Completed Phase 09 — Translation and AI inspector UI

- Compact hover and explicit expanded inspection with original Japanese, independent source-matched Vietnamese translation, scoped deterministic facts and opt-in Claude explanations. Hover never starts inference.
- Component/source provenance, visibility/disabled guards, selected handler/call paths, API/navigation/state/effect evidence and explicit VERIFIED/INFERRED/UNKNOWN semantics. Clickable evidence opens an inline excerpt.
- Per-lane loading/partial/stale/failure/cache indicators, bounded progressive rendering, late-response rejection, HMR/cancellation and persistent translation/selected-explanation reuse.
- Independent copies, call search/confidence filtering, responsive positioning, native keyboard/focus behavior, English/Vietnamese/Japanese chrome and persistent theme/language preferences. Private/runtime text is excluded from provider requests.
- See [usage](inspector-ui.md), [ADR 0011](adr/0011-translation-and-inspector-ui.md) and [validation](phase-09-validation.md). Editor navigation, conversational follow-ups, authenticated model quality and release gates remain pending.

## Phase 10 — Developer experience and configuration

- Owner-authorized Phase 10 retains DevAnalyst identity and React + Vite scope. Trusted typed configuration loads at Vite root with per-mode overrides, inline precedence, strict defaults/validation and actionable safe diagnostics.
- CLI setup/doctor/status/cache/analyze/open reuse existing Node services; normal Vite development automatically manages the bridge. Doctor distinguishes Claude installation/capability/auth status from live inference. Cache administration is offline.
- Configurable physical-key shortcuts, deterministic/AI depth, route/file exclusions, fixed VS Code/Cursor editor launch with shared workspace/position/revision guards and opt-in structured debug events.
- See [reference](configuration.md), [ADR 0012](adr/0012-developer-configuration-cli-editor.md) and [validation](phase-10-validation.md). Native executable fixtures validate exact editor arguments; interactive GUI/Windows behavior and live authenticated inference remain unverified. No commit, publication or later phase is implied.

## Phase 11 — Framework adapters

Historical delivery record. The Vue/Nuxt parts below were removed on 2026-12-01 ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)); the workspace now has nine packages and two apps.

- Eleven active packages and four apps; shared Node services extracted into `@devanalyst/server`, preserving Vite public compatibility reexports and existing Phase 10 changes.
- Concrete source adapter contract, framework-neutral browser registry/UI, separate React-ref and Vue-template/public-directive mapping. Original SFC hashes/ranges, template conditions/events and explicit Composition API evidence feed shared workers, guarded Claude and SQLite.
- Next public custom dev server, Webpack/Turbopack compiler hooks, owner-only compiler IPC and explicit client-only mapping; server component/action execution remains unavailable. Nuxt public module/Vite/listen/page hooks reuse the shared services.
- Native browser tests cover exact source/navigation/pre-analysis/HMR/state/hydration/keyed instances and native production builds check exclusion. See [guide](frameworks.md), [ADR](adr/0013-framework-adapters.md) and [validation](phase-11-validation.md) for actual results, commands and unsupported configurations.
- No commit, push, publication, external service change or later phase is authorized. Live authenticated AI, interactive editor GUI and full product/release completion remain pending.

## Owner follow-up — Interactive hover and commerce playgrounds

- Both active playgrounds (`playground-react` and `playground-next`) provide synthetic commerce workflows with process-local APIs, filters, pagination, guarded edits and approvals, error recovery, CSV export and responsive layouts. The [original validation](hover-playground-validation.md) covered four apps before Vue and Nuxt were removed.
- Hover panels can be entered, scrolled and used without retargeting while pointer/focus stays inside. Short dwell/transfer protection, viewport-constrained height and corrected descendant `pointerleave` handling preserve native actions; AI remains explicitly opt-in and is not dispatched by panel entry.
- The [playground guide](playgrounds.md) covers the mapping, HMR and route controls. See [ADR 0014](adr/0014-interactive-hover-and-commerce-playgrounds.md) for the interaction design. This follow-up does not authorize another phase or release.

## Current product status

As of 2026-12-21, the workspace contains nine `@devanalyst/*` packages and two playgrounds. The Inspector changes since [beta.10](releasing.md#010-beta10) are unpublished.

| Area                                                          | Workspace behavior and evidence                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared services                                               | Both integrations use the same local bridge, message contracts, error handling and structured logging.                                                                                                                                                                                      |
| [React + Vite](adr/0037-vite-7-support.md)                    | Vite `^7.1.0` or `^8.3.5` on a standalone local HTTP loopback server. HTTPS and middleware mode remain unsupported.                                                                                                                                                                         |
| [Next.js + React](frameworks.md)                              | The custom development server supports webpack and Turbopack. Mapping covers client code. The Inspector cannot observe server component or server action execution.                                                                                                                         |
| [Browser inspector](inspector-ui.md)                          | Compact previews and the developer workspace share source translations. Overview shows the selected control’s state and conditions. Business keeps the selected step in view beside or above its source preview.                                                                            |
| [React source analysis](adr/0055-selected-action-evidence.md) | JSX locations distinguish uses of the same component. Static evidence traces supported conditions, callbacks, state changes, API calls and navigation. Runtime outcomes remain unverified.                                                                                                  |
| [AI providers and Chat](adr/0066-task-provider-routing.md)    | AI is opt-in. Developers can choose Claude Code or Codex and a model per task. Automatic fallback uses only enabled providers. Chat uses the selected element. [Step-specific Chat](#deferred-ai-work--2026-12-21) remains deferred.                                                        |
| [Translation privacy](adr/0044-runtime-translation-button.md) | With AI enabled, permitted Japanese source texts are translated automatically by default. DOM matching uses digests. Sending visible Japanese text requires `ai.translateRuntimeText` and a click on **Translate this text** (200 characters maximum). Runtime translations stay in memory. |
| [Pre-analysis and cache](persistent-cache.md)                 | Route-aware scheduling, AST workers, hash checks and file watchers support memory and SQLite reuse. [Windows benchmarks](beta9-performance.md) cover React + Vite inspection latency, multiple tabs and HMR.                                                                                |
| [CLI, configuration and editor](configuration.md)             | Typed settings cover shortcuts, depth, exclusions and diagnostics. The CLI supports setup, doctor, status, cache, analyze and open. Workspace and revision checks guard navigation to VS Code, Cursor and Zed.                                                                              |

### Verification to date

- [Live Claude Code](#owner-requested-live-claude-connection--2026-12-05) returned a cited explanation and follow-up on a synthetic Vite app. [Live Codex](beta9-codex-validation.md) covered eight React + Vite scenarios and four Next.js App Router scenarios per bundler using workspace plugins and demo APIs.
- The [December 21 regression run](#shared-source-translations--2026-12-21) passed lint, typecheck, builds for both apps and checks for all nine packages. It recorded 634 passing unit and integration tests, 11 skipped, 102 passing Chromium tests and 10 passing React example tests. Provider tests used controlled CLI fixtures.

## Retained historical work and usage

Phase 11 reactivated `packages/next-plugin` and the Next app with real implementation and verification, and added `server`. The Vue/Nuxt packages and apps added at that time were removed per [ADR 0020](adr/0020-remove-vue-and-nuxt.md). Lockfile importers and workspace targets include only the nine libraries and two apps.

Historical `tests/unit/boundaries.test.ts` and `tests/e2e/playgrounds.spec.ts` remain preserved and excluded; the active boundary checker and `frameworks.spec.ts` cover current behavior. Further frameworks remain unauthorized. Deleting unrelated or completed source still requires explicit owner approval.

## Remaining delivery gates

These checks cover specific applications and scenarios. Full source mapping, provider security and release readiness still require evidence against the [F01–F18 acceptance criteria](implementation-plan.md#required-feature-coverage) and [Definition of Done](implementation-plan.md#definition-of-done).

- **AI quality.** Business reviewers still need to validate the answers. Live Codex quality on the npm packages remains unverified. AI work beyond coding P2 is paused by owner decision.
- **Performance.** Measure whole-project cache behavior, latency and resource use. The [multi-tab results](beta9-performance.md#vòng-hai--nhiều-tab) cover specific fixtures. The cached response target remains below 100 ms.
- **End-to-end coverage.** Extend accessibility and failure recovery checks, including disconnects and source changes during analysis. Verify opening an installed Cursor editor. The [macOS checks](#owner-requested-hover-delay-code-colors-and-editor-lookup--2026-12-15) opened VS Code and Zed directly and used a fixture for Cursor.
- **Release.** Recheck production exclusion, executable documentation, package contents and npm access for all nine MIT packages under [`@devanalyst/*`](adr/0061-npm-organization-scope.md) before the next release. Each publication and any later phase require separate owner authorization.

## Future Roadmap

Angular, Svelte and further integrations require separate owner authorization. Phase 11 does not automatically begin subsequent work.
