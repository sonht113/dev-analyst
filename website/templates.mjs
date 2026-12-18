import { escapeHtml, npmScope, repository, upstream } from './components.mjs';
import { guides } from './guides.mjs';

const groups = ['Bắt đầu', 'Sử dụng', 'Tra cứu'];
const bySlug = Object.fromEntries(guides.map((guide) => [guide.slug, guide]));

function guideLink(slug, label = bySlug[slug].title) {
  return `<a href="{{base}}guide/${slug}/">${label}</a>`;
}

function brand() {
  return `<a class="brand" href="{{base}}" aria-label="DevAnalyst · Trang chủ"><span class="mark" aria-hidden="true"><i></i></span>DevAnalyst</a>`;
}

function searchDialog() {
  return `<dialog class="search-dialog" aria-labelledby="search-title">
    <div class="search-head"><h2 id="search-title">Tìm trong tài liệu</h2><form method="dialog"><button class="close-button" aria-label="Đóng tìm kiếm">×</button></form></div>
    <label class="sr-only" for="search-input">Tìm hướng dẫn hoặc chủ đề</label>
    <input id="search-input" type="search" placeholder="Thử: Turbopack, cache, Claude…" autocomplete="off" autofocus>
    <p class="search-status" aria-live="polite"></p>
    <ul class="search-results" aria-label="Kết quả tìm kiếm"></ul>
  </dialog>`;
}

function layout({ title, description, base, content }) {
  return `<!doctype html>
<html lang="vi" data-base="${base}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="${escapeHtml(description)}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <title>${escapeHtml(title)}</title>
  <link rel="icon" href="{{base}}assets/favicon.png" type="image/png">
  <link rel="stylesheet" href="{{base}}assets/site.css">
  <script src="{{base}}assets/theme.js"></script>
  <script src="{{base}}assets/site.js" type="module"></script>
</head>
<body>
  <a class="skip-link" href="#noi-dung">Đến nội dung chính</a>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="site-identity">${brand()}<a class="release-pill" href="{{base}}guide/compatibility/#phien-ban">Beta</a></div>
      <nav class="topnav" aria-label="Điều hướng chính">
        <a href="{{base}}#bat-dau">Bắt đầu</a>
        ${guideLink('inspector', 'Hướng dẫn')}
        ${guideLink('compatibility')}
      </nav>
      <div class="top-actions">
        <button class="search-trigger" type="button" data-search aria-label="Tìm tài liệu" aria-keyshortcuts="/ Control+K Meta+K" hidden><span class="search-icon" aria-hidden="true"></span><span class="search-label">Tìm tài liệu</span><kbd aria-hidden="true">/</kbd></button>
        <button class="theme-button" type="button" data-theme-toggle aria-label="Chế độ tối" aria-pressed="false" hidden><span aria-hidden="true">◐</span></button>
        <a class="github" href="${repository}">GitHub <span aria-hidden="true">↗</span></a>
      </div>
    </div>
  </header>
  ${content}
  <footer class="footer">
    <div class="footer-inner">
      <div>${brand()}<p>Inspector mã nguồn cho React + Vite và Next.js.</p></div>
      <nav aria-label="Liên kết cuối trang">
        ${guideLink('packages', 'Packages')}
        <a href="${upstream('docs/releasing.md')}">Phát hành</a>
        <a href="${upstream('LICENSE')}">MIT License</a>
        <a href="${repository}">GitHub ↗</a>
      </nav>
    </div>
  </footer>
  ${searchDialog()}
</body>
</html>`.replaceAll('{{base}}', base);
}

function demo() {
  return `<figure class="hero-demo" id="minh-hoa" data-demo>
    <div class="demo-window">
      <div class="demo-toolbar">
        <span class="window-dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="demo-address">localhost:5173 / orders</span>
        <span class="demo-live"><i></i> Dev mode</span>
      </div>
      <div class="demo-grid">
        <div class="demo-host">
          <div class="host-brand"><span aria-hidden="true">◈</span><strong>Orders</strong></div>
          <div class="order-card">
            <div class="order-id">ORDER #1042</div>
            <div class="order-title" lang="ja">注文の概要</div>
            <div class="order-total">¥12,800</div>
            <div class="order-options" role="group" aria-label="Phần tử minh họa">
              <button class="order-button" type="button" aria-pressed="true" data-demo-choice="submit" lang="ja" disabled>注文を確定</button>
              <button class="order-status" type="button" aria-pressed="false" data-demo-choice="status" lang="ja" disabled>処理待ち</button>
            </div>
          </div>
        </div>
        <div class="demo-inspector" aria-live="polite">
          <div class="demo-panel-title"><span class="demo-cross" aria-hidden="true">⊹</span> DevAnalyst <span>Inspector</span></div>
          <div class="demo-details" data-demo-details="submit">
            <span class="confidence">VERIFIED</span>
            <div class="demo-component">&lt;OrderActions /&gt;</div>
            <p class="demo-explanation">Xác nhận đơn hàng</p>
            <div class="demo-source">src/OrderActions.tsx:24</div>
            <div class="demo-code"><span>24</span> &lt;<b>button</b><br><span>25</span> &nbsp;onClick={confirmOrder}<br><span>26</span> &gt;<b lang="ja">注文を確定</b>&lt;/button&gt;</div>
          </div>
          <div class="demo-details" data-demo-details="status" hidden>
            <span class="confidence">VERIFIED</span>
            <div class="demo-component">&lt;OrderStatus /&gt;</div>
            <p class="demo-explanation">Đang chờ xử lý</p>
            <div class="demo-source">src/OrderStatus.tsx:12</div>
            <div class="demo-code"><span>12</span> status === <b>'pending'</b><br><span>13</span> &nbsp;? <b lang="ja">'処理待ち'</b><br><span>14</span> &nbsp;: <b lang="ja">'処理済み'</b>;</div>
          </div>
        </div>
      </div>
    </div>
    <figcaption>
      <span>Demo minh họa<span data-demo-caption hidden> · Chọn một nhãn để thử.</span></span>
      <a class="video-trigger" href="{{base}}assets/inspector-demo.mp4" data-video-trigger><span aria-hidden="true">▶</span> Xem demo · 32 giây</a>
    </figcaption>
  </figure>`;
}

