# Commerce playgrounds and hover inspection

Run an existing command from the repository root: `pnpm dev:react` or `pnpm dev:next`. Ports remain 5173 and 3000. No extra dependencies or database setup is required. See [README setup](../README.md).

Both playground applications display Japanese UI (`lang="ja"`), including navigation, order/status labels, forms, sample customer/product data, loading/error messages and detail routes. Text remains literal in JSX where possible so Japanese-to-Vietnamese inspection can match original source evidence. The inspector's own display language remains independently configurable; choose **Tiếng Việt** for Vietnamese analysis. Private fixture sentinel values and application/API identifiers remain stable.

## Next.js playground

The dashboard is split into small components (`Sidebar`, `PageHeading`, `InspectorLab`, `StatsCards`, `OrderFilters`, `BulkActions`, `OrderTable`, `OrderRow`, `Pagination`, `DemoOptions`, `StatusBreakdown`, `ActivityPanel` and `OrderDrawer`), so hovering an area describes the component that owns it. State stays in `Home`. Only the page declares `'use client'`; its children need no directive. A handler received as a prop is shown as UNKNOWN in the child, since its body belongs to the parent.

## React playground

The React app follows the layers `app → pages → features → entities → shared`. A layer imports only from layers to its right, and other modules use a feature through its `index.ts`.

| Folder         | Contents                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------- |
| `src/app`      | Providers, layout, route table and global styles                                               |
| `src/pages`    | One component per route. Customers, inventory, settings and the lab load on demand             |
| `src/features` | `orders`, `inventory`, `customers`, `dashboard`, `notifications`, `session`, `settings`, `lab` |
| `src/entities` | Types, API calls, selectors and small views for orders, products and customers                 |
| `src/shared`   | UI kit, hooks, router, HTTP client and formatting                                              |
| `server`       | Synthetic in-memory API for development and preview                                            |

It uses patterns that a single-page demo hides: `@/` aliases, barrel exports, shared `Button` and `DataTable` components, context with reducers, custom hooks, portals and compound components. `/lab` places memo, forwardRef, class, render prop, higher-order, multi-branch and private examples side by side.

DevAnalyst reads the `@` alias from `vite.config.ts`. To check a shared component, open **注文** and Alt+Click **CSVを出力**. The overview shows the handler in `OrdersPage.tsx`, although the button is rendered by `Button.tsx` inside `PageHeader`.

The richer app also shows current limits:

- The approve action now traces from `handleApprove` through `useOrders()` and the invoked save callback to `POST /api/orders/approve` (INFERRED). Multiple possible providers can prevent resolution.
- When a shared component is used in several places, a callback prop can stay UNKNOWN.
- Literal paths can be recovered from simple fetch wrappers. Dynamic paths and methods can remain unresolved.
- Element analysis stops at 64 files. Barrel exports can bring 37 to 50 files into one feature component. Beyond the limit, the sources nearest to the element are kept and the result is partial.
- Results that contain a `data-private` region are not stored in the persistent cache. The terminal reports `INVALID_MESSAGE` once and analysis continues.

Browser tests that assert exact lines and the performance benchmark use a frozen copy of the earlier single-page app in `tests/fixtures/react-orders`.

## IDE preview

