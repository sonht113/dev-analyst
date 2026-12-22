import type { SourceLink } from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';
import { setIcon } from './inspection-panel.js';
import { words } from './qa-cases.js';
import type { SourceBlock } from './source-model.js';

export interface ReadingPosition<T> {
  key: string;
  target: T;
  top: number;
  left: number;
  focus: string;
  expanded: boolean;
}

// Call commit only once the requested source has actually been displayed.
export function readingHistory<T>() {
  const entries: ReadingPosition<T>[] = [];
  let cursor = -1;
  return {
    entries,
    get cursor() {
      return cursor;
    },
    get current() {
      return entries[cursor];
    },
    clear() {
      entries.length = 0;
      cursor = -1;
    },
    commit(key: string, target: T, restore?: number) {
      if (restore !== undefined) {
        if (entries[restore]?.key === key) cursor = restore;
        return;
      }
      if (entries[cursor]?.key === key) return;
      entries.splice(cursor + 1);
      entries.push({ key, target, top: 0, left: 0, focus: '', expanded: false });
      if (entries.length > 30) entries.shift();
      cursor = entries.length - 1;
    },
  };
}

export function occurrences(text: string, query: string) {
  const result: number[] = [];
  if (query)
    for (let i = text.indexOf(query); i >= 0; i = text.indexOf(query, i + query.length))
      result.push(i);
  return result;
}

// Text offsets are UTF-16, including newlines. A search result may cross
// syntax spans or a link. Wrap the individual pieces to preserve listeners.
function parts(root: HTMLElement, from: number, to: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const spans: Text[] = [];
  let pos = 0;
  while (pos < to && walker.nextNode()) {
    const text = walker.currentNode;
    if (!(text instanceof Text)) continue;
    const next = pos + text.length;
    if (next > from && text.length) spans.push(text);
    pos = next;
  }
  if (!spans.length || pos < to) return [];
  const last = spans.at(-1);
  if (last && pos > to) last.splitText(last.length - (pos - to));
  const start = to - spans.reduce((n, t) => n + t.length, 0);
  const first = spans[0];
  if (first && start < from) spans[0] = first.splitText(from - start);
  return spans;
}

function action(parent: HTMLElement, caption: string, click: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = caption;
  b.onclick = click;
  parent.append(b);
  return b;
}
function name(element: HTMLElement, caption: string) {
  element.title = caption;
  element.setAttribute('aria-label', caption);
}

