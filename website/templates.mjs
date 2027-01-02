import { aiEditDemo, inspectorDemo, videoDialog, videoTrigger } from './videos.mjs';
import { escapeHtml, npmScope, repository, upstream, icon } from './components.mjs';
import { guides, viteInstall, nextInstall } from './guides.mjs';
import { changelogCategories } from '../scripts/changelog.mjs';

const groups = ['Bắt đầu', 'Sử dụng', 'Tra cứu'];
const bySlug = Object.fromEntries(guides.map((guide) => [guide.slug, guide]));

function guideLink(slug, label = bySlug[slug].title) {
  return `<a href="{{base}}guide/${slug}/">${label}</a>`;
}

function brand() {
  return `<a class="brand" href="{{base}}" aria-label="DevAnalyst · Trang chủ"><span class="mark">${icon('inspector')}</span>DevAnalyst</a>`;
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

function layout({ title, description, base, content, changelog = false }) {
  const menu = `<a href="{{base}}#bat-dau">Bắt đầu</a>
        ${guideLink('inspector', 'Hướng dẫn')}
        ${guideLink('lab', 'Thực hành')}
        ${guideLink('compatibility')}
        <a href="{{base}}changelog/"${changelog ? ' aria-current="page"' : ''}>Changelog</a>`;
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
      <div class="site-identity">${brand()}<a class="release-pill" href="{{base}}guide/compatibility/#phien-ban">beta.13</a></div>
      <nav class="topnav" aria-label="Điều hướng chính">${menu}</nav>
      <div class="top-actions">
        <button class="search-trigger" type="button" data-search aria-label="Tìm tài liệu" aria-keyshortcuts="/ Control+K Meta+K" hidden><span class="search-icon" aria-hidden="true"></span><span class="search-label">Tìm tài liệu</span><kbd aria-hidden="true">Ctrl K</kbd></button>
        <button class="theme-button" type="button" data-theme-toggle aria-label="Chế độ tối" aria-pressed="false" hidden>${icon('sun')}${icon('moon')}</button>
        <a class="github" href="${repository}">GitHub <span aria-hidden="true">↗</span></a>
        <details class="mobile-menu"><summary aria-label="Mở trình đơn">${icon('menu')}</summary><nav aria-label="Điều hướng chính">${menu}<a href="${repository}">GitHub ↗</a></nav></details>
      </div>
    </div>
    <div class="read-progress" aria-hidden="true"></div>
  </header>
  ${content}
  <footer class="footer">
    <div class="footer-inner">
      <div>${brand()}<p>Inspector mã nguồn cho React + Vite và Next.js.</p></div>
      <nav aria-label="Liên kết cuối trang">
        ${guideLink('troubleshooting')}
        ${guideLink('packages', 'Packages')}
        <a href="{{base}}changelog/">Changelog</a>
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

export function renderChangelog(releases) {
  const title = 'Lịch sử phát hành';
  const description = 'Tính năng, cải tiến và bản sửa lỗi qua từng phiên bản DevAnalyst.';
  return layout({
    title: `${title} · DevAnalyst`,
    description,
    base: '../',
    changelog: true,
    content: `<main id="noi-dung" tabindex="-1">
      <header class="changelog-header">
        <div class="frame">
          <h1>${title}</h1>
          <p>${description}</p>
          <div class="changelog-links">
            <a href="${upstream('CHANGELOG.md')}">CHANGELOG.md trên GitHub</a>
            <a href="${repository}/releases">GitHub Releases</a>
          </div>
        </div>
      </header>
      <div class="frame changelog-layout">
        <nav class="changelog-nav" aria-label="Phiên bản">
          <h2>Phiên bản</h2>
          <ul>${releases.map(({ version }) => `<li><a href="#v${version}">${version}</a></li>`).join('')}</ul>
        </nav>
        <div class="changelog-releases">
          ${releases
            .map(
              ({
                version,
                date,
                groups,
              }) => `<article class="changelog-release" id="v${version}" aria-labelledby="release-${version}">
            <header>
              <h2 id="release-${version}">${version}</h2>
              <time datetime="${date}">${date.split('-').reverse().join('/')}</time>
            </header>
            ${groups
              .map(
                ({ category, items }) => `<section class="changelog-group">
              <h3>${changelogCategories[category]}</h3>
              <ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
            </section>`,
              )
              .join('')}
            <a class="text-link" href="${repository}/tree/v${version}">Xem tag v${version} ${icon('arrow')}</a>
          </article>`,
            )
            .join('')}
        </div>
      </div>
    </main>`,
  });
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
          <div class="host-brand">${icon('packages')} Orders</div>
          <div class="order-card">
            <div class="order-id">ORDER #1042</div>
            <div class="order-title" lang="ja">注文の概要</div>
            <div class="order-total">¥12,800</div>
            <div class="order-options" role="group" aria-label="Phần tử minh họa">
              <button class="order-button" type="button" aria-pressed="true" data-demo-choice="submit" lang="ja" disabled>注文を確定${icon('inspector')}</button>
              <button class="order-status" type="button" aria-pressed="false" data-demo-choice="status" lang="ja" disabled>処理待ち${icon('inspector')}</button>
            </div>
          </div>
        </div>
        <div class="demo-inspector" aria-live="polite">
          <div class="demo-panel-title">${icon('inspector')} DevAnalyst <span>Inspector</span></div>
          ${[
            [
              'submit',
              'OrderActions',
              'Xác nhận đơn hàng',
              24,
              [
                '&lt;<b>button</b>',
                '  onClick={<em>confirmOrder</em>}',
                '&gt;注文を確定&lt;/<b>button</b>&gt;',
              ],
            ],
            [
              'status',
              'OrderStatus',
              'Đang chờ xử lý',
              12,
              [
                "status === <em>'pending'</em>",
                "  ? <em>'処理待ち'</em>",
                "  : <em>'処理済み'</em>;",
              ],
            ],
          ]
            .map(
              ([
                choice,
                name,
                translation,
                line,
                lines,
              ]) => `<div class="demo-details" data-demo-details="${choice}"${choice === 'status' ? ' hidden' : ''}>
            <div class="demo-component">&lt;${name} /&gt;</div>
            <div class="demo-source"><span>TSX</span> ${name}.tsx:${line}</div>
            <div class="demo-code">${lines.map((text, i) => `<div><span>${line + i}</span>${text}</div>`).join('')}</div>
            <div class="demo-explanation">${icon('translate')} ${translation}</div>
            <div class="demo-verdict"><span class="confidence">✓ VERIFIED</span> Vị trí JSX</div>
          </div>`,
            )
            .join('')}
        </div>
      </div>
    </div>
    <figcaption><span data-demo-caption hidden>${icon('inspector')} Chọn một nhãn tiếng Nhật để thử</span><span>Demo mô phỏng</span></figcaption>
  </figure>`;
}

function quickStart(slug, name, info) {
  return `<div class="quick-panel" data-framework="${slug}">
    <h3>${name}</h3><p>${info}</p>
    ${slug === 'vite' ? viteInstall : nextInstall}
    <a class="text-link" href="{{base}}guide/${slug}/">Hướng dẫn cài đặt ${name} ${icon('arrow')}</a>
  </div>`;
}

function videoCard(video) {
  return `<a class="recording" href="{{base}}assets/${video.id}.mp4" data-video-trigger="${video.id}">
    <div><img loading="lazy" width="640" height="360" src="{{base}}assets/${video.id}.webp" alt=""><span aria-hidden="true">▶</span></div>
    <strong>${video.title}</strong><small>${video.duration} giây · React + Vite · beta.8</small>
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
          <p class="eyebrow">${icon('code')} FRONTEND CODE INSPECTOR</p>
          <h1 id="hero-title">Từ giao diện<br>đến <em>dòng code<span>.</span></em></h1>
          <p class="hero-lead">Chọn một phần tử trên trình duyệt để tìm JSX, đọc điều kiện hiển thị và lần theo luồng xử lý trong React.</p>
          <div class="hero-actions"><a class="button primary" href="#bat-dau">Bắt đầu cài đặt ${icon('arrow')}</a><a class="button secondary" href="{{base}}guide/lab/">${icon('lab')} Thử trực tiếp</a></div>
          <p class="hero-meta">React + Vite <span>·</span> Next.js <span>·</span> AI mặc định tắt</p>
        </div>
        ${demo()}
      </div>
    </section>
    <section class="frame start-section" id="bat-dau" aria-labelledby="start-title">
      <div class="install-intro"><p class="eyebrow">${icon('terminal')} BẮT ĐẦU</p><h2 id="start-title">Cài đặt theo framework</h2>
      <p>Chọn dự án, sao chép lệnh và chạy tại thư mục gốc của ứng dụng.</p>
      <a class="text-link" href="{{base}}guide/compatibility/">Xem phiên bản tương thích ${icon('arrow')}</a></div>
      <div class="quick-start">
        <div class="framework-switch" role="group" aria-label="Framework" hidden>
          <button type="button" data-framework-choice="vite" aria-pressed="true">${icon('vite')} React + Vite</button>
          <button type="button" data-framework-choice="next" aria-pressed="false">${icon('next')} Next.js</button>
        </div>
        ${quickStart('vite', 'React + Vite', 'Thêm plugin vào Vite config. CLI hỗ trợ thiết lập và chẩn đoán.')}
        ${quickStart('next', 'Next.js', 'Dùng App Router với webpack hoặc Turbopack.')}
      </div>
    </section>
    <section class="frame explore-section" aria-labelledby="explore-title">
      <p class="eyebrow">${icon('inspector')} TÀI LIỆU</p>
      <h2 id="explore-title">Bạn muốn khám phá điều gì?</h2>
      <div class="explore-grid">
        ${[
          ['lab', 'Truy vết nút duyệt đơn', 'Thử bật, khóa nút và xem dòng mã quyết định.'],
          ['qa', 'Điều kiện và API', 'Kiểm tra điều kiện và tìm nơi chịu ảnh hưởng khi API đổi.'],
          ['tests', 'Tạo và chạy test', 'Duyệt từng ca rồi chạy Vitest, không cần AI.'],
          ['claude', 'Claude Code và Codex', 'Chọn model và kiểm soát dữ liệu gửi đi.'],
        ]
          .map(
            ([slug, name, desc]) =>
              `<a href="{{base}}guide/${slug}/">${icon(slug)}${icon('arrow')}<h3>${name}</h3><p>${desc}</p></a>`,
          )
          .join('')}
      </div>
    </section>
    <section class="frame recordings" aria-labelledby="watch-title">
      <div><p class="eyebrow">${icon('lab')} VIDEO</p><h2 id="watch-title">Video hướng dẫn</h2>
      <p>Xem cách dùng Inspector để tìm nguyên nhân nút bị khóa hoặc sửa mã sau khi duyệt diff.</p></div>
      ${videoCard(inspectorDemo)}${videoCard(aiEditDemo)}
    </section>
    <section class="frame timing" id="hieu-nang" aria-labelledby="timing-title">
      <div><p class="eyebrow">${icon('clock')} BENCHMARK BETA.9</p>
      <h2 id="timing-title">Cập nhật chỉ mục sau khi lưu</h2>
      <p>Thời gian trung vị qua các lượt đo một và bốn tab trên Windows, React + Vite, AI tắt. Đây là thời gian chỉ mục nhận phiên bản mới. HMR được đo riêng.</p>
      <a class="text-link" href="${upstream('docs/beta9-performance.md')}">Xem cách đo và kết quả ${icon('arrow')}</a></div>
      <div class="bars"><span>Trước tối ưu <b>713–729 ms</b></span><div></div><span>Sau tối ưu <b>163–194 ms</b></span><div></div></div>
    </section>
    <section class="frame changes" aria-label="Phiên bản">
      <h2>Cập nhật gần đây</h2>
      <a href="{{base}}changelog/#v0.1.0-beta.13"><strong>beta.13</strong> Đã phát hành trên npm · Test một hàm với một lần duyệt ${icon('arrow')}</a>
      <a href="{{base}}guide/qa/#bang-chung-request"><strong>beta.12</strong> Biết địa chỉ API chắc chắn tới đâu ${icon('arrow')}</a>
      <a href="{{base}}guide/tests/"><strong>beta.11</strong> Tạo và chạy test trong Inspector ${icon('arrow')}</a>
      <a href="{{base}}changelog/"><strong>Changelog</strong> Xem lịch sử phát hành ${icon('arrow')}</a>
    </section>
  </main>
  ${videoDialog(inspectorDemo)}
  ${videoDialog(aiEditDemo)}`,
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
              `<li><a href="{{base}}guide/${slug}/"${slug === current ? ' aria-current="page"' : ''}>${icon(slug)}<span>${title}</span></a></li>`,
          )
          .join('')}</ul></div>`,
    )
    .join('');
}

function playground() {
  return `<figure class="lab" data-lab>
    <figcaption><strong><i></i>Ví dụ tương tác</strong><button type="button" data-reset hidden>↺ Đặt lại</button></figcaption>
    <div class="lab-stage">
      <div class="sample-order">
        <label><input type="checkbox" id="chosen" disabled><span><b>Đơn #1042</b><small data-order-status>Chờ duyệt</small></span></label>
        <button id="approve" type="button" disabled>Duyệt đơn</button>
      </div>
      <div class="lab-flags"><label><input type="checkbox" id="role" checked disabled> Có quyền</label><label><input type="checkbox" id="pending" checked disabled> Chờ duyệt</label><label><input type="checkbox" id="busy" disabled> Đang bận</label></div>
    </div>
    <div class="lab-console">
      <div class="lab-modes" role="group" aria-label="Chế độ ví dụ" hidden>
        <button data-view="conditions" aria-pressed="true">Điều kiện</button>
        <button data-view="flow" aria-pressed="false">Luồng gọi</button>
        <button data-view="diff" aria-pressed="false">Thử sửa</button>
      </div>
      <div data-screen="conditions">
        <div class="lab-file"><b>TSX</b> src/App.tsx <span>78 – 82</span></div>
        <pre tabindex="0" aria-label="Điều kiện duyệt đơn"><code><span><i>78</i><b>const</b> canApprove =</span><span data-condition="role"><i>79</i>  role === <em>'reviewer'</em> &amp;&amp;</span><span data-condition="chosen" class="blocked"><i>80</i>  selected.length &gt; 0 &amp;&amp;</span><span data-condition="pending"><i>81</i>  selected.every((order) =&gt;
<i>  </i>    order.status === <em>'pending'</em>) &amp;&amp;</span><span data-condition="busy"><i>82</i>  !busy;</span></code></pre>
      </div>
      <div data-screen="flow" hidden>
        <div class="lab-file"><b>TSX</b> App.tsx → services/orders.ts</div>
        <ol class="trace"><li>approve()<small>Kiểm tra canApprove</small></li><li>execute()<small>Chuẩn bị thao tác duyệt</small></li><li>saveOrder()<small>POST /api/react-orders</small></li></ol>
      </div>
      <div data-screen="diff" hidden>
        <div class="lab-file"><b>TSX</b> Nút trong ví dụ <span>Diff mẫu</span></div>
        <div class="diff-lines"><del>− Duyệt đơn</del><ins>+ Xác nhận duyệt</ins></div>
        <button data-apply>Áp dụng vào ví dụ</button>
      </div>
      <output aria-live="polite">Chưa chọn đơn nào. Nút duyệt đang bị khóa.</output>
    </div>
    <p>Minh họa tại chỗ. Không gọi API, gửi dữ liệu tới AI hay ghi file.</p>
  </figure>`;
}

function articleSection({ id, title, body, video }, index, lab) {
  const number = title.match(/^(\d+)\. /);
  const step = lab ? index + 1 : number?.[1];
  return `<section id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title">${step ? `<span class="step">${step}</span>` : ''}<span>${number ? title.slice(number[0].length) : title}<a class="anchor" href="#${id}" aria-label="Liên kết tới ${title}">#</a></span></h2>${video ? videoTrigger(video) : ''}${body}</section>`;
}

export function renderGuide(guide) {
  const { title, description, slug, group, source, sections } = guide;
  const index = guides.indexOf(guide);
  const previous = guides[index - 1];
  const next = guides[index + 1];
  const navigation = sideNavigation(slug);
  const lab = slug === 'lab';
  const sectionLinks = `<ul>${sections.map(({ id, title }) => `<li><a href="#${id}">${title}</a></li>`).join('')}</ul>`;

  return layout({
    title: `${title} · DevAnalyst`,
    description,
    base: '../../',
    content: `<div class="doc-grid frame${lab ? ' lab-page' : ''}">
    <nav class="sidebar" aria-label="Tài liệu DevAnalyst">${navigation}</nav>
    <details class="mobile-side"><summary>Mục lục tài liệu</summary><nav aria-label="Tài liệu DevAnalyst">${navigation}</nav></details>
    <main class="article" id="noi-dung" tabindex="-1">
      <div class="article-intro"><nav class="breadcrumbs" aria-label="Đường dẫn"><a href="{{base}}">Trang chủ</a><span aria-hidden="true">/</span><span>${group}</span>${lab ? '<span class="release-pill">beta.13</span>' : ''}<button type="button" class="md-copy" data-markdown hidden>${icon('copy')} <span>Chép Markdown</span></button></nav>
      <h1>${guide.heading || title}</h1>
      <p class="article-lead">${description}</p>
      ${lab ? '' : `<details class="inline-toc"><summary>Trong trang này</summary>${sectionLinks}</details>`}</div>
      ${lab ? playground() : ''}
      <div class="reading">${sections.map((section, i) => articleSection(section, i, lab)).join('')}</div>
      <p class="source-link"><a href="${upstream(source)}">Tài liệu nguồn trên GitHub <span aria-hidden="true">↗</span></a>${slug === 'vite' || slug === 'next' ? ` · <a href="${npmScope}/${slug}-plugin">Xem package trên npm <span aria-hidden="true">↗</span></a>` : ''}</p>
      <nav class="page-turner" aria-label="Trang trước và tiếp theo">
        ${previous ? `<a href="{{base}}guide/${previous.slug}/"><span>← Trang trước</span><strong>${previous.title}</strong></a>` : '<span></span>'}
        ${next ? `<a href="{{base}}guide/${next.slug}/"><span>Tiếp theo →</span><strong>${next.title}</strong></a>` : ''}
      </nav>
    </main>
    ${lab ? '' : `<nav class="contents" aria-label="Trong trang này"><p>Trong trang này</p>${sectionLinks}</nav>`}
  </div>
  ${sections
    .filter((section) => section.video)
    .map((section) => videoDialog(section.video))
    .join('')}`,
  });
}
