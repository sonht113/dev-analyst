import type {
  ComponentAction,
  ComponentControl,
  ComponentEffect,
  ComponentItem,
  ComponentRequest,
  ComponentUpdate,
  SourceReference,
} from '@devanalyst/core';
import { attachCopyButton, paintCopyableBlock } from './code-view.js';
import {
  translatedLabels,
  type createComponentClient,
  type ComponentSnapshot,
  type TranslationSnapshot,
} from './component-client.js';
import type { InspectionSnapshot } from './inspection-client.js';
import { label, type DisplayLanguage, type Label } from './inspection-strings.js';
import type { ElementMetadata } from './metadata.js';
import { actionText, describeGuard, effectText, words } from './qa-cases.js';

interface Flow {
  readonly control?: ComponentControl;
  readonly action: ComponentAction;
}

// Only the current pinned element owns this in-memory view state. A fresh
// controls request can reorder actions and steps, so indexes are never identities.
interface FlowPosition {
  source: string;
  requestId: string;
  scope: string;
  action: string;
  step: string | undefined;
  scale: number;
  left: number;
  top: number;
  groups: boolean[];
  expanded: boolean;
  related: boolean[];
  line: number | undefined;
}

function actionKey({ control, action }: Flow) {
  return JSON.stringify([
    control?.owner,
    control?.source,
    action.event,
    action.handler,
    action.when,
    action.source,
    action.target,
  ]);
}

function matchingFlow(flows: readonly Flow[], previous: string) {
  const keys = flows.map(actionKey);
  const index = keys.indexOf(previous);
  return keys.lastIndexOf(previous) === index ? index : -1;
}

export function within(range: SourceReference, source: SourceReference): boolean {
  const { start, end } = range;
  const point = source.start;
  return (
    source.file === range.file &&
    !!point &&
    !!start &&
    !!end &&
    (point.line > start.line || (point.line === start.line && point.column >= start.column)) &&
    (point.line < end.line || (point.line === end.line && point.column < end.column))
  );
}

/** Only a component root includes its child components and automatic effects.
 * A narrower JSX selection includes controls declared inside that exact range. */
export function businessFlows(
  items: readonly ComponentItem[],
  range: SourceReference,
  component: boolean,
): Flow[] {
  const result: Flow[] = [];
  for (const item of items) {
    if (item.kind === 'action' && component) result.push({ action: item });
    if (item.kind !== 'control' || item.related || !item.action) continue;
    if (component || within(range, item.source))
      result.push({ control: item, action: item.action });
  }
  return result;
}

const phases = {
  start: 'momentStart',
  after: 'momentAfter',
  error: 'momentError',
  always: 'momentAlways',
} as const;
const types = {
  api: 'effectApi',
  navigation: 'effectNavigation',
  state: 'effectState',
  'side-effect': 'effectSide',
  call: 'effectCall',
  unknown: 'effectUnknown',
} as const;
// Keep original indexes for the source preview, even when other phases are interleaved.
export function effectGroups(
  effects: readonly ComponentEffect[],
  moment: ComponentEffect['moment'],
) {
  const groups: { effect: ComponentEffect; index: number }[][] = [];
  let previous: ComponentEffect | undefined;
  for (const [index, effect] of effects.entries()) {
    const setup =
      moment === 'start' &&
      effect.moment === moment &&
      effect.type === 'state' &&
      !effect.inferred &&
      /^(?:set(?:Busy|Loading|Submitting)\(true\)|set(?:Error|Notice|Message)\((?:''|""|null|false)\))$/.test(
        effect.text,
      );
    if (effect.moment === moment) {
      const last = groups.at(-1);
      const entry = { effect, index };
      if (
        setup &&
        last &&
        previous &&
        previous.owner === effect.owner &&
        previous.when === effect.when &&
        previous.source.file === effect.source.file
      )
        last.push(entry);
      else groups.push([entry]);
    }
    previous = setup ? effect : undefined;
  }
  return groups;
}

