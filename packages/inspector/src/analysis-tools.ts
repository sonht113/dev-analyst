import type {
  ComponentAction,
  QaDraft,
  ComponentControl,
  ComponentItem,
  SourceReference,
} from '@devanalyst/core';
import { label, type DisplayLanguage } from './inspection-strings.js';

import {
  qaCases,
  exportCases,
  caseContent,
  words,
  outcomes,
  actionText,
  effectText,
  describeGuard,
  type QaCase,
} from './qa-cases.js';
export { qaCases, exportCases } from './qa-cases.js';
export type Tool = 'controls' | 'qa' | 'flow' | 'impact';
export interface ToolOptions {
  readonly draft?: (index: number, language: DisplayLanguage) => Promise<QaDraft>;
  readonly aiState?: () => string;
  readonly copy?: (text: string) => void;
  readonly openSource?: (source: SourceReference) => Promise<string>;
}
const labels = {
  en: {
    controls: 'Visibility',
    qa: 'QA cases',
    flow: 'Business flow',
    impact: 'API impact',
    visible: 'Shown when',
    disabled: 'Disabled / restricted when',
    none: 'No explicit guard found',
    empty: 'No matching evidence in this scope.',
    files: 'Analyzed files',
    search: 'Filter by method or endpoint',
    next: 'Possible separate action',
    start: 'Start',
    after: 'After await / success callback',
    error: 'Error branch',
    always: 'Both outcomes',
    event: 'Action',
    given: 'Preconditions',
    expect: 'Expected',
    source: 'Source',
    hidden: 'Hidden',
    shown: 'Visible',
    restricted: 'Restricted',
    enabled: 'No explicit restriction',
    boundary: 'Boundary',
    copy: 'Copy',
    partial: 'Partial',
    static: 'Source only · runtime values and execution unknown',
    scope: 'Recent analyses in this tab, including imported files. Other screens may be missing.',
    manual: 'Suggested cases · check assumptions against requirements.',
  },
  vi: {
    controls: 'Ẩn / khóa',
    qa: 'Ca kiểm thử',
    flow: 'Luồng nghiệp vụ',
    impact: 'Ảnh hưởng API',
    visible: 'Hiện khi',
    disabled: 'Khóa / hạn chế khi',
    none: 'Chưa thấy điều kiện tường minh',
    empty: 'Chưa tìm thấy bằng chứng trong phạm vi này.',
    files: 'File đã phân tích',
    search: 'Lọc theo phương thức hoặc đường dẫn',
    next: 'Thao tác riêng có thể tiếp nối',
    start: 'Bắt đầu',
    after: 'Sau await / callback thành công',
    error: 'Nhánh lỗi',
    always: 'Cả hai nhánh',
    event: 'Thao tác',
    given: 'Điều kiện',
    expect: 'Kỳ vọng',
    source: 'Nguồn',
    hidden: 'Ẩn',
    shown: 'Hiện',
    restricted: 'Bị hạn chế',
    enabled: 'Không thấy hạn chế tường minh',
    boundary: 'Biên',
    copy: 'Sao chép',
    partial: 'Chưa đầy đủ',
    static: 'Theo mã nguồn · chưa biết giá trị và kết quả khi chạy',
    scope:
      'Các lần phân tích gần đây trong tab này, gồm cả file được import. Có thể thiếu màn hình khác.',
    manual: 'Ca gợi ý · đối chiếu giả định với yêu cầu nghiệp vụ.',
  },
  ja: {
    controls: '表示・制限',
    qa: 'テストケース',
    flow: '業務フロー',
    impact: 'API 影響範囲',
    visible: '表示条件',
    disabled: '無効・制限条件',
    none: '明示的な条件なし',
    empty: 'この範囲に該当する根拠はありません。',
    files: '解析したファイル',
    search: 'メソッドまたはパスで検索',
    next: '次の操作の候補',
    start: '開始',
    after: 'await 後・成功時',
    error: 'エラー時',
    always: '両方',
    event: '操作',
    given: '前提条件',
    expect: '期待結果',
    source: 'ソース',
    hidden: '非表示',
    shown: '表示',
    restricted: '制限あり',
    enabled: '明示的な制限なし',
    boundary: '境界',
    copy: 'コピー',
    partial: '一部のみ',
    static: 'ソースのみ。実行時の値と結果は不明です。',
    scope: 'このタブの最近の解析とインポート先のみ。他の画面が含まれない場合があります。',
    manual: '候補です。要件と照合してください。',
  },
};
const location = (s: SourceReference) =>
  s.file + (s.start ? ':' + s.start.line + ':' + s.start.column : '');
