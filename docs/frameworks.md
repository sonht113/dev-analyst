# Framework integrations

DevAnalyst supports React + Vite and Next.js + React. Phase 11 added Next.js + React to React + Vite, by explicit owner authorization ([ADR 0013](adr/0013-framework-adapters.md)). Vue 3 + Vite and Nuxt 4 support was removed on 2026-12-01 ([ADR 0020](adr/0020-remove-vue-and-nuxt.md)). The workspace uses `@devanalyst/*` ([ADR 0061](adr/0061-npm-organization-scope.md)). Workspace consumers use `workspace:*` and build prerequisites with `pnpm build:packages` first.

## Verified envelope

| Target          | Tested versions                                                          | Development startup                            | Source mapping                   |
| --------------- | ------------------------------------------------------------------------ | ---------------------------------------------- | -------------------------------- |
| React + Vite    | Vite 7.1.0, 7.3.8, 8.3.5 and 8.4.2, React 19.3.1                         | Existing `devanalyst()` Vite plugin            | Safe intrinsic JSX public refs   |
| Next.js + React | Next 15.5.0, 15.5.29, 16.4.6 and 16.5.1, React 19; Webpack and Turbopack | Public custom development server wrapper below | JSX/TSX compiled for the browser |

Verification uses native compilers/servers, Chromium, source evidence, HMR and route-aware workers, plus native production builds and servers. See [executed checks](phase-11-validation.md). Compatibility beyond the tested version envelope is unverified. The Next peer range is `^15.5.0 || ^16.4.6` with React `^19.0.0`; Vite is `^7.1.0 || ^8.3.5` ([ADR 0037](adr/0037-vite-7-support.md)). `pnpm test:versions` repeats the checks at these versions ([ADR 0033](adr/0033-framework-version-ranges.md)). React 18.3 works with Vite 8 but is not officially supported, and Vite 7.0 and earlier are not supported. No server-only execution or full framework semantic coverage is claimed.

## Thêm DevAnalyst vào ứng dụng

### Cần cài package nào?

Chọn package theo framework của app.

|                           | React + Vite                                                                | Next.js (App Router)                                                    |
| ------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Cài thêm**              | `@devanalyst/vite-plugin` (thêm `@devanalyst/cli` để dùng CLI)              | `@devanalyst/next-plugin`                                               |
| **App phải có sẵn**       | `vite` `^7.1.0` hoặc `^8.3.5`, `@vitejs/plugin-react`, `react`, `react-dom` | `next` `^15.5.0` hoặc `^16.4.6`, `react` và `react-dom` `^19.0.0`       |
| **Tạo file cấu hình**     | `devanalyst setup .` tạo `devanalyst.config.ts` nếu cần chỉnh mặc định      | Tạo `devanalyst.config.ts` bằng tay nếu cần                             |
| **Hệ điều hành**          | macOS, Linux, Windows                                                       | macOS, Linux, Windows từ `0.1.0-beta.6`                                 |
| **Phiên bản đã kiểm thử** | React 19.3.1 với Vite 7.1.0, 7.3.8, 8.3.5 và 8.4.2                          | Next 15.5.0, 15.5.29, 16.4.6, 16.5.1 với React 19, Turbopack và Webpack |