function icon(parent: HTMLElement, kind: string) {
  const paths: Record<string, string> = {
    editor: 'M14 3h7v7 M21 3L10 14 M10 5H4v15h15v-6',
    search: 'M17 17l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    action: 'M8 8l5 14 2-7 7-2z M4 4l1 1 M10 2v2 M2 10h2',
    api: 'M3 7h18l-4-4 M21 17H3l4 4',
    navigation: 'M3 12h18l-7-7 M21 12l-7 7',
    state: 'M12 3L2 8l10 5 10-5z M2 12l10 5 10-5 M2 16l10 5 10-5',
    after: 'M3 12l6 6L21 6',
    error: 'M12 3L2 21h20z M12 10v4 M12 17v.5',
    always: 'M4 12a8 8 0 1 0 3-6L4 9 M4 3v6h6',
    disabled: 'M5 11h14v10H5z M8 11V7a4 4 0 1 1 8 0v4',
    visible: 'M12 2l10 10-10 10L2 12z M12 9v4 M12 16v.2',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', paths[kind] ?? 'M8 6l-6 6 6 6 M16 6l6 6-6 6');
  svg.append(path);
  parent.prepend(svg);
}

function make<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  name: string,
  text?: string,
) {
  const element = document.createElement(tag);
  element.className = name;
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function button(
  parent: HTMLElement,
  name: string,
  text: string,
  title: string,
  onClick: () => void,
) {
  const control = make(parent, 'button', name, text);
  control.type = 'button';
  control.title = title;
  control.setAttribute('aria-label', title);
  control.addEventListener('click', onClick);
  return control;
}

type Snippet = NonNullable<ComponentUpdate['snippets']>[number];

function showStepCode(
  content: HTMLElement,
  language: DisplayLanguage,
  ref: SourceReference | undefined,
  { source, code }: Snippet,
) {
  content.replaceChildren();
  const pre = make(content, 'pre', 'source-code');
  // Keep very large blocks readable and copyable without creating a DOM node per token.
  if (code.length > 65536 || code.split('\n', 2001).length > 2000) {
    const lines = code.split('\n');
    const first = source.start?.line ?? 1;
    const focus = ref?.start ? ref.start.line - first : 0;
    const after = ref?.end ? ref.end.line - first + (ref.end.column === 1 ? 0 : 1) : focus + 1;
    pre.classList.add('numbered');
    const chunk = (from: number, to: number) => {
      if (to > from)
        make(pre, 'span', 'code-line', lines.slice(from, to).join('\n')).dataset['line'] = String(
          first + from,
        );
    };
    chunk(0, focus);
    chunk(focus, after);
    chunk(after, lines.length);
    attachCopyButton(pre, () => code, language);
  } else {
    paintCopyableBlock(
      pre,
      [{ line: source.start?.line ?? null, code, verbatim: source.start?.column === 1 }],
      language,
    );
  }
  if (!ref?.start) return;
  const end = ref.end ? ref.end.line - (ref.end.column === 1 ? 1 : 0) : ref.start.line;
  for (const row of pre.querySelectorAll<HTMLElement>('.code-line')) {
    const number = Number(row.dataset['line']);
    if (number >= ref.start.line && number <= Math.max(ref.start.line, end))
      row.dataset['selected'] = 'true';
  }
  revealStepLine(pre);
}

function toolbarHeight(block: HTMLElement) {
  const toolbar = block.closest('.business-code')?.querySelector('.business-more');
  return toolbar && getComputedStyle(toolbar).position === 'sticky' ? toolbar.clientHeight : 0;
}

function revealStepLine(block: HTMLElement, line?: number) {
  const sources = block.closest('.business-sources');
  const focus =
    (line && block.querySelector('[data-line="' + line + '"]')) ||
    block.querySelector('[data-selected]');
  if (!sources || !focus) return;
  const dy = focus.getBoundingClientRect().top - sources.getBoundingClientRect().top;
  const toolbar = toolbarHeight(block);
  sources.scrollTop += dy - Math.max(toolbar + 2, (sources.clientHeight - toolbar) / 3 + toolbar);
}

// Anchor a manually scrolled primary preview to its line rather than to a
// pixel offset, which breaks when code wraps at a different width.
function readingLine(block: HTMLElement) {
  const sources = block.closest('.business-sources');
  if (!sources?.clientHeight) return;
  const rect = sources.getBoundingClientRect();
  const current = block.querySelector('[data-selected]')?.getBoundingClientRect();
  const toolbar = toolbarHeight(block);
  if (current && current.bottom > rect.top + toolbar && current.top < rect.bottom) return;
  const center = rect.top + toolbar + (sources.clientHeight - toolbar) / 3;
  const rows = block.querySelector('pre')?.children;
  if (!rows?.length) return;
  let low = 0,
    high = rows.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const row = rows[mid];
    if (row && row.getBoundingClientRect().bottom <= center) low = mid + 1;
    else high = mid;
  }
  const line = Number(rows[low]?.getAttribute('data-line'));
  return Number.isInteger(line) && line > 0 ? line : undefined;
}

function stepPreview(
  parent: HTMLElement,
  language: DisplayLanguage,
  ref: SourceReference | undefined,
  snippet: Snippet,
  load: () => Promise<Snippet | undefined>,
  resume?: Pick<FlowPosition, 'expanded' | 'line'>,
) {
  parent.replaceChildren();
  const block = make(parent, 'div', 'business-block');
  showStepCode(block, language, ref, snippet);
  const lines = snippet.totalLines;
  if (!lines) {
    if (resume?.line) revealStepLine(block, resume.line);
    return;
  }
  const { t } = words(language);
  const more = t(
    'Xem toàn bộ mã (' + lines + ' dòng)',
    'Show full code (' + lines + ' lines)',
    'コード全体を表示（' + lines + '行）',
  );
  const less = t('Thu gọn', 'Collapse', '折りたたむ');
  const controls = make(parent, 'div', 'business-more');
  block.before(controls);
  const toggle = make(controls, 'button', 'business-full', more);
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  const status = make(controls, 'span', 'section-note');
  status.setAttribute('role', 'status');
  revealStepLine(block, resume?.line);
  async function toggleCode(line?: number) {
    if (toggle.hasAttribute('aria-busy')) return;
    const expand = toggle.getAttribute('aria-expanded') !== 'true';
    let next = snippet;
    if (expand) {
      toggle.setAttribute('aria-busy', 'true');
      status.textContent = t('Đang tải…', 'Loading…', '読み込み中…');
      const full = await load();
      if (!toggle.isConnected) return;
      toggle.removeAttribute('aria-busy');
      if (
        !full ||
        full.source.file !== snippet.source.file ||
        full.code.split('\n').length !== lines
      ) {
        status.textContent = t(
          'Không tải được mã. Hãy chọn lại bước.',
          'Code unavailable. Select the step again.',
          'コードを取得できません。手順を選択し直してください。',
        );
        return;
      }
      status.textContent = '';
      next = full;
    }
    toggle.textContent = expand ? less : more;
    toggle.setAttribute('aria-expanded', String(expand));
    showStepCode(block, language, ref, next);
    if (line) revealStepLine(block, line);
  }
  toggle.addEventListener('click', () => void toggleCode());
  if (resume?.expanded) void toggleCode(resume.line);
}