export function createNavigation(
  reader: HTMLElement,
  code: HTMLElement,
  follow: (link: SourceLink, token: string) => void,
) {
  const nav = document.createElement('div');
  nav.className = 'src-nav';
  reader.prepend(nav);
  const back = action(nav, '←', () => move(-1)),
    forward = action(nav, '→', () => move(1));
  const trail = document.createElement('nav');
  nav.append(trail);
  const jump = action(nav, '↳', () => {
    choices.hidden = !choices.hidden;
    jump.setAttribute('aria-expanded', String(!choices.hidden));
  });
  const find = action(nav, '⌕', () => toggle(!!search.hidden));
  const choices = document.createElement('div');
  choices.className = 'src-choices';
  choices.hidden = true;
  const search = document.createElement('div');
  search.className = 'src-search';
  const input = document.createElement('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.maxLength = 256;
  const counter = document.createElement('output');
  counter.setAttribute('aria-live', 'polite');
  search.append(input, counter);
  const prev = action(search, '↑', () => show(-1)),
    next = action(search, '↓', () => show(1)),
    close = action(search, '×', () => toggle(false));
  code.before(choices, search);
  search.hidden = true;
  let hits: number[] = [],
    hit = 0;
  let move: (offset: number) => void = () => {};
  function clearMarks() {
    for (const mark of code.querySelectorAll('.src-hit')) {
      const parent = mark.parentNode;
      mark.replaceWith(...mark.childNodes);
      parent?.normalize();
    }
  }
  function show(delta: number) {
    clearMarks();
    hit = hits.length ? (hit + delta + hits.length) % hits.length : 0;
    counter.textContent = hits.length ? hit + 1 + ' / ' + hits.length : '0 / 0';
    prev.disabled = next.disabled = !hits.length;
    const start = hits[hit],
      pre = code.querySelector('pre');
    if (start === undefined || !pre) return;
    for (const span of parts(pre, start, start + input.value.length)) {
      const mark = document.createElement('mark');
      mark.className = 'src-hit';
      span.replaceWith(mark);
      mark.append(span);
    }
    const bounds = pre.querySelector('.src-hit')?.getBoundingClientRect();
    if (bounds) {
      const rect = pre.getBoundingClientRect();
      pre.scrollTop += bounds.top - rect.top - pre.clientHeight / 2;
      if (bounds.left < rect.left || bounds.right > rect.right)
        pre.scrollLeft += bounds.left - rect.left - 48;
    }
  }
  function update() {
    hits = occurrences(code.querySelector('pre')?.textContent ?? '', input.value);
    hit = 0;
    show(0);
  }
  function toggle(open: boolean) {
    search.hidden = !open;
    find.setAttribute('aria-expanded', String(open));
    if (open) {
      input.focus();
      input.select();
      update();
    } else {
      clearMarks();
      (code.querySelector('pre') ?? find).focus({ preventScroll: true });
    }
  }
  input.oninput = update;
  reader.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') toggle(true);
    else if (e.key === 'Enter' && e.target === input) show(e.shiftKey ? -1 : 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  function reset() {
    hits = [];
    move = () => {};
    input.value = '';
    counter.textContent = '';
    search.hidden = choices.hidden = true;
    choices.replaceChildren();
    trail.replaceChildren();
    find.setAttribute('aria-expanded', 'false');
    jump.setAttribute('aria-expanded', 'false');
  }
  return {
    reset,
    align() {
      if (trail.clientWidth) trail.scrollLeft = trail.scrollWidth;
    },
    escape() {
      if (!search.hidden) {
        toggle(false);
        return true;
      }
      if (!choices.hidden) {
        jump.click();
        jump.focus();
        return true;
      }
      return false;
    },
    history(
      lang: DisplayLanguage,
      items: readonly { text: string; title: string }[],
      cursor: number,
      visit: (i: number) => void,
    ) {
      const { t } = words(lang);
      name(nav, t('Điều hướng', 'Navigation', '移動'));
      name(back, t('Quay lại', 'Back', '戻る'));
      name(forward, t('Tiến tới', 'Forward', '進む'));
      name(trail, t('Lịch sử đọc', 'Reading history', '閲覧履歴'));
      setIcon(jump, 'definitions', t('Danh sách khai báo', 'Definitions', '定義一覧'));
      name(prev, t('Kết quả trước', 'Previous match', '前の一致'));
      name(next, t('Kết quả sau', 'Next match', '次の一致'));
      name(close, t('Đóng tìm kiếm', 'Close search', '検索を閉じる'));
      back.disabled = cursor < 1;
      forward.disabled = cursor >= items.length - 1;
      move = (delta) => visit(cursor + delta);
      trail.replaceChildren();
      items.slice(0, cursor + 1).forEach(({ text, title }, i) => {
        const crumb = action(trail, text, () => visit(i));
        crumb.title = title;
        if (i === cursor) crumb.setAttribute('aria-current', 'location');
      });
      trail.scrollLeft = trail.scrollWidth;
    },
    paint(lang: DisplayLanguage, pre: HTMLElement, block: SourceBlock, whole = false) {
      const { t } = words(lang);
      input.placeholder = whole
        ? t('Tìm trong file', 'Find in file', 'ファイル内を検索')
        : t('Tìm trong đoạn mã', 'Find in snippet', '表示中のコードを検索');
      setIcon(find, 'find', input.placeholder);
      name(input, input.placeholder);
      choices.replaceChildren();
      choices.hidden = true;
      jump.setAttribute('aria-expanded', 'false');
      jump.disabled = true;
      const first = block.source.start;
      const groups = new Map<string, SourceLink[]>();
      for (const link of block.links ?? []) {
        const key = [link.row, link.column, link.length].join(':');
        const group = groups.get(key) ?? [];
        group.push(link);
        groups.set(key, group);
      }
      const lines = block.code.split('\n');
      for (const group of groups.values()) {
        const link = group[0];
        if (!first || !link) continue;
        const lineNumber = first.line + link.row;
        const line = pre.querySelector<HTMLElement>('[data-line="' + lineNumber + '"]');
        const raw = lines[link.row];
        if (!line || !raw || line.textContent?.replace(/\n$/, '') !== raw) continue;
        const token = raw.slice(link.column, link.column + link.length);
        if (
          token.length !== link.length ||
          !/^[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*$/u.test(token)
        )
          continue;
        const spans = parts(line, link.column, link.column + link.length);
        const start = spans[0],
          last = spans.at(-1);
        if (!start || !last) continue;
        const target = document.createElement('span');
        target.className = 'src-symbol';
        target.dataset['ordinal'] = String(link.index);
        target.tabIndex = 0;
        target.setAttribute('role', 'link');
        const range = document.createRange();
        range.setStartBefore(start);
        range.setEndAfter(last);
        target.append(range.extractContents());
        range.insertNode(target);
        const uncertain = !!link.candidate || group.length > 1;
        if (uncertain) target.dataset['confidence'] = 'INFERRED';
        const title = uncertain
          ? t('Chọn nơi truyền prop', 'Choose a call site', '呼び出し元を選択')
          : t('Đi tới khai báo', 'Go to definition', '定義へ移動');
        name(target, title + ' · ' + token);
        const options = group.map((item) => {
          const site = item.candidate;
          const prefix = site ? 'INFERRED · ' : item.kind === 'prop' ? 'Prop · ' : '';
          const caption =
            prefix +
            token +
            ' → ' +
            (site
              ? site.file + ':' + site.start?.line + ':' + site.start?.column
              : title + ' · L' + lineNumber);
          return action(choices, caption, () => follow(item, token));
        });
        jump.disabled = false;
        const open = () => {
          if (!uncertain) return follow(link, token);
          choices.hidden = false;
          jump.setAttribute('aria-expanded', 'true');
          options[0]?.focus();
        };
        // The document selection can appear collapsed inside a shadow tree.
        // Ignore drags even if both endpoints are inside the same identifier.
        let down: { x: number; y: number } | undefined;
        target.onpointerdown = (e) => {
          down = { x: e.clientX, y: e.clientY };
          // Chromium starts a focus gesture on a tabbable inline span instead
          // of a text selection. Restore keyboard access after pointer down.
          if (e.button === 0) {
            target.removeAttribute('tabindex');
            requestAnimationFrame(() => {
              target.tabIndex = 0;
            });
          }
        };
        target.onpointercancel = () => {
          down = undefined;
        };
        target.onclick = (e) => {
          const dragged = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 3;
          down = undefined;
          if (e.detail && (dragged || !window.getSelection()?.isCollapsed)) return;
          open();
        };
        target.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
          }
        };
      }
      if (jump.disabled) {
        choices.textContent =
          'UNKNOWN · ' +
          t(
            'Chưa xác định được khai báo trong đoạn mã này.',
            'No verified definitions in this snippet.',
            'この範囲に確認済みの定義がありません。',
          );
        jump.disabled = false;
      }
      if (!search.hidden) update();
    },
  };
}
