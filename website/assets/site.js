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
    choice.addEventListener('click', () => {
      for (const button of choices) button.setAttribute('aria-pressed', String(button === choice));
      for (const detail of details)
        detail.hidden = detail.dataset.demoDetails !== choice.dataset.demoChoice;
    });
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
          .filter(({ text }) => terms.every((term) => text.includes(term)))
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
    results.replaceChildren(
      ...matches.map(({ title, section, href }) => {
        const item = document.createElement('li');
        const link = document.createElement('a');
        const heading = document.createElement('strong');
        heading.textContent = section || title;
        link.href = new URL(href, siteRoot);
        link.append(heading);
        if (section) {
          const group = document.createElement('span');
          group.textContent = title;
          link.append(group);
        }
        item.append(link);
        return item;
      }),
    );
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
        label: normalizeSearch(`${entry.title} ${entry.section || ''}`),
        text: normalizeSearch(`${entry.title} ${entry.section || ''} ${entry.text}`),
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
