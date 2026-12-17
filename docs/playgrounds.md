# Commerce playgrounds and hover inspection

Run an existing command from the repository root: `pnpm dev:react` or `pnpm dev:next`. Ports remain 5173 and 3000. No extra dependencies or database setup is required. See [README setup](../README.md).

Both playground applications display Japanese UI (`lang="ja"`), including navigation, order/status labels, forms, sample customer/product data, loading/error messages and detail routes. Text remains literal in JSX where possible so Japanese-to-Vietnamese inspection can match original source evidence. The inspector's own display language remains independently configurable; choose **Tiếng Việt** for Vietnamese analysis. Private fixture sentinel values and application/API identifiers remain stable.

Each dashboard is split into small components (`Sidebar`, `PageHeading`, `InspectorLab`, `StatsCards`, `OrderFilters`, `BulkActions`, `OrderTable`, `OrderRow`, `Pagination`, `DemoOptions`, `StatusBreakdown`, `ActivityPanel` and `OrderDrawer`), so hovering an area describes the component that owns it. State stays in `Home`. Only the Next page declares `'use client'`; its children need no directive. A handler received as a prop is shown as UNKNOWN in the child, since its body belongs to the parent.

Both playgrounds enable the [IDE preview](inspector-ui.md#ide-preview). Alt+Click **保存** in Inspector Lab, compare Developer and Tester, then dock the window on either side. The IDE settings are local to each playground origin.

## A realistic source-analysis journey

Each dashboard starts with 36 synthetic orders and derived KPI/pipeline counts. The same-origin API keeps data only in the server process; restarting the server or using **デモをリセット** resets the dataset. Vite provides the demo API in development and local preview. Next uses its native application API routes. This is demo infrastructure, not a production commerce/authentication backend.

1. Search by order/customer/product, select a status, sort by amount and move between six-row pages. Empty results offer a filter reset.
2. Choose **閲覧者 · 閲覧のみ** (viewer) to see disabled approval/edit controls, then return to **承認担当者 · 承認可能** (reviewer). This is a UI role simulation, not server authorization.
3. Open **詳細 ↗** on a pending order, change quantity/priority/note and save with **変更を保存**. Validation, loading/error states and source-backed conditions are inspectable. Completed/non-pending orders remain read-only.
4. Select pending orders and choose **選択した注文を承認**. The API updates statuses; the table, KPIs, pipeline and activity list reflect the response. Mixed/non-pending selections disable the action; the API also rejects invalid state transitions.
5. Enable **APIエラーを再現** and synchronize with **データを同期**. A real 503 response produces an error banner; **再試行** clears simulation and requests data again.
6. Export the current filtered view to CSV, or resize to a mobile viewport. Notes/form values are not part of CSV exports.

The smaller **Inspector Lab** preserves counter/保存 controls for HMR, source and API-chain comparisons. Next retains `/orders/42` examples; Next's server-rendered heading remains UNKNOWN while its explicit client button can be mapped. The lab is only one part of the dashboard.

All names, amounts and notes are synthetic. Input values remain subject to inspector privacy exclusions; sending a form to the application's own demo API is separate from DevAnalyst metadata/provider transmission. AI stays disabled unless explicitly configured.

## Translate the playground with AI

AI is off by default, so only glossary words are translated. Start a playground with `DEVANALYST_AI=1` to translate its Japanese texts with your signed-in Claude Code account:

```sh
DEVANALYST_AI=1 pnpm dev:react
DEVANALYST_AI=1 pnpm dev:next
```

The texts of the open screen are sent once and cached locally.

For [reviewed source edits](inspector-ui.md#sửa-với-ai), run `DEVANALYST_AI=1 DEVANALYST_EDIT_SOURCE=1 pnpm dev:react` or `DEVANALYST_AI=1 DEVANALYST_EDIT_SOURCE=1 pnpm dev:next`. Alt+Click the **保存** button in Inspector Lab, open Source and request a label change. The in-page dialog shows a diff before approval. After applying, keep the notification open to undo for up to five minutes while the file still matches.

In this workspace, use `DEVANALYST_AI=codex` for Codex alone or `DEVANALYST_AI=auto` to allow both providers, Claude first. For example, run `DEVANALYST_AI=auto pnpm dev:react` or `DEVANALYST_AI=auto pnpm dev:next`. Opening a page can send permitted Japanese source texts to either provider. Pin the inspector to switch providers for all tabs. See [AI providers](configuration.md#ai-providers).

Add `DEVANALYST_RUNTIME_TEXT=1` when starting either playground to enable **Translate this text** in Overview for eligible Japanese text. Pressing the button sends the selected demo text to the active provider.

## Reading and using a hover panel

Hover text or a control to see how its component works ([ADR 0027](adr/0027-component-flow-popup.md)), then move into the displayed panel. A short target dwell and the gap between element/panel preserve the selection during this movement. Once inside, controls become available and the current selection stays still while you scroll, select/copy text, open the declaration or focus panel controls. The host page does not scroll with the panel's wheel actions.

Hover transfer does not pin the selection or invoke Claude. Click **Pin/Ghim** to retain it while moving elsewhere. Click **Show details / Xem chi tiết** or Alt+Click a source element for an explicit detailed inspection, using the existing configured AI consent. **Escape** or **Close** dismisses the panel; Escape from panel focus returns focus to the prior host control when available. Mouse **Unpin** restores follow-hover behavior.

Preview height is constrained to available viewport space, so new analysis cards scroll inside the panel rather than covering its trigger. Initial previews remain click-through and outside normal tab order. Native controls nested in a large hovered container keep their normal actions. For immediate target selection on dense/overlapping content, Alt+Click or explicit Inspect mode remains available.

The same behavior is shared by all framework integrations. Cross-origin/closed-root and unusual transformed-frame/top-layer limitations still apply; see [inspector guide](inspector-ui.md). Source mutation/unmount/invalidation can close or demote a held preview; holding a panel does not make stale evidence current.

## Development and regression checks

```sh
pnpm build:packages
pnpm exec playwright test tests/e2e/inspector.spec.ts --headed
pnpm exec playwright test tests/e2e/frameworks.spec.ts --headed
```

Tests use owned temporary fixtures and real framework/API servers; they close their browsers afterwards. To keep a browser available for manual exploration, use the [Playwright MCP instructions](browser-tooling.md). Library runtime changes require restarting the app server and reloading the browser; host source/CSS edits use ordinary HMR.

Japanese UI follow-up validation (2026-11-19): `pnpm lint`, `pnpm typecheck`, `pnpm test` (359 tests), `pnpm build` and `pnpm test:e2e tests/e2e/frameworks.spec.ts` (12 journeys) passed. Browser checks cover Japanese accessible names/document language/CSV headers, native navigation, HMR, order editing/approval, API failure/retry and mobile overflow across all four apps and both Next bundlers. React and Nuxt dashboard screenshots were visually inspected. These checks do not claim live authenticated AI translation. This validation predates the 2026-12-01 removal of the Vue and Nuxt playgrounds ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)).
