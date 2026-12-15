# @sonht113/vite-plugin

Development-only DevAnalyst integration for React + Vite.

Beta release `0.1.0-beta.4`; APIs and the verified compatibility envelope may change. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

Requires `vite` `^7.1.0 || ^8.3.5` and a React plugin such as `@vitejs/plugin-react` in the application. The other `@sonht113/*` packages are installed automatically; `@sonht113/cli` is optional.

```sh
npm install -D @sonht113/vite-plugin
```

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devanalyst } from '@sonht113/vite-plugin';

export default defineConfig({ plugins: [react(), devanalyst()] });
```

Run your normal Vite development command. Use the floating switch to disable or enable all hover/selection and tab-owned analysis. Alt+Click selects an element for expanded source analysis.

The verified baseline is Vite 8.3.5 with React 19.3.1. React 18.3 works but is not officially supported. Vite 7 is not supported. The plugin needs standalone local HTTP development. HTTPS and middleware-mode hosts are outside the verified envelope.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
