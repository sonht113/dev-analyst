# @devanalyst/vite-plugin

Development-only DevAnalyst integration for React + Vite.

This documentation covers `0.1.0-beta.13`. APIs and supported environments may change during beta. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

Requires `vite` `^7.1.0 || ^8.3.5` and a React plugin such as `@vitejs/plugin-react` in the application. The other `@devanalyst/*` packages are installed automatically; `@devanalyst/cli` is optional.

```sh
npm install -D @devanalyst/vite-plugin
```

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devanalyst } from '@devanalyst/vite-plugin';

export default defineConfig({ plugins: [react(), devanalyst()] });
```

Run your normal Vite development command. Use the floating switch to disable or enable all hover/selection and tab-owned analysis. Alt+Click selects an element for expanded source analysis.

Verified versions include Vite 7.1.0, 7.3.8 and 8.3.5 with React 19.3.1. The plugin needs standalone local HTTP development. HTTPS and middleware-mode hosts are outside the verified envelope.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

Use the [source tools and API impact guide](https://sonht113.github.io/dev-analyst/guide/qa/) to inspect hidden controls, review business flows and trace API references. [Project terminology](https://sonht113.github.io/dev-analyst/guide/configuration/#tu-dien) also works offline.

Version 0.1.0-beta.13 supports manual switching and opt-in fallback between Claude Code and Codex CLI. Codex requires a ChatGPT file login and native CLI 0.177.4 on macOS or 0.177.3/0.177.4 on [Windows x64](https://github.com/sonht113/dev-analyst/blob/master/docs/adr/0048-windows-codex.md). With automatic fallback, both destinations can receive permitted source and questions. Each edit request stays with the provider chosen for that edit. See [provider settings](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md#ai-providers).

Since beta.11, the **Unit Test** tab (named **Tests** up to beta.12) drafts Vitest or Jest tests from the selected element without AI. Set `inspector.layout` to `'ide'` to see it. Writing, merging and running tests are separate permissions, off by default. Since beta.13, one approval saves and runs the file when both permissions are on. See the [testing guide](https://sonht113.github.io/dev-analyst/guide/tests/).

The plugin also reads `resolve.alias` and enabled tsconfig paths from Vite, so imports such as `@/shared/ui` need no DevAnalyst setting. Custom resolvers still need an explicit alias. See [aliases and project scope](https://github.com/sonht113/dev-analyst/blob/master/docs/static-analysis.md#aliases-and-project-scope).

For a JSX element under `src/`, enable `ai.editSource` with AI consent and allow its file in both `source.include` and `ai.permittedPaths`. Review the diff before applying it. See [reviewed source edits](https://github.com/sonht113/dev-analyst/blob/master/docs/inspector-ui.md#sửa-với-ai).

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