/** Scroll the native viewport so keyboard and touch scrolling keep working at every scale. */
function pan(viewport: HTMLElement) {
  let start: { id: number; x: number; y: number; left: number; top: number } | null = null;
  viewport.addEventListener('pointerdown', (event) => {
    if (
      event.pointerType !== 'mouse' ||
      event.button !== 0 ||
      !(event.target instanceof Element) ||
      event.target.closest('button,summary')
    )
      return;
    start = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
    };
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', (event) => {
    if (start?.id !== event.pointerId) return;
    viewport.scrollLeft = start.left + start.x - event.clientX;
    viewport.scrollTop = start.top + start.y - event.clientY;
  });
  viewport.addEventListener('lostpointercapture', () => {
    start = null;
  });
}

const minShare = 35;
const maxShare = 60;
export function diagramShare(value: number) {
  return Number.isFinite(value) ? Math.min(maxShare, Math.max(minShare, Math.round(value))) : 45;
}

// The same handle follows the current action. Measure the Inspector, not the browser window.
function createDivider(section: HTMLElement, notice?: () => void) {
  const handle = document.createElement('div');
  handle.className = 'business-divider';
  handle.tabIndex = 0;
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-controls', 'business-viewport');
  handle.setAttribute('aria-valuemin', String(minShare));
  handle.setAttribute('aria-valuemax', String(maxShare));
  const storageKey = (wide: boolean) => 'devanalyst.business.split.' + (wide ? 'columns' : 'rows');
  function read(wide: boolean) {
    try {
      const raw = sessionStorage.getItem(storageKey(wide));
      const value = Number(raw);
      if (raw && Number.isInteger(value) && value >= minShare && value <= maxShare) return value;
    } catch {
      notice?.();
    }
    return 45;
  }
  const shares = { columns: read(true), rows: read(false) };
  let columns = false;
  let drag: { id: number; start: number; size: number; share: number } | undefined;
  const share = () => (columns ? shares.columns : shares.rows);
  function paint() {
    handle.setAttribute('aria-orientation', columns ? 'vertical' : 'horizontal');
    handle.setAttribute('aria-valuenow', String(share()));
    handle.setAttribute('aria-valuetext', share() + '%');
    section.style.setProperty('--diagram-share', String(share()));
  }
  function save() {
    try {
      sessionStorage.setItem(storageKey(columns), String(share()));
    } catch {
      notice?.();
    }
  }
  function set(value: number) {
    shares[columns ? 'columns' : 'rows'] = diagramShare(value);
    paint();
  }
  function stop() {
    if (!drag) return;
    const { id } = drag;
    drag = undefined;
    if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
    save();
  }
  const position = (event: PointerEvent) => (columns ? event.clientX : event.clientY);
  handle.addEventListener('pointerdown', (event) => {
    const parent = handle.parentElement;
    if (!parent || !event.isPrimary || event.button !== 0 || drag) return;
    const size = columns
      ? parent.clientWidth - handle.offsetWidth
      : parent.clientHeight - handle.offsetHeight;
    if (size <= 0) return;
    handle.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, start: position(event), size, share: share() };
  });
  handle.addEventListener('pointermove', (event) => {
    if (drag?.id === event.pointerId)
      set(drag.share + (100 * (position(event) - drag.start)) / drag.size);
  });
  for (const type of ['pointerup', 'lostpointercapture', 'pointercancel'] as const)
    handle.addEventListener(type, (event) => {
      if (event.pointerId === drag?.id) stop();
    });
  handle.addEventListener('keydown', (event) => {
    if (drag) return;
    const smaller = columns ? 'ArrowLeft' : 'ArrowUp';
    const larger = columns ? 'ArrowRight' : 'ArrowDown';
    if (event.key === smaller) set(share() - 5);
    else if (event.key === larger) set(share() + 5);
    else if (event.key === 'Home') set(minShare);
    else if (event.key === 'End') set(maxShare);
    else return;
    event.preventDefault();
    event.stopPropagation();
    save();
  });
  paint();
  return {
    handle,
    resize(width: number) {
      const wide = width >= 820;
      if (columns === wide) return;
      stop();
      columns = wide;
      paint();
    },
  };
}

// Center oversized nodes. For smaller nodes scroll only the clipped axis.
export function stepScrollOffset(start: number, end: number, size: number) {
  if (end - start > size - 8) return (start + end - size) / 2;
  if (start < 4) return start - 4;
  return Math.max(0, end + 4 - size);
}

function revealStep(viewport: HTMLElement, node: HTMLElement) {
  const frame = viewport.getBoundingClientRect(),
    step = node.getBoundingClientRect();
  if (!frame.height || !step.height) return;
  viewport.scrollTop += stepScrollOffset(
    step.top - frame.top,
    step.bottom - frame.top,
    frame.height,
  );
  viewport.scrollLeft += stepScrollOffset(
    step.left - frame.left,
    step.right - frame.left,
    frame.width,
  );
}