function videoDemo() {
  return `<dialog class="video-dialog" data-video-dialog aria-labelledby="video-title">
    <div class="video-heading">
      <div><p>REACT + VITE · BETA.8</p><h2 id="video-title">Vì sao nút Lưu bị khóa?</h2></div>
      <form method="dialog"><button class="close-button" aria-label="Đóng video" autofocus>×</button></form>
    </div>
    <video controls playsinline muted preload="none" width="1920" height="1080" poster="{{base}}assets/inspector-demo.webp" aria-labelledby="video-title" aria-describedby="video-description">
      <source src="{{base}}assets/inspector-demo.mp4" type="video/mp4">
      <track src="{{base}}assets/inspector-demo.vi.vtt" kind="captions" srclang="vi" label="Tiếng Việt">
      <a href="{{base}}assets/inspector-demo.mp4">Mở video MP4</a>
    </video>
    <div class="video-chapters" role="group" aria-label="Chuyển đến đoạn video">
      <button type="button" data-video-time="0"><span>0:00</span> Thử nút Lưu</button>
      <button type="button" data-video-time="9.2"><span>0:09</span> Ghim phần tử</button>
      <button type="button" data-video-time="17.55"><span>0:17</span> Xem mã</button>
      <button type="button" data-video-time="26.45"><span>0:26</span> Kiểm chứng</button>
    </div>
    <p id="video-description">Theo dõi nút <span lang="ja">保存</span> (Lưu) từ lần bấm thứ tư đến lần thứ năm. Demo dùng <a href="{{base}}guide/inspector/#ide">tab Nghiệp vụ</a> với AI tắt.</p>
  </dialog>`;
}

function frameworkCard({ slug, name, symbol, description, note, packageName }) {
  return `<a class="framework-card ${slug}" href="{{base}}guide/${slug}/">
    <div class="card-top"><span class="framework-symbol" aria-hidden="true">${symbol}</span><span class="framework-note">${note}</span></div>
    <h3>${name}<span aria-hidden="true">↗</span></h3>
    <p>${description}</p>
    <code>@sonht113/${packageName}</code>
  </a>`;
}