const title = (c: ComponentControl) => c.owner.name + ' · ' + c.label;
const expected = (e: ComponentAction['effects'][number]) =>
  [e.text, e.payload, e.goesTo].filter(Boolean).join(' → ');

export function matchesApi(api: string, query: string): boolean {
  const normalize = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/\$\{[^}]+\}|:[\w-]+/g, ':_');
  return normalize(api).includes(normalize(query));
}

export function toolBar(
  container: HTMLElement,
  language: DisplayLanguage,
  current: Tool | null,
  choose: (next: Tool | null) => void,
) {
  const bar = document.createElement('div');
  bar.className = 'analysis-tools';
  for (const key of ['controls', 'qa', 'flow', 'impact'] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = labels[language][key];
    button.dataset['tool'] = key;
    button.dataset['focus'] = key;
    button.setAttribute('aria-pressed', String(current === key));
    button.addEventListener('click', () => choose(key === current ? null : key));
    bar.append(button);
  }
  container.append(bar);
}

export function showTool(
  container: HTMLElement,
  language: DisplayLanguage,
  tool: Tool,
  items: readonly ComponentItem[],
  options: ToolOptions,
  filter: { query: string; cases?: { observed: string; data: ReturnType<typeof qaCases> } },
  selectedControl: SourceReference | null = null,
) {
  const t = labels[language],
    w = words(language);
  function node<K extends keyof HTMLElementTagNameMap>(
    parent: HTMLElement,
    tag: K,
    text = '',
    style = '',
  ) {
    const el = document.createElement(tag);
    el.className = style;
    el.textContent = text;
    parent.append(el);
    return el;
  }
  const root = node(container, 'div', '', 'analysis-results');
  root.dataset['result'] = tool;
  const scope = items.filter((i) => i.kind === 'scope');
  const stamp = (batch: (typeof scope)[number]) =>
    batch.observedAt + ' · ' + (batch.reused ? label(language, 'fresh') : 'AST');
  node(root, 'p', t.static, 'section-note');
  if (tool !== 'impact' && scope[0]) node(root, 'p', stamp(scope[0]), 'section-note');
  const status = node(root, 'div', '', 'section-note');
  status.setAttribute('role', 'status');
  function source(parent: HTMLElement, s: SourceReference) {
    if (!options.openSource || !s.start) {
      node(parent, 'span', location(s), 'section-note');
      return;
    }
    const link = node(parent, 'button', location(s), 'component-link');
    link.type = 'button';
    link.title = label(language, 'openEditor');
    link.addEventListener('click', () => {
      void options.openSource?.(s).then(
        (message) => {
          status.textContent = message;
        },
        () => {
          status.textContent = label(language, 'unavailable');
        },
      );
    });
  }
  function group(parent: HTMLElement, name: string, open = false) {
    const details = node(parent, 'details');
    details.open = open;
    node(details, 'summary', name);
    return details;
  }
  const controls = items.filter((c) => c.kind === 'control');
  if (tool === 'impact') {
    const impacts = items.filter((c) => c.kind === 'impact');
    node(
      root,
      'p',
      w.t(
        'Khi API thay đổi, hãy kiểm tra lại các màn hình và thao tác bên dưới. Tìm theo đường dẫn hoặc phương thức, rồi mở kết quả để xem điều kiện gọi.',
        'When an API changes, retest the screens and actions below. Filter by method or path and expand a match to inspect its conditions.',
        'API 変更時の再テスト対象です。メソッドやパスで絞り込み、条件を確認できます。',
      ),
    );
    node(root, 'p', t.scope, 'section-note');
    const files = group(root, t.files + ' · ' + scope.reduce((n, s) => n + s.files.length, 0));
    for (const batch of scope)
      for (const file of batch.files) node(files, 'p', file + ' · ' + stamp(batch), 'section-note');
    const input = node(root, 'input');
    input.type = 'search';
    input.maxLength = 320;
    input.value = filter.query;
    input.placeholder = 'PATCH /api/orders/:id';
    input.setAttribute('aria-label', t.search);
    input.dataset['focus'] = 'api-filter';
    const results = node(root, 'div');
    const render = () => {
      filter.query = input.value;
      const matches = impacts.filter((i) => matchesApi(i.api, input.value));
      results.replaceChildren();
      const actions = matches.filter((m) => m.relation === 'action');
      const data = matches.filter((m) => m.relation === 'data');
      const calls = w.t(
        'Thao tác có thể gọi API',
        'Actions that may call the API',
        'API 呼び出し候補',
      );
      const consumers = w.t(
        'Nơi có thể dùng dữ liệu',
        'Possible data consumers',
        'データの利用候補',
      );
      status.textContent = matches.length
        ? calls + ' · ' + actions.length + ' / ' + consumers + ' · ' + data.length
        : t.empty;
      for (const relation of ['action', 'data'] as const) {
        const list = relation === 'action' ? actions : data;
        if (!list.length) continue;
        const section = group(
          results,
          (relation === 'action' ? calls : consumers) + ' · ' + list.length,
          relation === 'action' || !actions.length,
        );
        if (relation === 'data')
          node(
            section,
            'p',
            w.t(
              'Kiểm tra cách hiển thị khi dữ liệu trả về thay đổi. Các thành phần này có thể chỉ nhận dữ liệu qua props hoặc state.',
              'Check rendering if the response changes. Data may arrive through props or state.',
              '応答変更時の表示を確認します。データは props や state 経由の場合もあります。',
            ),
            'section-note',
          );
        for (const match of list) {
          const row = group(
            section,
            match.api +
              ' · ' +
              [...match.ancestors, match.owner].map((c) => c.name).join(' → ') +
              ' · ' +
              match.trigger.split(' · ')[0],
            list.length <= 4,
          );
          node(
            row,
            'p',
            (match.api.startsWith('?') ? 'UNKNOWN' : 'INFERRED') + ' · ' + match.trigger,
          );
          if (match.when) node(row, 'code', match.when, 'long');
          for (const ancestor of match.ancestors) {
            const line = node(row, 'p', ancestor.name + ' ', 'section-note');
            source(line, { file: ancestor.file, start: ancestor.start, end: null });
          }
          source(row, match.origin);
          row.append(' → ');
          source(row, match.source);
        }
      }
    };
    input.addEventListener('input', render);
    render();
    return;
  }
  if (tool === 'qa') {
    const observed = scope[0]?.observedAt ?? '';
    if (
      !filter.cases ||
      filter.cases.observed !== observed ||
      filter.cases.data.language !== language
    ) {
      filter.cases = { observed, data: qaCases(controls, language) };
    }
    const data = filter.cases.data;
    if (!data.cases.length) {
      status.textContent = t.empty;
      return;
    }
    node(
      root,
      'p',
      t.manual + ' · ' + data.cases.length + (data.cases.length === 200 ? ' · ' + t.partial : ''),
      'section-note',
    );
    node(root, 'p', w.manual, 'section-note');
    const bar = node(root, 'div', '', 'analysis-tools');
    for (const format of ['Markdown', 'TSV'] as const) {
      const copy = node(bar, 'button', t.copy + ' ' + (format === 'TSV' ? 'Excel (TSV)' : format));
      copy.type = 'button';
      copy.disabled = !options.copy;
      copy.addEventListener('click', () => options.copy?.(exportCases(data, format)));
    }
    const progress = node(root, 'p', '', 'section-note');
    progress.setAttribute('role', 'status');
    const count = () => {
      progress.textContent = w.states
        .map((state, i) => state + ' ' + data.cases.filter((row) => row.state === i).length)
        .join(' · ');
    };
    count();
    const enabled = options.draft && options.aiState?.() === 'ready';
    if (!enabled)
      node(
        root,
        'p',
        options.aiState?.() === 'off'
          ? label(language, 'aiStatusOff')
          : w.t(
              'AI chưa sẵn sàng. Vẫn có thể kiểm thử thủ công.',
              'AI is not ready. Manual cases remain available.',
              'AI は未接続です。手動テストは可能です。',
            ),
        'section-note',
      );
    function renderCase(row: QaCase, index: number, first: boolean) {
      const details = group(root, '', first);
      details.dataset['case'] = row.id;
      const heading = details.querySelector('summary');
      const body = node(details, 'div');
      const paint = () => {
        const draft = caseContent(row);
        if (heading)
          heading.textContent = row.id + ' · ' + draft.title + ' · ' + w.states[row.state];
        body.replaceChildren();
        if (row.useDraft) node(body, 'p', w.suggestion + ' · INFERRED', 'section-note');
        node(body, 'span', w.given, 'case-field');
        node(body, 'p', draft.given);
        node(body, 'span', w.steps, 'case-field');
        const list = node(body, 'ol');
        for (const step of draft.steps) node(list, 'li', step);
        node(body, 'span', w.expected, 'case-field');
        node(body, 'p', draft.expected);
      };
      paint();
      const result = node(details, 'label', w.actual, 'case-field');
      const actual = node(result, 'textarea');
      actual.value = row.actual;
      actual.maxLength = 500;
      actual.rows = 2;
      actual.autocomplete = 'off';
      actual.addEventListener('input', () => {
        row.actual = actual.value;
      });
      const statusLabel = node(details, 'label', w.status, 'case-status');
      const select = node(statusLabel, 'select');
      w.states.forEach((name, index) => {
        node(select, 'option', name).value = String(index);
      });
      select.selectedIndex = row.state;
      select.addEventListener('change', () => {
        row.state = select.selectedIndex;
        paint();
        count();
      });
      const proof = group(details, w.evidence);
      node(proof, 'code', row.evidence || row.control.label, 'long');
      const refs = new Map(row.refs.map((s) => [location(s), s]));
      for (const ref of refs.values()) source(node(proof, 'div'), ref);
      if (enabled) {
        const actions = node(details, 'div', '', 'case-actions');
        const ai = node(actions, 'button');
        ai.type = 'button';
        const feedback = node(details, 'p', w.notice, 'section-note');
        feedback.setAttribute('role', 'status');
        function updateLabel() {
          ai.textContent = row.rewrite ? (row.useDraft ? w.original : w.use) : w.ai;
        }
        updateLabel();
        ai.addEventListener('click', async () => {
          if (row.rewrite) {
            row.useDraft = !row.useDraft;
            updateLabel();
            paint();
            return;
          }
          if (!options.draft) return;
          const buttons = root.querySelectorAll<HTMLButtonElement>('.case-actions button');
          buttons.forEach((b) => {
            b.disabled = true;
          });
          feedback.textContent = label(language, 'loading');
          try {
            const rewrite = await options.draft(index, language);
            row.rewrite = rewrite;
            row.useDraft = true;
            paint();
            updateLabel();
            feedback.textContent = w.suggestion;
          } catch (error: unknown) {
            feedback.textContent =
              label(language, 'unavailable') +
              ' · ' +
              (error instanceof Error && /^[A-Z_]{1,64}$/.test(error.message)
                ? error.message
                : 'UNKNOWN');
          } finally {
            buttons.forEach((b) => {
              b.disabled = false;
            });
          }
        });
      }
    }
    // Keep original case indexes for AI draft requests and exported IDs.
    const ordered = data.cases.map((row, index) => {
      const { file, start } = row.control.source;
      const matches =
        selectedControl?.start &&
        file === selectedControl.file &&
        start?.line === selectedControl.start.line &&
        start.column === selectedControl.start.column;
      return { row, index, priority: matches ? 0 : 1 };
    });
    ordered.sort((a, b) => a.priority - b.priority);
    ordered.forEach(({ row, index }, position) => renderCase(row, index, position === 0));
    return;
  }
  function summary(parent: HTMLElement, c: ComponentControl) {
    if (!c.action) return;
    const flow = node(parent, 'div', '', 'case-summary');
    node(flow, 'strong', actionText(c.action, c.label, language));
    const guard = [
      ...c.visible.map((g) => describeGuard(g.expression, language, true, g.notes)),
      ...c.disabled.map((g) => describeGuard(g.expression, language, false, g.notes)),
    ];
    if (guard.length) node(flow, 'p', w.given + ' · ' + guard.join(' · '));
    if (c.action.when)
      node(
        flow,
        'p',
        c.action.when.length > 64
          ? w.t(
              'Handler còn kiểm tra điều kiện bổ sung. Xem chi tiết kỹ thuật.',
              'The handler has an additional guard. See technical details.',
              '追加条件は技術詳細を参照。',
            )
          : describeGuard(c.action.when, language),
        'section-note',
      );
    const paths = outcomes(c.action, language);
    if (!paths.length) node(flow, 'p', 'UNKNOWN');
    for (const path of paths) {
      const phase = node(flow, 'div', '', 'phase');
      phase.dataset['moment'] = path.moment;
      node(phase, 'p', path.name, 'phase-title');
      let previous: string | null = null;
      for (const effect of path.effects) {
        if (effect.when && effect.when !== previous)
          node(phase, 'p', describeGuard(effect.when, language), 'section-note');
        previous = effect.when;
        node(phase, 'p', effectText(effect, language));
      }
    }
  }
  function steps(parent: HTMLElement, a: ComponentAction) {
    const start = node(parent, 'div', '', 'phase');
    node(start, 'p', a.event + ' → ' + a.handler);
    source(start, a.source);
    if (a.when) node(start, 'code', a.when, 'long');
    if (a.limited) node(start, 'p', t.partial, 'section-note');
    if (!a.effects.length) node(start, 'p', 'UNKNOWN');
    let last: string[] = [];
    for (const effect of a.effects) {
      const row = node(parent, 'div', '', 'phase');
      row.dataset['moment'] = effect.moment;
      const via = effect.via ?? [];
      for (const [i, fn] of via.entries()) {
        if (last[i] === location(fn.source)) continue;
        node(row, 'strong', '↳ ' + fn.name + ' ');
        source(row, fn.source);
      }
      last = via.map((fn) => location(fn.source));
      node(
        row,
        'p',
        t[effect.moment] +
          ' · ' +
          effect.type +
          ' · ' +
          (effect.inferred
            ? 'INFERRED'
            : ['unknown', 'call'].includes(effect.type) || effect.text.startsWith('?')
              ? 'UNKNOWN'
              : effect.text.includes('${')
                ? 'INFERRED'
                : 'VERIFIED'),
        'phase-title',
      );
      if (effect.when) node(row, 'code', effect.when, 'long');
      node(row, 'code', expected(effect), 'long');
      if (effect.response) node(row, 'p', '→ ' + effect.response);
      source(row, effect.source);
    }
  }
  let remainingLinks = 60;
  function draw(control: ComponentControl, parent: HTMLElement, open: boolean, follow: boolean) {
    const details = group(parent, title(control), open);
    if (tool === 'flow') summary(details, control);
    const facts = tool === 'flow' ? group(details, w.technical) : details;
    source(facts, control.source);
    if (!control.visible.length && !control.disabled.length && tool === 'controls')
      node(details, 'p', t.none, 'section-note');
    for (const [text, gates, op] of [
      [t.visible, control.visible, ' && '],
      [t.disabled, control.disabled, ' || '],
    ] as const) {
      if (!gates.length) continue;
      node(
        facts,
        'strong',
        text + ' · ' + gates.map((g) => '(' + g.expression + ')').join(op),
        'long',
      );
      for (const g of gates) {
        const line = node(facts, 'p', '', 'section-note');
        node(line, 'code', g.expression);
        line.append(' ');
        source(line, g.source);
        if (g.notes.length) node(facts, 'p', g.notes.join(' · '), 'section-note');
      }
    }
    if (tool !== 'flow' || !control.action) return;
    steps(facts, control.action);
    if (!follow) return;
    // Clearing state or finishing a request is not evidence for opening another control.
    const keys = new Set(
      control.action.effects.flatMap((e) =>
        e.stateKey &&
        e.moment === 'start' &&
        !/\(\s*(?:false|null|undefined|0|\[\]|''|""|…)\s*\)$/.test(e.text)
          ? [e.stateKey]
          : [],
      ),
    );
    if (!keys.size) return;
    let links = 0;
    for (const next of controls) {
      if (
        next === control ||
        !next.action ||
        !next.visible.some(
          (g) => g.stateKey && !g.expression.startsWith('!') && keys.has(g.stateKey),
        ) ||
        control.visible.some((g) => g.stateKey && keys.has(g.stateKey))
      )
        continue;
      if (links >= 8 || remainingLinks <= 0) {
        node(details, 'p', t.partial, 'section-note');
        break;
      }
      links++;
      remainingLinks--;
      node(details, 'p', 'INFERRED · ' + t.next, 'section-note');
      draw(next, details, false, false);
    }
  }
  const local = controls.filter((c) => !c.related && (tool === 'controls' || c.action));
  local.forEach((c, i) => draw(c, root, i < 2, true));
  const hooks = items.filter((i) => i.kind === 'action');
  if (tool === 'flow') for (const a of hooks) steps(group(root, a.event + ' ' + a.target), a);
  if (!local.length && (tool !== 'flow' || !hooks.length)) status.textContent = t.empty;
}
