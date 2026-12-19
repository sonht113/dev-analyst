function remember(key, value) {
  try {
    localStorage.setItem(`devanalyst-docs-${key}`, value);
  } catch {
    // The controls still work for the current page when storage is unavailable.
  }
}

const root = document.documentElement;
const themeToggle = document.querySelector('[data-theme-toggle]');
if (themeToggle) {
  const reflectTheme = () =>
    themeToggle.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
  themeToggle.hidden = false;
  reflectTheme();
  new MutationObserver(reflectTheme).observe(root, { attributeFilter: ['data-theme'] });
  themeToggle.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    remember('theme', root.dataset.theme);
  });
}

const installs = [...document.querySelectorAll('[data-install]')];
function showManager(manager) {
  for (const install of installs) {
    for (const option of install.querySelectorAll('[data-manager]')) {
      option.setAttribute('aria-pressed', String(option.dataset.manager === manager));
    }
    for (const command of install.querySelectorAll('[data-command]')) {
      command.hidden = command.dataset.command !== manager;
    }
  }
}

let initialManager = 'pnpm';
try {
  if (localStorage.getItem('devanalyst-docs-manager') === 'npm') initialManager = 'npm';
} catch {
  // Both package managers remain selectable for this visit.
}
showManager(initialManager);

for (const install of installs) {
  install.querySelector('.command-options').hidden = false;
  for (const option of install.querySelectorAll('[data-manager]')) {
    option.addEventListener('click', () => {
      showManager(option.dataset.manager);
      remember('manager', option.dataset.manager);
    });
  }
}

if (navigator.clipboard?.writeText) {
  const status = document.createElement('span');
  status.className = 'sr-only';
  status.setAttribute('role', 'status');
  document.body.append(status);

  for (const copy of document.querySelectorAll('[data-copy]')) {
    let resetTimer;
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      const code = copy.closest('.snippet').querySelector('code');
      try {
        await navigator.clipboard.writeText(code.textContent);
        copy.textContent = 'Đã sao chép';
        status.textContent = 'Đã sao chép đoạn mã.';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        copy.textContent = 'Đã chọn mã';
        status.textContent = 'Trình duyệt chặn clipboard. Đoạn mã đã được bôi chọn để sao chép.';
      }
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        copy.textContent = 'Sao chép';
      }, 1800);
    });
  }
}

const demo = document.querySelector('[data-demo]');
if (demo) {
  const choices = [...demo.querySelectorAll('[data-demo-choice]')];
  const details = [...demo.querySelectorAll('[data-demo-details]')];
  demo.querySelector('[data-demo-caption]').hidden = false;
  for (const choice of choices) {
    choice.disabled = false;
    const select = () =>
      switchPanels(choices, details, 'demoChoice', 'demoDetails', choice.dataset.demoChoice);
    for (const event of ['click', 'mouseenter', 'focus']) choice.addEventListener(event, select);
  }
}

for (const videoTrigger of document.querySelectorAll('[data-video-trigger]')) {
  const videoDialog = document.getElementById(videoTrigger.dataset.videoTrigger);
  if (typeof videoDialog?.showModal !== 'function') continue;
  const video = videoDialog.querySelector('video');
  const playVideo = () => {
    void video.play().catch(() => {
      // Native controls remain available if the browser blocks playback.
    });
  };
  for (const chapter of videoDialog.querySelectorAll('[data-video-time]')) {
    chapter.addEventListener('click', () => {
      video.currentTime = Number(chapter.dataset.videoTime);
      playVideo();
    });
  }
  videoTrigger.setAttribute('aria-haspopup', 'dialog');
  videoTrigger.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    videoDialog.showModal();
    if (video.ended) video.currentTime = 0;
    playVideo();
  });
  videoDialog
    .querySelector('.video-description a')
    ?.addEventListener('click', () => videoDialog.close());
  videoDialog.addEventListener('close', () => {
    video.pause();
    videoTrigger.focus({ preventScroll: true });
  });
}

