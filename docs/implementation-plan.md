# DevAnalyst implementation plan

The [business analysis master plan](master-plan.md) describes the direction after beta.8 and proposed acceptance scenarios for beta.9. The capability requirements and Definition of Done below remain in effect.

**The owner authorized Phase 11 to add Next.js + React alongside React + Vite.** [ADR 0013](adr/0013-framework-adapters.md) supersedes the historical React-only restriction for that target. Vue 3 + Vite and Nuxt 4 were removed on 2026-12-01 ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)). Existing capabilities and evidence/privacy/release standards remain required; support is limited to [tested configurations](frameworks.md).

This document is a roadmap, not authorization to begin a development phase. Phase 02 was explicitly authorized for Vite integration and the local bridge; see [progress](progress.md) and the [Phase 02 report](phase-02-validation.md) for actual status. The owner separately authorized **Phase 03 — Browser Element Inspector**, delivered before React mapping; see [ADR 0005](adr/0005-browser-element-inspector.md). The owner then authorized **Phase 04 — Reliable DOM-to-Source Mapping**; see [ADR 0006](adr/0006-react-source-mapping.md). The owner then authorized **Phase 05 — Static Code Analysis Engine**; see [ADR 0007](adr/0007-static-analysis-engine.md). The owner then authorized **Phase 06 — Claude Code CLI AI Integration**; see [ADR 0008](adr/0008-claude-code-provider.md). Later work does not begin automatically.

## Required feature coverage

| ID  | Required React + Vite capability                                     | Required acceptance evidence                                                                                             |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| F01 | Automatic development-only Vite Plugin API integration               | Real Vite lifecycle, teardown, host failure isolation, and production exclusion tests                                    |
| F02 | Hover, Alt+Hover, Alt+Click, and custom right-click actions          | Browser interaction and keyboard tests; normal browser/app behavior remains available                                    |
| F03 | Japanese-to-Vietnamese UI text translation                           | Validated translation output, uncertainty/error states, cache reuse, original text preserved                             |
| F04 | Reliable DOM-to-JSX source mapping                                   | Realistic nested/conditional/list/lazy/HMR fixtures, source maps preserved, ambiguity reported                           |
| F05 | React component identification                                       | Evidence-backed component/file references across wrappers and nested components; unsupported patterns explicit           |
| F06 | Props and conditional rendering analysis                             | AST/source evidence for props and conditions; runtime assumptions labeled                                                |
| F07 | Event handler and callback tracing                                   | Verified source call relationships across supported callbacks/files, uncertainty for dynamic behavior                    |
| F08 | State management and hook analysis                                   | React hook/state dependencies and state-change evidence; unsupported state patterns explicit                             |
| F09 | API call detection and tracing                                       | Source-backed call chains and endpoint expressions; no invented endpoints or runtime execution claims                    |
| F10 | Navigation/routing analysis, including React Router where applicable | SPA route changes and source-backed destinations, dynamic destinations labeled                                           |
| F11 | Claude Code CLI integration                                          | Installation/auth/quota handling, validated output, cancellation/timeouts, bounded work, enforced read-only execution    |
| F12 | Automatic page pre-analysis                                          | Relevant React file selection, priority/deduplication, accurate incremental progress, cancellation on obsolete routes    |
| F13 | Persistent caching and source-change invalidation                    | SQLite persistence, relevant cache keys, targeted invalidation, stale labels, migration/corruption/size tests            |
| F14 | Floating inspector with source evidence                              | Isolated accessible UI, themes, viewport changes, loading/error states, confidence/evidence display                      |
| F15 | Source navigation to VS Code or Cursor                               | Validated workspace file/position, safe editor invocation, actionable unavailable-editor errors                          |
| F16 | AI follow-up questions about selected elements                       | Selected-element evidence context, opt-in/path restrictions, validated responses, cancellation/error tests               |
| F17 | Configuration, diagnostics, and CLI utilities                        | Validated config loading/defaults, consent controls, useful diagnostics, documented executable commands                  |
| F18 | Automated testing, documentation, and NPM release preparation        | Complete test matrix, executable docs, package/export checks, scope/license/release checks; publication remains explicit |

All rows are mandatory before product completion. Evidence-first findings, privacy, development-only operation, security, performance, accessibility, and host failure isolation apply across the entire matrix.

## Beta.9 · Các phase thực hiện

