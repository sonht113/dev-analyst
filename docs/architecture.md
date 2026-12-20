# DevAnalyst architecture

[ADR 0054](adr/0054-hybrid-business-analysis.md) records the agreed direction for Hybrid business analysis. The [master plan](master-plan.md) separates future scope, including manual runtime recording, from the implemented architecture described here.

The standalone Japanese React consumer now uses feature components and hooks for dashboard, catalog, orders and checkout, with a separate application shell and lazy route pages. It remains outside the active workspace and consumes npm packages; see [ADR 0039](adr/0039-react-ja-feature-architecture.md) and its [architecture/test guide](../examples/react-ja/README.md).

The nine packages use the npm organization scope `@devanalyst/*` ([ADR 0061](adr/0061-npm-organization-scope.md)). The MIT license, DevAnalyst product name, `devanalyst` CLI, `devanalyst.config.ts`, package directories and runtime boundaries stay unchanged. [Release records](releasing.md) retain the names originally published.

The [floating analysis switch](adr/0016-floating-analysis-toggle.md) coordinates browser inspection and tab-owned analysis through the existing bridge lifecycle. Off releases DOM observation/selection, cancels/disconnects that client's work and stops its page collector; on reboots the collector and authenticated connection for the current route. Browser lifecycle suspension remains independent of the user's enabled state.

The owner-requested [element flow summary](adr/0015-element-flow-summary.md) keeps translation and selected rendering/value/event outcomes in the primary inspector view, with full evidence in collapsed details. Bounded lexical display-source findings share the existing analyzer/worker/cache contracts; handler guards remain separate from rendering guards. See [UI behavior and limits](inspector-ui.md).

Phase 11 explicitly added Next.js + React alongside React + Vite. [ADR 0013](adr/0013-framework-adapters.md) supersedes the prior React-only rule for that target. Vue 3 + Vite and Nuxt 4 support was removed on 2026-12-01 ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)). Support remains bounded by the [verified framework guide](frameworks.md).

## Active package boundaries

| Package                   | Responsibility                                                                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `@devanalyst/core`        | Browser-safe contracts, validation, framework IDs/capabilities, evidence and logging                                                          |
| `@devanalyst/inspector`   | Shared native browser UI/route runtime, neutral origin registry                                                                               |
| `@devanalyst/analyzer`    | Guarded source reads, concrete FrameworkAdapter contract, independent JSX mapping and bounded source analysis                                 |
| `@devanalyst/server`      | Actual development host contract, authenticated bridge, mapping registry, queue, selected analysis, AI/cache/editor/configuration composition |
| `@devanalyst/vite-plugin` | Real Vite lifecycle/HTML/transforms/watchers and compatibility reexports                                                                      |
| `@devanalyst/next-plugin` | Public Next dev server and Webpack/Turbopack loader integration, client bootstrap                                                             |
| `@devanalyst/ai`          | Claude Code and Codex CLI routing, isolation and guarded evidence context                                                                     |
| `@devanalyst/cache`       | Worker-owned SQLite, framework/policy/hash identity, invalidation                                                                             |
| `@devanalyst/cli`         | Setup/doctor/status/dev/cache/analyze/open; dev/project doctor remain Vite-specific                                                           |

Active applications are `playground-react` and `playground-next`. Other historical tests remain excluded. All Node integrations supply real host middleware, bound HTTP server, source watchers and teardown through `DevelopmentHost`; no fake Vite object or private browser framework runtime is used.

```mermaid
flowchart BT
  Vite[vite-plugin] --> Server[server: Node services]
  Next[next-plugin] --> Server
  Server --> Inspector[inspector: browser assets]
  Server --> Analyzer[analyzer: guarded source/worker]
  Server --> AI[ai: Claude Code and Codex]
  Server --> Cache[cache: SQLite worker]
  Cache --> Analyzer
  AI --> Analyzer
  Inspector --> Core[core: browser-safe contracts]
  Analyzer --> Core
  CLI[cli] --> Vite
```

