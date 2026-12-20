# @devanalyst/ai

Opt-in Node.js Claude Code and Codex CLI providers with bounded evidence context, cancellation and enforced no-tools execution.

This documentation covers `0.1.0-beta.10`. APIs and supported environments may change during beta. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

Install a native Claude Code executable on macOS, Linux or Windows (native `.exe` only) and authenticate it separately. The provider starts its own bounded CLI subprocess and does not attach to an existing conversation.

AI is disabled by default. Explicit `ai.enabled` and nonempty `ai.permittedPaths` are required before inference. Permitted source evidence may be transmitted to the provider. Hover does not start inference. The development server translates a screen's Japanese source texts when it opens unless `ai.autoTranslate` is `false`; automatic background explanations need separate consent. `provider.translate()` sends only texts, never code or paths. CLI authentication alone does not prove model entitlement, available quota or successful live inference. Live authenticated model quality has not been verified for this beta.

Use the integration packages for browser inspection, or follow the Node provider examples in the Claude guide. The adapter does not expose arbitrary repository-reading, editing or shell tools.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

Use the [manual QA and API impact guide](https://sonht113.github.io/dev-analyst/guide/qa/) to inspect hidden controls, review business flows and export manual test results. AI rewrites are optional. [Project terminology](https://sonht113.github.io/dev-analyst/guide/configuration/#tu-dien) also works offline.

Version 0.1.0-beta.10 supports manual switching and opt-in fallback between Claude Code and Codex CLI. Codex requires a ChatGPT file login and native CLI 0.177.4 on macOS or 0.177.3/0.177.4 on [Windows x64](https://github.com/sonht113/dev-analyst/blob/master/docs/adr/0048-windows-codex.md). With automatic fallback, both destinations can receive permitted source and questions. Each edit request stays with the provider chosen for that edit. See [provider settings](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md#ai-providers).

The provider receives the instruction, one target fragment and selected references. For refinements, the latest draft accompanies the new instruction and original source context. The CLI returns a replacement under the existing read-only controls. See [reviewed source edits](https://github.com/sonht113/dev-analyst/blob/master/docs/inspector-ui.md#sửa-với-ai).

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