Tiếp nối [beta.8](progress.md), dùng [tám đáp án, điểm chọn và kết luận cần chặn](master-plan.md#5-phạm-vi-đề-xuất-cho-beta9) làm chuẩn đối chiếu. Giữ nguyên F01–F18. Chỉ mở phase kế tiếp sau khi kiểm thử phase hiện tại đạt. Nếu có lỗi, sửa và chạy lại các hành trình bị ảnh hưởng trước khi đi tiếp.

| Phase | Phạm vi                                                                                                                  | Điều kiện qua Chromium E2E                                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| 9.1   | Đo hiện trạng với AI tắt. Cố định hành vi thật và đối chứng âm cho tám ca.                                               | React kiểm tra duyệt, chi tiết, refresh ở biên 3/4/5. Example kiểm tra Card/Table, giỏ, coupon, mở/hủy/xác nhận và hai vai trò.       |
| 9.2   | Dùng bằng chứng đúng nơi gọi, tách định nghĩa khỏi từng usage. Loại ứng viên xung đột và nguồn lỗi thời.                 | Hai nơi gọi khác nhau, chọn lại, đổi file cha qua HMR, khởi động lại và kiểm tra tab Source/Business.                                 |
| 9.3   | Lần theo callback đổi tên, hook, Context, dispatch và nhánh reducer. Dừng ở liên kết động, vòng lặp hoặc nhiều provider. | Kiểm tra hai bố cục, đích của dispatch và nhánh không liên quan. Kiểm tra riêng coupon, mở, hủy và xác nhận.                          |
| 9.4   | Giữ đúng toán tử và phủ định, đối chiếu Overview, Business, Source, Tester và ngữ cảnh AI.                               | Đổi tên biến, kiểm tra phạm vi QA, bốn điều kiện duyệt, giới hạn quyền frontend và provider fixture. Chạy lại toàn bộ E2E và example. |

Cả bốn phase đã qua kiểm thử tự động. [Đánh giá bằng Codex thật](beta9-codex-validation.md) đã kiểm tra lại các quan hệ liên file trong giải thích và Chat sau khi sửa 9.4 trên React + Vite và playground Next.js App Router với Webpack và Turbopack. Xem [báo cáo theo phase](progress.md) và [ma trận nghiệm thu](testing.md#beta9--example-với-package-local).

Mỗi phase chạy `pnpm check` và E2E liên quan theo [testing](testing.md). Thay đổi dùng chung phải qua cả Next Webpack và Turbopack. Example là dự án độc lập, chạy `pnpm --dir examples/react-ja test:e2e` cho bản npm. Kiểm tra sửa đổi bằng fixture local riêng. Ghi kết quả ở [progress](progress.md). Khi hồi quy, hoàn tác riêng thay đổi phase gây lỗi, giữ test tái hiện và kiểm tra lại từ phase gần nhất đạt. Đánh giá model thật cần quyền gửi dữ liệu và đáp án cần người phụ trách duyệt trước phát hành. Không bao gồm Record, backend hay publish.

## Historical implementation sequence

The phases below are planned work, with execution requiring a separate owner request. The historical phases below targeted React + Vite; the separately authorized Phase 11 extends the implementation.

| Phase                                                       | Deliverables                                                                                                                             | Exit criteria                                                                                                                              |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 01 — Foundation and scope alignment                         | Reuse completed strict TypeScript tooling/contracts; align active workspace/CI targets without deleting completed work without approval  | Seven active packages and one React fixture identified; scoped tooling is verified before it is described as isolated                      |
| 02 — Vite lifecycle and local services                      | Development-only integration, validated bridge protocol, workspace source access, configuration/diagnostics foundation                   | F01 and relevant F17 checks; production exclusion, origin/authorization/path protections, teardown, graceful failures                      |
| 03 — Browser Element Inspector (explicit owner prompt)      | Local DOM selection/metadata, isolated overlay, context actions, pin/copy/keyboard, accessible frames/shadow roots, SPA/HMR recovery     | Browser/privacy/accessibility/interaction tests; source mapping and editor actions remain pending                                          |
| 04 — Reliable DOM-to-Source Mapping (explicit owner prompt) | JSX/TSX source metadata, component identification, source maps, HMR and ambiguous mapping handling                                       | F04–F05 against realistic React fixtures, including conditional/list/lazy patterns                                                         |
| 05 — Static Code Analysis Engine (explicit owner prompt)    | Props/conditions, callbacks, handlers, state/hooks, API/navigation and React Router evidence                                             | F06–F10 with source-backed findings and explicit unsupported/dynamic cases                                                                 |
| Pending — Analysis evidence UI and editor navigation        | Connect source evidence/editor actions to the Phase 03 UI; complete evidence-specific keyboard/accessibility/themes                      | F02, F14–F15; event preservation, isolation, scrolling/resizing, SPA/HMR/error recovery                                                    |
| 06 — Claude Code CLI AI Integration (explicit owner prompt) | Enforced no-tools Node provider API, opt-in source context, Vietnamese explanations/translation, readiness, bounded subprocess lifecycle | F03/F11/F16 provider foundation; source preservation, auth/quota/timeout/cancellation/schema/privacy tests; UI composition remains pending |
| 07 — Predictive analysis and persistence                    | Route-aware queue, prioritization, incremental updates, layered SQLite caches and invalidation                                           | F12–F13; bounded resource usage, relevant cache identity, stale/corruption/migration handling, measured responsiveness                     |
| 08 — Complete product verification and release preparation  | Finish diagnostics/CLI, full user journeys, performance/security/accessibility hardening, package/docs/release preparation               | F17–F18 and every Definition of Done item; no unfinished capability is deferred to claim completion                                        |

Dependencies between these phases may justify scoped sequencing adjustments documented in an ADR. They do not authorize dropping features or creating generic framework compatibility infrastructure. Disposition of preserved historical code requires explicit owner approval; it is not a deletion step implied by this plan.

## Owner-authorized Phase 10 — Developer Experience and Configuration

The owner separately authorized typed configuration/environment support, operational CLI commands, Claude/bridge diagnostics, configurable shortcuts/depth/exclusions, VS Code/Cursor navigation, safe path/position checks, actionable errors and opt-in debug logging. Delivery retains DevAnalyst identity and React + Vite scope. See [ADR 0012](adr/0012-developer-configuration-cli-editor.md), [reference](configuration.md) and [validation](phase-10-validation.md). This is the active delivery for F15/F17; historical sequence labels above do not authorize additional work. Conversational follow-ups and complete release gates remain required.

## Owner-authorized Phase 11 — Framework adapters

Independent React/Next JSX strategies (the Vue/Nuxt SFC strategy was removed per [ADR 0020](adr/0020-remove-vue-and-nuxt.md)), neutral browser inspection and shared Node services, native development integrations, honest client/server boundaries, original evidence, route-aware pre-analysis, shared enforced Claude/cache/UI, development-only production exclusion and realistic framework playground/integration tests. See [architecture](architecture.md), [setup/limits](frameworks.md), [ADR 0013](adr/0013-framework-adapters.md) and [validation](phase-11-validation.md). This authorization does not start another phase or resolve pending product/release gates.

## Definition of Done

DevAnalyst is complete only when all of the following hold for React + Vite:

- F01–F18 are implemented, documented, and verified through relevant unit, integration, and real browser tests. Foundation builds and a counter fixture are insufficient.
- DOM-to-JSX mapping preserves behavior/source maps and passes realistic nested, conditional, repeated, lazy-loaded, SPA, and HMR cases. Ambiguous and unsupported patterns are reported explicitly.
- Component, props/conditions, handler/callback, state/hook, API, and routing explanations distinguish verified static relationships from runtime execution and include actual source evidence. Missing evidence yields `UNKNOWN`.
- Inspector interaction, translation, follow-ups, source evidence, and VS Code/Cursor navigation work together without altering application text, normal browser behavior, or sensitive input handling.
- AI is explicitly enabled by the user, limited to permitted sources, enforced read-only at runtime, protected against secret disclosure, and resilient to missing CLI, authentication/quota failures, invalid output, cancellation, and timeouts. Provider transmission is disclosed.
- Page pre-analysis and caches deduplicate/bound work, invalidate affected results on source/dependency changes, label stale results, and recover from corruption/migration issues without persisting sensitive runtime values.
- Production builds contain no inspector injection, running AI bridge, development endpoints, or leaked local source paths, with automated proof. DevAnalyst failures do not block the host app or HMR.
- Accessibility, themes, keyboard/mouse operation, scrolling/resizing, SPA navigation, lazy loading, loading/error states, disconnects, source changes during analysis, and recovery are covered.
- Performance is measured under documented conditions, including the cached response target below 100 ms and bounded depth, queues, concurrency, and memory; limitations and regressions are recorded honestly.
- Lint, typecheck, unit/integration tests, native builds, E2E journeys and package/export/boundary checks cover all authorized framework targets. Unsupported configurations remain explicit.
- Configuration, diagnostics, CLI, executable documentation, install/build/package workflows, security/privacy guidance, and release artifacts are ready. NPM scope ownership, licensing, versioning, and release policy are resolved before release; package publication requires explicit authorization.

## Future Roadmap

Further frameworks require explicit owner authorization. Angular/Svelte integrations, later phases and publication are outside Phase 11.
