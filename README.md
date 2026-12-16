# DevAnalyst

**AI-Powered Frontend Code Inspector** — kiểm tra phần tử trên trình duyệt, tìm vị trí trong source và xem điều kiện hiển thị, handler, API, navigation có bằng chứng nguồn.

- Hover để đọc giải thích component; **Alt+Click** để chọn phần tử và xem source.
- Ghim rồi kéo popup sang vị trí thuận tiện để xem giao diện bên dưới.
- Giao diện tiếng Việt/Anh/Nhật; dịch nhãn tiếng Nhật sang tiếng Việt hoặc tiếng Anh.
- Phân tích nguồn deterministic, mở VS Code/Cursor/Zed và hỏi Claude khi chủ động bật AI.
- Chỉ hoạt động khi phát triển; giữ nguyên UI của ứng dụng.

Hỗ trợ **React + Vite** và **Next.js + React** (App Router, Webpack/Turbopack) trong [phạm vi đã kiểm thử](docs/frameworks.md#verified-envelope). Vue/Nuxt đã bị gỡ bỏ; Angular, Svelte và các integration khác nằm ngoài phạm vi.

Đây là bản **beta**, dùng scope npm `@sonht113/*` và license **MIT**. Xem [trạng thái phát hành](docs/releasing.md) để phân biệt bản npm với code trong repo. Beta không đồng nghĩa toàn bộ acceptance checklist đã hoàn tất.

[Website tài liệu DevAnalyst](https://sonht113.github.io/dev-analyst/) có hướng dẫn theo framework, demo minh họa inspector và mục tra cứu nhanh. Xem [cách mở bản xem trước](website/README.md) khi làm việc trong repository.

## Bắt đầu với ứng dụng của bạn

Cần Node.js `^22.13.0 || >=24.0.0`. Khoảng phiên bản framework của bản npm và mã nguồn trong repo có thể khác nhau; kiểm tra [hướng dẫn cài đặt](docs/frameworks.md#cần-cài-package-nào) trước khi cài. DevAnalyst là development dependency; AI mặc định tắt.

### React + Vite

Trong app đã có React, Vite và `@vitejs/plugin-react`:

```sh
pnpm add -D @sonht113/vite-plugin @sonht113/cli
# Hoặc: npm install -D @sonht113/vite-plugin @sonht113/cli
```

Thêm plugin một lần vào `vite.config.ts`, giữ các plugin hiện có:

```ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devanalyst } from '@sonht113/vite-plugin';

export default defineConfig({
  plugins: [react(), devanalyst()],
});
```

Thêm `.cache/` vào `.gitignore`, chạy `pnpm dev` hoặc `npm run dev`, rồi mở URL Vite in ra. Không cần sửa `index.html` hay `main.tsx` hoặc chạy bridge riêng.

Xem [cài đặt React + Vite đầy đủ](docs/frameworks.md#react--vite) để tạo config, chạy doctor và kiểm tra mapping.

### Next.js + React

```sh
pnpm add -D @sonht113/next-plugin
# Hoặc: npm install -D @sonht113/next-plugin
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

## Dùng inspector

| Thao tác                | Kết quả                                           |
| ----------------------- | ------------------------------------------------- |
| Hover 2 giây            | Mở popup giải thích component; không khởi chạy AI |
| Alt+Hover               | Mở popup ngay và khoanh phần tử sẽ được chọn      |
| Alt+Click               | Chọn, ghim phần tử và xem source/analysis         |
| Kéo tay nắm sáu chấm    | Di chuyển popup đã ghim                           |
| Nút nổi Analysis on/off | Bật/tắt inspection và phân tích của tab           |
| Escape                  | Đóng selection/menu                               |

**VERIFIED** là có bằng chứng nguồn, không chứng minh code đã thực thi. **INFERRED** là diễn giải có giới hạn; **UNKNOWN** là chưa đủ bằng chứng. Xem [hướng dẫn inspector](docs/inspector-ui.md) cho phím tắt, bản dịch, theme, quyền riêng tư và giới hạn mapping.

AI là tùy chọn. Khi bật, source/text được cho phép và câu hỏi có thể được gửi tới Claude provider; đọc [consent và thời điểm truyền dữ liệu](docs/claude-code.md#khi-nào-ai-chạy) trước khi bật. Không đưa secrets hoặc dữ liệu riêng tư vào source được cho phép.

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