Source adapters are pure bounded compiler functions. React + Vite and Next.js share the public-ref JSX mapping strategy. Watcher notifications demote obsolete provenance through the shared authenticated protocol.

Next maps the JSX it compiles for the browser ([ADR 0026](adr/0026-next-browser-module-graph.md)). Its compiler subprocesses use an owner-only Unix socket on POSIX or an [authenticated named pipe on Windows](adr/0040-native-windows.md) for a revision-checked authorized transform, with strict request shape, connection/frame/work bounds and cleanup. This is not a browser source-read RPC. Public Next request handling owns native upgrades; DevAnalyst owns its separate authenticated bridge. Server Components and Server Actions never acquire browser execution claims. Full limits and startup examples are in [frameworks](frameworks.md).

## Phase 02 local bridge

The Vite plugin applies only to development serve, with final resolved production checks. It injects a small same-origin module, registers guarded bootstrap/module middleware, starts a separate loopback WebSocket server asynchronously after the host starts listening, and subscribes to allowed file changes. It does not return analysis work from startup or HMR hooks.

Vite's client `resolveId`/`load` hooks also provide the instrumented mapping runtime import from the explicit public inspector export. This supplies real module code during Vite pre-transformation, which bypasses HTTP middleware; a local URL marked external alone is insufficient. Existing runtime URLs, base paths and guarded HTTP serving remain unchanged. SSR, disabled integrations and production do not use this loader.

A fresh 256-bit token is returned through a no-store bootstrap response and offered as a WebSocket subprotocol credential. Upgrade checks require a loopback network peer, allowed Vite Origin, exact bridge Host/path, and constant-time token verification. Only the public protocol is negotiated. No credentials appear in URLs, HTML, shipped module source, logs, public snapshots, or persistence. There is no browser file-read or shell RPC.

The browser reports pathname and supported hash-route path from initial state, pushState, replaceState, popstate, and hashchange. It omits query strings, opaque fragments, history state, and input values. Node keeps per-connection route snapshots in memory and acknowledges validated updates. Routes are browser metadata, not verified source behavior and not terminal-log inference.

Reconnection uses bounded backoff/jitter and refetches bootstrap for rotated tokens/ports. Page suspension/resumption, offline failure, explicit stop, owned-history restoration, heartbeat, frame/rate/connection/buffer limits, and bounded source-event queues protect the host workflow. Vite restarts may configure a replacement before the predecessor closes, so cleanup is generation-specific. See [ADR 0004](adr/0004-vite-local-bridge.md).

Current transport supports standalone local HTTP Vite 7.1+ and 8.3.5+; HTTPS and middleware mode report unsupported-feature diagnostics without failing the host. CSP must allow the selected loopback WebSocket port. This is an explicit current limitation, not a claim that all React + Vite product requirements are complete.

## Browser and Node.js separation

The browser inspector owns delegated pointer/keyboard interactions, local DOM metadata, client-rectangle highlights and a floating panel inside Shadow DOM. Initial hover previews are click-through. Deliberate panel entry enables controls and holds the selection for scrolling and text selection ([ADR 0014](adr/0014-interactive-hover-and-commerce-playgrounds.md)). A plain click can switch an open preview or pinned panel to a different mounted component while preserving host interaction ([ADR 0064](adr/0064-hover-preview-click.md)). Alt or explicit Inspect mode activates detailed inspection. It preserves application text and normal interactions, handles scrolling/resizing, SPA/HMR, loading/error/disconnected states and light/dark/system themes. [ADR 0005](adr/0005-browser-element-inspector.md) records the owner-requested delivery order and the native DOM/CSS UI exception to the proposed React/Tailwind stack.