export function createBusinessFlow(
  parent: HTMLElement,
  open: ((source: SourceReference) => Promise<void>) | undefined,
  expand: () => void,
  previewStep?: ReturnType<typeof createComponentClient>['previewStep'],
  notice?: () => void,
) {
  const section = make(parent, 'details', 'business-section business-flow');
  parent.prepend(section);
  section.open = true;
  const summary = make(section, 'summary', '');
  const heading = make(summary, 'h3', '');
  const confidence = make(summary, 'span', 'confidence inferred');
  const root = make(section, 'div', 'business-content');
  const { handle, resize } = createDivider(section, notice);
  let dismissProof: (() => void) | undefined;
  let observer: ResizeObserver | undefined;
  function releaseProof() {
    observer?.disconnect();
    observer = undefined;
    dismissProof = undefined;
  }
  function closeProof() {
    if (!section.open || !dismissProof || !handle.getClientRects().length) return false;
    dismissProof();
    return true;
  }
  let capture: (() => FlowPosition | undefined) | undefined;
  let pending: FlowPosition | undefined;
  let stamp = '';
  let translationVersion = -1;
  let refreshLabels: ((translations: Map<string, string>) => void) | undefined;
  function reset() {
    releaseProof();
    root.replaceChildren();
    stamp = '';
    capture = undefined;
    pending = undefined;
    refreshLabels = undefined;
  }
  function update(
    language: DisplayLanguage,
    metadata: ElementMetadata | null,
    isRoot: boolean,
    snapshot: ComponentSnapshot | null,
    inspection: InspectionSnapshot | null,
    screen: TranslationSnapshot | undefined,
  ) {
    const mapping = metadata?.mapping;
    const source = mapping?.status === 'VERIFIED' && !metadata?.redacted ? mapping.source : null;
    const component =
      isRoot && !['button', 'a', 'input', 'textarea', 'select'].includes(metadata?.tag ?? '');
    const originKey = source
      ? JSON.stringify([source.file, source.start, metadata?.tag, component])
      : null;
    const key = [
      language,
      inspection?.requestId,
      inspection?.analysis.state === 'STALE',
      snapshot?.requestId,
      snapshot?.version,
      component,
      source?.file,
      source?.start?.line,
      source?.start?.column,
    ].join('|');
    if (key === stamp) {
      if (snapshot && screen && screen.version !== translationVersion) {
        translationVersion = screen.version;
        refreshLabels?.(translatedLabels(snapshot.items, screen));
      }
      return;
    }
    translationVersion = screen?.version ?? -1;
    refreshLabels = undefined;
    stamp = key;
    if (capture) pending = capture();
    capture = undefined;
    if (
      metadata?.redacted ||
      inspection?.analysis.error === 'PRIVATE_CONTEXT' ||
      inspection?.analysis.error === 'ROUTE_EXCLUDED' ||
      (originKey && pending?.source !== originKey)
    )
      pending = undefined;
    releaseProof();
    root.replaceChildren();
    const t = (key: Label) => label(language, key);
    const { t: text } = words(language);
    const title = text('Luồng nghiệp vụ', 'Business flow', '業務フロー');
    heading.textContent = title;
    handle.title = text('Điều chỉnh kích thước sơ đồ', 'Resize diagram', '図のサイズを変更');
    handle.setAttribute('aria-label', handle.title);
    confidence.textContent = t('inferred');
    confidence.title = t('sourceOnly');
    confidence.hidden = true;
    const note = (message: string) => make(root, 'p', 'section-note', message);
    if (!source || !originKey || !snapshot || inspection?.analysis.state === 'STALE') {
      note(
        inspection?.analysis.state === 'STALE' || pending
          ? t('unknown') + ' · ' + t('stale')
          : t('noSource'),
      );
      return;
    }
    if (snapshot.state !== 'READY') {
      note(
        snapshot.state === 'ANALYZING'
          ? pending
            ? t('stale')
            : t('loading')
          : t('unavailable') + ' · ' + (snapshot.error ?? t('unknown')),
      );
      return;
    }
    const selectionSource = originKey;
    const unambiguous =
      snapshot.candidates <= 1 && !snapshot.limited && snapshot.completion !== 'partial';
    const saved = pending;
    pending = undefined;
    const all = businessFlows(snapshot.items, source, true);
    const { requestId, items } = snapshot;
    const scoped = component ? all : businessFlows(snapshot.items, source, false);
    const controls = make(root, 'div', 'business-tools');
    const scopeName = text('Phạm vi sơ đồ', 'Diagram scope', '図の範囲');

    const scope = make(controls, 'select', 'business-scope');
    scope.setAttribute('aria-label', scopeName);
    if (!component)
      make(scope, 'option', '', text('Phần tử đã chọn', 'Selected element', '選択した要素')).value =
        'selected';
    make(scope, 'option', '', snapshot.component.name).value = 'component';
    // Page shells often contain only custom JSX children. Show the named owner
    // explicitly instead of attributing its actions to an empty local range.
    const container =
      metadata &&
      ['main', 'section', 'article', 'form', 'div', 'nav', 'aside', 'fieldset', 'table'].includes(
        metadata.tag,
      ) &&
      metadata.childCount > 0;
    if (!component && container && !scoped.length && all.length) scope.value = 'component';
    if (saved) scope.value = saved.scope;
    scope.hidden = component;
    if (component)
      make(controls, 'strong', 'business-owner', snapshot.component.name).title =
        scopeName + ' · ' + snapshot.component.name;
    const chooser = make(controls, 'div', 'business-chooser');
    const zoomTools = make(root, 'div', 'business-scale');
    if (snapshot.limited || snapshot.completion === 'partial') note(t('partialAnalysis'));
    if (snapshot.candidates > 1)
      note(t('ambiguousPlace').replace('{count}', String(snapshot.candidates)));
    const body = make(root, 'div', 'business-map');
    let translations = screen
      ? translatedLabels(snapshot.items, screen)
      : new Map<string, string>();
    const originalLabel = ({ action, control }: Flow) =>
      control ? action.label || control.label || action.target : '';
    const caption = (flow: Flow) => {
      const { action, control } = flow;
      if (!control)
        return action.target === '[]'
          ? t('eventMount')
          : action.target
            ? t('eventDependencies').replace('{target}', action.target)
            : action.event;
      const raw = originalLabel(flow);
      return actionText(action, translations.get(raw) ?? raw, language);
    };
    function renderScope(resume?: FlowPosition) {
      capture = undefined;
      releaseProof();
      body.replaceChildren();
      chooser.replaceChildren();
      zoomTools.replaceChildren();
      zoomTools.hidden = true;
      scope.title = scopeName + ' · ' + (scope.selectedOptions[0]?.textContent ?? '');
      refreshLabels = undefined;
      const flows = scope.value === 'component' ? all : scoped;
      const whole = !component && scope.value === 'component';
      if (whole) {
        const message = text(
          'Bao gồm thao tác của component và các component con.',
          'Includes actions from this component and its analyzed children.',
          'コンポーネント全体と解析対象の子の操作を表示しています。',
        );
        scope.title += ' · ' + message;
        if (container && !scoped.length) make(body, 'p', 'section-note', message);
      }
      chooser.hidden = !flows.length;
      confidence.hidden = !flows.length;
      if (!flows.length) {
        make(
          body,
          'p',
          'section-note',
          text(
            'Chưa tìm thấy luồng thao tác trong phạm vi này.',
            'No action flow found in this scope.',
            'この範囲に操作フローは見つかりませんでした。',
          ),
        );
        return;
      }
      zoomTools.hidden = false;
      const choose = make(chooser, 'select', 'business-actions');
      choose.setAttribute('aria-label', t('sectionActions'));
      const original = make(body, 'div', 'business-original-text');
      original.id = 'business-original-text';
      original.lang = 'ja';
      original.hidden = true;
      const toggle = button(chooser, 'business-original', '原文', t('original'), () => {
        original.hidden = !original.hidden;
        toggle.setAttribute('aria-expanded', String(!original.hidden));
      });
      toggle.setAttribute('aria-controls', original.id);
      toggle.setAttribute('aria-expanded', 'false');
      function showOriginalOption(flow: Flow) {
        const raw = originalLabel(flow);
        const translated = translations.get(raw);
        toggle.hidden =
          !translated ||
          translated === raw ||
          !/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(raw);
        const value = toggle.hidden ? '' : raw;
        if (original.textContent !== value || toggle.hidden) {
          original.hidden = true;
          original.textContent = value;
          toggle.setAttribute('aria-expanded', 'false');
        }
      }
      const index = make(chooser, 'details', 'business-index');
      index.hidden = flows.length < 2;
      const searchLabel = text('Tìm hành động', 'Find an action', '操作を検索');
      const searchToggle = make(index, 'summary', '', String(flows.length));
      icon(searchToggle, 'search');
      searchToggle.title = searchLabel + ' · ' + flows.length;
      searchToggle.setAttribute('aria-label', searchToggle.title);
      const results = make(index, 'div', 'business-matches');
      const search = make(results, 'input', 'business-search');
      search.type = 'search';
      search.maxLength = 160;
      search.placeholder = text(
        'Tên, component hoặc API',
        'Name, component or API',
        '名前、コンポーネント、API',
      );
      search.setAttribute('aria-label', searchLabel);
      const groups = make(results, 'div', 'business-groups');
      const empty = make(
        results,
        'p',
        'section-note',
        text('Không có kết quả', 'No matches', '該当なし'),
      );
      empty.hidden = true;
      index.addEventListener('toggle', () => {
        if (index.open) search.focus({ preventScroll: true });
      });
      index.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && index.open) {
          event.stopPropagation();
          event.preventDefault();
          index.open = false;
          searchToggle.focus();
        }
      });
      const owners = new Map<string, { options: HTMLOptGroupElement; list: HTMLOListElement }>();
      const entries = flows.map((flow, position) => {
        const owner = flow.control?.owner;
        const key = owner ? JSON.stringify([owner.file, owner.start]) : 'automatic';
        const name = owner?.name ?? text('Tự chạy', 'Automatic', '自動実行');
        let group = owners.get(key);
        if (!group) {
          const options = make(choose, 'optgroup', '');
          options.label = name;
          const block = make(groups, 'details', '');
          block.open = true;
          make(block, 'summary', '', name);
          group = { options, list: make(block, 'ol', '') };
          owners.set(key, group);
        }
        const option = make(group.options, 'option', '');
        option.value = String(position);
        const item = make(group.list, 'li', '');
        const link = button(item, '', '', '', () => {
          choose.value = option.value;
          draw();
          index.open = false;
          choose.focus();
        });
        const outcomes = flow.action.effects.filter(
          (e) => e.type === 'api' || e.type === 'navigation',
        );
        if (outcomes[0])
          make(item, 'span', 'section-note', ' → ' + effectText(outcomes[0], language));
        const terms = [
          name,
          flow.control?.label,
          flow.action.label,
          flow.action.handler,
          ...outcomes.map((e) => e.text),
        ].join(' ');
        return { flow, name, option, item, link, terms };
      });
      const filter = () => {
        const query = search.value.trim().toLowerCase();
        for (const { item, terms, link } of entries)
          item.hidden = !(terms + ' ' + link.textContent).toLowerCase().includes(query);
        let found = false;
        for (const { list } of owners.values()) {
          const group = list.closest('details');
          if (!group) continue;
          group.hidden = !list.querySelector('li:not([hidden])');
          if (!group.hidden) found = true;
          if (query) group.open = true;
        }
        empty.hidden = found;
      };
      search.addEventListener('input', filter);
      refreshLabels = (next) => {
        translations = next;
        for (const { flow, name, option, link } of entries) {
          const title = caption(flow);
          option.textContent = (flow.control && flows.length > 1 ? name + ' · ' : '') + title;
          link.textContent = link.title = title;
          link.setAttribute('aria-label', title);
        }
        filter();
        const action = body.querySelector('[data-kind=action]');
        choose.title = choose.selectedOptions[0]?.textContent ?? '';
        const title = action?.querySelector('.business-name');
        const active = flows[Number(choose.value)];
        if (action && title && active) {
          showOriginalOption(active);
          title.textContent = caption(active);
          const label = [t('sectionActions'), active.action.when, title.textContent]
            .filter(Boolean)
            .join(' · ');
          action.setAttribute('aria-label', label);
          action.setAttribute('title', label);
        }
      };
      refreshLabels(translations);
      // Prefer a workflow with a request or outcome branches over a simple field update.
      const primary = flows.findIndex(({ action }) =>
        action.effects.some((e) => e.type === 'api' || e.moment === 'error'),
      );
      const restored = resume ? matchingFlow(flows, resume.action) : -1;
      if (restored >= 0) choose.value = String(restored);
      else if (primary >= 0) choose.value = String(primary);
      const workspace = make(body, 'div', 'business-workspace');
      const viewport = make(workspace, 'div', 'business-viewport');
      viewport.id = 'business-viewport';
      viewport.setAttribute('role', 'region');
      viewport.setAttribute('aria-label', title);
      viewport.tabIndex = 0;
      pan(viewport);
      const graph = make(viewport, 'div', 'business-diagram');
      workspace.append(handle);
      const proof = make(workspace, 'section', 'business-proof');
      proof.setAttribute('aria-label', text('Mã nguồn của bước', 'Step source', '手順のソース'));
      let selectedKey: string | undefined;
      const steps = new Map<
        string,
        { node: HTMLButtonElement; select: (previous?: FlowPosition) => void } | null
      >();
      function clearProof() {
        selectedKey = undefined;
        releaseProof();
        const selected = graph.querySelector<HTMLButtonElement>('[aria-pressed=true]');
        selected?.setAttribute('aria-pressed', 'false');
        handle.hidden = proof.hidden = true;
        proof.replaceChildren();
        return selected;
      }
      function dismiss() {
        const selected = clearProof();
        const collapsed = selected?.closest('details:not([open])');
        const target = collapsed?.querySelector('summary') ?? selected;
        target?.focus({ preventScroll: true });
      }
      let scale = 100;
      const row = zoomTools;
      function zoom(value: number) {
        const next = Math.max(60, Math.min(200, value));
        const ratio = next / scale;
        const center = (viewport.scrollLeft + viewport.clientWidth / 2) * ratio;
        graph.style.zoom = String(next / 100);
        // Zoomed CSS pixels scale the diagram, while 100% tracks the native scrollport.
        graph.style.width = next > 100 ? next + '%' : '100%';
        viewport.scrollLeft = center - viewport.clientWidth / 2;
        viewport.scrollTop *= ratio;
        scale = next;
        smaller.disabled = scale === 60;
        larger.disabled = scale === 200;
        resetScale.textContent = scale + '%';
        const active = graph.querySelector<HTMLElement>('[aria-pressed=true]');
        if (active) revealStep(viewport, active);
      }
      const smaller = button(row, '', '−', text('Thu nhỏ', 'Zoom out', '縮小'), () =>
        zoom(scale - 20),
      );
      const resetScale = button(
        row,
        'business-reset',
        '100%',
        text('Đặt lại tỷ lệ', 'Reset zoom', '倍率を戻す'),
        () => zoom(100),
      );
      const larger = button(row, '', '+', text('Phóng to', 'Zoom in', '拡大'), () =>
        zoom(scale + 20),
      );
      button(
        row,
        'business-expand',
        '⛶',
        text('Phóng to hoặc khôi phục cửa sổ', 'Maximize or restore window', '最大化・元に戻す'),
        expand,
      );
      function step(
        parent: HTMLElement,
        kind: string,
        heading: string,
        name: string,
        ref: SourceReference,
        code: string,
        selection: Pick<NonNullable<ComponentRequest['step']>, 'item' | 'group' | 'index'>,
        guard?: string | null,
        identity?: readonly string[],
      ) {
        const stepKey = JSON.stringify([selection.group, kind, ref, code, guard, identity]);
        const node = button(
          parent,
          'business-step',
          '',
          [heading, guard, name].filter(Boolean).join(' · '),
          () => selectStep(),
        );
        function selectStep(previous?: FlowPosition) {
          releaseProof();
          selectedKey = stepKey;
          dismissProof = dismiss;
          graph.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
          node.setAttribute('aria-pressed', 'true');
          proof.replaceChildren();
          handle.hidden = proof.hidden = false;
          const location =
            ref.file + (ref.start ? ':' + ref.start.line + ':' + ref.start.column : '');
          const line = make(proof, 'div', 'business-location');
          const file = make(line, 'strong', '', location);
          file.title = location;
          file.setAttribute('role', 'status');
          if (open && ref.start) {
            const editor = button(
              line,
              'business-editor',
              '',
              t('openEditor'),
              () => void open(ref),
            );
            icon(editor, 'editor');
          }
          button(
            line,
            'business-close',
            '×',
            text('Đóng khung mã', 'Close code pane', 'コードを閉じる'),
            dismiss,
          );
          const sources = make(proof, 'div', 'business-sources');
          sources.tabIndex = 0;
          if (guard) make(sources, 'p', 'business-guard', t('onlyWhen') + ' ' + guard);
          const content = make(sources, 'div', 'business-code');
          showStepCode(content, language, ref, { code, source: ref });
          let reading: number | undefined;
          let alignedTop = -1;
          sources.addEventListener('scroll', () => {
            // A resize-induced scroll must not become the next reading position.
            if (
              width === sources.clientWidth &&
              height === sources.clientHeight &&
              sources.scrollTop !== alignedTop
            ) {
              reading = readingLine(content);
              alignedTop = -1;
            }
          });
          // Changing the split can wrap source lines and clip the selected step.
          // Limit any extra scrolling to the Inspector body on short screens.
          const outer = workspace.closest('#panel-body');
          let width = -1,
            height = -1,
            outerHeight = -1;
          observer = new ResizeObserver(() => {
            if (!sources.clientWidth || !sources.clientHeight) return;
            const resized = width !== sources.clientWidth || height !== sources.clientHeight;
            if (resized) {
              width = sources.clientWidth;
              height = sources.clientHeight;
              revealStep(viewport, node);
              revealStepLine(content, reading);
              alignedTop = sources.scrollTop;
            }
            if (!outer || (!resized && outerHeight === outer.clientHeight)) return;
            outerHeight = outer.clientHeight;
            const panelBox = outer.getBoundingClientRect(),
              box = workspace.getBoundingClientRect();
            if (box.bottom > panelBox.bottom && box.top > panelBox.top)
              outer.scrollTop += Math.min(box.bottom - panelBox.bottom + 3, box.top - panelBox.top);
          });
          observer.observe(sources);
          if (outer) observer.observe(outer);
          if (!previewStep) return;
          const request = { snapshot: requestId, ...selection };
          const expandBlock = async (expand: number) =>
            (await previewStep({ ...request, expand }))[0];
          void previewStep(request).then(([primary, ...related]) => {
            if (!primary || !content.isConnected) return;
            stepPreview(content, language, ref, primary, () => expandBlock(0), previous);
            for (const [index, snippet] of related.entries()) {
              const details = make(sources, 'details', 'business-related');
              details.open = previous?.related[index] ?? selection.group === 'action';
              const { source } = snippet;
              make(
                details,
                'summary',
                '',
                text('Code liên quan', 'Related code', '関連コード') +
                  ' · ' +
                  source.file +
                  (source.start ? ':' + source.start.line : ''),
              );
              stepPreview(make(details, 'div', ''), language, undefined, snippet, () =>
                expandBlock(index + 1),
              );
            }
          });
        }
        steps.set(stepKey, steps.has(stepKey) ? null : { node, select: selectStep });
        node.dataset['kind'] = kind;
        node.setAttribute('aria-pressed', 'false');
        icon(make(node, 'small', '', heading), kind);
        if (guard) make(node, 'span', 'business-guard', t('onlyWhen') + ' ' + guard);
        make(node, 'span', 'business-name', name);
      }
      function draw() {
        choose.title = choose.selectedOptions[0]?.textContent ?? '';
        const flow = flows[Number(choose.value)];
        if (!flow) return;
        showOriginalOption(flow);
        clearProof();
        steps.clear();
        graph.replaceChildren();

        const { action, control } = flow;
        const item = items.indexOf(control ?? action);
        const count = (control?.visible.length ?? 0) + (control?.disabled.length ?? 0);
        const conditions =
          count >= 3 ? make(graph, 'details', 'business-group business-conditions') : null;
        if (conditions)
          make(conditions, 'summary', '', text('Điều kiện', 'Conditions', '条件') + ' · ' + count);
        const gates = make(conditions ?? graph, 'div', 'business-gates');
        for (const group of ['visible', 'disabled'] as const) {
          const guards = control?.[group] ?? [];
          if (!guards.length) continue;
          const column = make(gates, 'div', 'business-column');
          const heading =
            group === 'visible'
              ? text('Hiển thị khi', 'Shown when', '表示条件')
              : text('Bị khóa khi', 'Disabled when', '無効条件');
          for (const guard of guards)
            step(
              column,
              group,
              heading,
              describeGuard(guard.expression, language, true, guard.notes),
              guard.source,
              guard.expression,
              { item, group, index: guards.indexOf(guard) },
            );
        }
        if (!gates.childElementCount) gates.remove();
        step(
          graph,
          'action',
          t('sectionActions'),
          caption(flow),
          action.source,
          action.handler,
          { item, group: 'action', index: 0 },
          action.when,
        );
        function phase(parent: HTMLElement, moment: ComponentEffect['moment']) {
          const effects = effectGroups(action.effects, moment);
          if (!effects.length) return;
          const col = make(parent, 'div', 'business-column');
          col.dataset['moment'] = moment;
          if (moment !== 'start')
            icon(make(col, 'strong', 'business-phase', t(phases[moment])), moment);
          for (const group of effects) {
            const folded =
              group.length > 1 ? make(col, 'details', 'business-group business-setup') : null;
            if (folded)
              make(
                folded,
                'summary',
                '',
                text(
                  'Chuẩn bị xử lý · ' + group.length + ' bước',
                  'Preparation · ' + group.length + ' steps',
                  '準備 · ' + group.length + ' ステップ',
                ),
              );
            for (const { effect, index } of group)
              step(
                folded ?? col,
                effect.type,
                t(types[effect.type]),
                effectText(effect, language),
                effect.source,
                effect.code ?? effect.text,
                { item, group: 'effect', index },
                effect.when,
                [effect.text, effect.moment],
              );
          }
        }
        phase(graph, 'start');
        const branches = make(graph, 'div', 'business-branches');
        phase(branches, 'after');
        phase(branches, 'error');
        if (!branches.childElementCount) branches.remove();
        phase(graph, 'always');
        if (!action.effects.length)
          make(graph, 'p', 'section-note', label(language, 'unknown') + ' · ' + t('none'));
        if (action.limited) make(graph, 'p', 'section-note', t('partialAnalysis'));
        viewport.scrollTop = 0;
        viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
      }
      choose.addEventListener('change', draw);
      draw();
      const groupsInDiagram = () => [
        ...graph.querySelectorAll<HTMLDetailsElement>('details.business-group'),
      ];
      capture = () => {
        const active = flows[Number(choose.value)];
        if (!active) return;
        const block = proof.querySelector<HTMLElement>('.business-code');
        return {
          source: selectionSource,
          requestId,
          scope: scope.value,
          action: actionKey(active),
          step: selectedKey,
          scale,
          left: viewport.scrollLeft,
          top: viewport.scrollTop,
          groups: groupsInDiagram().map((group) => group.open),
          expanded: !!block?.querySelector('[aria-expanded=true]'),
          line: block ? readingLine(block) : undefined,
          related: [...proof.querySelectorAll<HTMLDetailsElement>('.business-related')].map(
            (group) => group.open,
          ),
        };
      };
      if (resume && restored >= 0) {
        const sameRequest = resume.requestId === requestId;
        const target = resume.step ? steps.get(resume.step) : undefined;
        if (sameRequest)
          groupsInDiagram().forEach((group, i) => {
            group.open = resume.groups[i] ?? false;
          });
        zoom(resume.scale);
        if (target && (sameRequest || unambiguous)) {
          const group = target.node.closest('details.business-group');
          if (group instanceof HTMLDetailsElement) group.open = true;
          target.select(sameRequest ? resume : undefined);
        }
        viewport.scrollLeft = resume.left;
        viewport.scrollTop = resume.top;
        if (target && !proof.hidden) revealStep(viewport, target.node);
      }
    }
    scope.addEventListener('change', () => renderScope());
    renderScope(saved);
    const batch = snapshot.items.find((item) => item.kind === 'scope');
    const observed = batch
      ? [
          t(batch.reused ? 'fresh' : 'miss'),
          new Date(batch.observedAt).toLocaleTimeString(language),
        ]
      : [];
    const provenance = make(root, 'details', 'business-info');
    make(provenance, 'summary', '', text('Cách đọc sơ đồ', 'Diagram guide', '図の見方'));
    make(
      provenance,
      'p',
      'section-note',
      [
        text(
          'Chọn bước để xem mã. Kéo nền để di chuyển.',
          'Select a step to view its code. Drag to pan.',
          '手順を選択するとコードが表示されます。背景をドラッグして移動できます。',
        ),
        t('sourceOnly'),
        ...observed,
      ].join(' · '),
    );
  }
  return { update, reset, section, closeProof, resize };
}

