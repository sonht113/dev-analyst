# Configuration, CLI and editor navigation

The project identity is DevAnalyst, configuration is `devanalyst.config.ts`, and the binary is `devanalyst`. The MIT beta uses `@devanalyst/*`; see [release status](releasing.md). File/mode configuration is shared by the supported integrations; project CLI `dev`/`doctor` remain Vite-specific. No legacy-name binary or configuration alias is installed.

Register `devanalyst()` from `@devanalyst/vite-plugin` alongside the React plugin in `vite.config.ts` once. Run the application's usual Vite dev script: browser injection, bootstrap credentials, bridge ports, worker startup and teardown are automatic. Never manually copy bridge tokens or put them in URLs.

## Cấu hình devanalyst.config.ts

### Đặt file ở đâu?

Tạo `devanalyst.config.ts` tại **root ứng dụng** chứa `vite.config.ts` hoặc `next.config.ts` tương ứng. Ví dụ:

```text
apps/playground-react/
├── devanalyst.config.ts
├── vite.config.ts
└── src/
```

File config ở root repository không tự áp dụng cho các app con. Mỗi integration tìm file tại root app của mình. Nếu chưa có file, safe defaults được dùng; AI vẫn tắt.

Với React/Vite, có thể tạo file mặc định bằng lệnh sau từ root repository. Lệnh không ghi đè file đã tồn tại và không sửa Vite config:

```sh
node packages/cli/dist/bin.js setup apps/playground-react
```

Với Next, tạo file thủ công bằng helper của `@devanalyst/next-plugin`; CLI `setup` hiện sinh import dành cho Vite.

### Ví dụ đầy đủ cho React playground

```ts
// apps/playground-react/devanalyst.config.ts
import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  workspaceRoot: '.',
  source: {
    include: ['src/**'],
    exclude: ['src/generated/**', '**/*.test.*'],
  },
  routes: { exclude: ['/admin', '/admin/**'] },
  analysis: { depth: 'standard' },
  ai: { enabled: false, permittedPaths: [] },
  cache: {
    enabled: true,
    directory: '.cache/devanalyst',
    maxSizeMb: 256,
  },
  inspector: {
    enabled: true,
    language: 'vi',
    theme: 'system',
    shortcuts: {
      toggle: 'Alt+Shift+KeyI',
      pin: 'Alt+KeyP',
      copy: 'Alt+KeyC',
    },
  },
  editor: { enabled: true, command: 'code' },
  bridge: { host: '127.0.0.1', port: 0 },
  logLevel: 'info',
  environments: {
    development: { analysis: { depth: 'standard' } },
    testing: { cache: { enabled: false }, analysis: { depth: 'shallow' } },
  },
});
```

Khi dùng ví dụ cho framework khác, đổi helper import và source includes theo app:

| Target     | Import `defineConfig` từ  | Include mặc định                   |
| ---------- | ------------------------- | ---------------------------------- |
| React/Vite | `@devanalyst/vite-plugin` | `['src/**']`                       |
| Next       | `@devanalyst/next-plugin` | `['app/**', 'src/**', 'pages/**']` |

Đừng dùng nguyên `include: ['src/**']` cho app có source trong `app/`; các file ngoài allowlist sẽ không được map/đọc/mở editor. `.env`, Git internals, keys và các sensitive patterns bắt buộc vẫn bị loại trừ dù thay custom exclusions.

`defineConfig` của các integration hỗ trợ **file input và environments**. Helper cùng tên trong `@devanalyst/core` là validator cho cấu hình đã resolve; không dùng nó cho file có `environments`.

### Environment và precedence

Thứ tự áp dụng:

```text
safe defaults → file base → environments[mode] → inline integration config
```

