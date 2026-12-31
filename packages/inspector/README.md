# @devanalyst/inspector

Shared browser inspector, Japanese-to-Vietnamese presentation, element provenance and the floating analysis on/off control.

This documentation covers `0.1.0-beta.13`. APIs and supported environments may change during beta. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

This package is a shared dependency of the DevAnalyst integrations. For application setup, install the matching `@devanalyst/vite-plugin` or `@devanalyst/next-plugin` integration. Use public exports only; private source imports are unsupported.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

Use the [source tools and API impact guide](https://sonht113.github.io/dev-analyst/guide/qa/) to inspect hidden controls, review business flows and trace API references. [Project terminology](https://sonht113.github.io/dev-analyst/guide/configuration/#tu-dien) also works offline.

Version 0.1.0-beta.13 supports manual switching and opt-in fallback between Claude Code and Codex CLI. Codex requires a ChatGPT file login and native CLI 0.177.4 on macOS or 0.177.3/0.177.4 on [Windows x64](https://github.com/sonht113/dev-analyst/blob/master/docs/adr/0048-windows-codex.md). With automatic fallback, both destinations can receive permitted source and questions. Each edit request stays with the provider chosen for that edit. See [provider settings](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md#ai-providers).

The IDE layout shows the JSX file name, line and column. Open **Diagnostics** for the full workspace path, time and cache details. Changing display language preserves identifiers, evidence, AI output and the selected confidence filter.

The compact preview, **Overview** and **Business** share matching source translations for the selected target language, including cached screen results when AI is off. Use **原文** beside a translated action to reveal its original Japanese label. The source pane stays open.

In the IDE layout, **Overview** shows the selected element’s source conditions, possible actions and observed control state before the tree. Ordinary fields can show static JSX bindings while their values remain private. Expand the tree, other translations or source evidence for more detail. Drag the title bar to move a minimized popup. Each highlighted source block has a copy button that preserves indentation and omits line numbers.

In the IDE layout, **Source** lists the whole component and marks the selected element. **Related locations** has one row for each content source, condition, handler, request and unresolved point. Select a row to read its code, or follow an underlined name to its definition. The editor and edit buttons apply to the selected row. For a shared component such as `Button`, the rows come from its caller when the call site is verified. **Diagnostics** also holds the raw findings and DOM metadata. See the [Source guide](https://github.com/sonht113/dev-analyst/blob/master/docs/inspector-ui.md#mã-nguồn).

Since beta.11, the **Unit Test** tab (named **Tests** up to beta.12) drafts Vitest or Jest tests from the selected element without AI. Set `inspector.layout` to `'ide'` to see it. Writing, merging and running tests are separate permissions, off by default. Since beta.13, one approval saves and runs the file when both permissions are on. Since beta.12, it can also [compare approved answers with source](https://sonht113.github.io/dev-analyst/guide/tests/#so-voi-source). See the [testing guide](https://sonht113.github.io/dev-analyst/guide/tests/).

When source editing is enabled, choose a target in the compact popup’s edit flow. For a single card title, check the caller’s static prop before changing shared JSX. Verify inferred locations and compare drafts before approving a change.

The IDE preview includes **Business**. Inspect a selected control or its component, choose an action and open the source behind each step. The diagram opens first and remains available with AI disabled. Since beta.12, each request step states [how certain its address is](https://sonht113.github.io/dev-analyst/guide/qa/#bang-chung-request) and links to every assumption. Expand grouped conditions and preparation steps to inspect individual source references. The source opens beside the diagram when the Inspector is at least 820 px wide and below it in smaller windows. Drag the divider or use the arrow keys to resize the panes. Zoom keeps the active step visible. The Inspector tracks the primary reading line on resize and restores matching steps after a display language change. Escape closes the source pane and returns focus to the selected step. The AI explanation below the diagram shows its status while collapsed and remembers the disclosure preference for the browser tab.

Use **Source → Edit with AI** to preview the selected context, compare changes inline or side by side, request refinements and apply or reject the latest draft. Keep the notification open for undo. See [reviewed source edits](https://github.com/sonht113/dev-analyst/blob/master/docs/inspector-ui.md#sửa-với-ai).

Since beta.10, select a label or container around a form control. **Component definition** changes the edit target, while **Component** context adds a read-only reference. If only the target is available, the inspector switches to **Selection** and tells you why. See the [form walkthrough](https://github.com/sonht113/dev-analyst/blob/master/docs/playgrounds.md#edit-a-form-in-the-beta9-workspace).

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