**Các phiên bản kiểm thử ở bảng trên dựa trên mã nguồn trong repository.** Bản npm `0.1.0-beta.5` khai báo Vite `^7.1.0 || ^8.3.5`. Với `0.1.0-beta.4`, peer Vite là `^8.3.5`. React 18.3 với Vite 8 và Next 16.0–16.4.5 nằm ngoài phạm vi hỗ trợ chính thức được liệt kê. Xem [phạm vi kiểm thử](#verified-envelope) và [ADR về Vite 7](adr/0037-vite-7-support.md).

Cài vào **`devDependencies`** (`-D`) vì DevAnalyst chỉ chạy khi phát triển.

**Không cần tự cài** các package dưới đây. npm/pnpm tự kéo chúng về cùng integration:

| Package                 | Nhiệm vụ                                                     |
| ----------------------- | ------------------------------------------------------------ |
| `@devanalyst/core`      | Kiểu dữ liệu, kiểm tra cấu hình                              |
| `@devanalyst/inspector` | Giao diện popup chạy trong trình duyệt                       |
| `@devanalyst/server`    | Cầu nối giữa trình duyệt và dev server, mở file trong editor |
| `@devanalyst/analyzer`  | Phân tích source TypeScript/JSX                              |
| `@devanalyst/cache`     | Lưu kết quả phân tích bằng SQLite có sẵn trong Node.js       |
| `@devanalyst/ai`        | Gọi Claude Code hoặc Codex CLI khi bạn bật AI                |

Nếu dùng AI, cài và đăng nhập [Claude Code hoặc Codex CLI](configuration.md#ai-providers) theo nhà cung cấp đã chọn. Để mở mã nguồn từ popup, dùng **VS Code, Cursor hoặc Zed**.

### Phiên bản trên npm

[`0.1.0-beta.13`](releasing.md#010-beta13) đã phát hành ngày 03/01/2027 (UTC+7). Cả `latest` và `beta` đã được xác minh trên npm cho 9 package `@devanalyst/*`.

Từ [beta.8](releasing.md#010-beta8), bạn có thể chọn Claude Code hoặc Codex và bật riêng **Sửa với AI**. Xem [ví dụ trên playground](playgrounds.md#review-a-source-edit).

Từ [beta.10](releasing.md#010-beta10), các lệnh cài đặt bên dưới dùng `@devanalyst/*`. Để cố định phiên bản, thêm `@0.1.0-beta.13` vào tên từng package. Nếu ứng dụng vẫn dùng scope cũ, xem [hướng dẫn cho beta.9](https://github.com/sonht113/dev-analyst/blob/v0.1.0-beta.9/docs/frameworks.md).

Dùng các lệnh sau để kiểm tra tag hiện tại.

```sh
npm view @devanalyst/vite-plugin dist-tags
npm view @devanalyst/next-plugin dist-tags
npm view @devanalyst/cli dist-tags
```

Khi chuyển scope, thay các dependency cũ bằng tên mới trong `package.json` và cập nhật toàn bộ import, kể cả trong `devanalyst.config.ts`. Với Next.js, kiểm tra thêm `next.config.ts`, `dev.mjs` và import `@devanalyst/next-plugin/client` trong layout. Chạy lại trình quản lý package để cập nhật lockfile. Lệnh `devanalyst` giữ nguyên.

### React + Vite

**Bước 1: cài plugin.** Nếu dùng `setup` hoặc `doctor` như bên dưới, cài thêm CLI trực tiếp vào app. File cấu hình import `@devanalyst/vite-plugin`, nên app cần khai báo plugin trong `devDependencies` để pnpm có thể resolve import. Chọn lệnh theo trình quản lý package của app.

```sh
# npm
npm install -D @devanalyst/vite-plugin @devanalyst/cli

# pnpm
pnpm add -D @devanalyst/vite-plugin @devanalyst/cli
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
import { devanalyst } from '@devanalyst/vite-plugin';

export default defineConfig({
  plugins: [react(), devanalyst()],
});
```

**Bước 3 (tùy chọn): tạo file cấu hình** bằng CLI, chạy ở root app (thư mục chứa `vite.config.ts`):

```sh
npx devanalyst setup .    # npm
pnpm exec devanalyst setup .    # pnpm
```

Lệnh chỉ tạo `devanalyst.config.ts` gồm đúng một dòng import và `defineConfig({})`. Mặc định đã là đọc `src/**` và tắt AI, nên file không ghi lại các giá trị đó. Lệnh không ghi đè file đã có. Nếu file vừa tạo không load được, lệnh xóa file đó rồi báo lỗi, nên app vẫn chạy được. Muốn đổi thư mục source hoặc bật AI thì sửa file theo [hướng dẫn cấu hình](configuration.md#cấu-hình-devanalystconfigts).

**Bước 4: thêm cache vào `.gitignore`.** DevAnalyst lưu kết quả phân tích trong thư mục này:

```text
.cache/
```

**Bước 5: kiểm tra cấu hình.** Lệnh báo `pluginConfigured` và `configurationValid` đều là `true` thì cấu hình đúng:

```sh
npx devanalyst doctor .    # pnpm: pnpm exec devanalyst doctor .
```

**Bước 6: chạy app như bình thường** bằng `npm run dev` hoặc `pnpm dev`, rồi mở đúng URL Vite in ra. Không cần sửa `index.html` hay `main.tsx`.

Mapping dùng public React refs cho phần tử HTML/SVG trong JSX/TSX. Code trong repository hỗ trợ phần tử có `ref` hoặc spread props ở các trường hợp nêu trong [ADR về phạm vi mapping](adr/0038-hover-coverage-api-first-actions-and-layout-translation.md#1-mapping-reaches-elements-it-used-to-skip).

### Next.js — App Router

**Bước 1: cài package:**

```sh
# npm
npm install -D @devanalyst/next-plugin

# pnpm
pnpm add -D @devanalyst/next-plugin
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
import { withDevAnalyst } from '@devanalyst/next-plugin';

const config: NextConfig = { reactStrictMode: true };
export default withDevAnalyst(config);
```

**Bước 3: thêm client bootstrap một lần vào root layout.** Root layout vẫn có thể là Server Component:

```tsx
// app/layout.tsx
import type { ReactNode } from 'react';
import { DevAnalystClient } from '@devanalyst/next-plugin/client';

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
import { startNextDevelopment } from '@devanalyst/next-plugin';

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
import { defineConfig } from '@devanalyst/next-plugin';

export default defineConfig({
  source: { include: ['app/**', 'components/**'] },
});
```

Mọi `.tsx`/`.jsx` trong workspace mà Next biên dịch cho trình duyệt đều được map, kể cả component con không có **`'use client'`** ([ADR 0026](adr/0026-next-browser-module-graph.md)). Không cần thêm directive chỉ để loại bỏ UNKNOWN: điều đó có thể thay đổi server/client boundary của app. DOM từ Server Component vẫn UNKNOWN; server actions, `server-only` và server execution không được suy ra từ phần tử browser.

Với Webpack, sau khi khởi động lại dev server, Inspector có thể báo `SOURCE_MAPPING_UNAVAILABLE` ở những file chưa sửa. Hãy xóa thư mục `.next` rồi chạy lại, hoặc dùng Turbopack. Xem [lỗi đã biết](releasing.md#010-beta13).

Đã kiểm thử Webpack và Turbopack với Next 15.5 và 16. Riêng trên Windows, bản `0.1.0-beta.7` đã qua E2E Chromium với Vite 8.3.5 và Next 16.4.6 (Webpack và Turbopack) trên Node.js 24.22.1. Pages Router, Edge runtime, custom `basePath`/`assetPrefix`/`distDir`, standalone/static export và các compiler pipeline khác chưa được xác minh. Turbopack giữ các quy tắc `*.tsx`/`*.jsx` xung đột, cảnh báo và tắt mapping. Xem [giới hạn Next](#nextjs).

### Kiểm tra sau khi cài

1. Góc dưới bên phải trang có nút **DA** (từ beta.11) hoặc **DevAnalyst · Analysis on** (beta.10 trở về trước).
2. **Alt+Click** một nút hoặc dòng chữ: bảng phân tích hiện tên component, file, dòng và `VERIFIED`.
3. Không thấy nút hoặc chỉ hiện `UNKNOWN`: xem [xử lý lỗi](troubleshooting.md#xử-lý-lỗi-thường-gặp).

Bản build production không chứa DevAnalyst; xem [hướng dẫn build production](development.md#build-production).

### Gỡ DevAnalyst

- **React + Vite:** bỏ `devanalyst()` khỏi `vite.config.ts`, rồi `npm uninstall @devanalyst/vite-plugin @devanalyst/cli`.
- **Next.js:** bỏ `withDevAnalyst` và `<DevAnalystClient />`, đổi script `dev` về `next dev`, xóa `dev.mjs`, rồi `npm uninstall @devanalyst/next-plugin`.
- Xóa `devanalyst.config.ts` và thư mục `.cache/devanalyst` nếu có.

## Next.js

Workspace `.tsx`/`.jsx` files that Next compiles for the browser receive safe React instrumentation. `'use client'` is needed only where Next itself needs it ([ADR 0026](adr/0026-next-browser-module-graph.md)). A Server Component's DOM remains UNKNOWN; putting a client child beneath a server page does not expose the server page. A module used by both sides is mapped only where the client renders it. `'use server'` and `server-only` modules are excluded from browser-origin behavior tracing; their dependency hashes can invalidate caches without publishing their bodies as client facts. Shared source references still establish only static relationships.

The tested setup uses App Router, root base path, local HTTP, the listed bundlers and native macOS. Windows Chromium checks cover Next 16.4.6 with webpack and Turbopack using [authenticated named pipes](adr/0040-native-windows.md). Linux execution awaits CI. Pages Router, Edge runtime, HTTPS/proxy/remote hosting, custom `basePath`/`assetPrefix`/`distDir`, static export, standalone output and third-party compiler pipelines are unverified. Existing conflicting Turbopack TSX/JSX rules are preserved with a fixed warning and mapping disabled; use an unmodified loader configuration. Production Webpack and Turbopack builds remain native and exclude instrumentation.

## Configuration, diagnosis and recovery

Both integrations share [typed configuration, consent, shortcuts, depth, exclusions, debug and editor safeguards](configuration.md). Import `defineConfig` from the installed integration (`@devanalyst/vite-plugin` or `@devanalyst/next-plugin`). React + Vite uses the Vite mode; Next selects the `development` environment. Config changes require restart. Next source defaults include `app/**`, `src/**`, `pages/**`. Extend includes explicitly for authorized local packages. Mandatory sensitive exclusions still apply.

`devanalyst status --url http://127.0.0.1:<app-port>` reads the same credential-free diagnostics for every target. `devanalyst dev` and its project/plugin `doctor` checks remain Vite-specific; start Next through its documented integration. Offline `analyze` currently defaults to React; use the public analyzer API with `framework: 'next-react'` for explicit framework analysis. Do not interpret a Vite-only doctor result as evidence that a Next integration is broken.

If mapping is UNKNOWN, check whether a Server Component renders the element, source allowlist, current revision and dev startup first. Invalid configuration leaves the host usable and reports `INVALID_CONFIG` through diagnostics. If the bridge cannot bind, use a free loopback port and restart. If Next compiler IPC is unavailable, check temp-directory permissions on POSIX or named pipe access and worker environment inheritance on Windows. The host can still run without mapping. Correct syntax and reload after failed compilation. Source links still require a current registry identity, allowed canonical file and exact one-based position before `code` or `cursor` is invoked; no browser file-read RPC is introduced.

Claude remains opt-in, with path consent, source/hash checks, no-tools subprocess enforcement, secret filtering and bounded context. Shared SQLite cache policy includes the selected framework so incompatible adapter results cannot be reused. Live authenticated model success remains unverified.

## Repository journeys

Run `pnpm dev:react` or `pnpm dev:next`. Each realistic playground includes source-backed interaction, services, conditions and dynamic navigation. Next includes server/client boundary examples.

`pnpm exec playwright test tests/e2e/frameworks.spec.ts --workers=1` covers new development integrations. `pnpm exec vitest run tests/active/integration/production-frameworks.test.ts` covers native production exclusion. Root aggregate commands include all nine packages and two apps. Tests create and remove only owned temporary copies. See [testing policy](testing.md) for the complete checks and remaining product gates.
