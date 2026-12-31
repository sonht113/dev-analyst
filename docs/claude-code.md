# Claude Code provider API

Bản beta.8 hỗ trợ chuyển thủ công giữa Claude Code và Codex CLI trên macOS và Windows x64. Khi cho phép tự chuyển, DevAnalyst có thể thử nhà cung cấp thứ hai cho tác vụ dịch, giải thích hoặc soạn ca kiểm thử. Mỗi yêu cầu sửa mã luôn ghim một nhà cung cấp. Xem [cấu hình, quyền gửi dữ liệu và giới hạn](configuration.md#ai-providers).

## Bật Claude Code khi cần

Mapping, source facts và inspector hoạt động khi AI tắt. Chỉ thực hiện phần này nếu muốn cho phép gửi source context tới Claude provider; tài khoản/model/quota và chi phí thuộc cấu hình Claude của bạn.

### Cài đặt và xác thực

Adapter yêu cầu native Claude Code có đủ tùy chọn no-tools ([ADR 0024](adr/0024-claude-cli-capability-check.md)). Từ `0.1.0-beta.6`, adapter nhận cả file `.exe` gốc trên Windows. Kiểm thử trên Windows dùng CLI giả lập. Phiên bản thiếu tùy chọn bị từ chối (`AI_CLI_INCOMPATIBLE`) trước khi gửi mã nguồn.

Cài native CLI và chọn đúng version theo [hướng dẫn cài phiên bản cụ thể của Anthropic](https://code.claude.com/docs/en/setup#install-a-specific-version). Kiểm tra:

```sh
claude --version
```

Mở `claude` và hoàn tất luồng xác thực chính thức trước khi dùng integration. DevAnalyst không tự đăng nhập hoặc chuyển tài khoản. Trạng thái auth/compatibility không chứng minh một inference thực sẽ thành công.

### Cho phép đúng source paths

Sửa phần `ai` trong config của app, ví dụ source của React/Vite nằm trong `src/`:

```ts
ai: {
  enabled: true,
  permittedPaths: ['src/**'],
  depth: 'standard',
  concurrency: 1,
  timeoutMs: 60000,
}
```

Các paths tính từ `workspaceRoot` và được giao với source policy. Với Next dùng `app/**` hoặc những thư mục thực sự cần thiết; không mở toàn bộ workspace nếu chỉ cần một vùng source.

Restart app. Với Vite, kiểm tra effective config và CLI bằng:

```sh
node packages/cli/dist/bin.js doctor apps/playground-react
```

Mặc định `doctor` chỉ kiểm tra CLI và đăng nhập. Riêng [`doctor --probe-codex`](adr/0050-codex-diagnostics.md) gửi một lời chào mẫu tới Codex đã bật và có thể tốn quota. Khi bật AI, compatibility/auth failure khiến doctor báo không sẵn sàng. Với Next, dùng provider readiness API trong [Claude guide](claude-code.md); project/plugin doctor hiện là Vite-specific.

### Khi nào AI chạy?

- Hover không khởi chạy inference mới.
- Khi bật AI, dev server kiểm tra CLI lúc khởi động. Terminal và popup báo đã nhận đăng nhập hoặc lý do chưa dùng được. Chỉ khi nhà cung cấp đang chọn trả lời thành công thì trạng thái mới xác nhận phản hồi. Nút **Kiểm tra** chỉ kiểm tra đăng nhập, không gọi model ([ADR 0049](adr/0049-codex-direct-launch.md)).
- Giải thích và hỏi đáp gửi kèm các khai báo biến cùng file mà biểu thức được chọn sử dụng, ví dụ `soldOut = product.stock === 0` ([ADR 0035](adr/0035-declarations-and-conditional-texts.md)).
- Khi AI bật, mở một màn hình sẽ gửi các text tiếng Nhật trong source được phép để dịch trước. Chỉ gửi text, không gửi code hay dữ liệu API. Tắt bằng `ai.autoTranslate: false` ([ADR 0027](adr/0027-component-flow-popup.md)). Các text được gửi theo thứ tự hiển thị trên màn hình (layout dùng chung trước) kèm tên component chứa text để dịch nhất quán.
- Text không nằm trong source (ví dụ lấy từ API) chỉ được dịch khi bạn bật `ai.translateRuntimeText: true` và nhấn **Dịch đoạn này** trên phần tử đã chọn ở chế độ mở rộng. Khi đó, chỉ text hiển thị của phần tử đã chọn (tối đa 200 ký tự) được gửi, không bao giờ khi hover, kết quả chỉ nằm trong bộ nhớ ([ADR 0038](adr/0038-hover-coverage-api-first-actions-and-layout-translation.md)).
- Popup của action đặt API lên đầu, hiển thị payload và nêu điều xảy ra khi API thành công, lỗi hoặc kết thúc (chuyển đến màn hình nào, cập nhật gì), dựa trên phân tích tĩnh nên không chứng minh code đã chạy.
- Explicit expanded inspection có thể gọi provider khi AI/path consent hợp lệ.
- Từ beta.11, mặc định dịch và phân tích nền bằng `haiku`, giải thích và chat bằng `sonnet`, sửa mã bằng `opus`. Chọn lại trong [Cài đặt → Model theo tác vụ](configuration.md#models-by-task).
- Giải thích tự động bằng AI (background AI) mặc định tắt và cần **thêm** `preanalysis.backgroundAI: true` ở integration options.

Ví dụ tùy chọn Vite, khi file config đã bật AI và giới hạn paths:

```ts
const inspector = devanalyst({
  preanalysis: { backgroundAI: true },
});
```

### Đề xuất sửa mã

Bật riêng [`ai.editSource`](configuration.md#reviewed-source-edits) để dùng [Sửa với AI](inspector-ui.md#sửa-với-ai). **Xem ngữ cảnh** đọc các đoạn mã cục bộ. **Xem diff** gửi chỉ dẫn, đoạn cần sửa và các đoạn tham khảo được chọn đến CLI đang hiển thị trong ô sửa. Khi tinh chỉnh trong khung duyệt, mỗi lượt gửi chỉ dẫn mới, đoạn gốc, bản nháp gần nhất và các tham khảo đã chọn tới cùng CLI. Dừng yêu cầu sẽ hủy phần xử lý đang chờ. Dữ liệu đã gửi không thể thu hồi.

CLI chạy với quyền chỉ đọc và trả về đoạn thay thế. DevAnalyst kiểm tra phạm vi, nội dung nhạy cảm, phiên bản mã nguồn và cú pháp. Khi bạn bấm **Áp dụng** trong popup, server cục bộ kiểm tra lại các file liên quan trước khi ghi. Hãy chạy kiểm thử của ứng dụng để xác nhận hành vi.

### Viết lại ca kiểm thử

Phần này dành cho beta.10 trở về trước. [Beta.11](adr/0065-developer-inspector.md) đã gỡ công cụ này khỏi Inspector.

Mở **Ca kiểm thử** để tạo danh sách cục bộ theo mã nguồn. Khi AI sẵn sàng, chọn **Viết lại ca này bằng AI** trong một ca cụ thể. Claude nhận nhãn, sự kiện, tình huống và điều kiện hoặc tác động của ca đó. Ngôn ngữ đầu ra theo giao diện inspector. Trạng thái, ghi chú của tester, nội dung DOM và đường dẫn file không được gửi cho Claude.

Do điều kiện có thể lấy từ module import, các file mã nguồn trong lượt phân tích phải nằm trong phạm vi nguồn và AI cho phép. DevAnalyst kiểm tra phiên bản các file tham chiếu trước và sau khi gọi CLI. Mỗi tab có tối đa một yêu cầu viết lại đang chạy và mười yêu cầu mỗi phút. Nếu bị từ chối hoặc hết thời gian, tiếp tục dùng bản cục bộ. Đối chiếu bản gợi ý `INFERRED` với yêu cầu nghiệp vụ trước khi sử dụng. Xem [ADR 0042](adr/0042-manual-qa.md).

## Provider API

Build with `pnpm build:packages`, install a native Claude Code executable that provides the required restricted options ([ADR 0024](adr/0024-claude-cli-capability-check.md)), and authenticate it separately using Claude's own supported flow. This package retains the project's `@devanalyst/ai` name. It is Node-only, opt-in and development-only; no SDK entitlement is assumed from CLI login.

When you explicitly inspect an action or ask about it, the configured provider may receive additional permitted excerpts from the caller, guard, hook, service, state-dependent JSX and reducer. Matching layout and route or menu guards may also be included. The selection and dependencies are checked again before reuse. Limit `ai.permittedPaths` to source suitable for transmission. Missing evidence can yield UNKNOWN. See [ADR 0056](adr/0056-selected-ai-context.md).

For an expanded JSX container, explanations and follow-ups may include up to 12 mapped events, restrictions and destinations inside the selection, within the same file and component and the existing 24-finding limit. Changing diagram scope is local. See [Business flows](adr/0052-business-flow.md).

Source, selected Japanese UI text and questions submitted for an explanation may be transmitted to the Claude provider. Since beta.13, a question prepared by **Ask AI why it fails** also sends the source of the tested function and the helpers and constants it uses, within `ai.permittedPaths`. The result, errors and logs of the run are not sent ([ADR 0022](adr/0022-conversational-follow-ups.md)). An explanation also sends the same-file variable declarations behind the selected expressions, such as `soldOut = product.stock === 0` ([ADR 0035](adr/0035-declarations-and-conditional-texts.md)). This includes questions developers type into the inspector's follow-up box ([ADR 0022](adr/0022-conversational-follow-ups.md)). With AI enabled, opening a screen also sends the Japanese texts of its permitted source files for translation, unless `ai.autoTranslate` is `false` ([ADR 0027](adr/0027-component-flow-popup.md)). Choosing another translation language in the popup sends the same texts once for that language ([ADR 0029](adr/0029-translation-language.md)). Enable only permitted, non-sensitive source paths. Never pass password/form values, private UI contents or credentials. File exclusions and heuristic secret detection cannot identify every possible secret in an allowed source file.

Check the installation and local CLI auth status without inference:

```sh
node --input-type=module <<'JS'
import { createClaudeCodeProvider } from '@devanalyst/ai';
const provider = createClaudeCodeProvider({ workspaceRoot: process.cwd() });
console.log(await provider.checkReadiness());
JS
```

Auth status leaves `nonInteractive: 'unverified'`. An explicitly enabled readiness probe sends only a synthetic Japanese greeting, invokes the configured model, may incur provider charges, and validates its structured response:

```sh
node --input-type=module <<'JS'
import { createClaudeCodeProvider } from '@devanalyst/ai';
const provider = createClaudeCodeProvider({
  workspaceRoot: process.cwd(),
  ai: { enabled: true, permittedPaths: ['apps/playground-react/src/**'] },
  maxBudgetUsd: 0.15,
  retries: 0,
});
console.log(await provider.checkReadiness({ probe: true }));
JS
```

`ready` means that particular bounded request succeeded. Auth, model entitlement, network access and quota may change afterward. This integration does not log in automatically, change provider accounts, refresh projects with shell commands or fall back to an API SDK. The configured model defaults to `sonnet`; an unavailable model returns a failure.

Use deterministic findings as explanation context. The example below is a Node program for an explicitly permitted React workspace; it sends the selected source evidence when enabled:

```ts
import { createStaticAnalyzer } from '@devanalyst/analyzer';
import { createClaudeCodeProvider } from '@devanalyst/ai';

const workspaceRoot = process.cwd();
const source = { include: ['apps/playground-react/src/**'] };
const analysis = await createStaticAnalyzer({ workspaceRoot, source }).analyzeDetailed({
  requestId: 'selected-source',
  sources: [{ file: 'apps/playground-react/src/main.tsx', start: null, end: null }],
});
const provider = createClaudeCodeProvider({
  workspaceRoot,
  source,
  ai: { enabled: true, permittedPaths: source.include, concurrency: 1, timeoutMs: 60000 },
});
const controller = new AbortController();
const result = await provider.explainDetailed({
  requestId: 'explanation',
  evidence: analysis.findings,
  sourceHashes: analysis.sourceHashes,
  depth: 'standard',
  question: 'Giải thích điều kiện hiển thị và callback theo source; nêu rõ phần chưa biết.',
  // Supply uiText only for deliberately selected public labels, for example [{ id: 'save', text: '保存' }].
  signal: controller.signal,
});
console.log(result.findings, result.citations, result.usage);
// In a real UI, controller.abort() cancels obsolete requests.
```

Select relevant findings before calling rather than sending an entire graph. The default cap is 24 findings/eight source files; oversized contexts are rejected. Missing or changed source hashes, stale evidence and snippets that no longer match source also reject. Non-source UNKNOWN findings can be retained in your deterministic UI, but cannot be submitted as source evidence to this provider. UI-only translation is supported with `evidence: []`; it remains UNKNOWN when no source evidence exists. AI prose with actual source citations is capped at INFERRED; keep the original deterministic VERIFIED facts alongside it.

`explain(request)` provides the existing `Finding[]` interface; `explainDetailed(request)` additionally returns resolved citations and measured usage. The model supplies IDs only, and Node attaches actual source references. No generated source paths are trusted. The adapter investigates relationships within the supplied context; it has no autonomous repository-reading tools. It neither edits original text nor displays results in the inspector yet.

## Status at startup

With `ai.enabled`, the dev server checks the CLI after the bridge is ready. The terminal and popup distinguish login detection from a validated provider response. Login checks never invoke a model. A manual check clears earlier inference evidence ([ADR 0049](adr/0049-codex-direct-launch.md)).

## Configuration and errors

Optional bounds include `maxQueue`, `retries`, `retryDelayMs`, `maxFindings`, `maxFiles`, `maxSourceBytes`, `maxContextBytes`, `maxInputTokens`, `maxOutputTokens`, `maxTotalTokens`, `maxBudgetUsd` and `maxOutputBytes`. Limits/deadlines cover queued work too. `depth` communicates requested explanation detail; all depths retain the same configured safety ceilings. `executable` is a trusted executable path/name, never a shell command string or additional arguments.

`CLI_NOT_INSTALLED`, `AI_CLI_INCOMPATIBLE`, `AI_AUTH_UNAVAILABLE`, `AI_QUOTA_EXHAUSTED`, `AI_RATE_LIMITED`, `AI_PROVIDER_UNAVAILABLE`, `AI_CLI_FAILED`, `AI_INVALID_OUTPUT`, `AI_PERMISSION_DENIED`, `AI_CONTEXT_REJECTED`, `AI_BUDGET_EXCEEDED`, `AI_QUEUE_FULL`, `AI_TIMEOUT`, `CANCELLED` and workspace/source-change errors distinguish failure classes. Never display/log raw child output or provider identity/credential metadata. Readiness returns a sanitized error object; explanation calls reject with a sanitized `DevAnalystError`.

Only recognized transient network/overload or rate errors retry; no permission bypass, editing tool or shell fallback exists. CLI internal/schema retries are disabled. Supplied input-token estimates exclude hidden CLI framing; provider usage is checked when reported. The CLI spend estimate is not a hard billing cap. A cancelled call may still have consumed provider tokens.

The workspace accepts native macOS/Linux releases and Windows `.exe` files that advertise the required restricted options. Windows tests use an owned executable fixture. Live checks have run on 2.1.337 and 2.1.346. The provider passes `USER` so the CLI can find a macOS Keychain login. Releases without the required options, Windows batch wrappers, custom gateways/third-party routing, managed policies that conflict with required flags and authenticated model availability outside the checked account are unsupported. Do not remove safety flags to make an incompatible environment work. See [ADR 0008](adr/0008-claude-code-provider.md) for the exact controls/trust boundary and [validation](phase-06-validation.md) for tests and actual local readiness.