function normalizeSearch(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

const mobileMenu = document.querySelector('.mobile-menu');
document.addEventListener('click', (event) => {
  if (mobileMenu.open && (!mobileMenu.contains(event.target) || event.target.closest('a')))
    mobileMenu.open = false;
});
mobileMenu.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    mobileMenu.open = false;
    mobileMenu.querySelector('summary').focus();
  }
});

function switchPanels(buttons, panels, choiceKey, panelKey, value) {
  for (const button of buttons)
    button.setAttribute('aria-pressed', String(button.dataset[choiceKey] === value));
  for (const panel of panels) panel.hidden = panel.dataset[panelKey] !== value;
}

const frameworks = document.querySelector('.framework-switch');
if (frameworks) {
  const options = frameworks.querySelectorAll('[data-framework-choice]');
  const panels = document.querySelectorAll('[data-framework]');
  const select = (value) => switchPanels(options, panels, 'frameworkChoice', 'framework', value);
  for (const option of options)
    option.addEventListener('click', () => select(option.dataset.frameworkChoice));
  select('vite');
  frameworks.hidden = false;
}

const lab = document.querySelector('[data-lab]');
if (lab) {
  const chosen = lab.querySelector('#chosen');
  const role = lab.querySelector('#role');
  const pending = lab.querySelector('#pending');
  const busy = lab.querySelector('#busy');
  const approve = lab.querySelector('#approve');
  const apply = lab.querySelector('[data-apply]');
  const reset = lab.querySelector('[data-reset]');
  const modes = lab.querySelectorAll('[data-view]');
  const screens = lab.querySelectorAll('[data-screen]');
  const show = (view) => switchPanels(modes, screens, 'view', 'screen', view);
  const inputs = lab.querySelectorAll('input');
  let edited = false;

  function update() {
    const reasons = {
      role: !role.checked && 'Thiếu quyền duyệt.',
      chosen: !chosen.checked && 'Chưa chọn đơn nào.',
      pending: chosen.checked && !pending.checked && 'Đơn đã được duyệt.',
      busy: busy.checked && 'Hệ thống đang bận.',
    };
    for (const line of lab.querySelectorAll('[data-condition]')) {
      line.classList.toggle('blocked', Boolean(reasons[line.dataset.condition]));
    }
    const blockers = Object.values(reasons).filter(Boolean);
    approve.disabled = blockers.length > 0;
    lab.querySelector('[data-order-status]').textContent = pending.checked
      ? 'Chờ duyệt'
      : 'Đã duyệt';
    lab.querySelector('output').textContent = blockers.length
      ? blockers.join(' ') + ' Nút duyệt đang bị khóa.'
      : 'Đủ điều kiện. Bạn có thể duyệt đơn #1042.';
    approve.textContent = edited ? 'Xác nhận duyệt' : 'Duyệt đơn';
    apply.textContent = edited ? 'Hoàn tác' : 'Áp dụng vào ví dụ';
  }
  for (const input of inputs) {
    input.disabled = false;
    input.addEventListener('change', update);
  }
  for (const mode of modes) mode.addEventListener('click', () => show(mode.dataset.view));
  approve.addEventListener('click', () => {
    pending.checked = false;
    update();
  });
  apply.addEventListener('click', () => {
    edited = !edited;
    update();
  });
  reset.addEventListener('click', () => {
    for (const input of inputs) input.checked = input.defaultChecked;
    edited = false;
    show('conditions');
    update();
  });
  lab.querySelector('.lab-modes').hidden = false;
  reset.hidden = false;
  update();
}

