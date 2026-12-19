# @sonht113/inspector

Shared browser inspector, Japanese-to-Vietnamese presentation, element provenance and the floating analysis on/off control.

This documentation covers `0.1.0-beta.8`. APIs and supported environments may change during beta. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

This package is a shared dependency of the DevAnalyst integrations. For application setup, install the matching `@sonht113/vite-plugin` or `@sonht113/next-plugin` integration. Use public exports only; private source imports are unsupported.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

Use the [manual QA and API impact guide](https://sonht113.github.io/dev-analyst/guide/qa/) to inspect hidden controls, review business flows and export manual test results. AI rewrites are optional. [Project terminology](https://sonht113.github.io/dev-analyst/guide/configuration/#tu-dien) also works offline.

Version 0.1.0-beta.8 supports manual switching and opt-in fallback between Claude Code and Codex CLI. Codex requires a ChatGPT file login and native CLI 0.177.4 on macOS or 0.177.3/0.177.4 on [Windows x64](https://github.com/sonht113/dev-analyst/blob/master/docs/adr/0048-windows-codex.md). With automatic fallback, both destinations can receive permitted source and questions. Each edit request stays with the provider chosen for that edit. See [provider settings](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md#ai-providers).

Use **Overview** to explore the component tree. Drag the title bar to move a minimized popup. Each highlighted source block has a copy button that preserves indentation and omits line numbers.

When source editing is enabled, choose a target in the compact popup’s edit flow. For a single card title, check the caller’s static prop before changing shared JSX. Verify inferred locations and compare drafts before approving a change.

The beta.8 IDE preview adds **Developer → Business**. Inspect a selected control or its component, choose an action and open the source behind each step. The diagram uses static evidence and remains available with AI disabled.

Use **Developer → Source → Edit with AI** to preview the selected context, compare changes inline or side by side, request refinements and apply or reject the latest draft. Keep the notification open for undo. See [reviewed source edits](https://github.com/sonht113/dev-analyst/blob/master/docs/inspector-ui.md#sửa-với-ai).

In the beta.9 workspace, select a label or container around a form control. **Component definition** changes the edit target, while **Component** context adds a read-only reference. If only the target is available, the inspector switches to **Selection** and tells you why. See the [form walkthrough](https://github.com/sonht113/dev-analyst/blob/master/docs/playgrounds.md#edit-a-form-in-the-beta9-workspace).

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