Objects merge theo section, arrays replace. Inline `bridge` options ưu tiên hơn `config.bridge`. Low-level analyzer limits tường minh ưu tiên hơn depth profile. Alias của Vite và tsconfig được [tự nhận](static-analysis.md#aliases-and-project-scope), không cần khai báo lại.

React/Vite dùng **Vite mode**. Ví dụ chạy playground React với environment `testing`:

```sh
pnpm --filter playground-react dev --mode testing
```

Next chọn environment `development`. Đây không phải cơ chế tự đọc `.env` để override DevAnalyst options. `NODE_ENV=production`/build không thể dùng environment override để bật runtime vào production.

Sau khi sửa file config hoặc module cấu hình được import, **restart dev server**, rồi reload browser. Config được load như trusted executable project code; application source analysis vẫn parse-only.

### Monorepo và shared components

Nếu app ở `apps/my-web-app` cần đọc `packages/ui` cùng repository, đặt config tại app root và giới hạn workspace như sau:

```ts
import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  workspaceRoot: '../..',
  source: {
    include: ['apps/my-web-app/src/**', 'packages/ui/src/**'],
  },
});
```

Source/cache/editor paths lúc này tính từ common workspace root. Host bundler vẫn phải resolve và serve shared sources bình thường. Không thể dùng includes để vượt canonical containment hoặc bỏ qua sensitive exclusions.

### Depth, exclusions và debug

- `analysis.depth`: `shallow`, `standard`, `deep`; deterministic graph depth tương ứng 4, 12, 24, vẫn có các resource bounds khác.
- `ai.depth`: độ sâu context AI riêng, không tự bật AI.
- `source.exclude`: loại file khỏi mapping/source access/analysis/editor.
- `routes.exclude`: chặn dispatch source/AI/translation cho pathname hoặc hash-route phù hợp; local DOM inspection và mapping vẫn có thể hiện.
- `logLevel: 'debug'`: opt-in local structured event logging qua logger của integration. Không có disk log/telemetry mặc định và không ghi source, credentials, DOM values hay arbitrary errors.

Pre-analysis deterministic tự chạy sau khi bridge kết nối. `preanalysis.enabled`, `backgroundAI`, worker limits và resolver options là **integration options**, không phải keys của `devanalyst.config.ts`. Xem [configuration reference](configuration.md) và [pre-analysis](preanalysis.md).

## Setup VS Code, Cursor hoặc Zed

Chọn editor trong config, mặc định là `code`:

```ts
editor: { enabled: true, command: 'zed' } // 'code' | 'cursor' | 'zed'
```

Restart dev server để nhận config mới. Hover hoặc Alt+Click phần tử, rồi nhấn nút mở source trong popup.

- **macOS:** chỉ cần app nằm trong `/Applications` hoặc `~/Applications`. Nếu đã cài shell command vào PATH thì command đó được dùng trước.
- **Linux.** Thêm lệnh `code`, `cursor` hoặc `zed` vào PATH.
- **Windows.** Từ `0.1.0-beta.6`, DevAnalyst tìm `code.exe`, `cursor.exe` hoặc `zed.exe` trong PATH rồi kiểm tra vị trí cài mặc định. Kiểm thử xác minh tọa độ và tham số bằng executable giả lập. Giao diện editor thật trên Windows chưa được kiểm thử.

Node xác minh workspace/file/revision/line/column trước khi gọi executable cố định bằng argument array. Dòng/cột là **one-based**. File nằm ngoài allowlist, source cũ hoặc không tìm thấy editor sẽ có thông báo recovery; không mở file bằng URL handler hoặc shell interpolation.

Bộ test dùng owned executable fixtures để xác minh file/dòng/cột và arguments. VS Code và Zed thật đã được mở thử trên macOS; Cursor chỉ có fixture. Xem [editor safeguards](configuration.md#vs-code-cursor-and-zed).

## CLI, diagnostics và cache

Trong repository, chạy từ root bằng `node packages/cli/dist/bin.js`. Khi `@devanalyst/cli` được cài/link đầy đủ vào consumer, binary tương ứng là `devanalyst`.

| Nhu cầu                                        | Ví dụ từ root repository                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Xem lệnh                                       | `node packages/cli/dist/bin.js --help`                                                      |
| Tạo config Vite nếu chưa có                    | `node packages/cli/dist/bin.js setup apps/playground-react`                                 |
| Kiểm tra React/Vite installation/config/Claude | `node packages/cli/dist/bin.js doctor apps/playground-react`                                |
| Khởi chạy Vite qua CLI                         | `node packages/cli/dist/bin.js dev apps/playground-react --port 5173 --strict-port`         |
| Xem live bridge                                | `node packages/cli/dist/bin.js status apps/playground-react --url http://127.0.0.1:5173/`   |
| Phân tích một source React                     | `node packages/cli/dist/bin.js analyze src/main.tsx apps/playground-react`                  |
| Mở source qua path/position guards             | `node packages/cli/dist/bin.js open src/main.tsx apps/playground-react --line 1 --column 1` |
| Xem cache                                      | `node packages/cli/dist/bin.js cache inspect apps/playground-react`                         |
| Clear cache                                    | `node packages/cli/dist/bin.js cache clear apps/playground-react`                           |

`dev`/project `doctor` dùng Vite config; không dùng chúng để khởi chạy/chẩn đoán plugin registration của Next. Shared `status --url` hoạt động trên cả hai integrations. Truyền **URL gốc ứng dụng**, gồm base path nếu integration hỗ trợ; không truyền route `/orders/42`, query, token hay URL remote.

Offline CLI `analyze` hiện dùng React analyzer mặc định. Với Next, dùng public analyzer API với `framework: 'next-react'`; xem [static analysis API](static-analysis.md) và [framework guide](frameworks.md).

### Cache và recovery

Mặc định SQLite nằm ở `.cache/devanalyst/analysis.sqlite` tính từ source workspace root. Cache tự được kiểm tra theo source/dependency hashes và framework/policy identity. Stale evidence không được hiển thị như current VERIFIED facts.

**Cache CLI là offline administration:** dừng dev server trước khi inspect/clear; sau clear, khởi động lại để reset cả memory cache. Không cần xóa database bằng tay. Corrupt/future/incompatible databases được giữ nguyên và có diagnostics/memory fallback; xem [persistent cache recovery](persistent-cache.md).

Exit codes CLI: `0` thành công/help, `1` operational/readiness failure, `2` cấu hình/usage không hợp lệ hoặc command chưa hỗ trợ.

## Project glossary

Thêm mục sau vào cấu hình DevAnalyst để dịch thuật ngữ Nhật theo dự án ngay cả khi AI tắt.

```ts
import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  translation: {
    glossary: './devanalyst.glossary.json',
    preferGlossary: true,
  },
});
```

Tạo `devanalyst.glossary.json` trong `workspaceRoot`, rồi khởi động lại dev server sau mỗi lần sửa.

```json
{
  "保存": { "vi": "Ghi đơn", "en": "Record order" },
  "受注": "Nhận đơn"
}
```

The glossary matches entire Japanese source strings after whitespace normalization. A string supplies Vietnamese only. The default priority for each language is project glossary, built-in glossary, translation cache, then an authorized provider. Setting `preferGlossary` to `false` puts the built-in glossary first. The project file is optional. Its explicit path grants read access to that file, subject to workspace containment, size and exclusion checks. Use up to 2,000 entries with keys up to 500 characters and translations up to 600 characters. An unreadable or malformed configured glossary prevents bridge startup. Only include public UI terms and translations.

## Typed configuration and environments

Place this file at the **Vite application root**, which may differ from the configured source workspace root:

```ts
// devanalyst.config.ts
import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  source: { include: ['src/**'], exclude: ['src/generated/**'] },
  routes: { exclude: ['/admin/**', '/private/*'] },
  analysis: { depth: 'standard' },
  editor: { command: 'code', enabled: true }, // or 'cursor', 'zed'
  inspector: {
    hoverDelayMs: 2000,
    shortcuts: {
      toggle: 'Alt+Shift+KeyI',
      pin: 'Alt+KeyP',
      copy: 'Alt+KeyC',
    },
  },
  ai: { enabled: false },
  environments: {
    testing: { cache: { enabled: false }, analysis: { depth: 'shallow' } },
    development: { logLevel: 'debug' }, // opt-in, metadata-only local logging
  },
});
```

`ai.autoTranslate` defaults to `true` and applies only when `ai.enabled` is true: opening a screen sends the Japanese texts of its permitted source files for translation. Set it to `false` to skip automatic screen translation. Ordinary expanded inspection can still request translation of a selected source label. [Direct Quick Edit](inspector-ui.md#sửa-với-ai) reuses local translations and waits for **Translate with AI** before sending a missing label. The target language, Vietnamese or English, is chosen in the popup and is not a configuration option.

`ai.translateRuntimeText` defaults to `false` and applies only when `ai.enabled` is true. When on, an eligible Japanese text without a prepared translation gets a **Translate this text** button in Overview. Pressing it sends the selected visible text of up to 200 characters to the configured AI provider. The answer appears in the same translation box. Private elements, editable fields, excluded routes and text that looks like a secret are skipped. Results stay in memory. Each browser connection allows one request at a time and up to 20 new provider requests per minute. See [ADR 0044](adr/0044-runtime-translation-button.md).

The [task model settings](#models-by-task) determine which model each enabled CLI runs. Use an alias or a full model name accepted by that CLI.

Resolution order: safe defaults → file base → `environments[Vite mode]` → inline `devanalyst({ config })`. Objects merge by section; arrays replace. Mandatory sensitive-file exclusions are always added back. Inline `bridge` settings override `config.bridge`. Explicit `preanalysis.analyzer.limits` override the depth profile. Environments use the Vite mode (`--mode testing`), not an implicit `.env`/`NODE_ENV` overlay. `NODE_ENV=production`, Vite production mode and builds disable runtime injection regardless of environment overrides. Every declared environment is validated; nested environments are invalid.

The helper exported by `@devanalyst/vite-plugin` types the **file input** including environments. `defineConfig` in `@devanalyst/core` remains the browser-safe immediate schema/default validator; it does not load files or accept environments.

Configuration is **trusted executable project code**, loaded through Vite's public TypeScript loader, just like `vite.config.ts`. Do not run CLI/configuration commands in an untrusted checkout. Application sources used for analysis remain parse-only. The entry file must be a regular non-symlink file up to 64 KiB. Missing files use defaults; syntax/import/schema errors report safe option names and recovery without printing supplied values. Imported configuration modules share the trusted-code boundary. Restart Vite after changing configuration or imported configuration helpers. Invalid plugin configuration leaves the host application usable and disables DevAnalyst; `doctor` and CLI `dev` fail with actionable errors.

## Models by task

These settings require beta.11 or later. Alt+Click a control and open **Settings**. When both providers are enabled, **Default AI** chooses the server-wide default immediately. Under **Providers by task**, leave a task on **Use default** or choose the provider it should try first. In manual mode only the chosen provider receives that task. In **Auto fallback**, the arrow shows the order in which the two providers may receive the same permitted input. Edits stay with the provider shown in the editor.

Under **Models by task**, configure the models that each CLI uses. Pick Claude Code or Codex, choose a model for each task and press **Apply**. You can configure both providers before applying. These tabs edit preferences without switching the active CLI. Only enabled providers appear. Background analysis requires existing background AI consent and AI source edits require `ai.editSource`.

All tabs connected to this development server share the settings. They survive a page refresh. **Project defaults** followed by **Apply** restores task providers and models. The separate **Default AI** selector keeps its current mode. Restarting the server restores the project configuration. Use `devanalyst.config.ts` to keep project choices across restarts.

| Task                                     | Key          | Claude Code | Codex           | Effort   |
| ---------------------------------------- | ------------ | ----------- | --------------- | -------- |
| Screen, selected and runtime translation | `translate`  | `haiku`     | `gpt-6-luna`    | `low`    |
| Background analysis                      | `background` | `haiku`     | `gpt-6-luna`    | `low`    |
| Expanded explanation                     | `explain`    | `sonnet`    | `gpt-6.2-sol`   | `low`    |
| Follow-up chat                           | `chat`       | `sonnet`    | `gpt-6.2-sol`   | `low`    |
| Legacy QA contract (no inspector UI)     | `qa`         | `sonnet`    | `gpt-6.2-sol`   | `low`    |
| Reviewed edits                           | `coding`     | `opus`      | `gpt-6.3-astra` | `medium` |

Set the following fields inside an existing trusted `ai` configuration with permission to use both providers.

```ts
taskProviders: { translate: 'claude', chat: 'codex' },
providers: {
  claude: { enabled: true, models: { background: 'haiku', chat: 'opus' } },
  codex: { enabled: true, models: { translate: 'gpt-6-luna', coding: 'gpt-6.3-astra' } },
},
```

A provider's `models` overrides individual tasks. Claude also accepts `ai.models` as a fallback and uses the legacy `preanalysis.claude.model` when set. An explicit explanation model supplies unset chat and QA models, and for Claude also the unset coding model. Codex retains `ai.providers.codex.codingModel` as its legacy edit override and `ai.providers.codex.model` as its general fallback. DevAnalyst passes models explicitly and runs Codex with `--ignore-user-config`.

The source editor uses the coding default for the provider you select. You can override that model for a review. A review in progress stays pinned to its submitted model. Models come from project defaults and built-in presets. Account availability and costs depend on the CLI provider. See [ADR 0062](adr/0062-task-model-settings.md).

## Full file preview

Since beta.11, **View full file** is available and off by default. Enable it only on a trusted development page. Scripts on that page can observe the entire original file including comments and code omitted by the bundler. Review each file yourself. Automatic filters cannot detect every secret.

```ts
export default {
  inspector: { layout: 'ide' },
  source: { include: ['src/**'], fullFile: ['src/features/lab/ui/InspectorLab.tsx'] },
};
```

Merge these settings into the existing configuration and restart the development server. For the Next.js playground use `app/**` and `app/components/InspectorLab.tsx`. List up to 64 exact workspace-relative JSX or TSX filenames. Inclusion rules, exclusions, canonical paths and client mapping still apply. This grants neither AI access nor write permission. Choose a mapped control and open Source. Use **View full file** to search the entire file, then **Back to snippet** to return to the selection.

Remove the entry or set `fullFile: []`, restart the server and reload the page to revoke access. Previously delivered content cannot be recalled. See [ADR 0074](adr/0074-source-file-view.md) for denial conditions and transfer limits.

## Local literal edits

Beta.11 adds a separate `source.editLiterals` permission. It defaults to `false`. For a trusted development project, merge the following into your configuration and restart the dev server.

```ts
export default {
  source: { include: ['src/**'], editLiterals: true },
  ai: { enabled: false },
};
```

For a Next project with client components under `app/`, use `app/**`. The source path policy and mandatory exclusions apply. Choose **Edit locally**, select a static value, enter the replacement and review the diff before applying. This works without a CLI or AI credentials. Enabling AI separately can start other requests such as translation. Only the AI editing permissions below enable AI proposals. See [ADR 0069](adr/0069-visual-coding.md).

## Vitest drafts

Test drafts are generated through the local development bridge and work with AI disabled. Review the synthetic cases first. Local generation requires permitted source files. It needs no provider login and has no effect on the independent save, merge and run permissions below. Jest supports unit drafts. Merge is limited to eligible Vitest unit files. Local component templates require a supported named button, labelled field or submit form export, React, React DOM, jsdom and Vitest. Install the selected optional packages in the host project.

Select **Local Vitest setup** to mock fetch or Axios. Choose one response for both transports, or select **Per endpoint** to define methods, paths, replies and call counts. Supported profiles are empty success, a sample list, HTTP 401, 422, 500 and network failure. A shared profile only affects requests through the selected transports. **Per endpoint** also refuses other fetch and XMLHttpRequest calls. See [the steps](inspector-ui.md#mock-api-theo-từng-endpoint). Use isolated test data.

For protected Playwright workflows, configure authentication in your own Playwright project using a dedicated test account. Keep any storage state outside version control. Start with a trusted test URL. The inspector never exports the login session.

For AI-assisted case names in the [Unit Test tab](inspector-ui.md#tạo-bản-nháp-vitest), enable these settings in a trusted development project with a configured Claude Code or Codex provider. Adjust both path lists to match your client code.

```ts
export default {
  source: { include: ['src/**'] },
  ai: {
    enabled: true,
    autoTranslate: false,
    generateTests: true,
    permittedPaths: ['src/**'],
  },
};
```

`ai.generateTests` defaults to `false` and is independent of `ai.editSource`. For a function, select **Let AI name the cases** under **Options**. For a component, use **Generate component tests with AI**. Both open a local preview first. The server validates the confirmed synthetic arguments and expectations on the local server. Your approval then sends the displayed declaration, case IDs, arguments, expectations and language to the displayed QA provider and model. PM notes stay in the browser. Enter only synthetic data. The provider supplies titles. DevAnalyst constructs the selected runner’s code locally. A preview expires after two minutes and is usable once. Source or destination changes require a fresh preview. See [ADR 0080](adr/0080-vitest-draft.md).

### Save and run from Inspector

Enable the [local actions](adr/0081-vitest-actions.md) you need and restart the development server. For example, use `source: { include: ['src/**'], writeTests: true, mergeTests: true, runTests: true }`. Each flag defaults off. Saving and running share one approval, and the button names both steps ([ADR 0098](adr/0098-one-approval-to-save-and-run.md)). To save without running, leave `runTests` off. Allow iframe and form navigation to the loopback bridge in development.

| Permission          | Action requiring approval                                                                                                   | React playground setting      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `ai.generateTests`  | Generate a draft with the configured provider                                                                               | `DEVANALYST_GENERATE_TESTS=1` |
| `source.writeTests` | Create a new sibling test file                                                                                              | `DEVANALYST_WRITE_TESTS=1`    |
| `source.mergeTests` | [Add reviewed cases](adr/0082-vitest-merge.md) to an existing Vitest file and update expectations that DevAnalyst generated | `DEVANALYST_MERGE_TESTS=1`    |
| `source.runTests`   | Run the whole selected file, including existing tests                                                                       | `DEVANALYST_RUN_TESTS=1`      |

**Run only in trusted projects.** Vitest, Jest, installed plugins and application imports execute with your local privileges. Install Vitest locally for the default runner. For coverage install the matching version of `@vitest/coverage-v8`. React component tests require React, React DOM and jsdom. The Jest unit option requires local Jest and TypeScript. Use `@jest/globals` for project type checking. Jest uses a temporary CommonJS transform and built-in V8 coverage. Only Vitest unit files can be merged. See [ADR 0083](adr/0083-inspector-testing.md). DevAnalyst uses a temporary Node test configuration and a 30-second limit. A component test gets 10 more seconds per case. Project aliases, setup scripts and DOM environments may require manual execution. No additional data is sent to AI by saving or running.

## Reviewed source edits

`ai.editSource` defaults to `false`. Enable it only in a trusted development project using [0.1.0-beta.13](releasing.md#010-beta13). Both `source.include` and `ai.permittedPaths` must cover the target and any references. For a Next app under `app/`, replace `src/**` with `app/**` in both lists and import the helper from `@devanalyst/next-plugin`. The coding controls pin one provider and model per submission, including in auto-fallback mode. The [in-page review dialog](adr/0047-in-page-source-review.md) requires explicit approval before writing. Allow iframe and form navigation to the local bridge origin in development.

```ts
import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  source: { include: ['src/**'] },
  ai: {
    enabled: true,
    editSource: true,
    autoTranslate: false,
    permittedPaths: ['src/**'],
    models: { coding: 'opus' },
    effort: { coding: 'high' },
  },
});
```

Beta.11 offers nine Codex presets for editing. Beta.10 includes only `gpt-6.3-astra`, `gpt-6.2-astra` and `gpt-6.1-terra`. Beta.11 adds `gpt-6.2-sol`, `gpt-6.1-sol`, `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna` and `gpt-5.6-luna`. On beta.10, set `ai.providers.codex.codingModel` to a specific additional model to include it in the menu.

The editing menu offers `low`, `medium`, `high`, plus `xhigh` and `max` for the `opus` and `gpt-6.3-astra` presets. Changing the model in the source editor leaves translation, explanation, chat and QA settings unchanged. See [ADR 0046](adr/0046-coding-model-effort-context.md).

The example disables automatic screen translation. Expanded inspection may still send source evidence. **View context** previews the edit locally. **Review diff** sends the instruction, target and checked references to the selected CLI. Each **Request further changes** submission sends the new instruction, original target, latest draft and the same checked references to that CLI. In the workspace, Structured Edit can include up to three additional checked static attributes across up to two permitted files. [Paired changes](adr/0083-inspector-testing.md) have syntax and revision checks only. During ordinary refinement, checking a new TypeScript error attaches its code and draft-relative line and column to the next submission. Up to four can be selected. Checks run locally and warnings allow manual approval. See [ADR 0070](adr/0070-draft-quality.md). The review frame retains the instruction history in memory. Only **Apply** writes the reviewed proposal to the workspace. See [the walkthrough](inspector-ui.md#sửa-với-ai) and [troubleshooting](troubleshooting.md#sửa-với-ai).

In beta.9, [form edits](adr/0060-edit-filter-jsx.md) use the existing edit and path permissions. Select the enclosing JSX or a verified component definition. **Component** context adds the enclosing definition as a read-only reference after the same checks. When a valid preview has no extra references, the inspector announces the switch to **Selection** and saves it. A blocked target remains blocked.

## Options

All sections are optional; unknown keys and invalid types/bounds fail validation.

| Option                       | Default                               | Behavior / limits                                                                                                                                                                                                     |
| ---------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workspaceRoot`              | `'.'`                                 | Source workspace relative to Vite root; source/cache/editor paths resolve within this workspace                                                                                                                       |
| `source.include`             | `['src/**']`                          | 1–100 workspace-relative file globs                                                                                                                                                                                   |
| `source.exclude`             | `[]` plus mandatory exclusions        | Up to 100 custom file globs; shared mapping, source reads, analysis, cache validation and editor access policy                                                                                                        |
| `routes.exclude`             | `[]`                                  | Up to 100 pathname patterns, each up to 512 characters; `*` stays within a segment, `**` crosses segments; literal other characters. Matches pathname or hash-route pathname; no queries/fragments/control characters |
| `analysis.depth`             | `'standard'`                          | `shallow`, `standard`, `deep`: deterministic maximum graph depth 4, 12, 24; other bounded analyzer budgets remain in force                                                                                            |
| `source.fullFile`            | omitted (off)                         | Up to 64 exact workspace-relative JSX or TSX files for [full file preview](#full-file-preview)                                                                                                                        |
| `source.editLiterals`        | `false`                               | Allow reviewed local JSX literal changes independently of AI (since beta.11)                                                                                                                                          |
| `ai.enabled`                 | `false`                               | Explicit consent; enabling requires nonempty `ai.permittedPaths`                                                                                                                                                      |
| `ai.provider`                | `'claude-code'`                       | Single provider, `'claude-code'` or `'codex'`. See [AI providers](#ai-providers).                                                                                                                                     |
| `ai.providers`               | unset                                 | Explicit allowed CLIs, executable names or paths and model settings                                                                                                                                                   |
| `ai.mode`                    | `'manual'`                            | `'manual'` or `'auto-fallback'`                                                                                                                                                                                       |
| `ai.taskProviders`           | inherit the default                   | Optional enabled provider per task. Keys are `translate`, `background`, `explain`, `chat` and `coding` (since beta.11).                                                                                               |
| `ai.priority`                | preferred CLI first                   | Each enabled provider name exactly once                                                                                                                                                                               |
| `ai.fallback`                | all three reasons enabled, 30 minutes | Applied only in automatic mode                                                                                                                                                                                        |
| `ai.permittedPaths`          | `[]`                                  | Up to 100 workspace-relative patterns intersected with source policy; source may be transmitted to provider                                                                                                           |
| `ai.depth`                   | `'standard'`                          | Independent AI context depth: `shallow`, `standard`, `deep`                                                                                                                                                           |
| `ai.models`                  | `{}`                                  | Claude defaults for the six [AI tasks](#models-by-task)                                                                                                                                                               |
| `ai.editSource`              | `false`                               | Enable [reviewed edits](#reviewed-source-edits) with explicit AI and path consent                                                                                                                                     |
| `ai.effort.coding`           | `medium`                              | Initial effort for source edits, subject to the selected model’s menu                                                                                                                                                 |
| `ai.concurrency`             | `1`                                   | 1–4; selected inspector/provider lanes retain their narrower concurrency controls                                                                                                                                     |
| `ai.timeoutMs`               | `60000`                               | 1000–300000 ms                                                                                                                                                                                                        |
| `cache.enabled`              | `true`                                | SQLite persistence; disabled leaves bounded in-memory analysis                                                                                                                                                        |
| `cache.directory`            | `'.cache/devanalyst'`                 | Dedicated normalized workspace-relative directory, no traversal; keep outside public/build outputs                                                                                                                    |
| `cache.maxSizeMb`            | `256`                                 | 1–4096 MiB logical cache budget; physical SQLite bytes differ                                                                                                                                                         |
| `inspector.enabled`          | `true`                                | Disable inspector and its bridge                                                                                                                                                                                      |
| `inspector.layout`           | `'classic'`                           | `classic` or `ide`. The [IDE preview](inspector-ui.md#ide-preview) opens developer tabs with resizing and docking.                                                                                                    |
| `inspector.theme`            | `'system'`                            | `system`, `light`, `dark`; browser's explicit saved display preference wins                                                                                                                                           |
| `inspector.language`         | `'en'`                                | `en`, `vi`, `ja` chrome; browser's saved display preference wins                                                                                                                                                      |
| `inspector.hoverDelayMs`     | `2000`                                | 0–10000 ms the pointer rests before the popup opens; `0` opens it at once. Alt+hover never waits                                                                                                                      |
| `inspector.shortcuts.toggle` | `'Alt+Shift+KeyI'`                    | Toggle explicit inspection outside editable controls                                                                                                                                                                  |
| `inspector.shortcuts.pin`    | `'Alt+KeyP'`                          | Pin/unpin while focus is in inspector, outside editable controls                                                                                                                                                      |
| `inspector.shortcuts.copy`   | `'Alt+KeyC'`                          | Copy metadata while focus is in inspector, outside editable controls                                                                                                                                                  |
| `editor.enabled`             | `true`                                | Allow explicit validated local source navigation                                                                                                                                                                      |
| `editor.command`             | `'code'`                              | Fixed `code`, `cursor` or `zed` CLI from trusted local PATH, then the installed macOS or Windows application                                                                                                          |
| `logLevel`                   | `'info'`                              | `debug`, `info`, `warn`, `error`, `silent` for structured event logging. Only `debug` opts into bridge event records; operational warnings remain visible through Vite                                                |
| `bridge.host`                | `'127.0.0.1'`                         | Loopback only                                                                                                                                                                                                         |
| `bridge.port`                | `0`                                   | 0–65535; zero automatically selects a free port                                                                                                                                                                       |
| `bridge.strictPort`          | `true`                                | Occupied fixed port fails DevAnalyst without stopping Vite                                                                                                                                                            |
| `bridge.maxPortAttempts`     | `10`                                  | 1–20, used with `strictPort: false`                                                                                                                                                                                   |
| `bridge.maxConnections`      | `32`                                  | 1–128                                                                                                                                                                                                                 |
| `bridge.maxMessageBytes`     | `16384`                               | 1024–65536 bytes                                                                                                                                                                                                      |
| `bridge.reconnectAttempts`   | `12`                                  | 0–20 bounded retries                                                                                                                                                                                                  |

Shortcuts use one or more distinct `Alt`, `Control`, `Meta`, `Shift` modifiers plus a physical `KeyboardEvent.code`: `KeyA`–`KeyZ` or `F1`–`F12`. All three shortcuts must be distinct regardless of modifier order; repeats are ignored. Avoid OS/browser-reserved combinations. Alt mouse inspection and Escape/Enter/menu navigation keep their existing meanings. Normal host inputs are preserved.

Route exclusions suppress automatic and explicitly selected source/AI analysis, including translation dispatch; selected lanes report `ROUTE_EXCLUDED`. Local DOM inspection and source mapping remain available. File exclusions also deny source/editor access. Queries, DOM values and private text are never sent to match routes.

Low-level Node integration options remain in `devanalyst({...})`: `enabled`, `preanalysis.enabled`, `preanalysis.backgroundAI`, `preanalysis.limits`, `preanalysis.analyzer`, `preanalysis.claude`, and `onEvent`. The trusted Node configuration resolves CLI executables. The server checks coding selections against its model menu and the active inspection. Automatic AI still needs separate `preanalysis.backgroundAI: true`; hover never starts inference. See [pre-analysis](preanalysis.md), [Claude controls](claude-code.md) and [cache recovery](persistent-cache.md).

## Commands and diagnostics

When `@devanalyst/cli` is installed/linked in a consumer, run `devanalyst`. In this repository after `pnpm build:packages`, use `node packages/cli/dist/bin.js` in place of the binary.

```sh
devanalyst --help
devanalyst setup .
devanalyst doctor . --mode development
devanalyst dev . --port 5173 --strict-port
devanalyst status . --url http://127.0.0.1:5173/
devanalyst analyze src/App.tsx .
devanalyst open src/App.tsx . --line 10 --column 3
devanalyst cache inspect .
# Stop Vite first, then clear persisted entries; restart Vite afterwards.
devanalyst cache clear .
```

- `setup` creates `devanalyst.config.ts` with only the `defineConfig` import and an empty object; the defaults (`src/**`, AI disabled) apply. It never overwrites a file or rewrites Vite configuration; add the plugin once if missing. It then loads the new file, and removes it with an `INVALID_CONFIG` error if loading fails, for example when `@devanalyst/vite-plugin` is not a direct dependency of the project (pnpm does not expose it through the CLI). Install both packages before running it.
- `doctor` validates Vite configuration, reports each permitted CLI’s version, compatibility and login status in `routing.providers` and indicates which provider can start. It keeps the legacy `claude` field for Claude projects. AI-disabled checks are advisory. The default check starts neither the bridge nor inference. Login alone cannot establish model entitlement or remaining quota.
- `doctor --probe-codex` explicitly requests a synthetic translation from an enabled Codex provider using its configured model. It can consume quota. The command does not send project source, retry inference or switch providers. Inspect `routing.providers.codex.diagnostics` for the failure stage, tested versions, required flags missing from the detected CLI, timing and recovery. A failed probe exits nonzero. See [ADR 0050](adr/0050-codex-diagnostics.md).
- `status` uses a bounded, read-only same-origin diagnostic endpoint on the exact local HTTP Vite base URL. Default is `http://127.0.0.1:5173/`; supply a different port/base when needed. It reports bridge state, browser count and aggregate mapping counts, including skipped sites by reason code. The response excludes credentials, routes, local paths and source text. Redirects/remote URLs are rejected. Failure suggests starting Vite, using its correct base, and checking CSP `connect-src`. No bridge port/token setup is needed.
- `cache inspect/clear` uses the real SQLite worker and guarded directory with guaranteed close, never deletes database files. **Offline administration:** stop Vite first; restart after clear so in-memory layers are reset. Clear removes all scopes/namespaces. Corrupt/incompatible databases remain preserved and expose a diagnostic with memory fallback; use the [recovery guide](persistent-cache.md).
- `analyze` reads one explicit allowed workspace-relative source and its bounded deterministic dependencies in a worker, returning source findings/diagnostics/metrics as JSON. It never invokes AI or executes application source.
- `open` uses the same path/position guards as browser editor navigation.

Exit codes: 0 success/help, 1 operational or readiness failure, 2 invalid configuration/usage or unsupported command. Commands do not echo arbitrary input values in errors. Configuration execution can still perform its own user-authored logging/side effects, as Vite configuration can.

Debug records are local structured JSON through the Vite logger with stable event names (`bridge.connected`, `bridge.route`, etc.), timestamp/scope and allowlisted metadata only. No source text, paths, routes, credentials, DOM values, user text or raw exceptions are logged. Failed sinks surface `LOG_WRITE_FAILED`; no disk log/telemetry is enabled.

## VS Code, Cursor and Zed

Set `editor.command` to `code` (default), `cursor` or `zed` and restart the development server. On macOS, an editor in `/Applications` or `~/Applications` works without further setup. On Linux, install the editor command in PATH. On Windows, DevAnalyst searches absolute PATH entries for `code.exe`, `cursor.exe` or `zed.exe`, then checks the per-user Programs folder and Program Files. Batch wrappers are excluded. Click **Open source in editor** for a current mapped JSX origin or **Open in editor** beside evidence; excerpts still expand independently without changing the application URL. Launch success means the editor exited successfully or a native Windows application remained running for five seconds. Automated tests use owned executable fixtures. Opening real VS Code and Zed was also checked by hand on macOS ([ADR 0030](adr/0030-hover-delay-code-view-editor-lookup.md)).

The authenticated bridge accepts bounded structural source references only. Node validates relative syntax, source include/exclude policy, mandatory sensitive exclusions, canonical containment, symlinks, regular-file size/inode identity, one-based line/column bounds and immediate source stability. It invokes a fixed executable with an argument array: `--reuse-window --goto /absolute/file:line:column`, or `--add /absolute/file:line:column` for Zed; no shell interpolation, arbitrary command, URI handler or file-read response. Editor requests are limited to one in flight per connection and at most one per second, with a launch timeout and browser recovery message.

Missing/disabled editors, excluded/missing files, invalid positions and source changes fail with recovery. Refresh stale inspection after saving. Local filesystem administrators, trusted editor executables and executable configuration remain a trust boundary; path checks cannot provide an OS sandbox or eliminate a privileged filesystem replacement after the final check. Windows tests cover drive letters, spaces and exact coordinates. See [ADR 0040](adr/0040-native-windows.md).

## Phase 11 framework integrations

The same configuration contract is shared by React/Vite and Next/React. Import `defineConfig` from the installed integration package. React/Vite uses the Vite mode; Next selects `development`. New source defaults, startup, client/server boundaries and the CLI's Vite-specific dev/doctor limits are documented in the [framework guide](frameworks.md). The shared Node implementation now lives in `@devanalyst/server`; existing Vite exports remain compatible.

## AI providers

AI mặc định tắt. Cấu hình cũ tiếp tục dùng Claude. Để dùng riêng Codex, đặt `ai.provider: 'codex'`, bật `ai.enabled` và khai báo `ai.permittedPaths`. Để đổi giữa hai CLI, thêm cấu hình sau vào `devanalyst.config.ts`. Với Next.js, dùng `defineConfig` từ `@devanalyst/next-plugin` và thay `src/**` bằng đường dẫn được phép như `app/**`.

```ts
import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  ai: {
    enabled: true,
    permittedPaths: ['src/**'],
    mode: 'auto-fallback',
    providers: {
      claude: { enabled: true, executable: 'claude' },
      codex: { enabled: true, executable: 'codex' },
    },
    priority: ['claude', 'codex'],
    fallback: {
      onQuotaExceeded: true,
      onRateLimit: true,
      onUnavailable: true,
      cooldownMinutes: 30,
    },
  },
});
```

- **Quyền gửi dữ liệu.** `providers` thay thế lựa chọn đơn. Chỉ các CLI có `enabled: true` trong danh sách được phép nhận dữ liệu. Khi tự chuyển, cùng câu hỏi, bằng chứng source hoặc nội dung dịch có thể được gửi tới cả Anthropic và OpenAI. Khi bật hai CLI, mỗi câu hỏi chỉ kèm bằng chứng của lựa chọn hiện tại, bỏ qua các lượt trò chuyện trước. Dịch màn hình từ source mặc định bật. Tắt bằng `autoTranslate: false`. Dịch text runtime và giải thích nền vẫn cần quyền riêng. Hover chỉ đọc dữ liệu đã chuẩn bị.
- **Chọn thủ công.** Đặt `mode: 'manual'` để chỉ cho phép đổi bằng tay. Ghim popup hoặc Alt+Click, chọn Claude Code hoặc Codex ở dòng **AI mặc định · mọi tab**. Lựa chọn áp dụng cho các tác vụ dùng mặc định và hủy yêu cầu cũ. Khởi động lại server sẽ dùng cấu hình ban đầu. Nút **Kiểm tra** kiểm tra đăng nhập, không gọi model để đo quota.
- **Theo tác vụ.** Từ beta.11, chọn **Nhà cung cấp theo tác vụ** rồi bấm **Áp dụng**. Ví dụ, đặt `ai.taskProviders: { translate: 'claude', chat: 'codex' }` để ưu tiên Claude cho dịch và Codex cho chat. Trong chế độ thủ công, từng tác vụ chỉ dùng bên đã chọn. Khi bật tự chuyển, bên còn lại có thể nhận cùng dữ liệu được phép. Mọi tab cùng dùng các lựa chọn này, kể cả khi đổi nhanh trong Chat.
- **Sửa với AI.** Mỗi yêu cầu sửa dùng riêng nhà cung cấp và model hiển thị trong ô sửa. Khi hết hạn mức, chọn lại tại đó rồi gửi lại. Thay đổi này không đổi cấu hình chung của các tab. Xem [cấu hình sửa mã](#reviewed-source-edits).
- **Tự chuyển.** Cần bật cả hai CLI. Dùng **Tự chuyển** để quay về thứ tự ưu tiên sau khi chọn tay. Khi gặp giới hạn tốc độ hoặc lỗi mạng tạm thời, DevAnalyst thử lại có giới hạn. Hết quota, thiếu CLI, phiên bản không tương thích hoặc chưa đăng nhập có thể chuyển ngay. Mỗi yêu cầu đổi tối đa một lần và dùng chung thời hạn. Bản workspace hiện thông báo trong từng tab khi chuyển, kèm tác vụ, hai CLI và lý do. Mở cài đặt để xem lại trong thời gian tạm dừng. Sau `cooldownMinutes` (1–1440), yêu cầu kế tiếp thử lại CLI ưu tiên. Lỗi quyền, dữ liệu nhạy cảm, source thay đổi, kết quả sai schema và hủy yêu cầu đều dừng lượt đó. Khi cả hai CLI đều lỗi, vẫn dùng được AST và từ điển.
- **Codex.** Dùng bản native `0.177.4` trên macOS hoặc một trong hai bản `0.177.3`, `0.177.4` trên Windows x64, đăng nhập ChatGPT qua `codex login` và kiểm tra bằng `codex login status`. Trên macOS, `/usr/bin/sandbox-exec` bảo vệ liên kết chỉ đọc tới `auth.json` trong `CODEX_HOME` của phiên hiện tại, mặc định là `~/.codex`. Nếu đặt `CODEX_HOME`, dùng đường dẫn tuyệt đối bên trong thư mục người dùng, ngoài dự án, không qua liên kết. Thư mục phải thuộc về người dùng hiện tại và chỉ người dùng này được ghi. File đăng nhập phải là file riêng, chỉ người dùng hiện tại có quyền truy cập. DevAnalyst từ chối cấu hình sai và không thử tài khoản khác. Xem [ADR 0057](adr/0057-macos-codex-login.md). Trên Windows, tiến trình bị giới hạn quyền dùng bản sao tạm chỉ đọc của file đăng nhập, tự xóa khi đóng. Nếu hết hạn, đăng nhập lại bằng CLI. Bản workspace chọn [model theo tác vụ](#models-by-task). Bản npm beta.10 dùng mặc định `gpt-6.3-astra`. Các thiết lập `providers.claude.models.translate` và `providers.claude.models.explain` ưu tiên hơn `ai.models`. Tài khoản phải có quyền dùng model đã chọn. Codex sử dụng hạn mức của tài khoản ChatGPT. Xem [phạm vi kiểm soát](adr/0043-cli-provider-routing.md).
- **Windows x64.** Dùng `codex.exe` trong PATH hoặc đặt `ai.providers.codex.executable` là đường dẫn tuyệt đối tới file `.exe`. Cần `csc.exe` của .NET Framework 64-bit, thư mục dự án và thư mục tạm riêng tư trên NTFS và file đăng nhập ChatGPT. DevAnalyst dùng `auth.json` trong `CODEX_HOME` của phiên hiện tại hoặc `%USERPROFILE%\.codex` khi chưa đặt biến này. Thư mục đăng nhập phải là đường dẫn tuyệt đối trong hồ sơ người dùng và nằm ngoài dự án. CLI dùng bộ chứng chỉ gốc đi kèm Node.js. DevAnalyst chạy trực tiếp `codex.exe`, dùng lại launcher đã biên dịch và kiểm tra đăng nhập mỗi lần gửi yêu cầu. Chỉ sau khi nhận câu trả lời hợp lệ, giao diện mới xác nhận AI đã phản hồi. Xem [cơ chế kiểm tra và cache](adr/0049-codex-direct-launch.md). Không dùng wrapper `.cmd` hoặc `.bat`. Xem [hướng dẫn PowerShell](playgrounds.md#codex-on-windows) và [giới hạn quyền](adr/0048-windows-codex.md).