Both playgrounds enable the [IDE preview](inspector-ui.md#ide-preview). In React, open **検証ラボ** first. Alt+Click **保存** in Inspector Lab, switch between Overview, Business and Source, then dock the window on either side. The IDE settings are local to each playground origin.

## A realistic source-analysis journey

Each dashboard starts with 36 synthetic orders and derived KPI/pipeline counts. The same-origin API keeps data only in the server process; restarting the server or using **デモをリセット** resets the dataset. Vite provides the demo API in development and local preview. Next uses its native application API routes. This is demo infrastructure, not a production commerce/authentication backend.

The steps below use the Next.js page. In React, orders are under **注文**, and the role, failure and reset controls are under **設定**. The React app also supports shipping, cancellation, customer history and restocking.

1. Search by order/customer/product, select a status, sort by amount and move between six-row pages. Empty results offer a filter reset.
2. Choose **閲覧者 · 閲覧のみ** (viewer) to see disabled approval/edit controls, then return to **承認担当者 · 承認可能** (reviewer). This is a UI role simulation, not server authorization.
3. Open **詳細 ↗** on a pending order, change quantity/priority/note and save with **変更を保存**. Validation, loading/error states and source-backed conditions are inspectable. Completed/non-pending orders remain read-only.
4. Select pending orders and choose **選択した注文を承認**. The API updates statuses; the table, KPIs, pipeline and activity list reflect the response. Mixed/non-pending selections disable the action; the API also rejects invalid state transitions.
5. Enable **APIエラーを再現** and synchronize with **データを同期**. A real 503 response produces an error banner; **再試行** clears simulation and requests data again.
6. Export the current filtered view to CSV, or resize to a mobile viewport. Notes/form values are not part of CSV exports.

The smaller **Inspector Lab** (`/lab` in React) preserves counter/保存 controls for HMR, source and API-chain comparisons. Next retains `/orders/42` examples; Next's server-rendered heading remains UNKNOWN while its explicit client button can be mapped. The lab is only one part of the dashboard.

All names, amounts and notes are synthetic. Input values remain subject to inspector privacy exclusions; sending a form to the application's own demo API is separate from DevAnalyst metadata/provider transmission. AI stays disabled unless explicitly configured.

## Translate the playground with AI

AI is off by default, so only glossary words are translated. Start a playground with `DEVANALYST_AI=1` to translate its Japanese texts with your signed-in Claude Code account:

```sh
DEVANALYST_AI=1 pnpm dev:react
DEVANALYST_AI=1 pnpm dev:next
```

Translations can be reused from the local cache. In beta.8, `DEVANALYST_AI=codex` selects Codex alone. Use `DEVANALYST_AI=auto` to permit both providers, Claude first. Opening a page can send permitted Japanese source texts to either provider. Codex requires native CLI `0.177.4` on macOS or `0.177.3`/`0.177.4` on Windows x64 and a ChatGPT file login. See [AI providers](configuration.md#ai-providers).

Add `DEVANALYST_RUNTIME_TEXT=1` when starting either playground to enable **Translate this text** in Overview for eligible Japanese text. Pressing the button sends the selected demo text to the active provider.

Two further flags work without AI and are off by default. `DEVANALYST_EDIT_LITERALS=1` enables [local literal edits](configuration.md#local-literal-edits). `DEVANALYST_FULL_FILE=1` enables [full file preview](configuration.md#full-file-preview) for `InspectorLab.tsx`, `BulkActions.tsx` and the main page file (`OrderBoard.tsx` in React). Scripts on the page can read those files in full.

### Save local Codex settings

In the beta.9 workspace, save these settings in the Git-ignored `apps/playground-react/.env.local` to keep Codex enabled between React + Vite sessions. Run `pnpm dev:react` after signing in.

```dotenv
DEVANALYST_AI=codex
DEVANALYST_CODEX_MODEL=gpt-6-luna
DEVANALYST_EDIT_SOURCE=1
DEVANALYST_RUNTIME_TEXT=0
```

With Codex alone, setting the model uses it for analysis, automatic source translation and reviewed edits, with low editing effort and a 90-second timeout. Opening a screen can send Japanese source texts to OpenAI and use quota. Edits require **Apply**. Shell variables take precedence, so set `DEVANALYST_AI=0` before starting the server to disable AI for that session.

## Codex on Windows

Run these checks in PowerShell. Use native `codex.exe` 0.177.3 or 0.177.4 with the ChatGPT file login for this session. Windows reads `auth.json` under `$env:CODEX_HOME` if set or `$env:USERPROFILE\.codex` otherwise. Run `codex.exe login` separately if needed.

```powershell
Get-Command codex.exe
codex.exe --version
codex.exe login status
Test-Path "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
```

In a fresh PowerShell session at the repository root, enable Codex for one playground. Opening a page can send allowed Japanese source texts to OpenAI.

```powershell
$env:DEVANALYST_AI = 'codex'
pnpm dev:react
```

To diagnose the Vite playground without opening a page, set `$env:DEVANALYST_AI = 'codex'` and run `node packages/cli/dist/bin.js doctor apps/playground-react` after building the packages. This reads CLI compatibility and login only. Add `--probe-codex` only to send a synthetic greeting to the model. This consumes account quota when the model processes the request. See [diagnostics](adr/0050-codex-diagnostics.md).

The terminal and Inspector initially report a detected login. After a validated answer, the status confirms inference for that provider. **Check** repeats the login check without spending inference quota.

Use `pnpm dev:next` for Next.js. To try reviewed edits, also set `$env:DEVANALYST_EDIT_SOURCE = '1'` before starting the server. Close the session to drop the environment settings. See [Windows requirements](adr/0048-windows-codex.md).

## Review a source edit

The playgrounds support reviewed edits from [0.1.0-beta.8](releasing.md#010-beta8). Start one server from the repository root after signing in to the selected CLI. The examples use a POSIX shell.

```sh
# React + Vite with Claude Code
DEVANALYST_AI=1 DEVANALYST_EDIT_SOURCE=1 pnpm dev:react

# React + Vite with Codex on macOS
DEVANALYST_AI=codex DEVANALYST_EDIT_SOURCE=1 pnpm dev:react

# Next.js with both providers on macOS
DEVANALYST_AI=auto DEVANALYST_EDIT_SOURCE=1 pnpm dev:next
```

Both playgrounds accept all three provider settings. The edit flag alone leaves AI disabled. Set `DEVANALYST_EDIT_SOURCE=0` and restart to keep AI available without source edits, including when a local file enables edits.

1. Alt+Click **保存** in Inspector Lab (**検証ラボ** in React). In **Source**, choose the provider and model. For a label change, keep **Medium** and **Selection**. Use **View context** to check the code before sending.
2. Ask to replace `保存` with `確認` and preserve `onClick`. Press **Review diff** or Enter. Use **Stop** to cancel. Each edit stays with the chosen provider even when the shared setting uses automatic fallback.
3. Choose **Side by side** in a wide dialog. Ask for a second change in **Request further changes**, for example “Keep 確認 and add a title”. Press Enter. Check that v2 contains both changes and the page still shows 保存.
4. Check the highlighted lines in the in-page dialog. **Reject** discards the proposal. **Apply** changes the actual playground file. After HMR, choose **Undo** in the notification to restore the original file. Undo requires matching file contents and expires after five minutes. A full page reload removes the notification.

See [the inspector guide](inspector-ui.md#sửa-với-ai) for other contexts and [troubleshooting](troubleshooting.md#sửa-với-ai) if the editor or diff is unavailable.

## Edit a form in the beta.9 workspace

Alt+Click a label or container around a control. In Next.js, try the filters in `OrderFilters`, a checkbox label in `DemoOptions`, the table header in `OrderTable`, a cell in `OrderRow` or the quantity and note labels in `OrderDrawer`. In React, try `OrderToolbar`, `OrderTable`, `OrderRow` or `OrderEditForm`.

1. Open **Source**. Choose the selected JSX to change just that range. Choose **Component definition** to edit the shared function. The shared-code warning describes potential impact.
2. Choose **Component** under **Context** to include the enclosing definition as a read-only reference. If the target is already the whole component or no eligible references remain, the inspector announces the switch to **Selection** and remembers it. Manually unchecking every reference requires selecting one again or choosing **Selection** yourself.
3. Check **View context**. A binding such as `checked={selected}` or `value={note}` is source code. The inspector never reads the current field value for an edit. Direct control targets, password fields, private regions, unsupported input types and unsafe defaults remain restricted. See [the form checks](adr/0060-edit-filter-jsx.md).
4. Ask for a label change and press **Review diff**. Choose **Reject** to finish the exercise without changing the file.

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
