import { aiEditDemo } from './videos.mjs';
import { callout, installCommands, npmScope, snippet, upstream } from './components.mjs';

export const viteInstall = installCommands(
  'pnpm add -D @devanalyst/vite-plugin @devanalyst/cli',
  'npm install -D @devanalyst/vite-plugin @devanalyst/cli',
);
export const nextInstall = installCommands(
  'pnpm add -D @devanalyst/next-plugin',
  'npm install -D @devanalyst/next-plugin',
);
const ignoreCache =
  '<p>Thêm <code>.cache/</code> vào <code>.gitignore</code> để giữ cache ngoài Git.</p>';
const verifyInspector = `<ol>
  <li>Mở URL loopback mà dev server in ra. Tìm nút <strong>DA</strong> (từ beta.11) hoặc <strong>DevAnalyst · Analysis on</strong> (beta.10 trở về trước) ở góc dưới bên phải.</li>
  <li>Dùng <kbd>Alt</kbd> + click (<kbd>Option</kbd> + click trên macOS) vào một phần tử JSX phía client. Kiểm tra tên component, file và dòng trong panel.</li>
  <li>Nếu thiếu nút hoặc mapping trả về <code>UNKNOWN</code>, xem <a href="{{base}}guide/troubleshooting/">Xử lý lỗi</a>.</li>
</ol>`;

const packages = [
  ['vite-plugin', 'Tích hợp React + Vite; cài vào ứng dụng dùng Vite.'],
  ['next-plugin', 'Tích hợp Next.js App Router; cài vào ứng dụng dùng Next.'],
  ['cli', 'Lệnh setup, chẩn đoán, phân tích và quản lý cache; cài khi cần dùng CLI.'],
  ['core', 'Kiểu dữ liệu, schema cấu hình, bằng chứng nguồn và giao thức bridge.'],
  ['inspector', 'Giao diện phân tích, bản dịch và thao tác chọn phần tử trong trình duyệt.'],
  ['analyzer', 'Phân tích TypeScript/JSX và truy vết nguồn trong Node.js.'],
  ['server', 'Bridge local, source mapping, phân tích và điều phối editor.'],
  ['cache', 'Cache SQLite theo hash nguồn; dữ liệu runtime thô không được lưu.'],
  ['ai', 'Gọi CLI đã được cấp quyền để dịch, giải thích hoặc đề xuất thay đổi.'],
];

