# @sonht113/analyzer

Node.js source analysis for the supported React JSX integrations (React + Vite and Next.js), with guarded workspace access and original source evidence.

This documentation covers `0.1.0-beta.8`. APIs and supported environments may change during beta. Requires ESM and Node.js `^22.13.0 || >=24.0.0`.

This package is a shared dependency of the DevAnalyst integrations. For application setup, install the matching `@sonht113/vite-plugin` or `@sonht113/next-plugin` integration. Use public exports only; private source imports are unsupported.

DevAnalyst is development-only. AI is opt-in, source access is bounded by explicit policy, and source-backed findings distinguish VERIFIED, INFERRED and UNKNOWN. Static code references do not prove runtime execution.

For an approved edit, the analyzer checks module syntax. Run the application’s type checks and tests to verify behavior. See [reviewed source edits](https://github.com/sonht113/dev-analyst/blob/master/docs/inspector-ui.md#sửa-với-ai).

In the beta.9 workspace, the analyzer checks JSX containers and component definitions with form controls before edit previews and submissions. It examines source bindings without evaluating field values. See [supported controls and exclusions](https://github.com/sonht113/dev-analyst/blob/master/docs/adr/0060-edit-filter-jsx.md).

Documentation: [setup](https://github.com/sonht113/dev-analyst#readme), [framework support](https://github.com/sonht113/dev-analyst/blob/master/docs/frameworks.md), [configuration](https://github.com/sonht113/dev-analyst/blob/master/docs/configuration.md), [Claude provider](https://github.com/sonht113/dev-analyst/blob/master/docs/claude-code.md).

License: MIT.
