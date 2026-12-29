import { createNavigation, readingHistory } from './source-navigation.js';
import { setIcon, type createInspectionPanel } from './inspection-panel.js';
import type { InspectorItem, SourceReference } from '@devanalyst/core';
import { createDivider, showStepCode, within } from './business-flow.js';
import type { ComponentSnapshot, createComponentClient } from './component-client.js';
import type { InspectionSnapshot } from './inspection-client.js';
import type { ElementMetadata } from './metadata.js';
import { label, type DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import {
  editTargetAt,
  locationKey,
  fileLinks,
  linkAt,
  matchingBlock,
  sourceRows,
  updateRows,
  type SourceBlock,
  type SourceRow,
} from './source-model.js';

function node<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  cls: string,
  text?: string,
) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  parent.append(el);
  return el;
}
function button(parent: HTMLElement, cls: string, click: () => void) {
  const b = node(parent, 'button', cls);
  b.type = 'button';
  b.addEventListener('click', click);
  return b;
}
function location(ref: SourceReference) {
  return ref.file + (ref.start ? ':' + ref.start.line + ':' + ref.start.column : '');
}

// A single-line anchor may be just one expression in a much longer JSX line.
// Account for the displayed indentation before marking the original UTF-16 columns.
function highlightExpression(pre: HTMLElement, block: SourceBlock, ref: SourceReference) {
  const { start, end } = ref;
  if (!start || !end || start.line !== end.line || !block.source.start || block.code.length > 65536)
    return;
  const line = pre.querySelector<HTMLElement>('[data-line="' + start.line + '"]');
  if (!line) return;
  const offset = start.line - block.source.start.line;
  const raw = block.code.split('\n')[offset];
  const shown = line.textContent?.replace(/\n$/, '') ?? '';
  if (!raw?.endsWith(shown) || !shown.length) return;
  const from =
    start.column - (offset === 0 ? block.source.start.column : 1) - (raw.length - shown.length);
  const to = from + end.column - start.column;
  if (from < 0 || to > shown.length || to <= from || (from === 0 && to === shown.length)) return;
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const spans: Text[] = [];
  while (walker.nextNode()) if (walker.currentNode instanceof Text) spans.push(walker.currentNode);
  let pos = 0;
  for (const span of spans) {
    const next = pos + span.length;
    if (next > from && pos < to) {
      if (next > to) span.splitText(to - pos);
      const text = pos < from ? span.splitText(from - pos) : span;
      const mark = document.createElement('mark');
      text.replaceWith(mark);
      mark.append(text);
    }
    pos = next;
  }
}

