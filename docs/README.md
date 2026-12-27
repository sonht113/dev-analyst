# Tài liệu DevAnalyst

Quay về [giới thiệu và quick start](../README.md). DevAnalyst hỗ trợ React + Vite và Next.js + React trong [phạm vi đã kiểm thử](frameworks.md#verified-envelope). Tài liệu phân biệt mã nguồn hiện tại, bản npm đã phát hành và kết quả validation lịch sử.

## Cài đặt và sử dụng

| Hướng dẫn                                                                       | Nội dung                                                                 |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [Cài vào ứng dụng](frameworks.md)                                               | Packages, phiên bản, React/Vite, Next App Router, gỡ cài đặt và giới hạn |
| [Inspector](inspector-ui.md)                                                    | Hover, chọn phần tử, source, bản dịch, confidence, theme và privacy      |
| [Sửa với AI](inspector-ui.md#sửa-với-ai)                                        | Duyệt diff từ beta.8, sửa biểu mẫu và tự chuyển ngữ cảnh trong beta.9    |
| [Thử sửa biểu mẫu](playgrounds.md#edit-a-form-in-the-beta9-workspace)           | Chọn JSX hoặc định nghĩa component, kiểm tra quyền và mã tham khảo       |
| [Kiểm tra nút duyệt](inspector-ui.md#kiểm-tra-nút-duyệt-trên-playground-nextjs) | Điều kiện ẩn và khóa, luồng nghiệp vụ và ảnh hưởng API                   |
| [Từ điển dự án](configuration.md#project-glossary)                              | Thuật ngữ Nhật sang tiếng Việt hoặc tiếng Anh khi AI tắt                 |
| [Cấu hình, CLI và editor](configuration.md)                                     | File/mode config, source paths, options, diagnostics, VS Code/Cursor/Zed |
| [Claude Code](claude-code.md) và [Codex](configuration.md#ai-providers)         | Bật AI, consent, thời điểm truyền dữ liệu, readiness và provider API     |
| [Xử lý lỗi](troubleshooting.md)                                                 | Triệu chứng, kiểm tra và recovery                                        |
| [Trạng thái phát hành](releasing.md#npm-scope-migration)                        | Chuyển 9 package sang `@devanalyst/*` và lịch sử các bản npm             |

## Chạy thử và phát triển

| Hướng dẫn                                                     | Nội dung                                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [Thiết lập repository](development.md)                        | Node/pnpm, cài dependencies, chạy app, kiểm tra kết nối và build production                      |
| [Commerce playgrounds](playgrounds.md)                        | Workflow đơn hàng, demo API, hover và hành trình thử nghiệm                                      |
| [Example bán hàng tiếng Nhật](../examples/react-ja/README.md) | Consumer npm độc lập, kiến trúc feature và bộ test riêng                                         |
| [Kiểm thử](testing.md)                                        | Active gates, fixture policy, E2E và giới hạn verification                                       |
| [Kiểm chứng bằng Codex](beta9-codex-validation.md)            | Bản workspace trên React + Vite và Next.js, [cách chạy lại](testing.md#kiểm-tra-bằng-codex-thật) |
| [Browser tooling](browser-tooling.md)                         | Codex project config, Playwright MCP có cửa sổ và browser executable                             |
| [Contributor instructions](../AGENTS.md)                      | Phạm vi được phép, engineering requirements và phase discipline                                  |

## Kiến trúc và API

| Tài liệu                                        | Nội dung                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [Architecture](architecture.md)                 | Package/runtime boundaries và mô hình bằng chứng nguồn                                                                            |
| [Repository structure](repository-structure.md) | Chín package, hai playground và các artifact lịch sử                                                                              |
| [Static analysis](static-analysis.md)           | Node analyzer API, evidence và resource limits                                                                                    |
| [Pre-analysis](preanalysis.md)                  | Scheduling, route cancellation, priorities và background AI                                                                       |
| [Persistent cache](persistent-cache.md)         | SQLite, invalidation, administration và recovery                                                                                  |
| [ADRs](adr/)                                    | Các quyết định kiến trúc, gồm [framework scope](adr/0013-framework-adapters.md) và [gỡ Vue/Nuxt](adr/0020-remove-vue-and-nuxt.md) |

## Kế hoạch và bằng chứng kiểm thử

- [Kế hoạch P0 trước v0.1.0](p0-release-plan.md) nêu thứ tự triển khai, bộ ca đối chứng và điều kiện quyết định phát hành.
- [Đối chứng M0](p0-baseline.md) ghi các ca chờ QA duyệt, phép đo trước A1 và giới hạn của hai ứng dụng mẫu.
- [Kế hoạch Unit Test từ phần tử đang chọn](unit-test-plan.md) đề xuất ba mốc tìm hàm, duyệt ca nghiệp vụ và tạo bản nháp Vitest.
- [Hiệu năng beta.9](beta9-performance.md) đo lần mở đầu, nhiều tab và cập nhật chỉ mục sau khi lưu file trên React + Vite.
- [Master plan phân tích nghiệp vụ](master-plan.md) trình bày hướng Hybrid, phạm vi từ phần tử đến ứng dụng, Record thủ công và đề xuất nghiệm thu beta.9.
- [Progress](progress.md): trạng thái tính năng và các mục còn lại.
- [Mini IDE cho tab Mã nguồn](source-mini-ide-plan.md) ghi lại đợt 0–5, cách điều hướng giữa các hàm, quyền xem toàn file và số đo trên playground.
- [Kế hoạch cải tiến popup diff](diff-review-plan.md) mô tả Side by side và chat để tinh chỉnh đề xuất.
- [Implementation plan](implementation-plan.md): 18 capability requirements và Definition of Done.
- [Project constitution](project-constitution.md): identity, engineering, privacy và phase discipline.
- [Conversation overview](chat-session-overview.md): bàn giao các phase và quyết định đã chấp nhận.
- [Phase 10 validation](phase-10-validation.md): typed config, CLI, editor và developer experience.
- [Phase 11 validation](phase-11-validation.md): kết quả tại thời điểm báo cáo; không phải kiểm thử lại mỗi lần sửa tài liệu.
- [Hover/playground validation](hover-playground-validation.md), [element flow validation](element-flow-validation.md) và [CI watcher validation](ci-watcher-validation.md): bằng chứng cho các follow-up cụ thể.

Các phase report và ADR cũ giữ phạm vi lịch sử. Dùng framework guide, progress và release guide để xác định phạm vi hiện tại. Việc phát hành beta không đồng nghĩa hoàn tất acceptance checklist; live authenticated model quality và whole-project performance/accessibility vẫn cần đối chiếu các validation tương ứng.