export function renderHome() {
  return layout({
    base: './',
    title: 'DevAnalyst — Từ giao diện đến dòng code',
    description:
      'DevAnalyst là inspector mã nguồn cho React + Vite và Next.js. Tìm JSX, đọc bằng chứng nguồn và dịch giao diện tiếng Nhật trong môi trường development.',
    content: `<main id="noi-dung" tabindex="-1">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-inner frame">
        <div class="hero-copy">
          <p class="eyebrow"><span></span> FRONTEND CODE INSPECTOR</p>
          <h1 id="hero-title">Từ giao diện<br>đến <em>dòng code.</em></h1>
          <p class="hero-lead">Chọn một phần tử ngay trên trình duyệt để tìm JSX, đọc điều kiện hiển thị và truy vết hành động từ mã nguồn.</p>
          <div class="hero-actions"><a class="button primary" href="#bat-dau">Bắt đầu cài đặt <span aria-hidden="true">→</span></a><a class="button secondary" href="{{base}}guide/inspector/">Cách dùng inspector <span aria-hidden="true">↗</span></a></div>
          <p class="hero-meta"><a href="{{base}}guide/inspector/#sua-voi-ai">0.1.0-beta.8</a> <span aria-hidden="true">·</span> Chỉ chạy khi phát triển <span aria-hidden="true">·</span> AI mặc định tắt</p>
        </div>
        ${demo()}
      </div>
    </section>
    <section class="frame start-section" id="bat-dau" aria-labelledby="start-title">
      <header class="section-heading"><div><h2 id="start-title">Cài đặt theo framework</h2><p>Chọn hướng dẫn phù hợp với ứng dụng của bạn.</p></div><a class="text-link" href="{{base}}guide/compatibility/">Xem tương thích <span aria-hidden="true">→</span></a></header>
      <div class="framework-grid">
        ${frameworkCard({ slug: 'vite', name: 'React + Vite', symbol: '⚛', note: 'Vite 7.1–7.x / 8.3.5–8.x', description: 'Thêm một plugin vào Vite config và chạy dev server như thường lệ.', packageName: 'vite-plugin' })}
        ${frameworkCard({ slug: 'next', name: 'Next.js + React', symbol: 'N', note: 'App Router', description: 'Bọc Next config, gắn client bootstrap và dùng wrapper cho Webpack hoặc Turbopack.', packageName: 'next-plugin' })}
      </div>
    </section>
    <section class="frame explore-section" aria-labelledby="explore-title">
      <header class="section-heading"><div><h2 id="explore-title">Hướng dẫn và tra cứu</h2><p>Thử duyệt đơn hàng, ghi kết quả và tìm nơi cần kiểm thử lại.</p></div><a class="text-link" href="{{base}}guide/qa/">Ca kiểm thử và ảnh hưởng API <span aria-hidden="true">→</span></a></header>
      <div class="explore-grid">
        <a href="{{base}}guide/inspector/"><span class="tile-icon" aria-hidden="true">⌖</span><h3>Dùng inspector <span aria-hidden="true">↗</span></h3><p>Chọn phần tử, xem bằng chứng và duyệt đề xuất sửa mã.</p></a>
        <a href="{{base}}guide/configuration/"><span class="tile-icon" aria-hidden="true">⌘</span><h3>Cấu hình và editor <span aria-hidden="true">↗</span></h3><p>Từ điển dự án, cấu hình monorepo và mở file đúng dòng.</p></a>
        <a href="{{base}}guide/claude/"><span class="tile-icon" aria-hidden="true">✧</span><h3>Claude Code và Codex <span aria-hidden="true">↗</span></h3><p>Cấp quyền, chọn nguồn và kiểm soát dữ liệu gửi đi.</p></a>
        <a href="{{base}}guide/troubleshooting/"><span class="tile-icon" aria-hidden="true">?</span><h3>Xử lý lỗi <span aria-hidden="true">↗</span></h3><p>Chẩn đoán khi thiếu inspector hoặc khi mapping hiện UNKNOWN.</p></a>
      </div>
    </section>
  </main>
  ${videoDemo()}`,
  });
}

function sideNavigation(current) {
  return groups
    .map(
      (group) =>
        `<div class="nav-group"><p>${group}</p><ul>${guides
          .filter((guide) => guide.group === group)
          .map(
            ({ slug, title }) =>
              `<li><a href="{{base}}guide/${slug}/"${slug === current ? ' aria-current="page"' : ''}>${title}</a></li>`,
          )
          .join('')}</ul></div>`,
    )
    .join('');
}

export function renderGuide(guide) {
  const { title, description, slug, group, source, sections } = guide;
  const index = guides.indexOf(guide);
  const previous = guides[index - 1];
  const next = guides[index + 1];
  const navigation = sideNavigation(slug);
  const sectionLinks = `<ul>${sections.map(({ id, title }) => `<li><a href="#${id}">${title}</a></li>`).join('')}</ul>`;

  return layout({
    title: `${title} · DevAnalyst`,
    description,
    base: '../../',
    content: `<div class="doc-grid frame">
    <nav class="sidebar" aria-label="Tài liệu DevAnalyst">${navigation}</nav>
    <details class="mobile-side"><summary>Mục lục tài liệu</summary><nav aria-label="Tài liệu DevAnalyst">${navigation}</nav></details>
    <main class="article" id="noi-dung" tabindex="-1">
      <nav class="breadcrumbs" aria-label="Đường dẫn"><a href="{{base}}">Trang chủ</a><span aria-hidden="true">/</span><span>${group}</span></nav>
      <h1>${title}</h1>
      <p class="article-lead">${description}</p>
      <details class="inline-toc"><summary>Trong trang này</summary>${sectionLinks}</details>
      ${sections.map(({ id, title, body }) => `<section id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title">${title}<a class="anchor" href="#${id}" aria-label="Liên kết tới ${title}">#</a></h2>${body}</section>`).join('')}
      <p class="source-link"><a href="${upstream(source)}">Tài liệu nguồn trên GitHub <span aria-hidden="true">↗</span></a>${slug === 'vite' || slug === 'next' ? ` · <a href="${npmScope}/${slug}-plugin">Xem package trên npm <span aria-hidden="true">↗</span></a>` : ''}</p>
      <nav class="page-turner" aria-label="Trang trước và tiếp theo">
        ${previous ? `<a href="{{base}}guide/${previous.slug}/"><span>← Trang trước</span><strong>${previous.title}</strong></a>` : '<span></span>'}
        ${next ? `<a href="{{base}}guide/${next.slug}/"><span>Tiếp theo →</span><strong>${next.title}</strong></a>` : ''}
      </nav>
    </main>
    <nav class="contents" aria-label="Trong trang này"><p>Trong trang này</p>${sectionLinks}</nav>
  </div>`,
  });
}
