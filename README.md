# <img src="website/assets/favicon.png" width="32" height="32" alt=""> DevAnalyst

[![npm version](https://img.shields.io/npm/v/@devanalyst/vite-plugin)](https://www.npmjs.com/package/@devanalyst/vite-plugin)
[![npm downloads](https://img.shields.io/npm/dm/@devanalyst/vite-plugin)](https://www.npmjs.com/package/@devanalyst/vite-plugin)
[![CI](https://github.com/sonht113/dev-analyst/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/sonht113/dev-analyst/actions/workflows/ci.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**AI-Powered Frontend Code Inspector** — kiểm tra phần tử trên trình duyệt, tìm vị trí trong source và xem điều kiện hiển thị, handler, API, navigation có bằng chứng nguồn.

- Hover để đọc giải thích component; **Alt+Click** để chọn phần tử và xem source.
- Xem cả nút chưa render, đọc luồng nghiệp vụ và tìm thao tác hoặc component có thể chịu ảnh hưởng khi API thay đổi.
- Ghim rồi kéo popup sang vị trí thuận tiện để xem giao diện bên dưới.
- Giao diện tiếng Việt/Anh/Nhật; dịch nhãn tiếng Nhật sang tiếng Việt hoặc tiếng Anh.
- Phân tích nguồn deterministic, mở VS Code/Cursor/Zed và hỏi AI khi chủ động bật tính năng này.
- Chỉ hoạt động khi phát triển; giữ nguyên UI của ứng dụng.

Hỗ trợ **React + Vite** và **Next.js + React** (App Router, Webpack/Turbopack) trong [phạm vi đã kiểm thử](docs/frameworks.md#verified-envelope). Vue/Nuxt đã bị gỡ bỏ; Angular, Svelte và các integration khác nằm ngoài phạm vi.

DevAnalyst dùng giấy phép **MIT**. Từ [`0.1.0-beta.10`](docs/releasing.md#010-beta10), cả 9 package dùng scope `@devanalyst/*`. Khi nâng cấp từ beta.9, hãy đổi tên dependency và các import trong ứng dụng, kể cả trong `devanalyst.config.ts`. Lệnh `devanalyst` giữ nguyên.

[Hướng dẫn chuyển scope](docs/releasing.md#npm-scope-migration) · [Plugin Vite](packages/vite-plugin/README.md) · [Plugin Next.js](packages/next-plugin/README.md) · [CLI](packages/cli/README.md)

[Changelog](CHANGELOG.md) · [GitHub Releases](https://github.com/sonht113/dev-analyst/releases)

### Điểm mới trong beta.13

`0.1.0-beta.13` đã phát hành trên npm cho cả 9 package `@devanalyst/*`. Cả `latest` và `beta` đều trỏ tới bản này. [Ghi nhận phát hành](docs/releasing.md#010-beta13)

- **[Test một hàm với một lần duyệt](docs/inspector-ui.md#test-một-hàm)**. Mỗi ca là một dòng gồm dữ liệu vào, kết quả mong đợi và kết quả chạy. Duyệt một lần là ghi file và chạy luôn.
- **Dùng được trên dự án lớn**. Inspector theo dõi tới 8.192 file JSX, đọc được component có tham số kiểu như `<Select<string> />` và chạy được test của hàm import qua alias.
- **[Hỏi AI vì sao test sai](docs/inspector-ui.md#ghi-file-và-chạy-vitest)** kèm mã nguồn của hàm được test, trong phạm vi thư mục bạn cho phép.

Tab **[Unit Test](docs/inspector-ui.md#kiểm-thử)** (tên trong beta.11 và beta.12: Kiểm thử) tạo và chạy Vitest hoặc Jest mà không cần AI. Bật bằng `inspector: { layout: 'ide' }`. Quyền ghi và chạy test mặc định tắt. Xem [toàn bộ thay đổi](CHANGELOG.md).

### Trong Inspector

Mở **Tổng quan** để duyệt cây component hoặc **[Nghiệp vụ](docs/inspector-ui.md#nghiệp-vụ)** để xem từng bước xử lý cùng bằng chứng trong mã. Khi bật [Sửa với AI](docs/inspector-ui.md#sửa-với-ai), bạn có thể chọn [Claude Code hoặc Codex](docs/configuration.md#ai-providers), so sánh các bản nháp và duyệt diff trước khi ghi file.

Từ beta.11, **Tổng quan** ưu tiên thông tin của phần tử đang chọn. Chọn nút để xem trạng thái, điều kiện trong mã và đường gọi API. Chọn ô nhập để xem liên kết với state và ràng buộc JSX. Giá trị đang nhập được giữ riêng tư.

Khi chọn cùng một nhãn tiếng Nhật, popup thu gọn, **Tổng quan** và **Nghiệp vụ** cùng dùng bản dịch phù hợp với **Dịch sang**, kể cả khi AI đang tắt và có bản dịch đã lưu. Trong sơ đồ, bấm **原文** để đối chiếu nhãn gốc mà vẫn giữ bước đang xem.

Trong **Nghiệp vụ**, sơ đồ mở trước và tự căn theo chiều rộng cửa sổ. Chọn một bước để đối chiếu mã nguồn bên cạnh sơ đồ hoặc bên dưới khi cửa sổ hẹp. Khi thu phóng hoặc đổi ngôn ngữ giao diện, Inspector giữ bước đang xem nếu vẫn khớp với mã nguồn. Kéo thanh chia để chỉnh kích thước, nhấn **Esc** để đóng khung mã. Phần giải thích AI bên dưới mặc định thu gọn và nhớ lựa chọn đóng hoặc mở trong phiên của tab trình duyệt.

Trong **[Mã nguồn](docs/inspector-ui.md#mã-nguồn)**, Inspector hiện cả component và tô sáng phần tử đang chọn. **Vị trí liên quan** liệt kê nguồn nội dung, điều kiện, hàm xử lý, lời gọi API và những chỗ chưa xác định, mỗi mục một dòng. Bấm một dòng để đọc code tại đó, hoặc bấm tên có gạch chân để đi tới khai báo. Với nút dùng chung như `Button`, Inspector chỉ tới handler và điều kiện ở nơi gọi. Alias trong Vite hoặc tsconfig được đọc tự động theo [quy tắc nhận alias](docs/static-analysis.md#aliases-and-project-scope).

Trong IDE, bấm tên file để mở vị trí JSX hoặc mở [Chẩn đoán](docs/inspector-ui.md#vị-trí-jsx-và-chẩn-đoán) để xem đường dẫn đầy đủ trong dự án và trạng thái bộ nhớ đệm. Đổi ngôn ngữ giao diện vẫn giữ nguyên mã nguồn và bộ lọc đang chọn.

Mở **Cài đặt → Nhà cung cấp theo tác vụ** để chọn CLI cho dịch, phân tích và chat. Khi bật [Tự chuyển](docs/configuration.md#ai-providers), inspector thông báo bên nhận tiếp theo và lý do chuyển. Mỗi lượt sửa mã giữ nguyên nhà cung cấp và model đã chọn.

[Website tài liệu DevAnalyst](https://sonht113.github.io/dev-analyst/) có hướng dẫn theo framework, demo minh họa inspector và mục tra cứu nhanh. Xem [cách mở bản xem trước](website/README.md) khi làm việc trong repository.

## Bắt đầu với ứng dụng của bạn

Cần Node.js `^22.13.0 || >=24.0.0`. Khoảng phiên bản framework của bản npm và mã nguồn trong repo có thể khác nhau; kiểm tra [hướng dẫn cài đặt](docs/frameworks.md#cần-cài-package-nào) trước khi cài. DevAnalyst là development dependency; AI mặc định tắt.

### React + Vite

Trong app đã có React, Vite và `@vitejs/plugin-react`:

```sh
pnpm add -D @devanalyst/vite-plugin @devanalyst/cli
# Hoặc: npm install -D @devanalyst/vite-plugin @devanalyst/cli
```

Thêm plugin một lần vào `vite.config.ts`, giữ các plugin hiện có:

```ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devanalyst } from '@devanalyst/vite-plugin';

export default defineConfig({
  plugins: [react(), devanalyst()],
});
```

Thêm `.cache/` vào `.gitignore`, chạy `pnpm dev` hoặc `npm run dev`, rồi mở URL Vite in ra. Không cần sửa `index.html` hay `main.tsx` hoặc chạy bridge riêng.

Xem [cài đặt React + Vite đầy đủ](docs/frameworks.md#react--vite) để tạo config, chạy doctor và kiểm tra mapping.

### Next.js + React

```sh
pnpm add -D @devanalyst/next-plugin
# Hoặc: npm install -D @devanalyst/next-plugin
```

Next cần ba bước đăng ký: bọc config bằng `withDevAnalyst`, đặt `<DevAnalystClient />` vào root layout và dùng wrapper `startNextDevelopment` trong `dev.mjs`. Làm theo [hướng dẫn Next App Router](docs/frameworks.md#nextjs--app-router) trước khi chạy app; gọi `next dev` trực tiếp sẽ không có DevAnalyst. Production giữ native `next build`/`next start`.

Server Components vẫn có thể trả mapping `UNKNOWN`; không thêm `'use client'` chỉ để phục vụ inspector. Xem [giới hạn Next](docs/frameworks.md#nextjs).

## Chạy thử repository

Dùng `pnpm@10.33.0` tại root repository:

```sh
pnpm install --frozen-lockfile
pnpm dev:react
```

Mở <http://127.0.0.1:5173>. Với Next, chạy `pnpm dev:next` và mở <http://127.0.0.1:3000>. Các lệnh này tự build package prerequisites.

Playground có workflow đơn hàng, tìm kiếm, phân quyền, API error/retry và form chi tiết. Xem [hướng dẫn phát triển](docs/development.md), [các hành trình playground](docs/playgrounds.md) hoặc [example bán hàng tiếng Nhật](examples/react-ja/README.md) dùng package từ npm.

### Truy vết một thao tác trong playground

Thử các bước sau trong playground Next.js. Trên [playground React](docs/playgrounds.md#react-playground), Inspector suy ra `POST /api/orders/approve` qua `useOrders()`. Mở [Unit Test](docs/inspector-ui.md#kiểm-thử) để duyệt ca, chạy Vitest hoặc Jest và đối chiếu request trên trình duyệt. Khi AI tắt, bạn vẫn có thể [nhập kỳ vọng nghiệp vụ và tạo test trên máy](docs/inspector-ui.md#tạo-bản-nháp-vitest). Tab Unit Test cũng hỗ trợ [kiểm thử form và trường nhập](docs/inspector-ui.md#component-test-với-form-và-trường-nhập), mô phỏng lỗi HTTP và chuyển các bước Playwright qua lần tải trang.

1. Chọn một đơn chờ duyệt. Dùng **Alt + click** vào nút duyệt hàng loạt rồi mở **Nghiệp vụ** và **Mã nguồn**.
2. Đối chiếu quyền `reviewer`, danh sách đơn đã chọn, trạng thái `pending` và cờ `busy`. Lần theo `approve → execute → saveOrder`. Chọn để kiểm tra không gửi lệnh duyệt.
3. Đóng inspector, bấm duyệt trong ứng dụng demo và kiểm tra POST ở Network. Mở thêm `/orders/42` để so sánh tiêu đề phía server với nút trong `OrderClient.tsx`.

Có thể làm các bước này khi tắt AI. Xem [kết quả kiểm chứng bằng Codex](docs/beta9-codex-validation.md) và [cách chạy E2E với tài khoản thật](docs/testing.md#kiểm-tra-bằng-codex-thật). Các lượt gọi thật gửi trích đoạn mã được phép và câu hỏi tới Codex, có dùng hạn mức của tài khoản.

[Benchmark beta.9](docs/beta9-performance.md) ghi lại thời gian mở Inspector lần đầu và cập nhật chỉ mục sau khi lưu file với một hoặc bốn tab React + Vite.

### Thử sửa mã trong playground React

Sau khi cài dependencies, đăng nhập Claude Code và chạy lệnh sau từ thư mục gốc thay cho `pnpm dev:react`. Khi bật AI, playground mặc định gửi chuỗi tiếng Nhật trong mã nguồn được phép để dịch khi mở trang.

```sh
DEVANALYST_AI=1 DEVANALYST_EDIT_SOURCE=1 pnpm dev:react
```

Dùng **Alt+Click** vào nút **保存** trong **要素検証ラボ** (trang **検証ラボ** của playground React). Chọn **Mã nguồn**, bấm **Sửa với AI · JSX**, nhập “Đổi 保存 thành 確認 và giữ nguyên onClick”, rồi nhấn **Xem diff**. Popup mở tại chỗ. Chọn **Song song** để so sánh hai bản và dùng **Yêu cầu chỉnh sửa thêm** để tinh chỉnh ngay dưới diff. Chỉ **Áp dụng** mới ghi file. Để thử lại từ đầu, nhấn **Hoàn tác** trên thông báo sau khi giao diện cập nhật.

Để sửa riêng tiêu đề một card, rê chuột lên **注文総数** rồi chọn **Sửa với AI → Phạm vi sửa → Giá trị prop · title**. Kiểm tra nơi gọi trước khi gửi để tránh đổi JSX dùng chung cho nhiều card.

**Biểu mẫu trong beta.9.** Chọn nhãn hoặc khung bao quanh ô nhập ở `OrderToolbar` hoặc `OrderEditForm` của bản React, `OrderFilters` hoặc `OrderDrawer` của bản Next.js. Dùng **Phạm vi sửa → JSX đang chọn** để sửa khung, hoặc **Định nghĩa component** để sửa cả hàm. Cảnh báo mã dùng chung vẫn cho phép xem diff. Khi thiếu mã tham khảo, Inspector tự chuyển về **Đoạn đang chọn** và báo lý do. Vùng có mật khẩu hoặc dữ liệu riêng tư vẫn bị chặn.

Xem [cách lưu cấu hình Codex cho playground React](docs/playgrounds.md#save-local-codex-settings), [chạy với cả hai CLI hoặc Next.js](docs/playgrounds.md#review-a-source-edit) và [giới hạn hoàn tác](docs/inspector-ui.md#sửa-với-ai).

## Dùng inspector

| Thao tác               | Kết quả                                           |
| ---------------------- | ------------------------------------------------- |
| Hover 2 giây           | Mở popup giải thích component; không khởi chạy AI |
| Alt+Hover              | Mở popup ngay và khoanh phần tử sẽ được chọn      |
| Alt+Click              | Chọn, ghim phần tử và xem source/analysis         |
| Kéo tay nắm sáu chấm   | Di chuyển popup đã ghim                           |
| Nút nổi DA (workspace) | Bật/tắt inspection và phân tích của tab           |
| Escape                 | Đóng selection/menu                               |

### Kiểm tra điều kiện và ảnh hưởng của API

Từ beta.11, Inspector mở trực tiếp giao diện lập trình viên. Kéo **DA** hoặc dùng phím mũi tên để chuyển góc. Nhấp phải vào nút để ẩn và dùng Tab đến nút để hiện lại. Từ beta.10 trở về trước, Inspector dùng nút nổi và bộ chọn vai trò cũ.

Trên playground Next.js, giữ **Alt** và rê chuột lên khu vực duyệt đơn hàng loạt, vào popup rồi chọn **Ghim**. Xem [điều kiện khóa nút](docs/inspector-ui.md#kiểm-tra-nút-duyệt-trên-playground-nextjs) và **Luồng nghiệp vụ**. Tìm `POST /api/next-orders` trong **Ảnh hưởng API**. Ba công cụ này dùng được khi tắt AI. Xem thêm [từ điển dự án](docs/configuration.md#project-glossary).

**VERIFIED** là có bằng chứng nguồn, không chứng minh code đã thực thi. **INFERRED** là diễn giải có giới hạn; **UNKNOWN** là chưa đủ bằng chứng. Xem [hướng dẫn inspector](docs/inspector-ui.md) cho phím tắt, bản dịch, theme, quyền riêng tư và giới hạn mapping.

AI là tùy chọn. Khi bật, source/text được cho phép và câu hỏi có thể được gửi tới nhà cung cấp đã bật; đọc [consent và thời điểm truyền dữ liệu](docs/claude-code.md#khi-nào-ai-chạy) trước khi bật. Không đưa secrets hoặc dữ liệu riêng tư vào source được cho phép.

## Tài liệu

[Mục lục tài liệu](docs/README.md) chia hướng dẫn theo sử dụng, phát triển và kiến trúc. Các liên kết dưới đây cũng giữ bookmark tới những mục của README cũ.

| Nhu cầu                                                                           | Hướng dẫn                                                                                                            |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| <a id="1-yêu-cầu-môi-trường"></a>Yêu cầu môi trường                               | [Node.js, pnpm và hệ điều hành](docs/development.md#yêu-cầu-môi-trường)                                              |
| <a id="2-cài-đặt-repository"></a>Cài repository                                   | [Thiết lập môi trường phát triển](docs/development.md#cài-đặt-repository)                                            |
| <a id="3-chạy-playground-và-kiểm-tra-kết-nối"></a>Playground và kết nối           | [Chạy app, status và snapshot](docs/development.md#chạy-playground-và-kiểm-tra-kết-nối)                              |
| <a id="4-thao-tác-với-inspector"></a>Thao tác inspector                           | [Source, translation và confidence](docs/inspector-ui.md#thao-tác-với-inspector)                                     |
| <a id="5-thêm-devanalyst-vào-ứng-dụng"></a>Cài vào app                            | [React/Vite và Next.js](docs/frameworks.md#thêm-devanalyst-vào-ứng-dụng)                                             |
| <a id="6-cấu-hình-devanalystconfigts"></a>Cấu hình                                | [Options, environments và monorepo](docs/configuration.md#cấu-hình-devanalystconfigts)                               |
| <a id="7-setup-vs-code-cursor-hoặc-zed"></a>Mở editor                             | [VS Code, Cursor hoặc Zed](docs/configuration.md#setup-vs-code-cursor-hoặc-zed)                                      |
| <a id="8-bật-claude-code-khi-cần"></a>Bật AI                                      | [Claude, paths và privacy](docs/claude-code.md#bật-claude-code-khi-cần)                                              |
| <a id="9-cli-diagnostics-và-cache"></a>CLI và cache                               | [Lệnh, diagnostics và recovery](docs/configuration.md#cli-diagnostics-và-cache)                                      |
| <a id="10-kiểm-thử-trình-duyệt-và-playwright-mcp"></a>Kiểm thử và browser tooling | [Test suites](docs/testing.md), [Codex/Playwright MCP](docs/browser-tooling.md)                                      |
| <a id="11-build-production"></a>Build production                                  | [Build, preview và production exclusion](docs/development.md#build-production)                                       |
| <a id="12-xử-lý-lỗi-thường-gặp"></a>Xử lý lỗi                                     | [Triệu chứng và recovery](docs/troubleshooting.md)                                                                   |
| <a id="13-cấu-trúc-và-tài-liệu"></a>Kiến trúc và tài liệu                         | [Mục lục](docs/README.md), [cấu trúc repository](docs/repository-structure.md), [architecture](docs/architecture.md) |

## Đóng góp và license

Đọc [hướng dẫn contributor](AGENTS.md), [testing policy](docs/testing.md) và [implementation plan](docs/implementation-plan.md) trước khi thay đổi source. Xem [progress](docs/progress.md) và [ADRs](docs/adr/) để hiểu quyết định và các giới hạn hiện tại. Không suy rộng framework support từ integration files hoặc kết quả test lịch sử.

DevAnalyst được phát hành theo [MIT License](LICENSE). Publication cần owner authorization; xem [release procedure](docs/releasing.md).