const reading = document.querySelector('.reading');
if (reading) {
  const sections = [...reading.querySelectorAll(':scope > section')];
  const contents = document.querySelectorAll('.contents a,.inline-toc a');
  const progress = document.querySelector('.read-progress');
  const header = document.querySelector('.topbar');
  let scheduled = false;
  function updatePosition() {
    scheduled = false;
    const top = header.offsetHeight + 32;
    const remaining = reading.getBoundingClientRect().bottom - innerHeight;
    const atBottom = scrollY + innerHeight >= root.scrollHeight - 1;
    const section =
      atBottom && scrollY > 0
        ? sections.at(-1)
        : (sections.findLast((item) => item.getBoundingClientRect().top <= top) ?? sections[0]);
    for (const link of contents) {
      if (link.hash === '#' + section.id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    progress.style.transform = `scaleX(${scrollY === 0 ? 0 : remaining <= 0 ? 1 : scrollY / (scrollY + remaining)})`;
  }
  function schedule() {
    if (!scheduled) requestAnimationFrame(updatePosition);
    scheduled = true;
  }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  new ResizeObserver(schedule).observe(reading);
  schedule();
}

// Serialize the selected install command and keep code samples verbatim.
function asMarkdown(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/\s+/g, ' ');
  if (
    !(node instanceof Element) ||
    node.hidden ||
    node.matches('button,.anchor,.command-options,.step')
  )
    return '';
  const content = () => [...node.childNodes].map(asMarkdown).join('');
  switch (node.tagName) {
    case 'H2':
      return (
        '\n\n## ' +
        (node.querySelector('.step')?.textContent
          ? node.querySelector('.step').textContent + '. '
          : '') +
        content() +
        '\n\n'
      );
    case 'P':
      return '\n\n' + content().trim() + '\n\n';
    case 'A':
      return '[' + content() + '](' + node.href + ')';
    case 'STRONG':
    case 'B':
    case 'DT':
      return '**' + content() + '**';
    case 'DD':
      return ' — ' + content() + '\n\n';
    case 'EM':
      return '*' + content() + '*';
    case 'KBD':
    case 'CODE':
      return '`' + node.textContent + '`';
    case 'BR':
      return '  \n';
    case 'OL':
    case 'UL':
      return (
        '\n\n' +
        [...node.children]
          .map((item, i) => (node.tagName === 'OL' ? i + 1 + '. ' : '- ') + asMarkdown(item).trim())
          .join('\n') +
        '\n\n'
      );
    case 'TABLE':
      return (
        '\n\n' +
        [...node.rows]
          .map((row, i) => {
            const cells = [...row.cells].map((cell) =>
              asMarkdown(cell).trim().replaceAll('|', '\\|'),
            );
            return (
              '| ' +
              cells.join(' | ') +
              ' |' +
              (i === 0 ? '\n|' + ' --- |'.repeat(cells.length) : '')
            );
          })
          .join('\n') +
        '\n\n'
      );
  }
  if (node.classList.contains('snippet')) {
    const code = node.querySelector('code');
    return (
      '\n\n' +
      node.querySelector('.snippet-bar span').textContent +
      '\n\n```\n' +
      code.textContent +
      '\n```\n\n'
    );
  }
  return content();
}

const markdown = document.querySelector('[data-markdown]');
if (markdown && navigator.clipboard?.writeText) {
  const label = markdown.querySelector('span');
  const original = label.textContent;
  let timer;
  markdown.hidden = false;
  markdown.addEventListener('click', async () => {
    const sections = [...reading.children].map((section) => asMarkdown(section).trim());
    const title = document.querySelector('.article h1').textContent;
    const lead = document.querySelector('.article-lead').textContent;
    try {
      await navigator.clipboard.writeText(
        [
          '# ' + title,
          lead,
          ...sections,
          asMarkdown(document.querySelector('.source-link')).trim(),
        ].join('\n\n'),
      );
      label.textContent = 'Đã sao chép';
    } catch {
      label.textContent = 'Không thể sao chép';
    }
    clearTimeout(timer);
    timer = setTimeout(() => (label.textContent = original), 2000);
  });
}

function highlightTerms(element, label, terms) {
  const normalized = normalizeSearch(label);
  let start = 0;
  for (let index = 0; index < normalized.length; index++) {
    const match = terms.find((term) => normalized.startsWith(term, index));
    if (!match) continue;
    const mark = document.createElement('mark');
    mark.textContent = label.slice(index, index + match.length);
    element.append(label.slice(start, index), mark);
    start = index + match.length;
    index = start - 1;
  }
  element.append(label.slice(start));
}

const search = document.querySelector('.search-dialog');
const trigger = document.querySelector('[data-search]');
if (search && trigger && typeof search.showModal === 'function') {
  const input = search.querySelector('input');
  const results = search.querySelector('.search-results');
  const status = search.querySelector('.search-status');
  const siteRoot = new URL(root.dataset.base, document.baseURI);
  let catalogue;
  let previousFocus;

  function renderResults() {
    if (!catalogue) return;
    const query = normalizeSearch(input.value.trim());
    const terms = query.split(/\s+/).filter(Boolean);
    const matches = query
      ? catalogue
          .filter(
            ({ text, section, title }) =>
              terms.every((term) => text.includes(term)) &&
              !(section && terms.every((term) => normalizeSearch(title).includes(term))),
          )
          .sort(
            (left, right) =>
              Number(right.label.includes(query)) - Number(left.label.includes(query)),
          )
          .slice(0, 9)
      : catalogue.filter(({ section }) => !section);

    status.textContent = query
      ? matches.length
        ? `${matches.length} kết quả${matches.length === 9 ? ' đầu tiên' : ''}`
        : 'Không tìm thấy kết quả. Thử một từ khóa khác.'
      : 'Các hướng dẫn';
    results.replaceChildren();
    const groups = new Map();
    for (const entry of matches) {
      if (!groups.has(entry.group)) groups.set(entry.group, []);
      groups.get(entry.group).push(entry);
    }
    for (const [name, entries] of groups) {
      const group = document.createElement('li');
      group.className = 'search-group';
      group.textContent = name;
      results.append(group);
      for (const { title, section, href, body, heading: normalizedHeading } of entries) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        const heading = document.createElement('strong');
        highlightTerms(heading, section || title, terms);
        link.href = new URL(href, siteRoot);
        link.append(heading);
        if (section) {
          const parent = document.createElement('span');
          highlightTerms(parent, title, terms);
          link.append(parent);
        }
        const term = terms.find((term) => !normalizedHeading.includes(term));
        if (term) {
          const excerpt = document.createElement('span');
          excerpt.className = 'excerpt';
          const index = normalizeSearch(body).indexOf(term);
          const start = Math.max(0, index - 34);
          const end = index + term.length + 58;
          highlightTerms(
            excerpt,
            (start ? '…' : '') + body.slice(start, end) + (end < body.length ? '…' : ''),
            terms,
          );
          link.append(excerpt);
        }
        item.append(link);
        results.append(item);
      }
    }
  }

  async function openSearch() {
    if (search.open) return;
    previousFocus = document.activeElement;
    search.showModal();
    if (catalogue) {
      renderResults();
      return;
    }
    status.textContent = 'Đang tải mục lục…';
    try {
      const response = await fetch(new URL('assets/search.json', siteRoot));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const entries = await response.json();
      catalogue = entries.map((entry) => ({
        ...entry,
        body: entry.text,
        label: normalizeSearch(entry.section || entry.title),
        text: normalizeSearch(`${entry.title} ${entry.section || ''} ${entry.text}`),
        heading: normalizeSearch(`${entry.title} ${entry.section || ''}`),
      }));
      renderResults();
    } catch {
      status.textContent = 'Chưa tải được mục lục. Mở lại tìm kiếm để thử lại.';
    }
  }

  trigger.hidden = false;
  trigger.addEventListener('click', openSearch);
  search.addEventListener('close', () => previousFocus?.focus({ preventScroll: true }));
  results.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) search.close();
  });
  input.addEventListener('input', renderResults);
  search.addEventListener('keydown', (event) => {
    const links = [...results.querySelectorAll('a')];
    if (!links.length) return;
    const activeIndex = links.indexOf(document.activeElement);
    if (event.key === 'Enter' && event.target === input) {
      event.preventDefault();
      links[0].click();
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      links[(activeIndex + 1) % links.length].focus();
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      (activeIndex === 0 ? input : links.at(activeIndex < 0 ? -1 : activeIndex - 1)).focus();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]'))
      return;
    const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
    const editing =
      event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable]');
    if (
      !shortcut &&
      (event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey || editing)
    )
      return;
    event.preventDefault();
    void openSearch();
  });
}