The optional [IDE layout](inspector-ui.md#ide-preview) docks over the application viewport. Developer mode presents Overview, Business, Source and AI Chat. [ADR 0052](adr/0052-business-flow.md) describes the local diagram built from component controls, separate action paths and source-linked outcomes. Tester mode requests the component's test cases and matches verified JSX positions locally to sort them, preserving the indexes used for AI requests. Both modes share display and provider controls. The server passes the layout with the existing display configuration. Only role and window preferences are saved under `devanalyst.ide.v1`.

Phase 07 sends bounded structural metadata and verified JSX IDs to the authenticated local Node bridge. The browser keeps DOM text local by default. Pressing **Translate this text** with `ai.translateRuntimeText` enabled can send a single visible Japanese text to the local bridge for translation ([ADR 0044](adr/0044-runtime-translation-button.md)). DOM metadata carries a timestamp, source status `VERIFIED` for current safe JSX provenance or `UNKNOWN` with a reason, and no persistent cache. Extraction is bounded, uses an attribute allowlist, skips values/editable/private/hidden contents and does not collect HTML or arbitrary URLs. Native associated-label text is a candidate, not a complete accessible-name implementation. Open shadow roots and accessible same-origin frames are observed within bounded discovery limits; parent-document load capture attaches loaded frame documents before their first interaction, while general subtree discovery remains debounced; cross-origin frames and closed roots remain opaque. Teardown restores listeners/timers/observers and removes only the inspector host. The panel shows source origin/range and lexical owner when available. The Node engine provides behavioral source facts; Phase 09 projects selected evidence and independent translation into compact/expanded inspector modes.

Node.js owns workspace-contained source reads, AST analysis, subprocesses, scheduling, persistent SQLite caching, and editor-opening controls. Each concrete framework integration owns automatic development-only startup and shutdown. Browser packages must not import Node.js modules or Node-only workspace packages. Validate messages and authorized workspace access before dispatching work.

## Task models

[ADR 0062](adr/0062-task-model-settings.md) defines the per-provider model menu. The authenticated bridge carries validated menu indexes and a settings revision. The server chooses a model for each task after routing to an enabled CLI, including fallback. A new task selection cancels obsolete work for that task. Translation, selected analysis and background cache keys include the resolved destination. All tabs share the server session. Reviewed submissions retain their explicit model.

## Reviewed source edits

[ADR 0060](adr/0060-edit-filter-jsx.md) permits a selected JSX container or component definition with supported form controls after AST validation. The same checks cover the server-resolved enclosing declaration in Component context. Automatic analysis and related code retain their form exclusions. When a valid preview has no additional references, the inspector switches to Selection and announces the change.

[ADR 0053](adr/0053-edit-targets.md) adds quick entry from the compact panel and explicit target selection. The first local context preview requests a bounded worker lookup. The browser supplies the mapped parent identity and instance position when available. Only the server binds eligible source ranges to session-local target IDs. A change of context only affects reference snippets. A change of target replaces the writable range. The local preview reuses the inspector syntax renderer on expansion, preserving the exact snippet and displaying line numbers through CSS. Each copy button writes its own source excerpts to the clipboard on explicit activation, excluding generated headings and line numbers.

[ADR 0045](adr/0045-reviewed-source-edits.md) adds opt-in editing for an expanded selection. The server binds a proposal key to analysis targets and source hashes. [ADR 0046](adr/0046-coding-model-effort-context.md) adds selection, component and related-code previews on the authenticated bridge. The AI package reads the target and checked references through the same guarded range reader. Coding requests pin an allowed model and effort for one provider. The CLI returns a structured replacement for the target under the existing read-only restrictions. The analyzer checks the resulting module syntax. [ADR 0047](adr/0047-in-page-source-review.md) embeds the loopback review origin in a modal dialog. Nonce-bound scripts signal progress and display state. Removing the pending frame aborts the proposal. The isolated frame keeps the single-use decision key, checks interaction and submits approvals to its own origin. A small notification retains the last undo action after HMR. The server rechecks the target and performs a same-directory replacement on approval. Undo checks the complete post-edit content. Pending edits and undo data live in memory for up to five minutes.

[ADR 0051](adr/0051-diff-refinement.md) adds a shared line model for inline and side-by-side review. The frame can request another version using its current opaque key on the review origin. Node reuses the original grant and checked references, validates the latest draft and replaces the decision key only after delivery and a fresh source check. The selection budget and first proposal expiry remain in force. The frame holds the displayed instructions in memory. Only the current instruction and active draft accompany the original source context on each refinement. The server retains up to eight validated drafts per review in memory. Comparing against another draft locks approval. Restoring a draft reuses the preview and acknowledgement protocol, rotates the key and returns to the complete original-to-draft diff before approval.

## React mapping and deterministic analysis

Phase 04 implements original `.tsx`/`.jsx` instrumentation in the development client transform. The analyzer uses TypeScript AST and MagicString edits/source maps; Vite uses guarded workspace reads and refuses upstream-modified source. Supported intrinsic JSX receives a public ref callback that registers committed DOM nodes in a browser WeakMap. Keys, application refs, children, hooks and event expressions are preserved. No source attributes, selectors or Fiber fields are used. [ADR 0006](adr/0006-react-source-mapping.md) defines the origin envelope. [ADR 0038](adr/0038-hover-coverage-api-first-actions-and-layout-translation.md) extends it to supported refs and spread props. Custom elements and opaque factories remain outside that envelope.

Compiler records contain relative file/one-based range, lexical component evidence, stable module/component/element identifiers and a content revision. Runtime node IDs distinguish repeated rows without collecting business keys or props. HMR disposal/prune and generation-matched watcher invalidations mark stale source UNKNOWN, including syntax-error edits while old DOM remains visible. Local packages are eligible only within explicitly configured workspace includes. Source modules and browser registry/diagnostics have explicit size/count limits. Node exposes `api.getMappingDiagnostics()` without source text; the browser metadata snapshot carries the resolved mapping. See [Phase 04 validation](phase-04-validation.md).

Phase 05 adds `createStaticAnalyzer().analyzeDetailed()` and the existing `Finding[]` adapter. The engine reads a bounded authorized module graph, uses a closed in-memory TypeScript host for configuration/resolution/binding, and emits source facts for props/relationships, lexical guards, callbacks, hooks/state, navigation, fetch/Axios and effects. It executes no application/config code. Unknown targets remain unknown; static verified references never prove runtime execution. The shared Node workspace policy now lives in analyzer, with a compatibility re-export in Vite, avoiding circular dependencies. Source policy, graph/trace limits, explicit aliases, JSONC config handling, source hashes and diagnostics are detailed in [ADR 0007](adr/0007-static-analysis-engine.md) and the [API guide](static-analysis.md).

The standalone Phase 05 API does not dispatch browser analysis RPCs. Phase 07 adds bounded structural indexing messages and schedules analysis in worker threads; hover/startup/HMR never await AST work. The existing source mapping and React behavior are preserved. Source/graph results remain local unless a caller explicitly enables and invokes the Phase 06 provider with permitted paths. Phase 09 adds selected result presentation under the existing source and provider policies.

Each significant finding includes type, explanation, confidence, source evidence when available, analysis timestamp, and cache status. Use `UNKNOWN` when evidence is unavailable. Stale results cannot claim verified current behavior. Schema validation alone does not verify source facts.

## Claude Code CLI, pre-analysis, and cache

In beta.8, each dev server owns one shared AI router. It enforces provider consent, manual choice, bounded failover and recovery across translation, QA, explanation and background lanes. A [coding request](adr/0046-coding-model-effort-context.md) shares the queue and deadline but pins the selected provider for the entire request. [ADR 0043](adr/0043-cli-provider-routing.md) defines the macOS sandbox, session lifecycle and cache boundaries. [ADR 0048](adr/0048-windows-codex.md) adds the Windows x64 launcher with a restricted token, low integrity and a single-process job. [ADR 0049](adr/0049-codex-direct-launch.md) covers direct execution, bounded in-memory reuse, file identity checks and separate evidence of login and inference. [ADR 0050](adr/0050-codex-diagnostics.md) defines version checks per platform, sanitized Node diagnostics and the optional Vite doctor probe.

Claude Code CLI remains the primary AI integration for complex explanations, Japanese-to-Vietnamese or Japanese-to-English translation, call-chain summaries, and follow-up questions. AI access is opt-in with explicit permitted paths and disclosure of provider transmission. Enforce read-only execution through runtime controls, not prompts alone. Detect installation/authentication/quota failures; use supported non-interactive invocation without shell interpolation, validate output, and support cancellation/timeouts.

Phase 06 implements `createClaudeCodeProvider` in the existing AI package. A native CLI policy for releases that advertise the required restricted options ([ADR 0024](adr/0024-claude-cli-capability-check.md)) runs in an isolated temporary cwd with argument arrays, an environment allowlist, safe/restricted mode, no shell/file tools, strict empty MCP and disabled customizations. It accepts only schema-return StructuredOutput capability, validates stream metadata and strict Vietnamese payloads, resolves citations to real AST evidence and caps model prose at INFERRED. Context is reread through the shared workspace policy with AI consent intersection, canonical exclusions, hashes/ranges and secret checks. Process groups, bounded concurrency/queues, output/context/token budgets, cancellation, deadlines and transient-only retries protect lifecycle work. See [ADR 0008](adr/0008-claude-code-provider.md) for the trusted CLI/admin boundary and [usage](claude-code.md) for transmission/compatibility controls. Auth status alone does not prove inference/SDK entitlement. A live probe and a live selected explanation succeeded on 2026-12-05 with 2.1.337 ([ADR 0023](adr/0023-claude-cli-2-1-337-compatibility.md)). No browser AI RPC is added. Phase 07 additionally permits automatic source transmission only with `preanalysis.backgroundAI: true` and the existing enabled/path consent.

Phase 07 implements route-aware pre-analysis; see [ADR 0009](adr/0009-predictive-page-preanalysis.md) and [usage](preanalysis.md). A sliced browser collector and authenticated structural protocol feed a bounded, deduplicating module queue. Cancellable AST workers isolate CPU work from Vite; guarded dependency hashes validate per-server memory reuse. Node snapshots expose components/related files; browser/inspector expose progressive statuses. Optional source-backed Claude uncertainty jobs retain Phase 06 controls and need separate background consent. Phase 08 supplies persistent SQLite beneath memory reuse.

Route-aware pre-analysis identifies relevant React sources, runs deterministic analysis, prioritizes selected/hovered/visible interactive elements, queues eligible AI work, and streams incremental results. Deduplicate requests, bound depth/concurrency/queue/memory, cancel obsolete work, and keep rendering/HMR responsive. Do not invoke Claude on every hover or scan the repository by default.

Layered caches cover pages, components, elements, translations, and mapping. Keys account for project/route, source/dependency hashes, schema, provider/model, language, and runtime context where needed. Require targeted source-change invalidation, stale-while-revalidate with stale labels, migrations, corruption recovery, size limits, and no persisted sensitive runtime values. Measure the cached-response target below 100 ms under documented conditions.

The SQLite worker [redacts static password evidence](persistent-cache.md#privacy-limits-and-recovery) on its validated write copy before the privacy check, checksum and serialization. Affected findings and graph edges keep their source coordinates with `UNKNOWN` confidence. Reads still validate the stored data and reject corruption.

## Phase 09 translation and inspector presentation

Overview places an interactive JSX tree between the selected translation and the grouped component texts. The browser keeps the original tree while navigating descendants. It matches declaration coordinates along the mapped owner chain, scanning up to 1,500 elements and offering at most 32 matching public roots per interaction. Position numbers describe local DOM order. Preview outlines stay local. Choosing a verified root goes through the existing explicit inspection path, and file buttons use guarded editor navigation. Tree rows without a live match keep the existing selection. While pinned, clicks on text within the inspected component's DOM boundary select its containing JSX element and move the dashed outline. The solid outline tracks the exact element that opened the panel, independently of the larger component boundary. The browser keeps that boundary for subsequent clicks until the user changes scope or leaves detailed inspection. Both views use the same source traversal, language cache and local visibility checks. The controls projection appends bounded source labels and tree rows after the controls so returning from QA preserves case indices and active drafts. The browser joins normalized text digests to prepared entries for the current language. Fragment digests and numeric substitutions remain local. A partial translation is identified separately from source-backed behavior findings. See [inspector behavior](inspector-ui.md).

[ADR 0011](adr/0011-translation-and-inspector-ui.md) extends the native Shadow DOM UI without a framework migration. Separate browser client/panel modules receive closed progressive translation/analysis/AI updates. Node maps registered current JSX sites, projects bounded selected handler/call reachability and streams source facts before optional model explanations. The IDE places AI explanations in Business and AST findings in Source. Business uses independent disclosures for explanations and flows. They stay mounted across inspection updates. AI Chat and Business share a loading indicator that follows the active request and respects reduced motion. Classic source details use two separate sections. AI prose is at most INFERRED. Source declarations never prove execution. Inline evidence expands relative-file/range excerpts without an editor or file-read RPC.

The [IDE compact preview](inspector-ui.md#chế-độ-gọn-trong-ide) reuses the bounded component controls projection. The browser scopes actions by verified JSX coordinates, links effects to guards by declaration digest and joins prepared translations locally. Source conditions use the shared deterministic guard descriptions. The Business action index groups controls by owner declaration and searches original and prepared labels, handler names and source-backed destinations locally. Previewing a purpose only reads the existing tab cache for the matching expanded selection. Hover never dispatches an AI request. The chat shortcut explicitly expands the selection. Classic retains its component summary.

Source-matched translation uses text digests from the browser and bounded static JSX literal descriptors on the Node side. With AI consent and `ai.autoTranslate` enabled, opening a screen prepares translations from permitted source files. Hover uses glossary, cached translations and source facts. The **Translate this text** button requests a translation for one visible Japanese runtime text when `ai.translateRuntimeText` is enabled. The result appears in the expanded Overview translation box. Private and control text stay local. Selected provider work retains Phase 06 controls, and background explanations require separate consent. See [ADR 0027](adr/0027-component-flow-popup.md) and [ADR 0038](adr/0038-hover-coverage-api-first-actions-and-layout-translation.md).

Independent worker-owned SQLite namespaces cache source-matched translation and selected source-only explanation with hashes/dependency topology, policy, model and schema identity. Browser historical reuse is UNKNOWN/stale until checked; source invalidation blocks late updates, cancels jobs and demotes old facts. Queue/message/item/memory/deadline bounds protect rendering and HMR. English/Vietnamese/Japanese chrome, system/light/dark themes, keyboard controls, copy/filter/search and viewport-bounded modes are described in [usage](inspector-ui.md). Only display preferences persist in browser storage; Node plugin cache clear also invalidates inspector memory. Phase 10 supplies guarded editor navigation; conversational follow-ups remain later work.

## Build and contract conventions

Libraries currently use ESM exports and TypeScript project references, emitting declarations and source maps. Relative TypeScript imports use `.js`; internal dependencies use `workspace:*`. Shared TypeScript settings retain strict checking, exact optional properties, unchecked-index protection, and declaration checking.

Phase 08 owns SQLite in a dedicated cache worker and injects persistence hooks into the analyzer queue without an analyzer-to-cache dependency cycle. Cache uses the lightweight public analyzer workspace export; Shared server services compose the cache and provider. Source hashes, missing candidates and canonical alias resolutions validate current results across restarts; stale historical findings are UNKNOWN and never attached as current evidence. See [ADR 0010](adr/0010-persistent-analysis-cache.md) and [usage](persistent-cache.md).

The server package composes runtime assets, analyzer, cache and AI; framework packages provide host lifecycle and mapping hooks. CLI ships with the matching Vite integration. Existing configuration, versioned events, error serialization, and structured logger are reusable foundation work. Syntactic path schemas alone are not filesystem isolation. Phase 02 adds internal Node workspace access with includes/excludes, canonical containment, symlink/identity/change checks, and bounded reads. This does not implement an AI subprocess sandbox or expose those reads over the bridge.

Workspace globs, lockfile importers, scripts, TypeScript references, lint/test/package checks and CI select nine packages and two applications. Unrelated historical tests remain preserved and excluded. Use [testing](testing.md) for current commands and [progress](progress.md) for retained inventory.

## Production and release acceptance

Phase 02 tests verify that actual Vite/React production builds exclude browser runtime injection, bridge endpoints/credentials, and leaked local paths. Future inspector and AI implementation must preserve production exclusion. DevAnalyst failures must not crash or block the host app. Require keyboard/accessibility coverage, editor navigation to VS Code/Cursor, configuration/diagnostics, privacy controls, error recovery, and measured performance.

The [implementation plan](implementation-plan.md) and its Definition of Done cover every required feature. React + Vite product completion requires working runtime features, integration/E2E evidence, documentation, and npm release preparation. Follow the [organization release procedure](releasing.md#npm-scope-migration) after explicit owner authorization.

## Future Roadmap

Angular, Svelte and further integrations remain outside the authorized scope. No subsequent phase or publication is implied.

## Source tools and project terminology

[ADR 0041](adr/0041-source-tools-and-project-terms.md) extends the component request with two optional projections. The controls projection follows descendants up to route boundaries and joins possible follow-up actions through state declaration fingerprints. The impact projection uses the client's active and retained screen analyses, with up to eight runs in the shared memory cache. Both projections apply content filtering, a 500-item limit and bridge frame limits. Reopening a tool requests its projection again. The browser holds the API search string, generates up to 200 suggested cases, and copies only on explicit action.

[ADR 0042](adr/0042-manual-qa.md) describes the shared, deterministic manual case generator. The browser owns notes and result status. An optional rewrite uses the component request with a separate request ID, the delivered snapshot ID, ordinal and display language. The server regenerates the selected case from that client's retained controls and validates source access. It sends only the selected source-derived facts to the read-only provider. Suggestions are transient and marked INFERRED.

The bridge loads the optional glossary before accepting connections. Screen preparation resolves local translations before consulting persistence or scheduling the provider. Selected source translation includes the matched term's translation in its cache fingerprint. Changing glossary contents requires a server restart.

## Component hover card

Plain hover describes and outlines the component that declares the hovered JSX; explicit selection describes the exact element. The mapping registry resolves the component boundary from source ownership ([ADR 0025](adr/0025-component-hover-card.md)).

The popup content is prepared when a screen opens ([ADR 0027](adr/0027-component-flow-popup.md)). The server collects the mapped files of the page index, runs `analyzeScreen` once in the analysis worker and keeps the result in memory until a source changes. `component.request` selects one component from that result. A separate queue translates the screen's source texts through the AI provider when `ai.enabled` and `ai.autoTranslate` allow it, stores them in SQLite, and pushes them to the browser by text digest. Each tab has one target language, and results, failures and cache records are separate per language ([ADR 0029](adr/0029-translation-language.md)).

Component facts also carry the operands of combined conditions and the `moment` of each action effect, which the popup uses for its summary and grouping ([ADR 0031](adr/0031-popup-summary-and-grouping.md)). Plain hover opens the card after `inspector.hoverDelayMs`; nothing is selected or requested during that wait. `code-view` splits source excerpts into colored DOM text nodes without changing them ([ADR 0030](adr/0030-hover-delay-code-view-editor-lookup.md)).

The first batch of page elements can arrive after a hover. Replacing the page index keeps the active component request. A new hover supersedes it, and route invalidation clears the browser request and its deadline. The client allows 15 seconds per attempt, retries one unanswered request, then offers a manual retry.

The analyzer follows shorthand properties of a single returned hook object using the TypeScript value symbol. Effects retain separate guards and payloads for branches sharing an endpoint. An optional `dynamicLabel` on actions and conditions carries the JSX start position and up to eight source literals. The browser matches a visible label locally by verified file, position and exact text. Only the rendered card receives the match, so cached component facts can be reused across instances.

## Interactive hover follow-up

The inspector anchors the card by its nearest edge and reserves the available compact height while the first component result is pending. A ResizeObserver measures the inner content independently of the scrolling panel. The outer panel limits its size to the available space. Closing cancels inspection immediately and makes the panel inert during the fade.

The minimized IDE title bar tracks its own viewport position until restore. Moving it leaves the saved floating frame and dock settings unchanged.

Moving a pinned card with its handle switches placement to viewport coordinates for that pin session. The handle captures the active pointer and accepts arrow keys. CSS clamps the translated card to an eight-pixel inset using its current size as results arrive or the viewport changes. Selection and highlighting continue to follow the inspected element. Coordinates stay in the overlay and are discarded on unpin or close.

The development server exposes four fixed Fontsource WOFF2 assets (Inter and JetBrains Mono, Latin and Vietnamese) through the same request checks as the browser modules. The injected bridge registers namespaced font faces for the lifetime of the runtime. Shadow DOM styles select them and the browser loads subsets on demand from the application origin.

[ADR 0014](adr/0014-interactive-hover-and-commerce-playgrounds.md) adds deliberate panel entry, a bounded target dwell/transfer corridor, pointer/focus hold, internal scrolling and viewport-constrained placement. Passive previews stay click-through; hover/focus do not start AI. Explicit selection/pinning and stale-source guards remain independent. Realistic [commerce playgrounds](playgrounds.md) provide actual local APIs and UI workflows within each native app, without new workspace packages or dependencies.

## Selected action evidence

The IDE Source path and Business diagram consume the same local controls projection. Both match the currently mapped JSX range. The separate file analysis retains its original scope and the projection grants no AI access. A parent match and a one-to-one correspondence between unconditional JSX sites and mounted instances are required for positional selection. Unresolved distinct sites fall back to the component definition with an ambiguity count. Prop traversal stops when an intervening component has multiple candidate sites or a later spread can replace a binding. Stale inspections suppress the path.

[ADR 0063](adr/0063-flow-source-preview.md) describes the on-demand source preview. The analyzer records enclosing ranges separately from AI excerpts. The browser identifies a step by its controls snapshot and ordinals. Node checks the view, reads the selected ranges under workspace policy and verifies source hashes before returning bounded snippets to that client. Expanding a truncated snippet repeats those checks and transfers the complete block in frames for that request.

Symbol lookups belong to a single TypeScript program. Guard and guarded-child indexes live for one screen analysis. Each setter retains its own evidence. Sibling counting checks current ref bindings without copying every sibling's source ranges. Local inspection of an already prepared result revalidates the dependency hashes, missing candidates and aliases in batches of at most four per validation. It skips the duplicate queue subscription on a valid local hit. A failed check reports stale data and requests a refresh. AI sessions keep the subscription for follow-ups. See the [beta.9 benchmark](beta9-performance.md) for measurements and limits.

[ADR 0058](adr/0058-first-inspection.md) allows a one-time warmup of the file and screen workers on an eligible authenticated route. Background screen preparation combines adjacent index batches. Explicit inspection stays immediate. Each tab skips redundant queue boosts for completed revisions.

[ADR 0059](adr/0059-hmr-index.md) describes the HMR update path. A bounded check of previously indexed sites complements viewport discovery. Edits invalidate evidence immediately. The queue prioritizes the new binding and combines background rebuilds of importers during a burst of saves.

### Scoped evidence for selected AI actions

[ADR 0056](adr/0056-selected-ai-context.md) links expanded inspection and Chat to the selected control in the bounded screen analysis. Node resolves structural placement and supplies permitted, hash-checked excerpts. Cache identity includes placement and the evidence ranges. The in-memory explanation cache and SQLite use the same key builder, so a different discovery order for the same unresolved imports preserves reuse. The browser receives no file-reading capability. The AI permission and source-edit settings remain independent.
