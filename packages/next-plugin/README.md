# @devanalyst/next-plugin

Development-only DevAnalyst integration for Next.js App Router client JSX, using a public custom development server and compiler loader.

This documentation covers `0.1.0-beta.13`. APIs and supported environments may change during beta. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

Requires `next` `^15.5.0 || ^16.4.6` and `react` `^19.0.0`. The other `@devanalyst/*` packages are installed automatically.

```sh
npm install -D @devanalyst/next-plugin
```

```ts
// next.config.ts
import { withDevAnalyst } from '@devanalyst/next-plugin';
export default withDevAnalyst({ reactStrictMode: true });
```

Add `<DevAnalystClient />` from `@devanalyst/next-plugin/client` once inside the root layout body. Start development through the required public wrapper:

```js
// dev.mjs
import { startNextDevelopment } from '@devanalyst/next-plugin';

const server = await startNextDevelopment({
  root: process.cwd(),
  port: 3000,
  bundler: 'turbopack',
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    void server.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}
```

Set the application `dev` script to `node dev.mjs`. Keep native `next build` and `next start` for production. Plain `next dev` does not start this instrumentation.

Verified with Next 15.5.0, 15.5.29, 16.4.6 and 16.5.1 on React 19, App Router and Webpack/Turbopack on local HTTP. Mapping applies to JSX/TSX that Next compiles for the browser, including children without their own `'use client'`; Server Components and Server Actions remain UNKNOWN. Read the complete framework guide before adopting a custom Next configuration.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

Use the [source tools and API impact guide](https://sonht113.github.io/dev-analyst/guide/qa/) to inspect hidden controls, review business flows and trace API references. [Project terminology](https://sonht113.github.io/dev-analyst/guide/configuration/#tu-dien) also works offline.

Version 0.1.0-beta.13 supports manual switching and opt-in fallback between Claude Code and Codex CLI. Codex requires a ChatGPT file login and native CLI 0.177.4 on macOS or 0.177.3/0.177.4 on [Windows x64](https://github.com/sonht113/dev-analyst/blob/master/docs/adr/0048-windows-codex.md). With automatic fallback, both destinations can receive permitted source and questions. Each edit request stays with the provider chosen for that edit. See [provider settings](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md#ai-providers).

Since beta.11, the **Unit Test** tab (named **Tests** up to beta.12) drafts Vitest or Jest tests from the selected element without AI. Set `inspector.layout` to `'ide'` to see it. Writing, merging and running tests are separate permissions, off by default. Since beta.13, one approval saves and runs the file when both permissions are on. See the [testing guide](https://sonht113.github.io/dev-analyst/guide/tests/).

The plugin also reads `compilerOptions.paths` from the project tsconfig, so imports such as `@/components` need no DevAnalyst setting. Aliases that exist only in webpack or Turbopack settings, or a custom `typescript.tsconfigPath`, still need an explicit alias. See [aliases and project scope](https://github.com/sonht113/dev-analyst/blob/master/docs/static-analysis.md#aliases-and-project-scope).

For a client JSX element under `app/`, enable `ai.editSource` with AI consent and allow its file in both `source.include` and `ai.permittedPaths`. Review the diff before applying it. See [reviewed source edits](https://github.com/sonht113/dev-analyst/blob/master/docs/inspector-ui.md#sửa-với-ai).

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