/** Keep the file-local findings below the separate, call-site scoped action path. */
export function createActionEvidence(
  parent: HTMLElement,
  open: ((source: SourceReference) => Promise<void>) | undefined,
) {
  const root = make(parent, 'section', 'action-evidence');
  parent.querySelector('.inspection-filters')?.before(root);
  let stamp = '';
  return (
    language: DisplayLanguage,
    metadata: ElementMetadata | null,
    snapshot: ComponentSnapshot | null,
    inspection: InspectionSnapshot | null,
  ) => {
    const mapping = metadata?.mapping;
    const stale = inspection?.analysis.state === 'STALE';
    const key = [
      language,
      mapping?.status === 'VERIFIED' && mapping.elementId,
      metadata?.redacted,
      snapshot?.requestId,
      snapshot?.version,
      stale,
    ].join('|');
    if (key === stamp) return;
    stamp = key;
    root.replaceChildren();
    root.hidden = true;
    if (
      stale ||
      metadata?.redacted ||
      mapping?.status !== 'VERIFIED' ||
      snapshot?.state !== 'READY'
    )
      return;
    const flows = businessFlows(snapshot.items, mapping.source, false);
    if (!flows.length) return;
    root.hidden = false;
    const { t } = words(language);
    make(root, 'h3', '', t('Đường gọi trong mã', 'Static call path', 'ソース上の呼び出し経路'));
    if (snapshot.candidates > 1)
      make(
        root,
        'p',
        'section-note',
        label(language, 'ambiguousPlace').replace('{count}', String(snapshot.candidates)),
      );
    if (snapshot.limited || snapshot.completion === 'partial')
      make(root, 'p', 'section-note', label(language, 'partialAnalysis'));
    const row = (name: string, source: SourceReference) => {
      const line = make(root, 'div', 'flow-step');
      make(line, 'code', '', name);
      const ref =
        source.file + (source.start ? ':' + source.start.line + ':' + source.start.column : '');
      if (open && source.start) {
        const link = make(line, 'button', 'source-link', ref);
        link.type = 'button';
        link.addEventListener('click', () => void open(source));
      } else make(line, 'div', 'section-note', ref);
    };
    const scope = snapshot.items.find((item) => item.kind === 'scope');
    make(
      root,
      'p',
      'section-note',
      [
        label(language, 'sourceOnly'),
        scope && label(language, scope.reused ? 'fresh' : 'miss'),
        scope && new Date(scope.observedAt).toLocaleTimeString(language),
      ]
        .filter(Boolean)
        .join(' · '),
    );
    for (const { action, control } of flows) {
      for (const kind of ['visible', 'disabled'] as const) {
        for (const gate of control?.[kind] ?? []) {
          const title =
            kind === 'visible'
              ? t('Hiển thị khi', 'Shown when', '表示条件')
              : t('Bị khóa khi', 'Disabled when', '無効条件');
          row([title, gate.expression, ...gate.notes].join(' · '), gate.source);
        }
      }
      row(
        [control?.owner.name, action.event, action.handler, action.when]
          .filter(Boolean)
          .join(' · '),
        action.source,
      );
      const seen = new Set<string>();
      for (const effect of action.effects) {
        for (const step of effect.via ?? []) {
          const id = JSON.stringify(step.source);
          if (!seen.has(id)) row(step.name, step.source);
          seen.add(id);
        }
        row(
          [
            effect.inferred
              ? label(language, 'inferred')
              : effect.type === 'unknown' || effect.type === 'call'
                ? label(language, 'unknown')
                : label(language, phases[effect.moment]),
            effect.when,
            effect.text,
            effect.payload,
            ...effect.affects,
          ]
            .filter(Boolean)
            .join(' · '),
          effect.source,
        );
        for (const item of effect.derived ?? [])
          row(t('Phụ thuộc', 'Depends on state', '依存関係') + ' · ' + item.name, item.source);
      }
      if (!action.effects.length || action.limited)
        make(
          root,
          'p',
          'section-note',
          label(language, 'unknown') + ' · ' + label(language, 'partialAnalysis'),
        );
    }
  };
}
