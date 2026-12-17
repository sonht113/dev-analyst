# @sonht113/cli

DevAnalyst command-line diagnostics, configuration setup, Vite development, source analysis, cache administration and editor navigation.

This documentation covers the `0.1.0-beta.8` candidate. APIs and supported environments may change during beta. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

```sh
pnpm add -D @sonht113/cli
pnpm exec devanalyst --version
pnpm exec devanalyst --help
```

For a React/Vite app with its DevAnalyst plugin already registered:

```sh
pnpm exec devanalyst doctor .
pnpm exec devanalyst status . --url http://127.0.0.1:5173/
```

Project `dev` and `doctor` are Vite-specific. The default check reports the Codex version, missing flags, login and stage timings without inference. The optional `devanalyst doctor . --probe-codex` sends a fixed Japanese greeting to the enabled Codex model. It can consume quota. Only use this option in a trusted project. `setup` creates configuration without overwriting files or enabling AI. Stop the development server before offline cache clearing. See the CLI/configuration guide for source analysis and guarded editor commands.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

The beta.8 candidate supports manual switching and opt-in fallback between Claude Code and Codex CLI. Codex requires a ChatGPT file login and native CLI 0.177.4 on macOS or 0.177.3/0.177.4 on [Windows x64](https://github.com/sonht113/dev-analyst/blob/master/docs/adr/0048-windows-codex.md). With automatic fallback, both destinations can receive permitted source and questions. Each edit request stays with the provider chosen for that edit. See [provider settings](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md#ai-providers).

A successful login check does not establish model access or remaining quota. Select the coding provider in the inspector when requesting an edit. See [reviewed source edits](https://github.com/sonht113/dev-analyst/blob/master/docs/inspector-ui.md#sửa-với-ai).

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
