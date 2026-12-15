# DevAnalyst

**AI-Powered Frontend Code Inspector** — kiểm tra phần tử trên trình duyệt, tìm đúng vị trí trong source, xem điều kiện hiển thị, handler, quan hệ gọi hàm, API và navigation có bằng chứng nguồn. Inspector hỗ trợ giao diện tiếng Việt/Anh/Nhật, dịch nhãn tiếng Nhật sang tiếng Việt hoặc tiếng Anh, mở VS Code/Cursor và phân tích Claude Code khi người dùng chủ động bật.

DevAnalyst hiện có tích hợp **React + Vite và Next.js + React** trong [phạm vi đã kiểm thử](docs/frameworks.md). Hỗ trợ Vue 3 + Vite và Nuxt 4 đã bị gỡ bỏ ngày 2026-12-01 theo [ADR 0020](docs/adr/0020-remove-vue-and-nuxt.md). Bản beta dùng scope npm **`@sonht113/*`**, license **MIT**; tên sản phẩm, binary `devanalyst` và file cấu hình vẫn giữ nguyên. Xem [trạng thái phát hành](docs/releasing.md) để xác nhận version/tag có trên registry.

> **Muốn gắn DevAnalyst vào app của bạn?** Đi thẳng tới [mục 5](#5-thêm-devanalyst-vào-ứng-dụng): app React + Vite cài `@sonht113/vite-plugin`, app Next.js cài `@sonht113/next-plugin`. Mục 2–3 chỉ dành cho người chạy thử repository này.

## Mục lục

- [1. Yêu cầu môi trường](#1-yêu-cầu-môi-trường)
- [2. Cài đặt repository](#2-cài-đặt-repository)
- [3. Chạy playground và kiểm tra kết nối](#3-chạy-playground-và-kiểm-tra-kết-nối)
- [4. Thao tác với inspector](#4-thao-tác-với-inspector)
- [5. Thêm DevAnalyst vào ứng dụng](#5-thêm-devanalyst-vào-ứng-dụng)
- [6. Cấu hình devanalyst.config.ts](#6-cấu-hình-devanalystconfigts)
- [7. Setup VS Code hoặc Cursor](#7-setup-vs-code-cursor-hoặc-zed)
- [8. Bật Claude Code khi cần](#8-bật-claude-code-khi-cần)
- [9. CLI, diagnostics và cache](#9-cli-diagnostics-và-cache)
- [10. Kiểm thử trình duyệt và Playwright MCP](#10-kiểm-thử-trình-duyệt-và-playwright-mcp)
- [11. Build production](#11-build-production)
- [12. Xử lý lỗi thường gặp](#12-xử-lý-lỗi-thường-gặp)
- [13. Cấu trúc và tài liệu](#13-cấu-trúc-và-tài-liệu)

## 1. Yêu cầu môi trường

| Thành phần  | Yêu cầu                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------- |
| Node.js     | Từ `22.13` trong dòng 22, hoặc từ `24.0` trở lên ([ADR 0028](docs/adr/0028-node-version-range.md)) |
| pnpm        | **10.33.0**, đúng với `packageManager` trong `package.json`                                        |
| Git         | Có quyền truy cập repository                                                                       |
| Trình duyệt | Chromium là trình duyệt dùng trong kiểm thử hiện tại                                               |
| Mạng        | Cần khi tải dependencies, browser hoặc gọi Claude                                                  |
| Editor      | VS Code/Cursor/Zed chỉ cần nếu muốn dùng nút mở source                                             |
| Claude Code | Không bắt buộc để dùng mapping và phân tích deterministic                                          |

Phiên kiểm thử Phase 11 chạy trên **macOS arm64, Node 22.23.2**. Native compiler IPC của Next hướng tới macOS/Linux; Linux CI, Windows và Node 24 chưa được xác minh trong phiên này. Xem [validation](docs/phase-11-validation.md) trước khi suy rộng phạm vi hỗ trợ.

Các server phát triển dùng **HTTP loopback**: `127.0.0.1`, `localhost` hoặc `::1`. HTTPS, proxy/remote hosting và một số cấu hình framework chưa thuộc phạm vi đã xác minh.

## 2. Cài đặt repository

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

## 3. Chạy playground và kiểm tra kết nối

### Chọn framework

| Playground      | Lệnh từ root     | URL mặc định            | Phiên bản kiểm thử                            |
| --------------- | ---------------- | ----------------------- | --------------------------------------------- |
| React + Vite    | `pnpm dev:react` | <http://127.0.0.1:5173> | React 19.3.1, Vite 8.3.5                      |
| Next.js + React | `pnpm dev:next`  | <http://127.0.0.1:3000> | Next 16.4.6, React 19.3.1; mặc định Turbopack |

Có thể mở nhiều app bằng các terminal riêng. Dừng từng app bằng **Ctrl+C** trong terminal đã khởi chạy nó. Không dùng chung một port cho hai server.

Bridge WebSocket chọn port loopback riêng, tự quản lý credential và lifecycle. Port ứng dụng ở bảng trên không phải port bridge; người dùng không cần tự nhập token hoặc chạy thêm bridge process.

### Xác nhận cài đặt thành công

1. Mở đúng URL ứng dụng; counter hoặc navigation của app vẫn hoạt động bình thường.
2. Thấy nút nổi **DevAnalyst · Analysis on/off** ở góc dưới bên phải màn hình.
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

## 4. Thao tác với inspector

Playground hiện là dashboard quản lý **36 đơn hàng giả lập**: KPI, tìm kiếm/lọc/sắp xếp/phân trang, chọn nhiều/phê duyệt, form chi tiết, CSV và API error/retry. Counter/保存 nằm trong một khu vực lab nhỏ để so sánh mapping/HMR. Xem [hành trình thử nghiệm](docs/playgrounds.md).

| Thao tác                                     | Kết quả                                                                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hover                                        | Giữ chuột 2 giây (`inspector.hoverDelayMs`) để mở popup giải thích component chứa phần tử: tóm tắt, bản dịch, cấu trúc, nguồn dữ liệu, điều kiện, hành động; không gọi AI |
| Alt+Hover                                    | Như Hover, nhưng hiện ngay và khoanh đúng phần tử sẽ được chọn khi click                                                                                                  |
| Alt+Click                                    | Chọn và ghim phần tử, xem source/translation/analysis                                                                                                                     |
| Nút nổi **Analysis on/off**                  | Tắt/bật toàn bộ hover, selection và phân tích của tab                                                                                                                     |
| **Inspect** trong panel hoặc **Alt+Shift+I** | Bật/tắt chế độ chọn phần tử chủ động khi DevAnalyst đang bật                                                                                                              |
| Alt+right-click                              | Mở menu inspection; right-click thường giữ menu browser/app                                                                                                               |
| Escape                                       | Đóng selection/menu                                                                                                                                                       |
| Alt+P trong inspector                        | Ghim/bỏ ghim                                                                                                                                                              |
| Alt+C trong inspector                        | Sao chép metadata                                                                                                                                                         |
| **Ask about this element** (chế độ mở rộng)  | Hỏi Claude về phần tử đang chọn; cần bật AI                                                                                                                               |

Đưa chuột từ phần tử vào panel để đọc, cuộn và thao tác. Nội dung được giữ khi chuột hoặc focus ở trong panel; preview không tự ghim và không gọi AI. Nút **Ghim/Pin** giữ selection khi bạn di chuyển ra ngoài. Panel cuộn trong phần không gian còn trống, tránh tăng chiều cao đè lên nút đang inspect.

Các phím tắt trong config dùng physical key code; bảng trên là cách nhấn mặc định. Inspector có lựa chọn ngôn ngữ `en`, `vi`, `ja` và theme `system`, `light`, `dark`. Lựa chọn hiển thị đã lưu trong browser ưu tiên hơn giá trị mặc định từ config.

Ô **Dịch sang / Translate to** ở đầu popup chọn ngôn ngữ dịch text tiếng Nhật: tiếng Việt (mặc định) hoặc tiếng Anh. Lựa chọn được lưu trong browser và không phụ thuộc ngôn ngữ giao diện. Khi AI bật, đổi ngôn ngữ sẽ dịch lại màn hình đang mở; mỗi ngôn ngữ có cache riêng ([ADR 0029](docs/adr/0029-translation-language.md)).

Nhấn link source để mở excerpt trong panel. Nút **Open source in editor / Mở mã nguồn trong editor** mở file trong editor khi đã [setup shell command](#7-setup-vs-code-cursor-hoặc-zed). Hai thao tác này độc lập và không thay URL ứng dụng.

Ý nghĩa confidence:

- **VERIFIED**: có bằng chứng nguồn hiện tại, ví dụ vị trí JSX hoặc quan hệ handler → service → API. Không chứng minh lời gọi API thực sự đã chạy.
- **INFERRED**: cách diễn giải/dịch hoặc suy luận có giới hạn; AI prose không vượt mức này.
- **UNKNOWN**: thiếu bằng chứng, phần tử không được instrument, mapping mơ hồ/đã cũ hoặc cấu hình chưa hỗ trợ.

Original UI text được giữ nguyên. Translation có thể đến từ glossary/cache; nhãn chưa có bản dịch vẫn UNKNOWN khi AI tắt. Không thu thập password/form values; đánh dấu subtree riêng tư bằng `data-private` hoặc `data-devanalyst-private`. Cross-origin frames, closed shadow roots, canvas internals và một số hình học phức tạp có giới hạn riêng trong [inspector guide](docs/inspector-ui.md).

## 5. Thêm DevAnalyst vào ứng dụng

### Cần cài package nào?

Chọn package theo framework của app.

|                           | React + Vite                                                                | Next.js (App Router)                                                    |
| ------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Cài thêm**              | `@sonht113/vite-plugin` (thêm `@sonht113/cli` để dùng CLI)                  | `@sonht113/next-plugin`                                                 |
| **App phải có sẵn**       | `vite` `^7.1.0` hoặc `^8.3.5`, `@vitejs/plugin-react`, `react`, `react-dom` | `next` `^15.5.0` hoặc `^16.4.6`, `react` và `react-dom` `^19.0.0`       |
| **Tạo file cấu hình**     | `devanalyst setup .` tạo `devanalyst.config.ts` nếu cần chỉnh mặc định      | Tạo `devanalyst.config.ts` bằng tay nếu cần                             |
| **Hệ điều hành**          | macOS, Linux                                                                | macOS, Linux. Chưa hỗ trợ Windows                                       |
| **Phiên bản đã kiểm thử** | React 19.3.1 với Vite 7.1.0, 7.3.8, 8.3.5 và 8.4.2                          | Next 15.5.0, 15.5.29, 16.4.6, 16.5.1 với React 19, Turbopack và Webpack |

**Phạm vi ở bảng trên áp dụng cho mã nguồn trong repository.** Bản npm `0.1.0-beta.4` yêu cầu Vite `^8.3.5`. Hỗ trợ Vite 7 trong mã nguồn bắt đầu từ `7.1.0`. React 18.3 với Vite 8 và Next 16.0–16.4.5 nằm ngoài phạm vi hỗ trợ chính thức được liệt kê. Xem [phạm vi kiểm thử](docs/frameworks.md) và [ADR về Vite 7](docs/adr/0037-vite-7-support.md).

Cài vào **`devDependencies`** (`-D`) vì DevAnalyst chỉ chạy khi phát triển.

**Không cần tự cài** các package dưới đây. npm/pnpm tự kéo chúng về cùng integration:

| Package               | Nhiệm vụ                                                     |
| --------------------- | ------------------------------------------------------------ |
| `@sonht113/core`      | Kiểu dữ liệu, kiểm tra cấu hình                              |
| `@sonht113/inspector` | Giao diện popup chạy trong trình duyệt                       |
| `@sonht113/server`    | Cầu nối giữa trình duyệt và dev server, mở file trong editor |
| `@sonht113/analyzer`  | Phân tích source TypeScript/JSX                              |
| `@sonht113/cache`     | Lưu kết quả phân tích bằng SQLite có sẵn trong Node.js       |
| `@sonht113/ai`        | Gọi Claude Code trên máy khi bạn bật AI                      |

Ngoài npm, **[Claude Code](#8-bật-claude-code-khi-cần)** chỉ cần khi muốn dịch và giải thích bằng AI; **VS Code, Cursor hoặc Zed** chỉ cần khi muốn mở source từ popup.

### Phiên bản trên npm

Theo [ghi nhận phát hành](docs/releasing.md#010-beta4-published-and-verified), tag `latest` trỏ tới **`0.1.0-beta.4`**. Các cập nhật hỗ trợ Vite 7, mapping `ref` và spread props, popup API và dịch text theo bố cục trong repository có sau bản này. Kiểm tra bản đang có trên npm:

```sh
npm view @sonht113/vite-plugin dist-tags
```

Đang dùng `beta.1` hoặc `beta.2` thì nên nâng cấp. Các bản đó chưa có popup giải thích component khi hover, dịch cả màn hình, hỏi đáp, `ai.models`, `inspector.hoverDelayMs` và Zed; AI chỉ nhận đúng Claude Code `2.1.323`. Nâng cùng lúc mọi package `@sonht113/*` mà app cài trực tiếp:

```sh
npm install -D @sonht113/vite-plugin@latest   # hoặc @sonht113/next-plugin@latest
```

### React + Vite

**Bước 1: cài plugin.** Nếu dùng `setup` hoặc `doctor` như bên dưới, cài thêm CLI trực tiếp vào app. File cấu hình import `@sonht113/vite-plugin`, nên app cần khai báo plugin trong `devDependencies` để pnpm có thể resolve import. Chọn lệnh theo trình quản lý package của app.

```sh
# npm
npm install -D @sonht113/vite-plugin @sonht113/cli

# pnpm
pnpm add -D @sonht113/vite-plugin @sonht113/cli
```

Nếu cài bản npm `0.1.0-beta.4` và app cần bổ sung Vite hoặc React plugin, dùng lệnh sau.

```sh
npm install -D 'vite@^8.3.5' @vitejs/plugin-react
```

**Bước 2: đăng ký plugin** trong `vite.config.ts`. Giữ `react()` và các plugin đang có, thêm `devanalyst()` một lần:

```ts
// vite.config.ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devanalyst } from '@sonht113/vite-plugin';

export default defineConfig({
  plugins: [react(), devanalyst()],
});
```

**Bước 3 (tùy chọn): tạo file cấu hình** bằng CLI, chạy ở root app (thư mục chứa `vite.config.ts`):

```sh
npx devanalyst setup .    # npm
pnpm exec devanalyst setup .    # pnpm
```

Lệnh chỉ tạo `devanalyst.config.ts` gồm đúng một dòng import và `defineConfig({})`. Mặc định đã là đọc `src/**` và tắt AI, nên file không ghi lại các giá trị đó. Lệnh không ghi đè file đã có. Nếu file vừa tạo không load được, lệnh xóa file đó rồi báo lỗi, nên app vẫn chạy được. Muốn đổi thư mục source hoặc bật AI thì sửa file theo [mục 6](#6-cấu-hình-devanalystconfigts).

**Bước 4: thêm cache vào `.gitignore`.** DevAnalyst lưu kết quả phân tích trong thư mục này:

```text
.cache/
```

**Bước 5: kiểm tra cấu hình.** Lệnh báo `pluginConfigured` và `configurationValid` đều là `true` thì cấu hình đúng:

```sh
npx devanalyst doctor .    # pnpm: pnpm exec devanalyst doctor .
```

**Bước 6: chạy app như bình thường** bằng `npm run dev` hoặc `pnpm dev`, rồi mở đúng URL Vite in ra. Không cần sửa `index.html` hay `main.tsx`.

Mapping dùng public React refs cho phần tử HTML/SVG trong JSX/TSX. Code trong repository hỗ trợ phần tử có `ref` hoặc spread props ở các trường hợp nêu trong [ADR về phạm vi mapping](docs/adr/0038-hover-coverage-api-first-actions-and-layout-translation.md#1-mapping-reaches-elements-it-used-to-skip).

### Next.js — App Router

**Bước 1: cài package:**

```sh
# npm
npm install -D @sonht113/next-plugin

# pnpm
pnpm add -D @sonht113/next-plugin
```

Nếu npm báo `ERESOLVE`, app đang dùng Next hoặc React ngoài khoảng hỗ trợ. Nâng lên rồi cài lại, không cần `--force`:

```sh
npm install next@latest react@latest react-dom@latest
```

`vite` được cài kèm để đọc file cấu hình; app vẫn chạy bằng Next.

**Bước 2: bọc cấu hình Next.** Giữ các tùy chọn hiện có trong object truyền vào helper. App dùng JavaScript làm tương tự trong `next.config.mjs`:

```ts
// next.config.ts
import type { NextConfig } from 'next';
import { withDevAnalyst } from '@sonht113/next-plugin';

const config: NextConfig = { reactStrictMode: true };
export default withDevAnalyst(config);
```

**Bước 3: thêm client bootstrap một lần vào root layout.** Root layout vẫn có thể là Server Component:

```tsx
// app/layout.tsx
import type { ReactNode } from 'react';
import { DevAnalystClient } from '@sonht113/next-plugin/client';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <DevAnalystClient />
        {children}
      </body>
    </html>
  );
}
```

**Bước 4: tạo development wrapper** tên `dev.mjs`, đặt cạnh `package.json`:

```js
// dev.mjs
import process from 'node:process';
import { startNextDevelopment } from '@sonht113/next-plugin';

const server = await startNextDevelopment({
  root: process.cwd(),
  port: Number(process.env.PORT ?? 3000),
  bundler: 'turbopack', // Đổi thành 'webpack' nếu dùng Webpack.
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

**Bước 5: đổi script `dev`**, giữ nguyên những phần khác trong `package.json`:

```json
{
  "scripts": {
    "dev": "node dev.mjs",
    "build": "next build",
    "start": "next start"
  }
}
```

**Bước 6: thêm `.cache/` vào `.gitignore`**, chạy `npm run dev` hoặc `pnpm dev`, rồi mở <http://127.0.0.1:3000>. Đổi port bằng `PORT=3001 npm run dev`.

Phải chạy qua `dev.mjs`: gọi `next dev` trực tiếp thì app vẫn chạy nhưng không có DevAnalyst. Wrapper tự quản lý bridge và compiler IPC.

Không có file cấu hình thì DevAnalyst đọc `app/**`, `src/**` và `pages/**`. Nếu component nằm ở thư mục khác, ví dụ `components/` cạnh `app/`, hãy tạo `devanalyst.config.ts`:

```ts
// devanalyst.config.ts
import { defineConfig } from '@sonht113/next-plugin';

export default defineConfig({
  source: { include: ['app/**', 'components/**'] },
});
```

Mọi `.tsx`/`.jsx` trong workspace mà Next biên dịch cho trình duyệt đều được map, kể cả component con không có **`'use client'`** ([ADR 0026](docs/adr/0026-next-browser-module-graph.md)). Không cần thêm directive chỉ để loại bỏ UNKNOWN: điều đó có thể thay đổi server/client boundary của app. DOM từ Server Component vẫn UNKNOWN; server actions, `server-only` và server execution không được suy ra từ phần tử browser.

Đã kiểm thử cả Webpack và Turbopack với Next 15.5 và 16. Pages Router, Edge runtime, Windows IPC, custom `basePath`/`assetPrefix`/`distDir`, standalone/static export và compiler pipelines khác chưa được xác minh. Turbopack rules `*.tsx`/`*.jsx` xung đột được giữ nguyên, kèm warning và mapping tắt. Xem [giới hạn Next](docs/frameworks.md#nextjs).

### Kiểm tra sau khi cài

1. Góc dưới bên phải trang có nút **DevAnalyst · Analysis on**.
2. **Alt+Click** một nút hoặc dòng chữ: bảng phân tích hiện tên component, file, dòng và `VERIFIED`.
3. Không thấy nút hoặc chỉ hiện `UNKNOWN`: xem [xử lý lỗi](#12-xử-lý-lỗi-thường-gặp).

Bản build production không chứa DevAnalyst; xem [mục 11](#11-build-production).

### Dùng bản trong repository (pnpm workspace)

Cách này dùng code mới nhất trong repository, dành cho người phát triển DevAnalyst:

1. Làm theo [mục 2](#2-cài-đặt-repository) để cài và build repository.
2. Đặt app vào repository, ví dụ `apps/my-web-app`, và thêm đường dẫn đó vào `pnpm-workspace.yaml`.
3. Cài integration vào app. Ví dụ app có `name: "my-web-app"` trong `package.json`; chọn **một** lệnh:

```sh
# React + Vite
pnpm --filter my-web-app add -D '@sonht113/vite-plugin@workspace:*'

# Next.js
pnpm --filter my-web-app add -D '@sonht113/next-plugin@workspace:*'
```

4. Chạy `pnpm build:packages`, rồi đăng ký plugin theo hướng dẫn React hoặc Next ở trên, bỏ qua bước cài từ npm. Chạy lại lệnh build và restart dev server mỗi khi cập nhật repository.

### Gỡ DevAnalyst

- **React + Vite:** bỏ `devanalyst()` khỏi `vite.config.ts`, rồi `npm uninstall @sonht113/vite-plugin @sonht113/cli`.
- **Next.js:** bỏ `withDevAnalyst` và `<DevAnalystClient />`, đổi script `dev` về `next dev`, xóa `dev.mjs`, rồi `npm uninstall @sonht113/next-plugin`.
- Xóa `devanalyst.config.ts` và thư mục `.cache/devanalyst` nếu có.

## 6. Cấu hình devanalyst.config.ts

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

Với Next, tạo file thủ công bằng helper của `@sonht113/next-plugin`; CLI `setup` hiện sinh import dành cho Vite.

### Ví dụ đầy đủ cho React playground

```ts
// apps/playground-react/devanalyst.config.ts
import { defineConfig } from '@sonht113/vite-plugin';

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

| Target     | Import `defineConfig` từ | Include mặc định                   |
| ---------- | ------------------------ | ---------------------------------- |
| React/Vite | `@sonht113/vite-plugin`  | `['src/**']`                       |
| Next       | `@sonht113/next-plugin`  | `['app/**', 'src/**', 'pages/**']` |

Đừng dùng nguyên `include: ['src/**']` cho app có source trong `app/`; các file ngoài allowlist sẽ không được map/đọc/mở editor. `.env`, Git internals, keys và các sensitive patterns bắt buộc vẫn bị loại trừ dù thay custom exclusions.

`defineConfig` của các integration hỗ trợ **file input và environments**. Helper cùng tên trong `@sonht113/core` là validator cho cấu hình đã resolve; không dùng nó cho file có `environments`.

### Environment và precedence

Thứ tự áp dụng:

```text
safe defaults → file base → environments[mode] → inline integration config
```

Objects merge theo section, arrays replace. Inline `bridge` options ưu tiên hơn `config.bridge`. Low-level analyzer limits tường minh ưu tiên hơn depth profile.

React/Vite dùng **Vite mode**. Ví dụ chạy playground React với environment `testing`:

```sh
pnpm --filter playground-react dev --mode testing
```

Next chọn environment `development`. Đây không phải cơ chế tự đọc `.env` để override DevAnalyst options. `NODE_ENV=production`/build không thể dùng environment override để bật runtime vào production.

Sau khi sửa file config hoặc module cấu hình được import, **restart dev server**, rồi reload browser. Config được load như trusted executable project code; application source analysis vẫn parse-only.

### Monorepo và shared components

Nếu app ở `apps/my-web-app` cần đọc `packages/ui` cùng repository, đặt config tại app root và giới hạn workspace như sau:

```ts
import { defineConfig } from '@sonht113/vite-plugin';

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

Pre-analysis deterministic tự chạy sau khi bridge kết nối. `preanalysis.enabled`, `backgroundAI`, worker limits và resolver options là **integration options**, không phải keys của `devanalyst.config.ts`. Xem [configuration reference](docs/configuration.md) và [pre-analysis](docs/preanalysis.md).

## 7. Setup VS Code, Cursor hoặc Zed

Chọn editor trong config, mặc định là `code`:

```ts
editor: { enabled: true, command: 'zed' } // 'code' | 'cursor' | 'zed'
```

Restart dev server để nhận config mới. Hover hoặc Alt+Click phần tử, rồi nhấn nút mở source trong popup.

- **macOS:** chỉ cần app nằm trong `/Applications` hoặc `~/Applications`. Nếu đã cài shell command vào PATH thì command đó được dùng trước.
- **Linux/Windows:** cài shell command `code`, `cursor` hoặc `zed` vào PATH, kiểm tra bằng `code --version` trong terminal chạy app. Windows chưa được kiểm chứng.

Node xác minh workspace/file/revision/line/column trước khi gọi executable cố định bằng argument array. Dòng/cột là **one-based**. File nằm ngoài allowlist, source cũ hoặc không tìm thấy editor sẽ có thông báo recovery; không mở file bằng URL handler hoặc shell interpolation.

Bộ test dùng owned executable fixtures để xác minh file/dòng/cột và arguments. VS Code và Zed thật đã được mở thử trên macOS; Cursor chỉ có fixture. Xem [editor safeguards](docs/configuration.md#vs-code-cursor-and-zed).

## 8. Bật Claude Code khi cần

Mapping, source facts và inspector hoạt động khi AI tắt. Chỉ thực hiện phần này nếu muốn cho phép gửi source context tới Claude provider; tài khoản/model/quota và chi phí thuộc cấu hình Claude của bạn.

### Cài đặt và xác thực

Adapter chấp nhận **mọi phiên bản native Claude Code** trên macOS/Linux có đủ các tùy chọn no-tools bắt buộc ([ADR 0024](docs/adr/0024-claude-cli-capability-check.md)). Phiên bản thiếu tùy chọn bị từ chối (`AI_CLI_INCOMPATIBLE`) trước khi gửi bất kỳ mã nguồn nào.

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

`doctor` không khởi chạy inference. Khi bật AI, compatibility/auth failure khiến doctor báo không sẵn sàng. Với Next, dùng provider readiness API trong [Claude guide](docs/claude-code.md); project/plugin doctor hiện là Vite-specific.

### Khi nào AI chạy?

- Hover không khởi chạy inference mới.
- Khi AI bật, dev server kiểm tra Claude CLI một lần lúc khởi động, không gọi model. Terminal và popup hiện một dòng `AI: sẵn sàng` hoặc lý do chưa dùng được. “Sẵn sàng” nghĩa là đã cài và đăng nhập, chưa chắc request sẽ thành công ([ADR 0036](docs/adr/0036-ai-status-line.md)).
- Giải thích và hỏi đáp gửi kèm các khai báo biến cùng file mà biểu thức được chọn sử dụng, ví dụ `soldOut = product.stock === 0` ([ADR 0035](docs/adr/0035-declarations-and-conditional-texts.md)).
- Khi AI bật, mở một màn hình sẽ gửi các text tiếng Nhật trong source được phép để dịch trước. Chỉ gửi text, không gửi code hay dữ liệu API. Tắt bằng `ai.autoTranslate: false` ([ADR 0027](docs/adr/0027-component-flow-popup.md)). Các text được gửi theo thứ tự hiển thị trên màn hình (layout dùng chung trước) kèm tên component chứa text để dịch nhất quán.
- Text không nằm trong source (ví dụ lấy từ API) chỉ được dịch khi bạn bật `ai.translateRuntimeText: true` và chọn phần tử đó ở chế độ mở rộng: chỉ text hiển thị của phần tử đã chọn (tối đa 200 ký tự) được gửi, không bao giờ khi hover, kết quả chỉ nằm trong bộ nhớ ([ADR 0038](docs/adr/0038-hover-coverage-api-first-actions-and-layout-translation.md)).
- Popup của action đặt API lên đầu, hiển thị payload và nêu điều xảy ra khi API thành công, lỗi hoặc kết thúc (chuyển đến màn hình nào, cập nhật gì), dựa trên phân tích tĩnh nên không chứng minh code đã chạy.
- Explicit expanded inspection có thể gọi provider khi AI/path consent hợp lệ.
- Mặc định dịch bằng `haiku`, giải thích và hỏi đáp bằng `sonnet`. Đổi bằng `ai.models: { translate, explain }` ([ADR 0032](docs/adr/0032-model-per-task.md)).
- Giải thích tự động bằng AI (background AI) mặc định tắt và cần **thêm** `preanalysis.backgroundAI: true` ở integration options.

Ví dụ tùy chọn Vite, khi file config đã bật AI và giới hạn paths:

```ts
const inspector = devanalyst({
  preanalysis: { backgroundAI: true },
});
```

Provider giữ no-tools runtime enforcement, source/hash/range validation, secret filtering, bounded context/queue/time và cancellation. Original source/UI text không bị sửa. Không có live authenticated inference claim trong [validation hiện tại](docs/phase-11-validation.md); xem [Claude controls](docs/claude-code.md) trước khi bật transmission.

## 9. CLI, diagnostics và cache

Trong repository, chạy từ root bằng `node packages/cli/dist/bin.js`. Khi `@sonht113/cli` được cài/link đầy đủ vào consumer, binary tương ứng là `devanalyst`.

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

Offline CLI `analyze` hiện dùng React analyzer mặc định. Với Next, dùng public analyzer API với `framework: 'next-react'`; xem [static analysis API](docs/static-analysis.md) và [framework guide](docs/frameworks.md).

### Cache và recovery

Mặc định SQLite nằm ở `.cache/devanalyst/analysis.sqlite` tính từ source workspace root. Cache tự được kiểm tra theo source/dependency hashes và framework/policy identity. Stale evidence không được hiển thị như current VERIFIED facts.

**Cache CLI là offline administration:** dừng dev server trước khi inspect/clear; sau clear, khởi động lại để reset cả memory cache. Không cần xóa database bằng tay. Corrupt/future/incompatible databases được giữ nguyên và có diagnostics/memory fallback; xem [persistent cache recovery](docs/persistent-cache.md).

Exit codes CLI: `0` thành công/help, `1` operational/readiness failure, `2` cấu hình/usage không hợp lệ hoặc command chưa hỗ trợ.

## 10. Kiểm thử trình duyệt và Playwright MCP

### Chạy test suite của repository

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:packages
```

Cài Chromium rồi chạy E2E:

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

Các package cần được build trước khi chạy Playwright trực tiếp. Test tạo và dọn owned temporary app fixtures; không cần mở hai playground thủ công cho E2E.

Muốn quan sát cửa sổ browser trong bộ framework:

```sh
pnpm build:packages
pnpm exec playwright test tests/e2e/frameworks.spec.ts --headed
```

Hoặc chỉ kiểm tra native production exclusion:

```sh
pnpm exec vitest run tests/active/integration/production-frameworks.test.ts
```

Root Playwright config dùng Chromium, một worker và không lưu network trace để tránh persist bootstrap credentials. Headed E2E tự đóng browser/fixtures khi test kết thúc; dùng MCP bên dưới nếu muốn tiếp tục thao tác sau demo.

Khi cần xác minh build từng package từ sạch:

```sh
pnpm test:independent
```

**Dừng dev servers/watchers trước bước này.** Lệnh chủ động xóa generated package outputs và không được chạy đồng thời với build, tests hoặc app đang dùng chúng.

### Playwright MCP để quan sát trực tiếp

#### Codex trong repository này

Repo có cấu hình cấp project tại [`.codex/config.toml`](.codex/config.toml): `@playwright/mcp@0.0.87` chạy qua `npx`, dùng Google Chrome có cửa sổ, profile tạm riêng và viewport `1440×1000`. Artifact tự đặt tên được ghi vào `test-results/playwright-mcp/` (đã được Git ignore). Cần Node.js, `npx`, Google Chrome và mạng cho lần tải MCP package đầu tiên.

Mở Codex ở root repo, cho phép trusted project nếu client yêu cầu và khởi động lại phiên để nạp cấu hình. Kiểm tra:

```sh
codex mcp get playwright --json
```

Chạy `pnpm dev` trong `examples/react-ja`, rồi yêu cầu Codex dùng Playwright MCP mở `http://127.0.0.1:5180` để thử giao diện và inspector. MCP mở browser khi dùng tool và không tự chạy dev server. Cấu hình này không thay đổi quyền AI read-only của DevAnalyst. Xem [Codex MCP](https://developers.openai.com/codex/mcp/) và [Playwright MCP](https://github.com/microsoft/playwright-mcp).

#### MCP client khác

MCP là browser controller tùy chọn; DevAnalyst không cần MCP để hoạt động. Phiên demo đã dùng `@playwright/mcp@0.0.85`. Thêm cấu hình sau vào MCP client hỗ trợ `mcpServers`; cần Google Chrome và `pnpm` trên PATH:

```json
{
  "mcpServers": {
    "playwright": {
      "command": "pnpm",
      "args": [
        "dlx",
        "@playwright/mcp@0.0.85",
        "--browser",
        "chrome",
        "--isolated",
        "--viewport-size",
        "1440,1000"
      ]
    }
  }
}
```

MCP mặc định chạy browser có cửa sổ; không thêm `--headless` khi muốn quan sát. Tham khảo [hướng dẫn chính thức Playwright MCP](https://github.com/microsoft/playwright-mcp) cho cấu hình client cụ thể.

Nếu dùng Chromium đã cài cho E2E, lấy executable path từ root repository:

```sh
node --input-type=module -e "import { chromium } from '@playwright/test'; console.log(chromium.executablePath());"
```

Thay cặp `--browser`, `chrome` bằng `--executable-path`, đường dẫn vừa in. Không copy đường dẫn máy khác.

Khởi chạy playground riêng, kết nối lại MCP client, rồi yêu cầu agent dùng `browser_navigate` mở URL. Chạy server stdio một mình chưa mở trang. Có thể dùng prompt:

> Mở http://127.0.0.1:3000 bằng Playwright MCP có cửa sổ. Thử counter, Alt+Click 保存, kiểm tra source/API, mở Order 42 và giữ browser để tôi quan sát.

## 11. Build production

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

Next production dùng native `next build`/`next start`; không dùng `dev.mjs`. DevAnalyst runtime injection, mapping hooks và local services dành cho development. Production tests kiểm tra các runtime/bridge/IPC/provider/cache markers và sự vắng mặt của development endpoints. Native build/trace/source-map artifacts của framework có phạm vi kiểm tra riêng trong [validation](docs/phase-11-validation.md).

## 12. Xử lý lỗi thường gặp

| Triệu chứng                                  | Kiểm tra và recovery                                                                                                                                                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lỗi engine hoặc pnpm version                 | Chạy `node --version`, `pnpm --version`; dùng `.nvmrc` và pnpm 10.33.0 trước khi install lại                                                                                                                                 |
| Không resolve được package hoặc thiếu `dist` | Cài từ root workspace rồi `pnpm build:packages`; dùng public package exports, không import package khác qua `src/`                                                                                                           |
| Port đã bị chiếm                             | Ctrl+C server do bạn quản lý hoặc chọn port khác trong host dev configuration; không tắt process không rõ nguồn gốc                                                                                                          |
| npm báo `ERESOLVE` khi cài Next plugin       | App dùng Next hoặc React ngoài khoảng hỗ trợ. Nâng bằng `npm install next@latest react@latest react-dom@latest`; không dùng `--force`                                                                                        |
| npm cảnh báo `EBADENGINE`                    | Dùng Node `^22.13.0` hoặc `>=24.0.0`                                                                                                                                                                                         |
| `npm audit` báo `ws` ở Next plugin           | `next-plugin@0.1.0-beta.1` dùng `ws` có lỗ hổng từ chối dịch vụ. Nâng lên `0.1.0-beta.3`                                                                                                                                     |
| Không thấy nút Inspect                       | Kiểm tra đang chạy development, integration đã đăng ký, `inspector.enabled` không tắt và config nằm đúng root app                                                                                                            |
| Next mở được nhưng không có mapping          | Dùng wrapper + `withDevAnalyst` + root client bootstrap; chỉ explicit client JSX được map. Server DOM UNKNOWN là giới hạn có chủ đích                                                                                        |
| `INVALID_CONFIG`                             | Bản `beta.1`/`beta.2` chưa nhận các tùy chọn mới, hãy [nâng cấp](#phiên-bản-trên-npm). Kiểm tra default export, helper đúng integration, field/type/bounds, shortcuts khác nhau và AI permittedPaths; restart server sau sửa |
| File source hoặc shared package bị từ chối   | Xem `workspaceRoot` và paths tương đối; thêm đúng includes cần thiết, giữ canonical containment và mandatory exclusions                                                                                                      |
| `state: ready`, `clients: 0`                 | Mở/reload đúng URL app, xem browser console và CSP; Node service ready chưa đồng nghĩa browser connected                                                                                                                     |
| Bridge disconnected hoặc status 404          | Dùng URL gốc app, không dùng route hiện tại; kiểm tra server/config và `connect-src` cho loopback WebSocket                                                                                                                  |
| App có CSP chặt                              | Cho phép same-origin runtime/bootstrap và đúng `ws://127.0.0.1:<bridge-port>`; có thể chọn fixed free bridge port để cấu hình CSP cụ thể                                                                                     |
| Editor không mở                              | Kiểm tra `editor.command` và app/shell command tương ứng, file/line/column và source hiện tại; restart sau sửa PATH                                                                                                          |
| `AI is disabled` hoặc chưa có bản dịch       | Static inspection vẫn dùng được; glossary không bao phủ mọi nhãn. Chỉ bật Claude nếu đồng ý transmission và đã setup CLI                                                                                                     |
| Claude incompatible/auth unavailable         | Cập nhật Claude Code (`claude update`) nếu thiếu tùy chọn bắt buộc, rồi kiểm tra authentication/model entitlement. Không bỏ no-tools flags để ép CLI chạy                                                                    |
| Evidence cũ hoặc cache lỗi                   | Reload sau source/HMR/config restart; dừng app rồi dùng cache CLI/recovery guide, không xóa database tùy tiện                                                                                                                |
| Node 22 báo SQLite experimental              | Đây là warning của Node cho SQLite API; đọc thêm diagnostics nếu có lỗi thực, không coi warning đơn lẻ là bridge failure                                                                                                     |
| MCP không mở browser                         | Kiểm tra MCP client đã kết nối và gọi navigate, có graphical display, browser/executable path đúng và không bật headless                                                                                                     |
| Next demo báo `/favicon.ico` 404             | Playground chưa có favicon; thông báo resource này tách biệt với mapping/bridge, có thể thêm favicon ở host app khi cần                                                                                                      |

File config là trusted executable code như Vite/Next config. Chỉ chạy config/CLI trong checkout bạn tin cậy. DevAnalyst source analysis parse-only, không cung cấp browser file-read/shell RPC; AI cần consent và đường dẫn cho phép riêng.

## 13. Cấu trúc và tài liệu

```text
apps/
├── playground-react/
└── playground-next/
packages/
├── core/            # Browser-safe contracts/config/evidence
├── inspector/       # Shared browser UI/runtime và mapping registry
├── analyzer/        # JSX mapping, guarded source/AST workers
├── ai/              # Claude Code no-tools provider
├── cache/           # SQLite worker và invalidation
├── server/          # Shared bridge/config/editor/queue composition
├── vite-plugin/     # React/Vite host integration
├── next-plugin/     # Next public dev server/loaders/client bootstrap
└── cli/             # Operational commands
```

| Tài liệu                                               | Nội dung                                                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [Framework integrations](docs/frameworks.md)           | Setup theo framework, versions và unsupported configurations                                                                               |
| [Configuration reference](docs/configuration.md)       | Toàn bộ options, precedence, CLI và editor guards                                                                                          |
| [Commerce playgrounds](docs/playgrounds.md)            | Workflow, demo API, hover tương tác và giới hạn                                                                                            |
| [Inspector UI](docs/inspector-ui.md)                   | Translation, evidence, copy, confidence, themes và consent                                                                                 |
| [Static analysis](docs/static-analysis.md)             | Node analyzer API, evidence và resource limits                                                                                             |
| [Claude Code](docs/claude-code.md)                     | Provider API, compatibility, transmission và readiness                                                                                     |
| [Pre-analysis](docs/preanalysis.md)                    | Scheduling, route cancellation, priorities và background AI                                                                                |
| [Persistent cache](docs/persistent-cache.md)           | SQLite layers, invalidation, administration và recovery                                                                                    |
| [Testing](docs/testing.md)                             | Active gates, fixture policy và giới hạn verification                                                                                      |
| [Phase 11 validation](docs/phase-11-validation.md)     | 355 unit/integration tests, full 49 E2E và final 7 framework cases đã qua ở thời điểm báo cáo                                              |
| [Phase 10 validation](docs/phase-10-validation.md)     | Typed config, CLI, editor và developer experience                                                                                          |
| [Architecture](docs/architecture.md)                   | Package/runtime boundaries và source evidence model                                                                                        |
| [ADRs](docs/adr/)                                      | Quyết định kiến trúc, gồm [framework adapters](docs/adr/0013-framework-adapters.md) và [gỡ Vue/Nuxt](docs/adr/0020-remove-vue-and-nuxt.md) |
| [Repository structure](docs/repository-structure.md)   | Active workspace và retained historical artifacts                                                                                          |
| [Progress](docs/progress.md)                           | Trạng thái tính năng và remaining gates                                                                                                    |
| [Implementation plan](docs/implementation-plan.md)     | Đủ 18 capability requirements và Definition of Done                                                                                        |
| [Project constitution](docs/project-constitution.md)   | Identity, engineering, privacy và phase discipline                                                                                         |
| [Conversation overview](docs/chat-session-overview.md) | Bàn giao các phase và quyết định đã chấp nhận                                                                                              |

Các kết quả validation là lịch sử thực chạy, không phải khẳng định test đã được chạy lại mỗi lần sửa README. Câu hỏi AI tiếp theo (F16) đã được triển khai sau bản beta.2 ([ADR 0022](docs/adr/0022-conversational-follow-ups.md)) nhưng chưa phát hành. Live authenticated model quality và whole-project performance/accessibility hardening vẫn còn pending. Owner đã chọn MIT và scope `@sonht113/*` cho beta; việc phát hành beta không đồng nghĩa hoàn tất toàn bộ sản phẩm. Angular, Svelte và framework khác cần owner authorization riêng.