export function createSourcePanel(
  {
    technical,
    openEvidence: open,
    editElement: edit,
    editPosition,
  }: Pick<
    ReturnType<typeof createInspectionPanel>,
    'technical' | 'openEvidence' | 'editElement' | 'editPosition'
  >,
  preview: ReturnType<typeof createComponentClient>['previewStep'] | undefined,
  notice: () => void,
) {
  const root = node(technical, 'section', 'action-evidence');
  edit.before(root);
  const workspace = node(root, 'div', 'src-workspace');
  const reader = node(workspace, 'section', 'src-reader');
  const bar = node(reader, 'div', 'src-bar');
  const path = node(bar, 'details', 'src-path');
  const file = node(path, 'summary', '');
  const fullPath = node(path, 'code', '');
  let provenance = '',
    current: SourceRow | undefined,
    lang: DisplayLanguage = 'en',
    identity = '',
    stamp = '',
    findings: readonly InspectorItem[] = [],
    failed = false,
    epoch = 0;
  const wrap = button(bar, 'src-wrap', () => {
    wrap.setAttribute('aria-pressed', String(!reader.classList.toggle('nowrap')));
  });
  wrap.setAttribute('aria-pressed', 'true');
  const editor = button(bar, 'src-editor', () => {
    if (current) void open?.(current.source);
  });

  const focus = button(bar, 'src-focus', () => {
    const on = workspace.classList.toggle('reading');
    focus.setAttribute('aria-pressed', String(on));
    focusLabel();
    if (!on) index.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
  });
  const code = node(reader, 'div', 'src-code');
  code.id = 'src-code';
  // Wrapping changes with the width. Follow the selection until the reader scrolls away.
  let scrolled = false,
    laidOut = 0;
  for (const type of ['wheel', 'pointerdown', 'keydown'] as const)
    code.addEventListener(type, () => (scrolled = true), { passive: true });
  const history = readingHistory<SourceRow>();
  const triggers = new Map<SourceRow, HTMLButtonElement>();
  // The component around the selection. Positions inside it share one listing.
  let component: { block: SourceBlock; snapshot: string; item: number } | undefined,
    wanted: { snapshot: string; item: number } | undefined,
    /** The selected element's own row. */
    origin: SourceRow | undefined,
    /** A chosen position whose code has not arrived yet. */
    pending: SourceRow | undefined,
    /** The position opened without a choice by the reader. */
    landed: SourceRow | undefined,
    /** The controls snapshot that issued the current rows. */
    issued: string | undefined,
    inComponent = false;
  const nav = createNavigation(reader, code, (link, token) => {
    const context = inComponent ? component : (current?.step ?? current?.opening);
    if (!context || !current) return;
    const { t } = words(lang);
    const title =
      link.kind === 'prop'
        ? t('Nơi truyền prop', 'Prop binding', 'プロパティの指定')
        : t('Khai báo', 'Definition', '定義');
    void select(
      {
        kind: 'definition',
        name: token,
        title,
        source: current.source,
        step: {
          snapshot: context.snapshot,
          item: context.item,
          group: 'definition',
          index: link.index,
        },
        ...(link.candidate ? { detail: 'INFERRED · ' + location(link.candidate) } : {}),
      },
      undefined,
      undefined,
      String(link.index),
    );
  });
  function save(focusId?: string) {
    const entry = history.current,
      pre = code.querySelector('pre');
    if (!entry || !pre || entry.target !== current) return;
    entry.top = pre.scrollTop;
    entry.left = pre.scrollLeft;
    if (focusId) entry.focus = focusId;
    entry.expanded = !more.hidden && more.getAttribute('aria-expanded') === 'true';
  }
  function breadcrumb() {
    nav.history(
      lang,
      history.entries.map(({ target }) => ({
        text:
          target.kind === 'ast'
            ? (target.source.file.split('/').at(-1) ?? target.name)
            : target.name,
        title: target.name + ' · ' + location(target.source),
      })),
      history.cursor,
      (i) => {
        const entry = history.entries[i];
        if (entry && (history.cursor !== i || entry.target !== current))
          void select(entry.target, triggers.get(entry.target), i);
      },
    );
  }
  const message = node(reader, 'div', 'src-message');
  message.setAttribute('role', 'status');
  const more = button(reader, 'src-more', () => void expand());
  const whole = node(reader, 'button', 'src-whole');
  whole.type = 'button';
  whole.hidden = true;
  whole.setAttribute('aria-controls', code.id);
  whole.addEventListener('click', (event) => {
    if (event.isTrusted) void toggleFile();
  });
  let excerpt: SourceBlock | undefined,
    marked: SourceReference | undefined,
    reading: AbortController | undefined;
  function showExcerpt() {
    reading?.abort();
    reading = undefined;
    whole.disabled = false;
    if (whole.getAttribute('aria-pressed') === 'true' && current && excerpt) {
      paint(current, excerpt, false, marked);
      more.hidden = !clipped;
    }
    whole.setAttribute('aria-pressed', 'false');
    whole.textContent = words(lang).t('Xem toàn file', 'View full file', 'ファイル全体を表示');
  }
  async function toggleFile() {
    if (whole.getAttribute('aria-pressed') === 'true') {
      showExcerpt();
      resume();
      return;
    }
    const row = current;
    if (!row || !excerpt || !preview || whole.hidden || whole.disabled) return;
    const opening = inComponent ? origin?.opening : row.opening;
    const step =
      (inComponent ? undefined : row.step) ??
      (opening && {
        snapshot: opening.snapshot,
        item: opening.item,
        group: 'opening' as const,
        index: 0,
      });
    if (!step) return;
    const ticket = ++epoch;
    reading = new AbortController();
    whole.disabled = more.disabled = true;
    state('loading');
    const [full] = await preview({ ...step, file: { inspection: identity } }, reading.signal);
    if (ticket !== epoch) return;
    reading = undefined;
    whole.disabled = more.disabled = false;
    if (!full || !within(full.source, row.source)) {
      // Opening the file interrupted the listing. Loading it later would replace this reason.
      if (wanted && row === origin) await loadComponent(row, ticket);
      if (ticket !== epoch) return;
      state('unavailable');
      message.textContent = words(lang).t(
        'Không thể xác minh toàn file. Đã giữ đoạn mã đang xem.',
        'Could not verify the full file. The snippet is still available.',
        'ファイル全体を検証できないため、元のコードを表示しています。',
      );
      return;
    }
    whole.setAttribute('aria-pressed', 'true');
    whole.textContent = words(lang).t('Về đoạn mã', 'Back to snippet', 'コード断片に戻る');
    more.hidden = true;
    const links = fileLinks(excerpt, full);
    if (links.length) full.links = links;
    paint(row, full, true);
    state('ready');
  }
  const divider = createDivider(workspace, notice, true);
  workspace.append(divider.handle);
  const index = node(workspace, 'div', 'src-index');
  index.id = 'src-locations';
  const heading = node(index, 'div', 'src-heading');
  const title = node(heading, 'strong', '');
  const scope = node(heading, 'small', '');
  const warnings = node(index, 'div', 'src-warnings');
  const list = node(index, 'div', 'src-list');
  const proof = node(root, 'details', 'src-proof');
  const summary = node(proof, 'summary', '');
  const detail = node(proof, 'div', '');

  root.hidden = true;

  function focusLabel() {
    const { t } = words(lang);
    const reading = workspace.classList.contains('reading');

    focus.title = reading
      ? t('Trở lại danh sách', 'Back to locations', '一覧に戻る')
      : t('Tập trung đọc', 'Focus code', 'コードに集中');
    setIcon(focus, reading ? 'details' : 'focusCode', focus.title);
  }
  function invalidate() {
    epoch++;
    pending = undefined;
    showExcerpt();
    if (reader.dataset['state'] === 'loading') {
      reader.dataset['state'] = 'idle';
      reader.removeAttribute('aria-busy');
      message.textContent = words(lang).t(
        'Chọn lại vị trí để tải mã.',
        'Select the location again to load code.',
        '位置を再選択してください。',
      );
      more.disabled = false;
    }
  }
  function reset() {
    invalidate();
    excerpt = undefined;
    whole.hidden = true;
    provenance = identity = stamp = '';
    current = origin = landed = component = wanted = issued = undefined;
    inComponent = false;
    history.clear();
    nav.reset();
    triggers.clear();
    clipped = undefined;
    list.replaceChildren();
    code.replaceChildren();
    detail.replaceChildren();
    fullPath.textContent = file.textContent = warnings.textContent = message.textContent = '';
    file.title = editor.title = '';
    editor.removeAttribute('aria-label');
    path.open = proof.open = false;
    findings = [];
    editPosition(null);
    workspace.classList.remove('reading');
    focus.setAttribute('aria-pressed', 'false');
    root.hidden = true;
  }
  function state(value: 'loading' | 'ready' | 'unavailable') {
    reader.dataset['state'] = value;
    reader.setAttribute('aria-busy', String(value === 'loading'));
    message.textContent =
      value === 'loading'
        ? label(lang, 'loading') + '…'
        : value === 'unavailable' && !failed
          ? words(lang).t(
              'Chưa có thêm mã ở vị trí này.',
              'No additional code at this location.',
              'この位置の追加コードはありません。',
            )
          : '';
  }
  function paint(
    row: SourceRow,
    block: SourceBlock,
    full = false,
    mark: SourceReference = row.source,
  ) {
    if (!full) {
      excerpt = block;
      marked = mark;
    }
    const normalized = { ...block, code: block.code.replace(/\r\n?|[\u2028\u2029]/g, '\n') };
    showStepCode(code, lang, mark, normalized, true);
    const pre = code.querySelector('pre');
    if (!pre) return;
    highlightExpression(pre, normalized, row.source);
    nav.paint(lang, pre, normalized, full);
    pre.tabIndex = 0;
    pre.setAttribute('aria-label', location(row.source));
    scrolled = false;
    center();
  }
  function focused() {
    const root = code.getRootNode();
    const active =
      root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null;
    return active instanceof HTMLElement ? active : null;
  }
  /** New code or rows replace the focused element. Returns a way to focus its counterpart. */
  function holdFocus() {
    const active = focused();
    if (!active) return () => {};
    const row = [...triggers].find(([, trigger]) => trigger === active)?.[0];
    if (row) {
      const key = locationKey(row);
      return () => {
        if (!active.isConnected)
          [...triggers]
            .find(([item]) => item === row || locationKey(item) === key)?.[1]
            .focus({ preventScroll: true });
      };
    }
    if (!code.contains(active)) return () => {};
    const before = excerpt,
      link = before?.links?.find((item) => String(item.index) === active.dataset['ordinal']);
    return () => {
      if (active.isConnected) return;
      const pre = code.querySelector('pre');
      // Each listing numbers its links on its own. Only the position in the file is shared.
      const next = before && link && excerpt && linkAt(before, link, excerpt);
      const token = next
        ? pre?.querySelector<HTMLElement>('[data-ordinal="' + next.index + '"]')
        : null;
      (token ?? pre)?.focus({ preventScroll: true });
    };
  }
  function center() {
    const pre = code.querySelector('pre');
    const selected = pre?.querySelector<HTMLElement>('[data-selected]');
    if (pre && selected)
      pre.scrollTop +=
        selected.getBoundingClientRect().top -
        pre.getBoundingClientRect().top -
        pre.clientHeight / 3;
  }
  let clipped: { block: SourceBlock; ordinal: number } | undefined;
  function expandLabel(expanded: boolean) {
    const { t } = words(lang);
    more.setAttribute('aria-expanded', String(expanded));
    more.textContent = expanded
      ? t('Thu gọn', 'Collapse', '折りたたむ')
      : t('Xem cả khối', 'Show full block', 'ブロック全体を表示') +
        ' (' +
        clipped?.block.totalLines +
        ')';
  }
  async function expand() {
    const row = current;
    if (!clipped || !preview || !row?.step) return;
    if (more.getAttribute('aria-expanded') === 'true') {
      paint(row, clipped.block);
      expandLabel(false);
      return;
    }
    const ticket = ++epoch;
    whole.disabled = more.disabled = true;
    state('loading');
    const [full] = await preview({ ...row.step, expand: clipped.ordinal });
    if (ticket !== epoch) return;
    whole.disabled = more.disabled = false;
    if (
      !full ||
      !within(full.source, row.source) ||
      full.code.split('\n').length !== clipped.block.totalLines
    ) {
      state('unavailable');
      return;
    }
    paint(row, full);
    expandLabel(true);
    state('ready');
  }
  // A tag alone says little. Mark the whole element unless that would tint most of the listing.
  function componentMark(row: SourceRow) {
    const element = row.kind === 'jsx' ? component?.block.selection : undefined;
    return element?.start && element.end && element.end.line - element.start.line < 24
      ? element
      : row.source;
  }
  function scopeNote() {
    if (current?.note) message.textContent = current.note;
    else if (inComponent && component?.block.scope === 'element')
      message.textContent = words(lang).t(
        'Chưa thể hiện cả component vì có vùng riêng tư, giá trị nhập viết sẵn hoặc quá dài. Đang hiện phần bao quanh lớn nhất có thể.',
        'The component has private content, literal field values or is too long. Showing the widest enclosing element.',
        '非公開領域、固定の入力値、または長さの制限によりコンポーネント全体を表示できません。表示可能な最も外側の要素を表示しています。',
      );
  }
  /** Load a listing that another request interrupted, but never over a file being read. */
  function resume() {
    if (
      wanted &&
      current &&
      current === origin &&
      reader.dataset['state'] !== 'loading' &&
      whole.getAttribute('aria-pressed') !== 'true'
    )
      void loadComponent(current, ++epoch);
  }
  async function loadComponent(row: SourceRow, ticket: number) {
    const request = wanted;
    if (!request || !preview) return;
    state('loading');
    const [block] = await preview({
      ...request,
      group: 'component',
      index: 0,
      expand: 0,
      inspection: identity,
    });
    // Superseded by another position or tab. Keep it wanted for the next visit.
    if (ticket !== epoch) return;
    wanted = undefined;
    state('ready');
    if (!block?.scope || !within(block.source, row.source)) {
      message.textContent = words(lang).t(
        'Chưa thể hiện cả component. Đang hiện thẻ mở của phần tử.',
        'The component is not available. Showing the opening tag.',
        'コンポーネントを表示できないため、開始タグを表示しています。',
      );
      return;
    }
    component = { ...request, block };
    inComponent = true;
    whole.hidden = !origin?.opening?.canViewFile;
    const refocus = holdFocus();
    paint(row, block, false, componentMark(row));
    refocus();
    scopeNote();
  }
  async function select(...position: Parameters<typeof show>) {
    const [input] = position;
    pending = input;
    await show(...position);
    if (pending === input) pending = undefined;
  }
  async function show(
    input: SourceRow,
    trigger?: HTMLButtonElement,
    restore?: number,
    focusId?: string,
  ) {
    const ticket = ++epoch;
    showExcerpt();
    const step = input.step;
    let row = input;
    let match: ReturnType<typeof matchingBlock>;
    let expanded: SourceBlock | undefined;
    const returning = restore !== undefined ? history.entries[restore] : undefined;
    more.disabled = false;
    if (
      restore === undefined &&
      current === input &&
      history.current?.target === input &&
      code.querySelector('pre')
    ) {
      state('ready');
      scopeNote();
      revealReader();
      // Choosing the current position again brings it back after a scroll or a search.
      scrolled = false;
      center();
      if (wanted && input === origin) await loadComponent(input, ticket);
      return;
    }
    const covers = (ref: SourceReference) => !!component && within(component.block.source, ref);
    // A definition is only located once the server answers. Everything else is already known.
    let local = covers(input.source) && (step?.group !== 'definition' || !!returning);
    if (step && preview && !local) {
      state('loading');
      const blocks = await preview(step);
      if (ticket !== epoch) return;
      if (step.group === 'definition') {
        const block = blocks[0];
        if (block?.selection && within(block.source, block.selection)) {
          row = { ...input, source: block.selection };
          match = { block, ordinal: 0 };
          local = covers(row.source);
        }
      } else match = matchingBlock(blocks, row.source);
      if (!match && (step.group === 'definition' || returning || !input.code)) {
        state('unavailable');
        message.textContent = label(lang, 'unknown') + ' · ' + message.textContent;
        if (step.group !== 'definition') message.textContent += ' ' + location(input.source);
        revealReader();
        return;
      }
      if (!local && returning?.expanded && match?.block.totalLines) {
        [expanded] = await preview({ ...step, expand: match.ordinal });
        if (ticket !== epoch) return;
        if (
          !expanded ||
          !within(expanded.source, row.source) ||
          expanded.code.split('\n').length !== match.block.totalLines
        ) {
          state('unavailable');
          return;
        }
      }
    }
    const key = locationKey(row);
    if (
      !returning &&
      history.current?.key === key &&
      current === history.current.target &&
      code.querySelector('pre')
    ) {
      state('ready');
      scopeNote();
      revealReader();
      return;
    }
    save(focusId);
    current = returning?.target ?? row;
    inComponent = local;
    clipped = !local && match?.block.totalLines ? match : undefined;
    more.hidden = !clipped;
    if (clipped) expandLabel(!!expanded);
    // The list can have been rebuilt while the code was loading.
    const chosen = triggers.get(input) ?? trigger;
    for (const b of list.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b === chosen));
    const ref = row.source;
    reader.dataset['kind'] = row.kind;
    file.textContent =
      (ref.file.split('/').at(-1) ?? ref.file) +
      (ref.start ? ':' + ref.start.line + ':' + ref.start.column : '');
    if (row.kind === 'jsx') file.textContent = label(lang, 'jsxOrigin') + ' · ' + row.name;
    file.title = fullPath.textContent = location(ref);
    path.open = false;
    editor.hidden = !open || !ref.start;
    editor.title = label(lang, 'openEditor') + ' · ' + location(ref);
    offerEdit(row);
    setIcon(editor, 'editor', editor.title);
    detail.textContent = [
      row.title,
      row.kind === 'ast' ? null : row.name,
      row.detail,
      location(ref),
      row.step ? provenance : null,
      label(lang, 'sourceOnly'),
    ]
      .filter(Boolean)
      .join(' · ');
    // The reader can move to another symbol while a definition loads.
    const ordinal = code.contains(focused()) ? focused()?.dataset['ordinal'] : undefined;
    const refocus = focusId && ordinal && ordinal !== focusId ? holdFocus() : undefined;
    code.replaceChildren();
    const opening = row.code
      ? { code: row.code, source: ref, ...(row.opening ? { links: row.opening.links } : {}) }
      : undefined;
    const block = (local ? component?.block : undefined) ?? expanded ?? match?.block ?? opening;
    whole.hidden =
      !block ||
      !(local
        ? origin?.opening?.canViewFile
        : row.opening?.canViewFile || match?.block.canViewFile);
    excerpt = marked = undefined;
    if (block) {
      paint(row, block, false, local ? componentMark(row) : row.source);
      history.commit(key, current, restore);
      // A duplicate target can have a different incoming edge. Keep the
      // original history entry so its scroll and return focus remain valid.
      if (history.current) current = history.current.target;
    } else nav.reset();
    breadcrumb();
    if (trigger || returning || focusId) revealReader();
    state(block && (local || !row.step || match) ? 'ready' : 'unavailable');
    scopeNote();
    const pre = code.querySelector('pre');
    if (pre && returning) {
      pre.scrollTop = returning.top;
      scrolled = true;
      pre.scrollLeft = returning.left;
      const token = returning.focus
        ? pre.querySelector<HTMLElement>('[data-ordinal="' + returning.focus + '"]')
        : null;
      (token ?? pre).focus({ preventScroll: true });
    } else if (refocus) refocus();
    else if (focusId) pre?.focus({ preventScroll: true });
    if (wanted && row === origin) await loadComponent(row, ticket);
  }
  // One edit button follows the position being read. Without its own target it edits the element.
  function offerEdit({ kind, source }: SourceRow) {
    editPosition(kind === 'jsx' || !origin ? null : editTargetAt(findings, source, origin.source));
  }
  function revealReader() {
    // Never scroll the host page to reveal a selected preview.
    const outer = root.closest('#panel-body');
    if (!outer) return;
    const diff = reader.getBoundingClientRect().top - outer.getBoundingClientRect().top;
    if (diff < 0 || diff > outer.clientHeight - 100) outer.scrollTop += diff - 6;
  }
  function readFinding(source: SourceReference, text: string, detail: string) {
    if (root.hidden) return false;
    void select({
      kind: 'ast',
      source,
      code: text,
      title: label(lang, 'rawFindings'),
      name: location(source),
      detail,
    });
    revealReader();
    (code.querySelector('pre') ?? file).focus({ preventScroll: true });
    return true;
  }
  function render(
    language: DisplayLanguage,
    metadata: ElementMetadata | null,
    snapshot: ComponentSnapshot | null,
    inspection: InspectionSnapshot | null,
  ) {
    const mapping = metadata?.mapping;
    const analysis = inspection?.analysis;
    if (
      !metadata ||
      metadata.redacted ||
      mapping?.status !== 'VERIFIED' ||
      !inspection ||
      inspection.elementId !== mapping.elementId ||
      inspection.revision !== mapping.revision ||
      !analysis ||
      analysis.state === 'STALE' ||
      analysis.cache === 'stale' ||
      analysis.error === 'SOURCE_CHANGED' ||
      analysis.error === 'BRIDGE_DISCONNECTED' ||
      snapshot?.error === 'BRIDGE_DISCONNECTED' ||
      analysis.error === 'PRIVATE_CONTEXT' ||
      analysis.error === 'ROUTE_EXCLUDED'
    ) {
      reset();
      return;
    }
    if (identity !== inspection.requestId) reset();
    identity = inspection.requestId;
    const key = [
      language,
      snapshot?.requestId,
      snapshot?.version,
      analysis.state,
      analysis.limited,
      analysis.completion,
      analysis.items.map((x) => x.id).join(','),
    ].join('|');
    if (key === stamp) {
      nav.align();
      // Leaving the tab cancels a pending listing. Resume it on return.
      resume();
      return;
    }
    const same = !!stamp && lang === language && issued === snapshot?.requestId;
    // Facts can arrive after the reader has moved on. Only the first position may follow them.
    const keep =
      same &&
      !!current &&
      (current !== landed ||
        (!!pending && pending !== landed) ||
        history.entries.length > 1 ||
        !!reading ||
        whole.getAttribute('aria-pressed') === 'true');
    const refocus = same ? holdFocus() : undefined;
    const known = keep ? [...triggers.keys()] : [];
    if (!keep) {
      history.clear();
      nav.reset();
    }
    triggers.clear();
    stamp = key;
    issued = snapshot?.requestId;
    lang = language;
    findings = analysis.items;
    failed = analysis.state === 'FAILED';
    const { t } = words(lang);
    const {
      rows: fresh,
      warnings: issues,
      provenance: evidence,
    } = sourceRows(lang, mapping.source, metadata.tag, analysis.items, snapshot);
    provenance = evidence ?? '';
    const rows = keep ? updateRows(known, fresh) : fresh;
    root.hidden = false;
    focusLabel();
    wrap.textContent = t('Ngắt dòng', 'Wrap lines', '折り返し');
    divider.handle.setAttribute(
      'aria-label',
      t('Độ rộng danh sách', 'Locations width', '一覧の幅'),
    );
    title.textContent = t('Vị trí liên quan', 'Related locations', '関連箇所');
    scope.textContent = t('Phân tích tĩnh', 'Static analysis', '静的解析');
    scope.title = label(lang, 'sourceOnly');
    summary.textContent = t('Bằng chứng tại vị trí này', 'Selected evidence', '選択位置の根拠');
    if (snapshot?.state === 'ANALYZING') issues.push(label(lang, 'waiting'));
    if (snapshot?.state === 'FAILED') issues.push(label(lang, 'partialAnalysis'));
    // The panel reports a failed analysis itself, together with the way to repeat it.
    if (analysis.state !== 'FAILED' && (analysis.limited || analysis.completion === 'partial'))
      issues.push(label(lang, 'partialAnalysis'));
    warnings.textContent = [...new Set(issues)].join(' ');
    list.replaceChildren();
    const initial = rows.find((row) => row.code);
    origin = rows[0];
    wanted = undefined;
    if (!keep) inComponent = false;
    // Links belong to one snapshot. Other updates can keep the listing on screen.
    if (component?.snapshot !== snapshot?.requestId) component = undefined;
    if (!component && snapshot?.state === 'READY' && analysis.state === 'READY')
      wanted = {
        snapshot: snapshot.requestId,
        // An element without a control has no ordinal. Use one past the delivered items.
        item: origin?.opening?.item ?? Math.min(snapshot.items.length, 499),
      };
    let group: HTMLDetailsElement | undefined, previous: string | undefined;
    for (const row of rows) {
      if (previous !== row.group) {
        previous = row.group;
        group = undefined;
        if (row.group) {
          group = node(list, 'details', 'src-group');
          node(group, 'summary', '', row.group);
        }
      }
      const b = button(group ?? list, 'src-row', () => {
        void select(row, b);
      });
      triggers.set(row, b);
      b.dataset['kind'] = row.kind;
      b.setAttribute('aria-pressed', 'false');
      node(b, 'span', 'src-type', row.title);
      const name = node(b, 'code', '', row.name);
      if (row.detail) node(name, 'span', 'src-sub', ' · ' + row.detail);
      const ref = node(b, 'span', 'src-ref');
      const slash = row.source.file.lastIndexOf('/') + 1;
      const short = row.source.file.slice(slash);
      if (slash) node(ref, 'span', 'src-dir', row.source.file.slice(0, slash));
      node(ref, 'span', 'src-base', short);
      node(ref, 'span', 'src-pos', location(row.source).slice(row.source.file.length));
      b.setAttribute('aria-controls', code.id);
      b.title = [row.title, row.name, row.detail, location(row.source)].filter(Boolean).join(' · ');
      if (keep) b.setAttribute('aria-pressed', String(row === current));
      else if (row === (initial?.kind === 'local' ? initial : rows[0])) {
        landed = row;
        void select(row);
        b.setAttribute('aria-pressed', 'true');
      }
    }
    if (keep && current) {
      for (const entry of history.entries) entry.key = locationKey(entry.target);
      offerEdit(current);
    }
    refocus?.();
  }
  return {
    render,
    reset,
    readFinding,
    invalidate,
    escape: nav.escape,
    checkSession(snapshot: InspectionSnapshot | null) {
      if (
        identity &&
        (snapshot?.requestId !== identity ||
          snapshot.analysis.state === 'STALE' ||
          snapshot.analysis.cache === 'stale' ||
          snapshot.analysis.error === 'PRIVATE_CONTEXT' ||
          snapshot.analysis.error === 'ROUTE_EXCLUDED' ||
          snapshot.analysis.error === 'BRIDGE_DISCONNECTED')
      )
        reset();
    },
    resize(width: number) {
      divider.resize(width);
      nav.align();
      if (width !== laidOut && !scrolled) center();
      laidOut = width;
    },
    quick() {
      technical.append(root);
    },
    standard() {
      if (edit.previousElementSibling !== root) edit.before(root);
    },
  };
}
