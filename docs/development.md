# Phát triển DevAnalyst trong repository

Các lệnh trong hướng dẫn này chạy từ root repo, trừ khi có ghi chú khác. Để cài vào app riêng, xem [cài đặt theo framework](frameworks.md).

## Yêu cầu môi trường

| Thành phần  | Yêu cầu                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------- |
| Node.js     | Từ `22.13` trong dòng 22, hoặc từ `24.0` trở lên ([ADR 0028](adr/0028-node-version-range.md)) |
| pnpm        | **10.33.0**, đúng với `packageManager` trong `package.json`                                   |
| Git         | Có quyền truy cập repository                                                                  |
| Trình duyệt | Chromium là trình duyệt dùng trong kiểm thử hiện tại                                          |
| Mạng        | Cần khi tải dependencies, browser hoặc gọi Claude                                             |
| Editor      | VS Code/Cursor/Zed chỉ cần nếu muốn dùng nút mở source                                        |
| Claude Code | Không bắt buộc để dùng mapping và phân tích deterministic                                     |

Phiên kiểm thử Phase 11 chạy trên **macOS arm64, Node 22.23.2**. Bản `0.1.0-beta.6` có thêm kết quả kiểm thử trên Windows với Node.js 24.22.1. Xem [phạm vi kiểm thử hiện tại](frameworks.md#verified-envelope) và [báo cáo Phase 11](phase-11-validation.md).

Các server phát triển dùng **HTTP loopback**: `127.0.0.1`, `localhost` hoặc `::1`. HTTPS, proxy/remote hosting và một số cấu hình framework chưa thuộc phạm vi đã xác minh.

## Cài đặt repository

### Bước 1 — Clone và chọn Node.js

```sh
git clone https://github.com/sonht113/dev-analyst.git
cd dev-analyst
```

Nếu dùng nvm:

```sh
nvm install
nvm use
```

Nếu dùng công cụ quản lý Node khác, chọn phiên bản phù hợp với bảng trên. Kiểm tra:

```sh
node --version
```

### Bước 2 — Cài đúng pnpm

Nếu chưa có pnpm 10.33.0:

```sh
npm install --global pnpm@10.33.0
```

```sh
pnpm --version
```

Kết quả mong đợi là `10.33.0`. Repository bật `engine-strict` và strict peer dependencies; phiên bản Node hoặc framework không phù hợp có thể làm bước cài đặt thất bại.

### Bước 3 — Cài dependencies và build thư viện

Chạy tại **root repository**:

```sh
pnpm install --frozen-lockfile
pnpm build:packages
```

Bước này cài 12 workspace projects gồm root, 9 package và 2 playground, rồi tạo JavaScript/declarations trong `packages/*/dist`. Không sửa `dist` hoặc lockfile bằng tay.

Không cần database server, API key hay Claude để chạy thử inspector. SQLite cache được quản lý tự động qua worker của DevAnalyst.

### Bước 4 — Mở một playground

```sh
pnpm dev:react
```

Mở [http://127.0.0.1:5173](http://127.0.0.1:5173). Dùng **Alt+Click** trên phần tử để xem mapping và phân tích nguồn. Các playground đã đăng ký integration; bước chạy thử không cần tạo config hoặc khởi động bridge riêng.

`pnpm dev` và `npm run dev` cũng khởi chạy playground React. Các lệnh `dev:*` tự build package prerequisites trước khi chạy app.

## Chạy playground và kiểm tra kết nối

### Chọn framework

| Playground      | Lệnh từ root     | URL mặc định            | Phiên bản kiểm thử                            |
| --------------- | ---------------- | ----------------------- | --------------------------------------------- |
| React + Vite    | `pnpm dev:react` | <http://127.0.0.1:5173> | React 19.3.1, Vite 8.3.5                      |
| Next.js + React | `pnpm dev:next`  | <http://127.0.0.1:3000> | Next 16.4.6, React 19.3.1; mặc định Turbopack |

Có thể mở nhiều app bằng các terminal riêng. Dừng từng app bằng **Ctrl+C** trong terminal đã khởi chạy nó. Không dùng chung một port cho hai server.

Bridge WebSocket chọn port loopback riêng, tự quản lý credential và lifecycle. Port ứng dụng ở bảng trên không phải port bridge; người dùng không cần tự nhập token hoặc chạy thêm bridge process.

### Xác nhận cài đặt thành công

1. Mở đúng URL ứng dụng; counter hoặc navigation của app vẫn hoạt động bình thường.
2. Thấy nút nổi **DA** (từ beta.11) hoặc **DevAnalyst · Analysis on** (beta.10 trở về trước) ở góc dưới bên phải màn hình.
3. Alt+Click phần tử có mapping: inspector hiển thị file, dòng/cột và `VERIFIED`.
4. Phân tích nguồn chuyển sang `AST READY`; page pre-analysis cập nhật tiến độ khi phát hiện phần tử và sau navigation.

Kiểm tra từ một terminal khác:

```sh
node packages/cli/dist/bin.js status apps/playground-react --url http://127.0.0.1:5173/
node packages/cli/dist/bin.js status apps/playground-next --url http://127.0.0.1:3000/
```

Chỉ chạy lệnh tương ứng với app đang mở. Khi bridge sẵn sàng và có một tab kết nối, kết quả có dạng:

```json
{
  "state": "ready",
  "clients": 1,
  "recovery": "If disconnected, reload the browser and allow the loopback WebSocket in CSP connect-src."
}
```

`clients: 0` có thể chỉ là chưa mở trang hoặc browser chưa kết nối. `ready` xác nhận local service, không chứng minh Claude đã sẵn sàng hay mọi phần tử đều có mapping.

Trong DevTools có thể xem snapshot không chứa bridge credential:

```js
window.__DEVANALYST_BRIDGE__?.getSnapshot();
window.__DEVANALYST_INSPECTOR__?.getSnapshot();
```

Snapshot inspector có thể chứa text đang hiển thị trong app; giữ dữ liệu này cục bộ. `pageAnalysis.completed` đếm site đã kết thúc ở READY hoặc FAILED, vì vậy cần xem cả trạng thái/lỗi thay vì chỉ dựa vào tổng số.

## Dùng bản trong repository (pnpm workspace)

Cách này dùng code mới nhất trong repository, dành cho người phát triển DevAnalyst:

1. Làm theo [hướng dẫn cài repository](#cài-đặt-repository) để cài và build repository.
2. Đặt app vào repository, ví dụ `apps/my-web-app`, và thêm đường dẫn đó vào `pnpm-workspace.yaml`.
3. Cài integration vào app. Ví dụ app có `name: "my-web-app"` trong `package.json`; chọn **một** lệnh:

```sh
# React + Vite
pnpm --filter my-web-app add -D '@devanalyst/vite-plugin@workspace:*'

# Next.js
pnpm --filter my-web-app add -D '@devanalyst/next-plugin@workspace:*'
```

4. Chạy `pnpm build:packages`, rồi đăng ký plugin theo [hướng dẫn React hoặc Next](frameworks.md#thêm-devanalyst-vào-ứng-dụng), bỏ qua bước cài từ npm. Chạy lại lệnh build và restart dev server mỗi khi cập nhật repository.

## Build production

Từ root repository:

```sh
pnpm build
```

Lệnh build 9 thư viện và cả 2 playground. Hoặc build riêng app sau khi thư viện đã build:

```sh
pnpm --filter playground-react build
pnpm --filter playground-next build
```

Preview/start tùy app, từ terminal không chạy dev server trùng port:

```sh
pnpm --filter playground-react preview
pnpm --filter playground-next start
```

Vite in URL preview trong terminal; Next start script dùng port 3000. Dừng app dev trước khi dùng port tương ứng cho production server.

Next production dùng native `next build`/`next start`; không dùng `dev.mjs`. DevAnalyst runtime injection, mapping hooks và local services dành cho development. Production tests kiểm tra các runtime/bridge/IPC/provider/cache markers và sự vắng mặt của development endpoints. Native build/trace/source-map artifacts của framework có phạm vi kiểm tra riêng trong [validation](phase-11-validation.md).

Xem [cấu trúc repository](repository-structure.md), [kiểm thử](testing.md) và [browser tooling](browser-tooling.md).
