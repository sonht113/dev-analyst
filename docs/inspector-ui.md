# Translation and AI inspector

The floating inspector is shared across the [tested framework integrations](frameworks.md) and injected only during development. For React + Vite, register `devanalyst()` alongside the React Vite plugin.

Use the single floating **DevAnalyst · Analysis on/off** button at the bottom right to disable or enable DevAnalyst for this tab. In Vietnamese its labels are **Phân tích bật / Phân tích tắt**. Off closes the panel and highlights, stops all hover/selection and page collection, and disconnects the tab's bridge so its pending analysis subscriptions are cancelled. Ordinary application cursors, clicks, typing, navigation and HMR continue. Only the floating switch remains visible; it works with mouse, Enter or Space. Turning it back on restores passive hover previews and reconnects to analyze the current route without reloading the app or requiring Inspect mode. The choice survives SPA navigation and connection/lifecycle events within this document; a full reload starts enabled again. The **Inspect** action under **More options** in the details view and configured shortcut still activate explicit element selection while analysis is on. See [ADR 0016](adr/0016-floating-analysis-toggle.md).

- Rest the pointer anywhere on a component for 2 seconds to see how its **component** works, for child and parent components alike. A dashed outline marks the component. A small ring next to the pointer shows the wait; moving away, clicking or Escape cancels it, and `inspector.hoverDelayMs` changes it. A gap between components belongs to their parent. Move into the popup to scroll, select text, pin it or open the declaration. See [What the popup shows](#what-the-popup-shows).
- Alt+hover (Option+hover) shows the same card at once and outlines the exact element that Alt+Click would select.
- Alt+Click (Option+Click on macOS), or activate inspection with Alt+Shift+I and press Enter on the focused element, for pinned detailed analysis. The host handler does not run during this explicit inspection.
- Use Show details / Compact view, Pin / Unpin and Escape / Close. Escape restores the previous focus when closing from inspector controls. Ordinary controls, navigation, forms and right-click work normally outside explicit inspection.
- Expanded inspection leads with the translation of the Japanese text and an **Element flow** summary: rendering conditions, displayed value sources, and events/outcomes (disabled conditions, handlers, navigation, API requests and state updates). Missing evidence is listed on one UNKNOWN line. Handler guards accompany their action outcomes rather than becoming rendering conditions.
- Open **Source evidence and details** for the full findings, source call paths, search/confidence filters and DOM metadata. Empty technical categories are omitted. Click a file/range to reveal its attached source excerpt; use the separate guarded editor action to [open VS Code or Cursor](configuration.md). The host URL remains unchanged.
- Open **More options** for copy actions, language, theme, the Inspect action and connection diagnostics. Copy original, translation and analysis independently. The legacy Copy / Alt+C action copies bounded local DOM metadata. Clipboard denial is reported and text remains selectable.
- Choose English, Tiếng Việt or 日本語 chrome and a system/light/dark theme. These two preferences and the translation language are stored in local storage. Provider explanations are currently Vietnamese and labeled accordingly.

## What the popup shows

Sections appear in this order, and a section without content is left out.

| Section     | Content                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------- |
| Translation | Each Japanese text in the component and its children, next to its translation                       |
| Structure   | Child components as a tree, with repetition and conditions                                          |
| Data source | Where each value comes from: props, parent, state, API endpoint and declared response type          |
| Conditions  | When the component or a part is shown, hidden or disabled, and how data is filtered                 |
| Actions     | What a click, input or submit does: API call, state change, affected components, navigation, errors |

- **Summary** comes first: where the data comes from, what each action does, what runs by itself and what is locked or hidden. Conditions on the same value are grouped, combined conditions are listed one by one, and long actions are split into right away, after it completes, on error and finally ([ADR 0031](adr/0031-popup-summary-and-grouping.md)).
- **Translate to** at the top chooses Vietnamese (default) or English. With AI enabled, a new choice translates the open screen; each language is cached, so switching back is immediate. The choice is remembered and also applies to the details view. See [ADR 0029](adr/0029-translation-language.md).
- Click a component name in the path or tree to show that component. **Back** returns.
- The popup uses up to 60% of the viewport height and scrolls. Long text lists are grouped by component and collapsed. Texts that are not rendered at the moment are listed separately.
- Everything except the translation comes from source analysis without AI. Parts that cannot be traced are labelled undetermined. API data is never shown, translated or sent.

See [ADR 0027](adr/0027-component-flow-popup.md) for the rules and limits.

## Enable optional AI

```ts
devanalyst({
  config: {
    inspector: { theme: 'system', language: 'vi' },
    ai: { enabled: true, permittedPaths: ['src/**'] },
  },
});
```

AI is disabled by default. With this configuration, opening a screen sends the Japanese texts in its permitted source files to Claude Code, so translations are ready before you hover. Only the texts are sent, not code, paths or page data. Results are cached, and hover itself never starts AI. Set `ai.autoTranslate: false` to keep AI for explicit selection only. Texts are sent in the order the screen shows them (shared layout first), each with the name of the component that shows it as context. Text that does not come from source, for example from an API, is translated only after you select its element and only with `ai.translateRuntimeText: true` ([ADR 0038](adr/0038-hover-coverage-api-first-actions-and-layout-translation.md)).

Expanded inspection may also transmit permitted source evidence and a matching **static source literal** to Claude Code. It uses the [existing fixed read-only provider policy](claude-code.md); installation, supported native CLI version, authentication and entitlement are still required. Automatic background explanations have the separate `preanalysis.backgroundAI` switch; it is not required for a selected inspection.

The browser sends source IDs/revisions and a normalized text digest, never raw DOM text or form values. Node only translates bounded public JSX literals/labels whose text matches that digest and whose source hash is current. Dynamic expressions, private/editable content, form controls, custom children or unsupported source mappings do not become provider text. A local glossary candidate can still appear immediately with UNKNOWN/source-unverified status. Missing translation is displayed explicitly. The inspector never changes the Japanese text in the application.

## Progressive results and cache meaning

Translation runs independently of business analysis: glossary/persistent translation can appear while AST or deeper AI is still queued. The analysis lane runs deterministic source analysis first. The optional AI lane explains selected evidence without claiming observed execution. Each lane reports NOT_ANALYZED, QUEUED, ANALYZING, READY, STALE or FAILED, alongside completion/resource limits and cache state.

VERIFIED indicates evidenced source syntax/reference. INFERRED includes translation candidates and model explanations; UNKNOWN includes unresolved behavior or obsolete evidence. Static guards do not establish current runtime truth, and a source API reference does not prove a request occurred. Current DOM disabled observations are labeled separately.

Displayed value sources cover direct JSX child expressions/display attributes. Up to four lexical variable/parameter declarations are shown where resolved. They describe declarations such as `useState(0)` or props, not current runtime values or complete API-to-state dataflow. Native anchor destinations are included; dynamic destinations retain their expression and uncertainty. An absence of rendering findings does not prove unconditional visibility. Each summary entry retains expandable evidence, timestamp and cache state. The compact summary shows up to three conditions/values and six action findings; additional findings remain in source details. See [ADR 0015](adr/0015-element-flow-summary.md).

Cached · current source means guarded hashes/dependencies validated reuse. Freshly analyzed means a new result. Stale · revalidating retains historical content with UNKNOWN confidence; stale results are never silently promoted. HMR, route changes, disconnection and replacement selection cancel/downgrade obsolete work; late old messages are ignored. Failure of Claude leaves deterministic facts and the host application usable. Source changes may require selecting an element again if React replaced its DOM node.

SQLite separates translation from selected code explanations and survives dev server restart. See [persistent cache controls and recovery](persistent-cache.md). Node plugin `api.clearCache()` clears persistent records and invalidates inspector memory. The UI offers no filesystem/cache-administration RPC. Inline evidence is source-only. Follow-up questions and answers are never cached; see below.

Bounds include 32 active selections, one AST worker for the fallback selected queue, one active inference per independent provider lane, 80 displayed findings per lane, four items per transport chunk, 16 browser/session result entries and explicit source/graph/time/transport budgets. The inherited page queue retains its configured limits. Content is rendered as text inside Shadow DOM. These bounds are not a claim that every project meets a latency target; see [measured validation](phase-09-validation.md) and [ADR 0011](adr/0011-translation-and-inspector-ui.md).

## Follow-up questions

In expanded inspection with AI enabled, **Ask about this element** accepts a question of up to 500 characters. Press Enter or **Ask** to send it; Shift+Enter adds a line. The question and the selected element's permitted source evidence are sent to Claude Code. Rendered page text is not sent. Answers appear below the question, are at most INFERRED and link to the cited source.

- One question runs at a time, with at most eight per selection. Selecting the element again starts a new conversation.
- The last two exchanges are included as context for the next question. They are kept in memory only and cleared when the selection, route or source changes.
- A question that looks like it contains a secret is rejected before transmission.
- Hover and panel entry never send questions.

See [ADR 0022](adr/0022-conversational-follow-ups.md) for the protocol and limits.

## Interactive hover preview

The owner-requested follow-up in [ADR 0014](adr/0014-interactive-hover-and-commerce-playgrounds.md) lets the pointer enter a hover panel, scroll/select text and use controls while retaining its current source element. A short handoff/retarget grace preserves the path; pointer/focus inside holds the preview. This does not pin implicitly or enable AI dispatch. Initial previews retain click-through/non-tab semantics; deliberate panel entry enables a region with controls. Height is constrained to available trigger-side space to prevent async results covering native clicks. Use Pin for a persistent selection, mouse Unpin to follow hover, and Escape/Close to dismiss. See [usage and realistic workflows](playgrounds.md). Earlier passive-tooltip descriptions record the original phase behavior.
