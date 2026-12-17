# @sonht113/inspector

Shared browser inspector, Japanese-to-Vietnamese presentation, element provenance and the floating analysis on/off control.

Version `0.1.0-beta.7` of the public beta. APIs and supported environments may change during beta. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

This package is a shared dependency of the DevAnalyst integrations. For application setup, install the matching `@sonht113/vite-plugin` or `@sonht113/next-plugin` integration. Use public exports only; private source imports are unsupported.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

Use the [manual QA and API impact guide](https://sonht113.github.io/dev-analyst/guide/qa/) to inspect hidden controls, review business flows and export manual test results. AI rewrites are optional. [Project terminology](https://sonht113.github.io/dev-analyst/guide/configuration/#tu-dien) also works offline.

Development builds support manual switching and opt-in fallback between Claude Code and Codex CLI. Codex requires macOS, native CLI 0.177.4 and a ChatGPT file login. Both destinations can receive permitted source and questions when auto fallback is enabled. See [provider settings](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md#ai-providers).

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