export const guides = [
  {
    slug: 'vite',
    group: 'Bắt đầu',
    title: 'React + Vite',
    description: 'Thêm DevAnalyst vào ứng dụng React hiện có và dùng lệnh phát triển quen thuộc.',
    source: 'docs/frameworks.md#react--vite',
    sections: [
      {
        id: 'yeu-cau',
        title: 'Yêu cầu',
        body: `<p>Dùng Node.js <code>^22.13.0 || &gt;=24.0.0</code>, React, React DOM và <code>@vitejs/plugin-react</code>. Bản <code>0.1.0-beta.13</code> khai báo Vite <code>^7.1.0 || ^8.3.5</code>. Đối chiếu <a href="{{base}}guide/compatibility/">các phiên bản đã kiểm thử</a> trước khi nâng cấp.</p>
        ${callout('Dùng Vite độc lập qua HTTP local', 'HTTPS, Vite middleware mode và truy cập qua proxy hoặc máy từ xa nằm ngoài phạm vi đã xác minh.')}`,
      },
      {
        id: 'cai-package',
        title: '1. Cài package',
        body: `<p>Chạy tại root ứng dụng. Có thể bỏ <code>@devanalyst/cli</code> nếu chỉ dùng inspector.</p>${viteInstall}`,
      },
      {
        id: 'dang-ky-plugin',
        title: '2. Đăng ký plugin',
        body: `<p>Giữ các plugin sẵn có và thêm <code>devanalyst()</code> đúng một lần. Plugin tự nạp inspector và bridge khi phát triển.</p>
${snippet(
  'vite.config.ts',
  `import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devanalyst } from '@devanalyst/vite-plugin';

export default defineConfig({
  plugins: [react(), devanalyst()],
});`,
)}
        <p>Nếu muốn tạo <code>devanalyst.config.ts</code> và kiểm tra cấu hình, dùng CLI đã cài ở bước trên.</p>
${installCommands('pnpm exec devanalyst setup .\npnpm exec devanalyst doctor .', 'npx devanalyst setup .\nnpx devanalyst doctor .')}`,
      },
      {
        id: 'chay-va-kiem-tra',
        title: '3. Chạy và kiểm tra',
        body: `${ignoreCache}
${installCommands('pnpm dev', 'npm run dev')}
${verifyInspector}
        <p>DevAnalyst dùng public React refs để map phần tử HTML/SVG trong JSX/TSX. Với build production, tiếp tục chạy script build thông thường của ứng dụng.</p>`,
      },
    ],
  },
  {
    slug: 'next',
    group: 'Bắt đầu',
    title: 'Next.js + React',
    description: 'Thiết lập App Router với custom dev server cho Turbopack hoặc Webpack.',
    source: 'docs/frameworks.md#nextjs--app-router',
    sections: [
      {
        id: 'yeu-cau',
        title: 'Yêu cầu',
        body: `<p>Dùng Node.js <code>^22.13.0 || &gt;=24.0.0</code>, Next.js <code>^15.5.0 || ^16.4.6</code>, React và React DOM <code>^19.0.0</code>. Môi trường xác minh dùng App Router, HTTP loopback và base path mặc định.</p>
        ${callout('Kiểm tra hệ điều hành trước khi cài', 'Bản 0.1.0-beta.7 đã qua kiểm thử Next 16.4.6 trên Windows với Webpack và Turbopack. Xem <a href="{{base}}guide/compatibility/#he-dieu-hanh">phạm vi theo hệ điều hành</a>.')}`,
      },
      {
        id: 'cai-package',
        title: '1. Cài package',
        body: nextInstall,
      },
      {
        id: 'cau-hinh-next',
        title: '2. Bọc cấu hình Next',
        body: `<p>Truyền cấu hình đang dùng vào <code>withDevAnalyst</code>. Với app dùng JavaScript, áp dụng tương tự trong <code>next.config.mjs</code>.</p>
${snippet(
  'next.config.ts',
  `import type { NextConfig } from 'next';
import { withDevAnalyst } from '@devanalyst/next-plugin';

const config: NextConfig = { reactStrictMode: true };
export default withDevAnalyst(config);`,
)}`,
      },
      {
        id: 'root-layout',
        title: '3. Thêm client bootstrap vào layout',
        body: `<p>Đặt <code>&lt;DevAnalystClient /&gt;</code> một lần trong <code>&lt;body&gt;</code> của root layout. Root layout có thể tiếp tục là Server Component.</p>
${snippet(
  'app/layout.tsx (hoặc src/app/layout.tsx)',
  `import type { ReactNode } from 'react';
import { DevAnalystClient } from '@devanalyst/next-plugin/client';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <DevAnalystClient />
        {children}
      </body>
    </html>
  );
}`,
)}`,
      },
      {
        id: 'dev-wrapper',
        title: '4. Tạo wrapper và đổi script dev',
        body: `<p>Đặt <code>dev.mjs</code> cạnh <code>package.json</code>. Đặt <code>bundler: 'webpack'</code> nếu ứng dụng dùng Webpack.</p>
${snippet(
  'dev.mjs',
  `import process from 'node:process';
import { startNextDevelopment } from '@devanalyst/next-plugin';

const server = await startNextDevelopment({
  root: process.cwd(),
  port: Number(process.env.PORT ?? 3000),
  bundler: 'turbopack',
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    void server.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}`,
)}
        <p>Đổi script <code>dev</code> thành <code>node dev.mjs</code>. Giữ các mục đang có trong <code>package.json</code>. Với production, dùng lệnh Next gốc.</p>
${snippet(
  'package.json · scripts',
  `{
  "scripts": {
    "dev": "node dev.mjs",
    "build": "next build",
    "start": "next start"
  }
}`,
)}
        ${callout('Khởi động qua wrapper', 'Chạy trực tiếp <code>next dev</code> vẫn mở ứng dụng nhưng thiếu bridge và instrumentation của DevAnalyst.')}`,
      },
      {
        id: 'chay-va-kiem-tra',
        title: '5. Chạy và kiểm tra',
        body: `${ignoreCache}
${installCommands('pnpm dev', 'npm run dev')}
${verifyInspector}
        <p>Mapping áp dụng cho JSX/TSX mà Next biên dịch cho trình duyệt, kể cả component con không tự khai báo <code>'use client'</code>. DOM do Server Components render có thể hiện <code>UNKNOWN</code>; giữ nguyên server/client boundary của ứng dụng.</p>
        <p>Nếu Turbopack đã có rule <code>*.tsx</code>/<code>*.jsx</code> xung đột, DevAnalyst giữ rule hiện có, báo warning và tắt mapping. Xem <a href="{{base}}guide/compatibility/#gioi-han-framework">giới hạn Next</a> trước khi dùng compiler hoặc output tùy chỉnh.</p>`,
      },
      {
        id: 'kiem-tra-client',
        title: 'Thử phân biệt Server Component và Client Component',
        body: `<p>Trong repository DevAnalyst, chạy <code>pnpm dev:next</code> rồi mở <a href="${upstream('apps/playground-next/app/orders/[id]/page.tsx')}">trang chi tiết</a> tại <code>/orders/42</code>. So sánh hai phần tử trên cùng trang bằng <kbd>Alt</kbd> + click.</p>
        <ul>
          <li>Tiêu đề <span lang="ja">注文詳細（サーバーで表示）</span> do server render. Inspector trả <code>UNKNOWN</code> và không gửi yêu cầu giải thích cho Codex.</li>
          <li>Nút <span lang="ja">注文詳細</span> thuộc <code>OrderClient.tsx</code>. Đóng inspector rồi bấm nút để thấy bộ đếm tăng. Trong Network, kiểm tra POST tới <code>/api/next-orders</code> với <code>action</code> là <code>refresh</code>.</li>
        </ul>
        <p><a href="${upstream('docs/beta9-codex-validation.md#nextjs-app-router')}">Báo cáo kiểm thử trên Webpack và Turbopack</a> ghi lại kết quả với bản workspace. <a href="${upstream('docs/testing.md#nextjs-app-router')}">Bộ E2E dùng Codex thật</a> cần đăng nhập và gửi bằng chứng nguồn được phép tới nhà cung cấp.</p>`,
      },
    ],
  },
  {
    slug: 'compatibility',
    group: 'Bắt đầu',
    title: 'Tương thích',
    description: 'Đối chiếu phiên bản package, phạm vi kiểm thử và yêu cầu theo hệ điều hành.',
    source: 'docs/frameworks.md#verified-envelope',
    sections: [
      {
        id: 'phien-ban',
        title: 'Phiên bản framework',
        body: `<p>DevAnalyst <a href="{{base}}changelog/#v0.1.0-beta.13"><code>0.1.0-beta.13</code></a> đã phát hành trên npm ngày <time datetime="2027-01-03">03/01/2027</time> (UTC+7). Cả <code>latest</code> và <code>beta</code> đều trỏ tới bản này cho 9 package <code>@devanalyst/*</code>.</p>
        <p>DevAnalyst cần Node.js <code>^22.13.0 || &gt;=24.0.0</code>. Bảng dưới đây ghi phạm vi peer dependency của beta.13 và các phiên bản framework đã kiểm thử trong repository.</p>
        <table><thead><tr><th scope="col">Nền tảng</th><th scope="col">Peer trên npm</th><th scope="col">Đã kiểm thử trong repo</th></tr></thead><tbody>
          <tr><th scope="row">React + Vite</th><td><code>^7.1.0 || ^8.3.5</code> cho Vite</td><td>Vite 7.1.0, 7.3.8, 8.3.5, 8.4.2 với React 19.3.1</td></tr>
          <tr><th scope="row">Next.js App Router</th><td><code>^15.5.0 || ^16.4.6</code> cho Next, <code>^19.0.0</code> cho React</td><td>Next 15.5.0, 15.5.29, 16.4.6, 16.5.1 với React 19, Webpack và Turbopack</td></tr>
        </tbody></table>
        <p>Beta.9 được phát hành dưới scope cũ. Khi chuyển sang <code>@devanalyst/*</code>, hãy cập nhật cả tên dependency và import trong ứng dụng cùng các file cấu hình.</p>
        <p>React 18.3 chạy được trong lần thử với Vite 8 nhưng nằm ngoài hỗ trợ chính thức. Next 16.0–16.4.5 nằm ngoài khoảng peer công bố.</p>
${snippet(
  'Terminal · kiểm tra bản phân phối',
  `npm view @devanalyst/vite-plugin dist-tags
npm view @devanalyst/next-plugin dist-tags`,
)}
        <p>Xem <a href="${upstream('docs/releasing.md#010-beta13')}">ghi nhận phát hành beta.13</a> và <a href="${upstream('docs/phase-11-validation.md')}">báo cáo kiểm thử framework</a>.</p>`,
      },
      {
        id: 'he-dieu-hanh',
        title: 'Hệ điều hành',
        body: `<dl class="definition-grid">
          <div><dt>macOS</dt><dd>Máy macOS arm64 là môi trường ghi nhận kiểm thử tích hợp. Editor đã cài có thể được tìm trong Applications; Claude cần native CLI tương thích.</dd></div>
          <div><dt>Linux</dt><dd>Compiler IPC của Next hướng tới native Linux; lần xác minh Phase 11 ghi nhận trên macOS. Đưa lệnh editor vào <code>PATH</code> nếu dùng tính năng mở source.</dd></div>
          <div><dt>Windows</dt><dd>Bản <code>0.1.0-beta.7</code> đã qua kiểm thử Chromium với Node.js 24.22.1, Vite 8.3.5 và Next 16.4.6 (Webpack và Turbopack). Kiểm thử Claude và mở editor dùng executable giả lập.</dd></div>
        </dl>`,
      },
      {
        id: 'gioi-han-framework',
        title: 'Giới hạn framework',
        body: `<ul>
          <li><strong>Vite.</strong> Dùng dev server độc lập với HTTP loopback. HTTPS, middleware mode và proxy/remote host chưa được xác minh.</li>
          <li><strong>Next.</strong> Dùng App Router với Webpack hoặc Turbopack. Pages Router, Edge, custom <code>basePath</code>/<code>assetPrefix</code>/<code>distDir</code>, HTTPS/proxy, static export, standalone output và third-party compiler pipelines nằm ngoài cấu hình đã xác minh của integration.</li>
          <li><strong>Phân tích.</strong> Server Actions và server-only execution nằm ngoài phân tích từ một phần tử trên trình duyệt; DOM của Server Components có thể hiện <code>UNKNOWN</code>.</li>
        </ul>`,
      },
    ],
  },
  {
    slug: 'inspector',
    group: 'Sử dụng',
    title: 'Dùng inspector',
    description: 'Chọn phần tử, đọc bằng chứng nguồn và duyệt đề xuất sửa mã.',
    source: 'docs/inspector-ui.md',
    sections: [
      {
        id: 'thao-tac',
        title: 'Phím tắt và thao tác',
        body: `<p>Trên macOS, dùng phím <kbd>Option</kbd> cho các tổ hợp <kbd>Alt</kbd>.</p>
        <table><thead><tr><th scope="col">Thao tác</th><th scope="col">Kết quả</th></tr></thead><tbody>
          <tr><th scope="row">Hover khoảng 2 giây</th><td>Xem tóm tắt component. Hover tự nó không gửi yêu cầu AI.</td></tr>
          <tr><th scope="row"><kbd>Alt</kbd> + hover</th><td>Mở tóm tắt và khoanh phần tử ngay.</td></tr>
          <tr><th scope="row"><kbd>Alt</kbd> + click</th><td>Chọn và ghim phần tử để xem source và phân tích.</td></tr>
          <tr><th scope="row"><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>I</kbd></th><td>Bật/tắt chế độ Inspect. Dùng Enter trên phần tử đang focus để chọn.</td></tr>
          <tr><th scope="row"><kbd>Esc</kbd></th><td>Đóng selection hoặc menu đang mở.</td></tr>
          <tr><th scope="row">Analysis on/off</th><td>Bật/tắt phân tích, hover và chọn phần tử cho tab hiện tại.</td></tr>
        </tbody></table>
        <p>Di chuyển chuột vào panel để cuộn hoặc chọn chữ. Dùng <strong>Ghim</strong> để giữ selection khi rời panel. Xem <a href="{{base}}guide/qa/">Ẩn / khóa, Luồng nghiệp vụ và Ảnh hưởng API</a>. Menu <strong>More options</strong> có thao tác sao chép, theme, ngôn ngữ và chẩn đoán kết nối.</p>`,
      },
      {
        id: 'di-chuyen-popup',
        title: 'Di chuyển popup đã ghim',
        body: `<p>Tính năng này có từ bản <code>0.1.0-beta.6</code>. Sau khi nhấn <strong>Ghim</strong> hoặc <kbd>Alt</kbd> + click, kéo tay nắm sáu chấm cạnh tiêu đề bằng chuột, cảm ứng hoặc bút. Bạn cũng có thể dùng <kbd>Tab</kbd> để đưa focus vào tay nắm rồi nhấn các phím mũi tên.</p>
        <p>Popup giữ vị trí khi cuộn trang và tự điều chỉnh để nằm gọn trong cửa sổ khi đổi kích thước. Bỏ ghim hoặc đóng popup để khôi phục vị trí tự động.</p>
        <p>Trong giao diện IDE, kéo tên <strong>DevAnalyst</strong> để di chuyển cửa sổ nổi hoặc thanh đã thu nhỏ. Khi khôi phục, cửa sổ trở về vị trí và kích thước trước khi thu nhỏ.</p>`,
      },
      {
        id: 'ide',
        title: 'Đọc cấu trúc component và luồng nghiệp vụ',
        body: `<p>Hai playground dùng giao diện IDE. Để bật trong dự án, đặt <code>inspector.layout</code> thành <code>'ide'</code>.</p>
        <ol>
          <li>Mở <strong>Tổng quan → Cấu trúc component</strong>. Chọn một nhánh để xem component con hoặc quay lại component cha. Khi bấm vào chữ trong vùng đã ghim, viền liền giữ nguyên quanh phần tử ban đầu và viền nét đứt đánh dấu chữ đang xem bản dịch.</li>
          <li>Trong <strong>Nghiệp vụ</strong>, chọn phạm vi phần tử hoặc component, chọn thao tác rồi bấm từng bước để xem mã liên quan. Sơ đồ mô tả các nhánh có thể xảy ra theo mã nguồn. Cần kiểm tra khi chạy để biết nhánh nào thực sự đã chạy.</li>
          <li>Trong <strong>Mã nguồn</strong>, đọc cả component với phần tử đang chọn được tô sáng. Bấm một dòng trong <strong>Vị trí liên quan</strong> hoặc tên có gạch chân để tới điều kiện, hàm xử lý và khai báo. Với nút dùng chung, Inspector chỉ tới nơi gọi. <strong>Sao chép mã</strong> giữ thụt dòng và bỏ số dòng.</li>
          <li>Trong <strong>Unit Test</strong>, <a href="{{base}}guide/tests/">tạo và chạy test</a> cho hàm hoặc component liên quan tới phần tử.</li>
        </ol>`,
      },
      {
        id: 'truy-vet-thao-tac',
        title: 'Truy vết nút duyệt đơn trong beta.9',
        body: `<p>Ví dụ này dùng <a href="${upstream('docs/playgrounds.md')}">playground Next.js</a>. Bạn có thể làm bài kiểm tra này khi tắt AI.</p><p><a class="try-link" href="{{base}}guide/lab/">Thử ngay trên ví dụ tương tác →</a></p>
        <ol>
          <li>Chọn một đơn đang chờ duyệt. Dùng <kbd>Alt</kbd> + click vào nút duyệt hàng loạt. Mở <strong>Nghiệp vụ</strong> và <strong>Mã nguồn</strong> để đối chiếu cùng vị trí JSX.</li>
          <li>Kiểm tra bốn điều kiện bật nút. Người dùng có quyền <code>reviewer</code>, đã chọn ít nhất một đơn, mọi đơn đã chọn đều <code>pending</code> và ứng dụng không bận.</li>
          <li>Lần theo <code>approve → execute → saveOrder</code>. Nếu có nhiều nơi gọi mà chưa xác định được nơi nào khớp, hãy xem các vị trí ứng viên trước khi kết luận.</li>
          <li>Đóng inspector và bấm duyệt trên dữ liệu demo. Kiểm tra POST trong Network để biết yêu cầu nào thực sự được gửi. Điều kiện trên giao diện chưa chứng minh quyền phía máy chủ.</li>
        </ol>
        <p>Xem <a href="{{base}}guide/next/#kiem-tra-client">cách kiểm tra ranh giới client và server</a> hoặc <a href="${upstream('docs/beta9-codex-validation.md')}">kết quả kiểm chứng bằng Codex</a>.</p>`,
      },
      {
        id: 'bang-chung',
        title: 'Đọc bằng chứng nguồn',
        body: `<p><strong>Element flow</strong> tóm tắt điều kiện hiển thị, nguồn dữ liệu và kết quả có thể xảy ra từ handler. Mở <strong>Source evidence and details</strong> để xem đoạn source, call path và lọc theo độ tin cậy. Dùng <strong>Open source in editor</strong> để mở đúng file/dòng khi editor đã được thiết lập.</p>
        <dl class="definition-grid">
          <div><dt><code>VERIFIED</code></dt><dd>Có bằng chứng trong source hiện tại. Một lời gọi được tìm thấy trong source vẫn cần được quan sát riêng để xác nhận đã chạy.</dd></div>
          <div><dt><code>INFERRED</code></dt><dd>Diễn giải có giới hạn từ bằng chứng đang có, gồm cả phần diễn giải của AI.</dd></div>
          <div><dt><code>UNKNOWN</code></dt><dd>Chưa đủ bằng chứng hoặc phần tử nằm ngoài phạm vi mapping.</dd></div>
        </dl>`,
      },
      {
        id: 'sua-voi-ai',
        video: aiEditDemo,
        title: 'Sửa với AI từ beta.8',
        body: `<p>Chỉ bật <code>ai.editSource</code> trong dự án phát triển mà bạn tin cậy. Cần bật AI và cho phép file đích trong cả <code>source.include</code> và <code>ai.permittedPaths</code>. Bạn có thể thử trên <a href="${upstream('docs/playgrounds.md#review-a-source-edit')}">playground của repository</a>.</p>
        <p>Sau khi đăng nhập Claude Code, chạy lệnh sau tại thư mục gốc. Khi mở trang, playground mặc định gửi các chuỗi tiếng Nhật trong mã nguồn được phép để dịch.</p>
${snippet('React + Vite · Terminal', 'DEVANALYST_AI=1 DEVANALYST_EDIT_SOURCE=1 pnpm dev:react')}
        <ol>
          <li>Rê chuột lên tiêu đề <span lang="ja">注文総数</span> và bấm <strong>Sửa với AI</strong> ở popup gọn. Chọn <strong>Phạm vi sửa → Giá trị prop · title</strong> để sửa riêng tiêu đề card. Kiểm tra nơi gọi, nhất là khi có nhãn <code>INFERRED</code>. JSX dùng chung có thể ảnh hưởng nhiều card.</li>
          <li>Nếu không thấy phạm vi mong muốn, kiểm tra quyền và xem tiêu đề có phải chuỗi tĩnh hay không. Bạn cũng có thể dùng <kbd>Alt</kbd> + click vào nút <span lang="ja">保存</span> trong <span lang="ja">要素検証ラボ</span>, mở <strong>Mã nguồn</strong> và nhập “Đổi 保存 thành 確認 và giữ nguyên onClick”.</li>
          <li>Chọn nhà cung cấp, model, effort và ngữ cảnh. Để thay nhãn, dùng <strong>Đoạn đang chọn</strong>. Mở <strong>Xem ngữ cảnh</strong> để kiểm tra các đoạn mã trước khi gửi.</li>
          <li>Nhấn <strong>Xem diff</strong> hoặc <kbd>Enter</kbd>. Ô nhập hiển thị tiến trình, thời gian và nút <strong>Dừng</strong>. Khi có kết quả, popup duyệt mở ngay trên trang.</li>
          <li>Chọn <strong>Song song</strong> khi khung đủ rộng. Dùng <strong>Yêu cầu chỉnh sửa thêm</strong> để tiếp tục. Từ v2, chọn <strong>So sánh với → v1</strong> hoặc <strong>Dùng lại v1</strong> để đối chiếu hoặc khôi phục tại máy. Kiểm tra lại với <strong>Mã gốc</strong> trước khi áp dụng. Giới hạn 8 lượt mỗi phiên chọn và 5 phút kể từ bản đầu.</li>
          <li>Đọc các dòng thêm và xóa rồi chọn <strong>Từ chối</strong> hoặc <strong>Áp dụng</strong>. Thao tác áp dụng ghi vào file thật. Giữ thông báo để <strong>Hoàn tác</strong> trong 5 phút nếu file còn khớp. Tải lại toàn trang làm mất thông báo.</li>
        </ol>
        <p>Trong beta.9, bạn có thể <a href="#sua-bieu-mau">thử sửa biểu mẫu</a> hoặc <a href="{{base}}guide/claude/#luu-codex">lưu cấu hình Codex cho playground React</a>. Xem <a href="{{base}}guide/claude/#du-lieu">dữ liệu gửi tới AI</a> và <a href="${upstream('docs/troubleshooting.md#sửa-với-ai')}">cách xử lý khi popup không mở</a>.</p>`,
      },
      {
        id: 'sua-bieu-mau',
        title: 'Sửa biểu mẫu trong beta.9',
        body: `<p>Thử trên playground React + Vite hoặc Next.js của repository. Trong bảng đơn hàng, mở chi tiết một đơn rồi dùng <kbd>Alt</kbd> + click vào nhãn số lượng hoặc ghi chú trong <code>OrderEditForm</code> (React) hoặc <code>OrderDrawer</code> (Next.js). Chọn nhãn hoặc khung bao quanh ô nhập.</p>
        <ol>
          <li>Mở <strong>Mã nguồn</strong>. Trong <strong>Phạm vi sửa</strong>, chọn <strong>JSX đang chọn</strong> để sửa nhãn hoặc <strong>Định nghĩa component</strong> để sửa cả hàm dùng chung.</li>
          <li>Trong <strong>Ngữ cảnh</strong>, chọn <strong>Component</strong> để AI đọc thêm định nghĩa mà vẫn chỉ sửa vùng đích. Nếu không có mã tham khảo phù hợp, Inspector thông báo và ghi nhớ lựa chọn <strong>Đoạn đang chọn</strong>.</li>
          <li>Mở <strong>Xem ngữ cảnh</strong>. Bạn có thể thấy mã như <code>value={note}</code>. Inspector không đọc nội dung bạn vừa gõ. Yêu cầu đổi nhãn, nhấn <strong>Xem diff</strong> rồi chọn <strong>Từ chối</strong> để thử mà vẫn giữ nguyên file.</li>
        </ol>
        <p>Bạn cũng có thể thử thanh tìm kiếm <code>OrderFilters</code> và các khung chứa checkbox trong <code>DemoOptions</code>, <code>OrderTable</code> hoặc <code>OrderRow</code>. Nếu nút bị mờ, xem <a href="{{base}}guide/troubleshooting/#xem-diff">vì sao Xem diff bị khóa</a>.</p>`,
      },
      {
        id: 'dich-va-rieng-tu',
        title: 'Dịch tiếng Nhật và quyền riêng tư',
        body: `<p>Trong <strong>Dịch sang</strong>, chọn tiếng Việt hoặc tiếng Anh. Ngôn ngữ giao diện (<code>vi</code>, <code>en</code>, <code>ja</code>) là tùy chọn riêng. Khi AI tắt, <a href="{{base}}guide/configuration/#tu-dien">từ điển dự án</a> và cache vẫn có thể cung cấp bản dịch. Văn bản gốc trong app được giữ nguyên.</p>
        <p>Đánh dấu vùng riêng tư bằng <code>data-private</code> hoặc <code>data-devanalyst-private</code>. Inspector không thu thập giá trị password/form. Đọc <a href="{{base}}guide/claude/#du-lieu">thời điểm và dữ liệu gửi tới AI</a> trước khi bật AI.</p>`,
      },
    ],
  },
  {
    slug: 'lab',
    group: 'Sử dụng',
    title: 'Truy vết nút duyệt đơn',
    heading: 'Vì sao nút duyệt đơn bị khóa?',
    description:
      'Thử thay đổi trạng thái đơn hàng, tìm điều kiện trong JSX và đối chiếu với mã nguồn.',
    source: 'docs/playgrounds.md',
    sections: [
      {
        id: 'chon-don',
        title: 'Chọn một đơn hàng',
        body: `<p>Đánh dấu đơn <strong>#1042</strong> trong ví dụ. Dòng 80 đổi màu khi có đơn được chọn. Thử bỏ quyền duyệt hoặc bật trạng thái bận để tìm điều kiện nào còn thiếu.</p>`,
      },
      {
        id: 'dieu-kien',
        title: 'Tìm dòng quyết định',
        body: `<p>Trong playground Next.js, dùng <kbd>Alt</kbd> + click vào nút <span lang="ja">選択した注文を承認</span> rồi mở <strong>Mã nguồn</strong>. Trong <code>BulkActions.tsx</code>, thuộc tính <code>disabled={!canApprove}</code> dẫn bạn về <code>page.tsx</code>.</p>`,
      },
      {
        id: 'luong-goi',
        title: 'Kiểm tra luồng gọi',
        body: `<p>Chọn <strong>Luồng gọi</strong> trong ví dụ và <a href="{{base}}guide/inspector/#truy-vet-thao-tac">đối chiếu với Inspector</a>. Để xác minh yêu cầu thật, đóng Inspector, mở Network và duyệt đơn trong playground. Kiểm tra <code>POST /api/next-orders</code>.</p>`,
      },
      {
        id: 'thu-diff',
        title: 'Thử đổi nhãn',
        body: `<p>Chọn <strong>Thử sửa</strong> để duyệt bản dịch mẫu rồi hoàn tác. Xem <a href="{{base}}guide/inspector/#sua-voi-ai">Sửa với AI</a> để thực hiện trên mã nguồn của bạn.</p>`,
      },
    ],
  },
  {
    slug: 'qa',
    group: 'Sử dụng',
    title: 'Điều kiện và ảnh hưởng API',
    description: 'Kiểm tra quyền duyệt đơn và tìm các màn hình cần kiểm thử lại khi API thay đổi.',
    source: 'docs/inspector-ui.md',
    sections: [
      {
        id: 'an-khoa',
        title: 'Vì sao nút bị ẩn hoặc khóa?',
        body: `<p>Từ beta.11, Inspector mở trực tiếp các công cụ lập trình viên. Các mục Ẩn / khóa, Luồng nghiệp vụ và Ảnh hưởng API hoạt động khi AI tắt. Kéo nút DA hoặc dùng phím mũi tên để chuyển góc. Nhấp phải để ẩn, dùng Tab đến nút để hiện lại.</p>
        <ol>
          <li>Trong <a href="${upstream('docs/playgrounds.md')}">playground Next.js</a>, tìm khu vực duyệt hàng loạt có nút <span lang="ja">選択した注文を承認</span>.</li>
          <li>Giữ <kbd>Alt</kbd> và rê chuột lên khu vực đó. Di chuột vào popup, chọn <strong>Ghim</strong>.</li>
          <li>Mở <strong>Ẩn / khóa</strong>. Kiểm tra vai trò của tài khoản, số đơn được chọn, trạng thái từng đơn và thao tác đang xử lý.</li>
        </ol>
        <p>Nếu nút chưa xuất hiện, chọn tên component cha trong popup để xem cả những nhánh JSX chưa render. Bấm vị trí nguồn để đọc điều kiện trong editor. CSS, dữ liệu lúc chạy và logic bên trong thư viện có thể nằm ngoài phạm vi phân tích.</p>`,
      },
      {
        id: 'ca-kiem-thu',
        title: 'Ghi kết quả kiểm thử thủ công (beta.10 trở về trước)',
        body: `<p>Mục này chỉ áp dụng cho beta.10 trở về trước. Beta.11 đã gỡ chế độ Tester.</p><p>Chọn <strong>Ca kiểm thử</strong> rồi mở một tình huống. Ví dụ sau kiểm tra quyền duyệt khi chưa chọn đơn.</p>
        <dl class="definition-grid">
          <div><dt>Điều kiện tiên quyết</dt><dd>Dùng tài khoản có vai trò <code>reviewer</code>. Chờ thao tác trước kết thúc.</dd></div>
          <div><dt>Các bước thực hiện</dt><dd>Vào danh sách đơn hàng, bỏ chọn tất cả các đơn rồi kiểm tra nút duyệt.</dd></div>
          <div><dt>Kết quả mong đợi</dt><dd>Nút duyệt bị khóa.</dd></div>
          <div><dt>Kết quả thực tế</dt><dd>Ghi điều đã quan sát và chọn <strong>Đạt</strong>, <strong>Không đạt</strong> hoặc <strong>Bị chặn</strong>. Ban đầu mọi ca đều là <strong>Chưa kiểm thử</strong>.</dd></div>
        </dl>
        <p>Mở <strong>Bằng chứng mã nguồn</strong> để đối chiếu với đặc tả. Các ca được suy ra từ logic hiện có. Tester tự thực hiện từng bước và đánh giá kết quả.</p>
        ${callout('Sao chép trước khi rời popup', 'Chọn <strong>Markdown</strong> hoặc <strong>Excel (TSV)</strong> để sao chép tối đa 200 ca kèm kết quả và nguồn. Ghi chú chỉ giữ tạm trong popup và có thể mất khi đóng, đổi component, đổi ngôn ngữ hoặc sửa mã nguồn.')}
        <p>Khi <a href="{{base}}guide/claude/#du-lieu">Claude đã sẵn sàng</a>, có thể chọn <strong>Viết lại ca này bằng Claude</strong>. Bản gợi ý mang nhãn <code>INFERRED</code>. Chọn <strong>Dùng bản gốc</strong> để quay lại. Bản đang chọn sẽ được sao chép.</p>`,
      },
      {
        id: 'luong-nghiep-vu',
        title: 'Đọc luồng nghiệp vụ',
        body: `<p>Trong <strong>Luồng nghiệp vụ</strong>, mở thao tác duyệt đơn để xem điều gì có thể xảy ra sau khi bấm nút.</p>
        <table><thead><tr><th scope="col">Thời điểm</th><th scope="col">Điểm cần kiểm tra</th></tr></thead><tbody>
        <tr><th scope="row">Khi bấm duyệt</th><td>Yêu cầu <code>POST /api/next-orders</code> gửi đúng các đơn đã chọn.</td></tr>
        <tr><th scope="row">Khi xử lý thành công</th><td>Danh sách đơn và thông báo được cập nhật, các mục đã chọn được bỏ chọn.</td></tr>
        <tr><th scope="row">Khi có lỗi</th><td>Ứng dụng ghi nhận lỗi. Dùng chế độ mô phỏng lỗi của playground để thử nhánh này.</td></tr>
        <tr><th scope="row">Sau cả hai nhánh</th><td>Trạng thái đang xử lý được giải phóng.</td></tr>
        </tbody></table>
        <p>Mở <strong>Chi tiết kỹ thuật</strong> để xem hàm xử lý, payload và vị trí nguồn. Nếu có hộp thoại xác nhận, thao tác tiếp theo là một bước riêng được suy ra từ trạng thái dùng chung. Hãy kiểm tra thực tế trước khi kết luận yêu cầu đã được gửi.</p>`,
      },
      {
        id: 'bang-chung-request',
        title: 'Địa chỉ API này chắc chắn tới đâu?',
        body: `<p>Từ beta.12, chọn bước <strong>gọi API</strong> trên sơ đồ. Nhãn cạnh tên file cho biết method và địa chỉ có đủ bằng chứng trong mã nguồn hay không.</p>
        <table><thead><tr><th scope="col">Nhãn</th><th scope="col">Ý nghĩa</th><th scope="col">Ví dụ</th></tr></thead><tbody>
        <tr><th scope="row">Đã xác minh</th><td>Method và địa chỉ có đủ trong mã đã đọc.</td><td><code>fetch('/api/orders')</code></td></tr>
        <tr><th scope="row">Suy luận</th><td>Địa chỉ dựa trên một giả định được ghi rõ.</td><td><code>baseURL</code> lấy từ biến môi trường</td></tr>
        <tr><th scope="row">Chưa xác định</th><td>Địa chỉ chỉ có khi chạy, hoặc bị đổi trước khi gửi.</td><td>Interceptor thêm <code>/v2</code> vào đường dẫn</td></tr>
        </tbody></table>
        <p>Bên dưới là đường gọi từ nút tới request và vị trí của từng giả định. Bấm một vị trí để mở trong editor. Biến môi trường chỉ hiện tên, không hiện giá trị. Các request gửi mà không chờ nhau có dòng <strong>Bắt đầu cùng lúc</strong>.</p>
        ${callout('Nhãn này nói về mã nguồn', 'Đã xác minh không có nghĩa là request đã gửi hay máy chủ đã lưu dữ liệu. Kiểm tra trong Network. Interceptor nằm ngoài các file mà màn hình dùng tới có thể không được thấy.')}`,
      },
      {
        id: 'anh-huong-api',
        title: 'API thay đổi thì cần kiểm thử lại ở đâu?',
        body: `<p>Mở <strong>Ảnh hưởng API</strong> và nhập <code>POST /api/next-orders</code>. Nếu thay đổi cách gửi dữ liệu, hãy bắt đầu từ nhóm thao tác. Nếu cấu trúc phản hồi đổi, kiểm tra thêm nhóm hiển thị.</p>
        <ul><li><strong>Thao tác có thể gọi API</strong> liệt kê các handler có tham chiếu tới API, điều kiện gọi và vị trí nguồn.</li>
        <li><strong>Nơi có thể dùng dữ liệu</strong> liệt kê các component có thể nhận kết quả qua props hoặc state, kể cả khi chúng không tự gọi API.</li></ul>
        <p>Với đường dẫn động, thử mẫu <code>PATCH /api/orders/:id</code>. Bộ lọc chạy tại trình duyệt. Mở <strong>File đã phân tích</strong> để kiểm tra phạm vi và thời điểm phân tích.</p>
        <p>Số kết quả là số tham chiếu tĩnh. Phạm vi chỉ gồm các lượt phân tích gần đây của tab và file được import. Nếu thiếu màn hình, mở màn hình đó trong cùng tab rồi tra lại.</p>`,
      },
    ],
  },
  {
    slug: 'tests',
    group: 'Sử dụng',
    title: 'Tạo và chạy test',
    description:
      'Tạo test từ mã nguồn và yêu cầu nghiệp vụ, duyệt từng ca rồi chạy ngay trong Inspector.',
    source: 'docs/inspector-ui.md#kiểm-thử',
    sections: [
      {
        id: 'bat-kiem-thu',
        title: 'Bật tab Unit Test',
        body: `<p>Tab <strong>Unit Test</strong> có từ <code>0.1.0-beta.11</code> và nằm trong bố cục IDE. Trong beta.11 và beta.12, tab này tên là <strong>Kiểm thử</strong>. Mặc định Inspector dùng bố cục gọn, nên hãy đặt <code>inspector.layout</code> thành <code>'ide'</code>. AI có thể tắt trong toàn bộ hướng dẫn này.</p>
${snippet(
  'devanalyst.config.ts · Vite',
  `import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  inspector: { layout: 'ide', language: 'vi' },
  source: {
    include: ['src/**'],
    writeTests: true,
    mergeTests: true,
    runTests: true,
  },
});`,
)}
        <p>Với Next.js, import từ <code>@devanalyst/next-plugin</code> và đổi <code>src/**</code> thành thư mục chứa code client, ví dụ <code>app/**</code>. Khởi động lại dev server sau khi sửa.</p>
        <table><thead><tr><th scope="col">Quyền</th><th scope="col">Cho phép</th></tr></thead><tbody>
          <tr><th scope="row"><code>source.writeTests</code></th><td>Tạo file test mới cạnh module.</td></tr>
          <tr><th scope="row"><code>source.mergeTests</code></th><td>Thêm ca vào file Vitest có sẵn và cập nhật ca do DevAnalyst tạo.</td></tr>
          <tr><th scope="row"><code>source.runTests</code></th><td>Chạy file test đã duyệt.</td></tr>
        </tbody></table>
        <p>Ba quyền này mặc định tắt và mỗi thao tác vẫn cần bạn duyệt. Nếu chỉ muốn xem ca và sao chép bản nháp, không cần bật quyền nào.</p>
        ${callout('Chỉ chạy test trong dự án tin cậy', 'Test chạy với quyền của bạn trên máy. Dự án cần có sẵn Vitest. Component Test cần thêm React, React DOM và jsdom. Muốn xem độ phủ, cài <code>@vitest/coverage-v8</code> cùng phiên bản với Vitest.')}`,
      },
      {
        id: 'test-dau-tien',
        title: 'Tạo test đầu tiên',
        body: `<p>Thử trên <a href="${upstream('docs/playgrounds.md#react-playground')}">playground React</a> của repository.</p>
${snippet('Terminal', 'DEVANALYST_WRITE_TESTS=1 DEVANALYST_MERGE_TESTS=1 DEVANALYST_RUN_TESTS=1 pnpm dev:react')}
        <ol>
          <li>Trên trang tổng quan, dùng <kbd>Alt</kbd> + click vào số tiền trong thẻ <span lang="ja">有効な注文の合計金額</span> rồi mở <strong>Unit Test</strong>.</li>
          <li>Chọn hàm <code>activeRevenue</code>. Mỗi dòng là một ca, gồm dữ liệu đưa vào và kết quả mong đợi.</li>
          <li>Đọc từng ca và sửa ô <strong>Phải trả về</strong> theo yêu cầu. Các gợi ý được suy ra từ code hiện tại, nên nếu code sai thì gợi ý cũng sai theo.</li>
          <li>Bấm <strong>Tạo test</strong>. Kiểm tra đường dẫn và mã rồi bấm <strong>Ghi file và chạy</strong>.</li>
          <li>Xem kết quả ngay trên từng ca. Sửa ca rồi bấm <strong>Chạy test</strong> để cập nhật file và chạy lại.</li>
        </ol>
        <p>Nếu module đã có file test, Inspector thêm ca mới vào cuối file và bỏ qua ca trùng. Test bạn tự viết không bao giờ bị sửa. Khi test đó có cùng đầu vào nhưng khác kết quả, Inspector dừng lại để bạn kiểm tra.</p>
        ${callout('Đang dùng 0.1.0-beta.12?', 'Các bước trên cần beta.13. Trong beta.12, sau khi sửa ca, bấm lần lượt <strong>Xác nhận bộ ca</strong>, <strong>Tạo test không dùng AI</strong>, <strong>Ghi file / Chạy Vitest</strong>, <strong>Ghi file mới</strong> rồi <strong>Chạy Vitest</strong>. Kết quả là chữ cần dấu ngoặc kép, ví dụ <code>"￥1"</code>.')}`,
      },
      {
        id: 'component-test',
        title: 'Test cho nút, ô nhập và form',
        body: `<p>Chọn một nút, ô nhập có nhãn hoặc form. Component đủ điều kiện có nhãn <strong>Component Test</strong> trong tab Unit Test.</p>
        <ul>
          <li><strong>Nút, ô nhập và form đơn giản.</strong> Test kiểm tra trạng thái khóa và số lần callback được gọi.</li>
          <li><strong>Form React Hook Form gọi callback.</strong> Hỗ trợ cả form trong modal Ant Design với yup. Inspector gợi ý ca hợp lệ, ca để trống và ca sai theo từng luật. Test tự điền form, bấm gửi rồi so dữ liệu gửi đi và thông báo lỗi.</li>
          <li><strong>Phản hồi API.</strong> Trong <strong>Môi trường Vitest cục bộ</strong>, bật mock cho fetch hoặc Axios. Chọn <strong>Theo từng endpoint…</strong> khi các request cần phản hồi khác nhau, ví dụ lần đầu lỗi 422 và lần sau thành công.</li>
        </ul>
        <p>Form tự gọi API, form tìm kiếm và bảng dữ liệu chưa có mẫu tạo test. Xem <a href="${upstream('docs/inspector-ui.md#component-test-cho-form-gọi-callback')}">hướng dẫn chi tiết cho form</a> và <a href="${upstream('docs/inspector-ui.md#mock-api-theo-từng-endpoint')}">mock theo endpoint</a>.</p>`,
      },
      {
        id: 'quy-tac',
        title: 'Lấy kỳ vọng từ yêu cầu nghiệp vụ',
        body: `<p>Khi đã có yêu cầu được thống nhất, dùng nó thay cho gợi ý suy ra từ code. Mở <strong>Nhập đặc tả nghiệp vụ</strong> trong <strong>Tùy chọn</strong>, dán Markdown hoặc JSON rồi bấm <strong>Nhập quy tắc</strong>.</p>
${snippet(
  'quy-tac.md',
  `## REV-01 · v1 · activeRevenue

Danh sách rỗng có doanh thu bằng 0.

| input  | expected |
| ------ | -------- |
| \`[[]]\` | \`0\`      |`,
)}
        <p><code>input</code> là mảng đối số JSON của hàm. Tên test sinh ra có ID và phiên bản, ví dụ <code>[REV-01 v1]</code>, để biết test nào kiểm tra quy tắc nào. Mô tả quy tắc ở lại trong trình duyệt, không gửi tới dev server hay AI.</p>`,
      },
      {
        id: 'so-voi-source',
        title: 'Code có đúng với đáp án đã duyệt không?',
        body: `<p>Từ beta.12, bấm <strong>So đáp án với source</strong> trong <strong>Tùy chọn</strong>. Khi có ca chạy sai, nút nằm ngay dưới các ca. Cần ít nhất một đáp án do bạn nhập hoặc lấy từ đặc tả. Phép so sánh chỉ đọc mã trên máy, không chạy code dự án và không gọi AI.</p>
        <p>Ví dụ, quy tắc cho phép duyệt từ 100.000.000 nhưng code viết <code>amount &gt; 100_000_000</code>. Ca đúng mốc sẽ hiện <strong>Lệch</strong>, kèm điều kiện, vị trí và gợi ý đổi thành <code>&gt;=</code>.</p>
        <ul>
          <li><strong>Chưa xác định</strong> nghĩa là Inspector không tính được biểu thức, thường là định dạng chữ hoặc ngày. Hãy chạy test để kiểm tra ca đó.</li>
          <li><strong>Chưa có ca nào đúng mốc</strong> liệt kê các mốc số trong code chưa có ví dụ. Hỏi lại người phụ trách nghiệp vụ rồi thêm ca.</li>
        </ul>
        <p>Gợi ý là suy luận từ mã nguồn. Đối chiếu lại quy tắc trước khi sửa code hoặc đáp án. Tính năng này áp dụng cho hàm độc lập.</p>`,
      },
      {
        id: 'doc-ket-qua',
        title: 'Test đạt rồi, còn thiếu gì?',
        body: `<dl class="definition-grid">
          <div><dt>Quy tắc còn thiếu</dt><dd>Quy tắc chưa có ví dụ hoặc có ví dụ chưa cho kết quả.</dd></div>
          <div><dt>Nhánh chưa chạy trong file</dt><dd>Vị trí trong file nguồn mà lượt test chưa đi qua. Bấm để mở trong editor. Cần dữ liệu độ phủ V8.</dd></div>
          <div><dt>Kiểm tra khả năng bắt lỗi</dt><dd>Inspector thử tối đa 12 lỗi giả lập, ví dụ đổi <code>&gt;=</code> thành <code>&gt;</code>, rồi chạy lại test. <strong>Lọt</strong> nghĩa là test vẫn đạt dù code đã bị đổi, nên cần xem lại. File nguồn được giữ nguyên.</dd></div>
        </dl>
        <p>Để kiểm tra khả năng bắt lỗi, bấm <strong>Chạy lại</strong> khi mọi ca đã đạt. Nút nằm trong hộp duyệt, dành cho hàm đồng bộ độc lập chạy bằng Vitest. Một nhánh đã chạy qua vẫn có thể thiếu kiểm tra đúng yêu cầu, nên hãy đọc kết quả theo từng quy tắc.</p>`,
      },
      {
        id: 'playwright',
        title: 'Soạn các bước Playwright',
        body: `<ol>
          <li>Chọn phần tử, mở <strong>Theo dõi API và trạng thái · Playwright</strong>. Bấm <strong>Bắt đầu theo dõi</strong> nếu muốn xem request và trạng thái trong 60 giây.</li>
          <li>Bấm <strong>Thêm bước bấm</strong> hoặc <strong>Thêm bước kiểm tra hiển thị</strong>. Tự thao tác trên ứng dụng, chọn phần tử tiếp theo rồi lặp lại, tối đa 40 bước.</li>
          <li>Bấm <strong>Tạo test Playwright</strong> và <strong>Sao chép Playwright</strong>. Lưu thành file <code>.spec.ts</code> trong dự án Playwright của bạn rồi đặt <code>TEST_URL</code>.</li>
        </ol>
        <p>Inspector chỉ soạn mã, không tự chạy Playwright. Chỉ chạy với dữ liệu thử vì test sẽ bấm nút thật. Với trang cần đăng nhập, dùng phiên thử của dự án Playwright, không dán cookie vào Inspector. Xem <a href="${upstream('docs/inspector-ui.md#theo-dõi-api-trạng-thái-và-tạo-test-playwright')}">cách nối các bước qua nhiều trang</a>.</p>`,
      },
    ],
  },
  {
    slug: 'configuration',
    group: 'Sử dụng',
    title: 'Cấu hình, CLI và editor',
    description: 'Đặt phạm vi source đúng cho mỗi app và mở file từ kết quả phân tích.',
    source: 'docs/configuration.md',
    sections: [
      {
        id: 'file-cau-hinh',
        title: 'File cấu hình và monorepo',
        body: `<p>Tạo <code>devanalyst.config.ts</code> ở root app, cạnh cấu hình Vite hoặc Next. Trong monorepo, mỗi app tìm file tại root của chính nó. Restart dev server sau khi chỉnh config.</p>
        <p>Vite mặc định đọc <code>src/**</code> và chọn environment theo Vite mode. Next mặc định đọc <code>app/**</code>, <code>src/**</code> và <code>pages/**</code>, dùng environment <code>development</code>. Với shared components, khai báo <code>workspaceRoot</code> và <code>source.include</code> phù hợp trong workspace được phép, theo <a href="${upstream('docs/configuration.md#monorepo-và-shared-components')}">ví dụ monorepo</a>.</p>
${snippet(
  'devanalyst.config.ts · Vite',
  `import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  source: { include: ['src/**'] },
  inspector: { language: 'vi', theme: 'system', hoverDelayMs: 2000 },
});`,
)}
        <p>Với Next, import <code>defineConfig</code> từ <code>@devanalyst/next-plugin</code> và dùng đường dẫn của app. Ví dụ <code>['app/**', 'components/**']</code> nếu hai thư mục này nằm ở root.</p>`,
      },
      {
        id: 'tu-dien',
        title: 'Từ điển dự án khi AI tắt',
        body: `<p>Từ <code>0.1.0-beta.7</code>, thêm <code>translation</code> vào cấu hình hiện có. Đường dẫn tính từ <code>workspaceRoot</code>.</p>
${snippet(
  'devanalyst.config.ts · Vite',
  `import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  translation: {
    glossary: './devanalyst.glossary.json',
    preferGlossary: true,
  },
});`,
)}
${snippet(
  'devanalyst.glossary.json',
  `{
  "保存": { "vi": "Ghi đơn", "en": "Record order" },
  "受注": "Nhận đơn"
}`,
)}
        <p>Khởi động lại dev server sau mỗi lần sửa. Chuỗi đơn chỉ cung cấp bản tiếng Việt. DevAnalyst so khớp toàn bộ chuỗi sau khi chuẩn hóa khoảng trắng. Mỗi ngôn ngữ ưu tiên từ điển dự án, từ điển có sẵn, cache rồi đến AI nếu được phép. Đặt <code>preferGlossary: false</code> để ưu tiên từ điển có sẵn.</p>
        <p>Chỉ dùng thuật ngữ giao diện công khai. Giới hạn 2.000 mục, mỗi khóa tối đa 500 ký tự và mỗi bản dịch tối đa 600 ký tự. Nếu file bị loại trừ, không đọc được hoặc sai định dạng, bridge sẽ không khởi động.</p>`,
      },
      {
        id: 'cli',
        title: 'CLI và cache',
        body: `<p>Cài <code>@devanalyst/cli</code> trực tiếp nếu cần chạy CLI. <code>setup</code> sinh cấu hình Vite; <code>doctor</code> và <code>dev</code> kiểm tra/khởi động dự án Vite. Với Next, tạo config thủ công và dùng wrapper.</p>
${snippet(
  'Terminal · Vite',
  `pnpm exec devanalyst setup .
pnpm exec devanalyst doctor .
pnpm exec devanalyst status . --url http://127.0.0.1:5173/`,
)}
        <p><code>status</code> đọc chẩn đoán cho cả hai integration; truyền URL HTTP loopback mà ứng dụng đang chạy. Nếu cần xóa cache bền vững, dừng dev server trước và làm theo <a href="${upstream('docs/configuration.md#cache-và-recovery')}">hướng dẫn cache</a>.</p>`,
      },
      {
        id: 'editor',
        title: 'VS Code, Cursor và Zed',
        body: `<p>Đặt <code>editor.command</code> thành <code>'code'</code> (mặc định), <code>'cursor'</code> hoặc <code>'zed'</code>, rồi restart. Trên macOS, DevAnalyst có thể tìm app trong Applications. Trên Linux, thêm lệnh editor vào <code>PATH</code> của terminal đang chạy dev server.</p>
        <p>Từ <code>0.1.0-beta.6</code>, trên Windows DevAnalyst tìm <code>code.exe</code>, <code>cursor.exe</code> hoặc <code>zed.exe</code> trong <code>PATH</code> rồi kiểm tra vị trí cài mặc định. Kiểm thử dùng executable giả lập để xác minh vị trí source và tham số.</p>
        <p>Mở source excerpt ngay trong panel hoặc chọn nút <strong>Open source in editor</strong>. Sau khi sửa file, chọn lại phần tử để lấy vị trí hiện tại.</p>
        <p>Trong <a href="${upstream('docs/beta9-performance.md')}">benchmark beta.9</a> trên React + Vite, Windows, AI tắt, thời gian trung vị từ lúc lưu file đến khi chỉ mục nhận phiên bản mới giảm từ 713–729 ms xuống 163–194 ms qua các lượt đo một và bốn tab. Thời gian cập nhật giao diện qua HMR được đo riêng.</p>`,
      },
    ],
  },
  {
    slug: 'claude',
    group: 'Sử dụng',
    title: 'Claude Code, Codex và quyền riêng tư',
    description:
      'Bật AI khi cần dịch hoặc hỏi thêm về phần tử, với nguồn và thời điểm gửi được giới hạn.',
    source: 'docs/claude-code.md',
    sections: [
      {
        id: 'bat-ai',
        title: 'Bật AI theo nhu cầu',
        body: `<p>Mapping và phân tích tĩnh hoạt động với AI ở trạng thái tắt mặc định. Ví dụ dưới đây dùng Claude Code. Cài và đăng nhập CLI native có đủ tùy chọn no-tools và khai báo <code>ai.enabled</code> cùng danh sách <code>ai.permittedPaths</code> cụ thể. Bản <code>0.1.0-beta.6</code> bổ sung hỗ trợ file <code>.exe</code> gốc trên Windows với CLI giả lập trong kiểm thử.</p>
${snippet(
  'devanalyst.config.ts · Vite',
  `import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  ai: {
    enabled: true,
    permittedPaths: ['src/**'],
    autoTranslate: false,
  },
});`,
)}
        <p>Với Next, đổi import sang <code>@devanalyst/next-plugin</code> và chọn thư mục phù hợp, ví dụ <code>app/**</code>. Khởi động lại app. Trạng thái AI trong terminal/popup phản ánh khả năng dùng CLI và xác thực; request thực tế còn phụ thuộc model và quota.</p>`,
      },
      {
        id: 'chon-nha-cung-cap',
        title: 'Chọn Claude Code hoặc Codex',
        body: `<p>Trong playground, <code>DEVANALYST_AI=1</code> bật Claude Code. Dùng <code>DEVANALYST_AI=codex</code> cho Codex với CLI native <code>0.177.4</code> trên macOS hoặc <code>0.177.3</code> và <code>0.177.4</code> trên Windows x64 và tài khoản ChatGPT đã đăng nhập qua CLI.</p>
        <p><code>DEVANALYST_AI=auto</code> cho phép cả hai nhà cung cấp nhận dữ liệu khi tự chuyển, ưu tiên Claude. Riêng <strong>Sửa với AI</strong> giữ đúng nhà cung cấp và model trong ô sửa. Nếu hết hạn mức, chọn lại ở đó rồi gửi lại yêu cầu. Xem <a href="${upstream('docs/configuration.md#ai-providers')}">cấu hình và giới hạn</a>.</p>`,
      },
      {
        id: 'model-theo-tac-vu',
        title: 'Chọn model cho từng tác vụ',
        body: `<p>Từ beta.11, dùng <kbd>Alt</kbd> + click một phần tử rồi mở <strong>Cài đặt</strong>. <strong>Nhà cung cấp theo tác vụ</strong> xuất hiện khi bật cả hai CLI. <strong>Model theo tác vụ</strong> cho chọn model của từng CLI. Bấm <strong>Áp dụng</strong> để dùng ngay cho mọi tab cùng dev server.</p>
        <table><thead><tr><th scope="col">Tác vụ</th><th scope="col">Claude Code</th><th scope="col">Codex</th></tr></thead><tbody>
          <tr><th scope="row">Dịch và phân tích nền</th><td><code>haiku</code></td><td><code>gpt-6-luna</code></td></tr>
          <tr><th scope="row">Giải thích và chat</th><td><code>sonnet</code></td><td><code>gpt-6.2-sol</code></td></tr>
          <tr><th scope="row">Sửa mã</th><td><code>opus</code></td><td><code>gpt-6.3-astra</code></td></tr>
        </tbody></table>
        <p>Bảng trên là model mặc định khi dự án chưa chọn model. Một số mục khác với beta.10. Lựa chọn trong Cài đặt mất khi khởi động lại dev server. Để giữ lâu dài, đặt <code>ai.taskProviders</code> và <code>ai.providers</code> theo <a href="${upstream('docs/configuration.md#models-by-task')}">hướng dẫn cấu hình</a>.</p>`,
      },
      {
        id: 'luu-codex',
        title: 'Lưu cấu hình Codex cho playground React',
        body: `<p>Trong workspace beta.9, thêm các dòng sau vào <code>apps/playground-react/.env.local</code>. Git bỏ qua file này. Chỉ lưu tùy chọn, tránh ghi thông tin đăng nhập vào file.</p>
${snippet(
  'apps/playground-react/.env.local',
  `DEVANALYST_AI=codex
DEVANALYST_CODEX_MODEL=gpt-6-luna
DEVANALYST_EDIT_SOURCE=1
DEVANALYST_RUNTIME_TEXT=0`,
)}
        <p>Đăng nhập Codex CLI rồi chạy <code>pnpm dev:react</code>. Cấu hình này dùng cùng model cho phân tích, dịch và sửa mã, với mức <strong>Low</strong> mặc định khi sửa. Mở trang có thể gửi chuỗi tiếng Nhật trong mã nguồn được phép tới OpenAI và dùng hạn mức. Đặt <code>DEVANALYST_AI=0</code> trong terminal trước khi chạy để tắt AI cho phiên đó.</p>`,
      },
      {
        id: 'tai-khoan-codex',
        title: 'Kiểm tra tài khoản Codex trước khi chạy',
        body: `<p>Chạy <code>codex login status</code> trong cùng terminal sẽ khởi động dev server. Đăng nhập thành công vẫn có thể gặp <code>AI_QUOTA_EXHAUSTED</code> nếu tài khoản hết hạn mức.</p>
        <p>Từ beta.9, trên macOS, DevAnalyst ưu tiên <code>CODEX_HOME</code> của phiên hiện tại như trên Windows x64. Khi đặt biến này, dùng thư mục riêng bên trong thư mục người dùng, ngoài dự án. Nếu đường dẫn không an toàn, DevAnalyst từ chối dùng tài khoản đó. Xem <a href="${upstream('docs/configuration.md#ai-providers')}">quyền truy cập file đăng nhập</a>.</p>`,
      },
      {
        id: 'du-lieu',
        title: 'Khi nào dữ liệu được gửi?',
        body: `<ul>
          <li><strong>Hover.</strong> Tự nó không khởi chạy inference mới.</li>
          <li><strong>Mở màn hình.</strong> Khi AI bật, mặc định <code>autoTranslate</code> gửi các chuỗi tiếng Nhật trong source được phép, kèm ngữ cảnh tên component, để dịch. Đặt <code>ai.autoTranslate: false</code> để tắt luồng này như ví dụ trên.</li>
          <li><strong>Chọn và hỏi.</strong> Phân tích mở rộng có thể gửi bằng chứng nguồn được cấp quyền. <strong>Ask about this element</strong> gửi câu hỏi cùng bằng chứng nguồn của phần tử được chọn. Từ beta.13, <strong>Hỏi AI vì sao sai</strong> trong tab Unit Test gửi thêm mã nguồn của hàm được test và phần mã mà hàm dùng, không gửi kết quả chạy.</li>
          <li><strong>Viết lại ca kiểm thử (beta.10 trở về trước).</strong> Chỉ khi bấm nút viết lại trong <a href="{{base}}guide/qa/#ca-kiem-thu">Ca kiểm thử</a>, Claude mới nhận nhãn, sự kiện, tình huống, điều kiện và tác động từ nguồn được phép của ca đó. Ghi chú, trạng thái kiểm thử, đường dẫn và nội dung DOM không được gửi. Ngôn ngữ theo giao diện inspector.</li>
          <li><strong><a href="{{base}}guide/inspector/#sua-voi-ai">Sửa với AI</a> (từ beta.8).</strong> Bật riêng <code>ai.editSource</code> cùng quyền AI và đường dẫn được phép. Xem ngữ cảnh diễn ra cục bộ. Khi nhấn <strong>Xem diff</strong>, CLI đã chọn nhận chỉ dẫn, đoạn cần sửa và các đoạn tham khảo được đánh dấu. Khi chỉnh tiếp, CLI nhận chỉ dẫn mới, bản nháp gần nhất, vùng gốc và các tham khảo đã chọn. CLI chỉ đọc. Server cục bộ ghi một vùng trong một file sau khi bạn duyệt.</li>
          <li><strong>Text runtime.</strong> <code>ai.translateRuntimeText: true</code> cho phép gửi tối đa 200 ký tự tiếng Nhật hiển thị khi bạn nhấn <strong>Dịch đoạn này</strong> trên phần tử đã chọn. Tùy chọn này mặc định tắt.</li>
          <li><strong>Giải thích nền.</strong> Cần đồng ý riêng qua <code>preanalysis.backgroundAI: true</code> trong integration options.</li>
        </ul>
        <p>DevAnalyst gọi Claude Code với no-tools, giới hạn ngữ cảnh và lọc secrets. Chỉ cho phép thư mục cần thiết và giữ secrets, dữ liệu riêng tư ngoài source được phép.</p>`,
      },
    ],
  },
  {
    slug: 'troubleshooting',
    group: 'Tra cứu',
    title: 'Xử lý lỗi',
    description: 'Kiểm tra dev server, mapping, editor và Claude theo triệu chứng.',
    source: 'docs/troubleshooting.md',
    sections: [
      {
        id: 'khong-thay-inspector',
        title: 'Không thấy nút inspector',
        body: `<ol>
          <li>Mở đúng URL HTTP loopback của dev server. Inspector được nạp trong development.</li>
          <li>Với Vite, kiểm tra <code>devanalyst()</code> trong <code>vite.config.ts</code>. Với Next, kiểm tra cả wrapper <code>dev.mjs</code>, <code>withDevAnalyst</code> và <code>&lt;DevAnalystClient /&gt;</code>.</li>
          <li>Kiểm tra terminal tìm <code>INVALID_CONFIG</code> hoặc lỗi bind port. Sửa config hoặc dùng port loopback còn trống rồi restart.</li>
        </ol>`,
      },
      {
        id: 'phan-tich-cham',
        title: 'Phân tích chậm, lỗi hoặc mất kết nối',
        body: `<p>Từ beta.12, panel tự hiện kết quả khi phân tích xong, kể cả khi phải chờ lâu. Bạn không cần chọn lại phần tử.</p>
        <ul>
          <li>Nếu phân tích lỗi, bấm <strong>Phân tích lại</strong>.</li>
          <li>Nếu mất kết nối và đã hết lượt tự thử, kiểm tra dev server còn chạy rồi bấm <strong>Kết nối lại</strong>.</li>
        </ul>
        <p>Ghi file, chạy test, hoàn tác và gửi câu hỏi cho AI không tự chạy lại sau khi kết nối.</p>`,
      },
      {
        id: 'mapping-unknown',
        title: 'Mapping hiện UNKNOWN',
        body: `<p>Kiểm tra file có nằm trong <code>source.include</code>, rồi refresh selection sau khi HMR. Thử với phần tử DOM đơn giản trong JSX browser. Với Next, kiểm tra phần tử có do Server Component render hay không và xem warning về compiler IPC hoặc rule Turbopack xung đột.</p>`,
      },
      {
        id: 'xem-diff',
        title: 'Vì sao Xem diff bị khóa?',
        body: `<p><strong>VERIFIED JSX origin</strong> xác nhận vị trí mã nguồn. Cảnh báo dùng chung cho biết một thay đổi có thể ảnh hưởng nhiều nơi. Quyền sửa được kiểm tra riêng.</p>
        <ul>
          <li>Chờ tải xong <strong>Xem ngữ cảnh</strong>. Trong beta.9, nếu chỉ có vùng đích hợp lệ, Inspector tự chuyển về <strong>Đoạn đang chọn</strong>. Nếu bạn tự bỏ chọn mọi đoạn tham khảo, hãy chọn lại một đoạn hoặc tự đổi ngữ cảnh.</li>
          <li>Với <a href="{{base}}guide/inspector/#sua-bieu-mau">biểu mẫu</a>, chọn nhãn hoặc khung bao quanh ô nhập. Tránh vùng chứa mật khẩu, giá trị mặc định nhạy cảm hoặc mã được đánh dấu riêng tư.</li>
          <li>Nếu thiếu ô sửa, kiểm tra <code>ai.enabled</code>, <code>ai.editSource</code>, <code>source.include</code> và <code>ai.permittedPaths</code>. Sau khi đổi cấu hình, khởi động lại dev server rồi chọn lại phần tử.</li>
        </ul>`,
      },
      {
        id: 'peer-dependencies',
        title: 'Cài đặt báo ERESOLVE',
        body: `<p>Đối chiếu Node.js và peer dependency của version đang cài. Nâng framework lên một phiên bản nằm trong <a href="{{base}}guide/compatibility/#phien-ban">phạm vi đã kiểm thử</a> và thử lại. Cập nhật đồng bộ các package <code>@devanalyst/*</code> mà app cài trực tiếp.</p>`,
      },
      {
        id: 'editor-va-claude',
        title: 'Editor hoặc Claude chưa sẵn sàng',
        body: `<p><strong>Editor.</strong> Kiểm tra lệnh trong terminal chạy app, chọn lại phần tử để cập nhật vị trí, rồi kiểm tra <a href="{{base}}guide/configuration/#editor">cấu hình editor</a>.</p>
        <p><strong>Claude.</strong> Chạy <code>claude --version</code>, xác thực bằng luồng chính thức và kiểm tra <code>ai.permittedPaths</code>. Nếu gặp <code>AI_CLI_INCOMPATIBLE</code>, dùng native CLI đáp ứng tùy chọn no-tools.</p>`,
      },
    ],
  },
  {
    slug: 'packages',
    group: 'Tra cứu',
    title: 'Danh mục package',
    description: 'Chọn đúng package tích hợp và xem vai trò của các thư viện đi kèm.',
    source: 'docs/repository-structure.md',
    sections: [
      {
        id: 'npm',
        title: 'Các package trên npm',
        body: `<p>Cài integration tương ứng với app. Các thư viện dùng chung được kéo về qua dependency; cài CLI trực tiếp khi muốn gọi lệnh <code>devanalyst</code>.</p>
        <dl class="package-list">${packages.map(([name, role]) => `<div><dt><a href="${npmScope}/${name}">@devanalyst/${name}</a></dt><dd>${role}</dd></div>`).join('')}</dl>`,
      },
      {
        id: 'examples',
        title: 'Playground và ví dụ',
        body: `<ul>
          <li><a href="${upstream('docs/playgrounds.md')}">Playground React và Next</a> có quy trình đơn hàng, quyền truy cập, tìm kiếm và xử lý lỗi API.</li>
          <li><a href="${upstream('examples/react-ja/README.md')}">Ví dụ React tiếng Nhật</a> dùng plugin npm. <code>pnpm dev</code> tắt AI. <code>pnpm dev:full</code> bật cả Claude Code và Codex, dịch tự động, phân tích nền và đề xuất sửa mã. Đọc kỹ quyền gửi dữ liệu trước khi chạy.</li>
        </ul>`,
      },
    ],
  },
];
