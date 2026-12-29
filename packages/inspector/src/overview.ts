import type { ComponentControl, ComponentItem, SourceReference } from '@devanalyst/core';
import type { ComponentSnapshot } from './component-client.js';
import type { InspectionSnapshot } from './inspection-client.js';
import type { ElementMetadata } from './metadata.js';
import {
  label,
  findingTitle,
  stepLabels,
  confidenceText,
  type DisplayLanguage,
} from './inspection-strings.js';
import { describeGuard, doubtOf, words } from './qa-cases.js';

type Kind = 'button' | 'field' | 'select' | 'link' | 'table' | 'text' | 'component';
export interface OverviewContext {
  kind: Kind;
  state: 'disabled' | 'enabled' | 'readonly' | 'aria' | null;
  facts: ComponentSnapshot | null;
}

export function overviewKind(tag: string, role: string | undefined, root: boolean): Kind {
  if (tag === 'button' || role === 'button') return 'button';
  if (tag === 'a' || role === 'link') return 'link';
  if (tag === 'select') return 'select';
  if (tag === 'input' || tag === 'textarea') return 'field';
  if (tag === 'table' || role === 'table' || role === 'grid') return 'table';
  if (/^(span|p|h[1-6]|strong|em|label|small|td|th|code)$/.test(tag)) return 'text';
  return root || ['section', 'main', 'form', 'article', 'ul', 'ol', 'nav'].includes(tag)
    ? 'component'
    : 'text';
}

/** Only the exact JSX opening may supply a selected control's requirements and effects. */
export function controlsAt(
  items: readonly ComponentItem[],
  source: SourceReference,
): ComponentControl[] {
  const start = source.start;
  return items.filter(
    (item): item is ComponentControl =>
      item.kind === 'control' &&
      !item.related &&
      !!start &&
      item.source.file === source.file &&
      item.source.start?.line === start.line &&
      item.source.start.column === start.column,
  );
}

function add<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  text = '',
  cls = '',
) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = text;
  parent.append(node);
  return node;
}

export function renderOverview(
  parent: HTMLElement,
  context: OverviewContext | null,
  metadata: ElementMetadata | null,
  inspection: InspectionSnapshot | null,
  language: DisplayLanguage,
  open: ((ref: SourceReference) => Promise<void>) | undefined,
) {
  const { t } = words(language);
  parent.hidden = true;
  const expanded =
    parent.querySelector('details[open]') !== null &&
    parent.dataset['element'] ===
      (metadata?.mapping.status === 'VERIFIED' ? metadata.mapping.elementId : '');
  const root = parent.getRootNode();
  const focus =
    root instanceof ShadowRoot &&
    root.activeElement instanceof HTMLElement &&
    parent.contains(root.activeElement)
      ? root.activeElement.dataset['ref']
      : undefined;
  parent.replaceChildren();
  if (!context || !metadata || metadata.mapping.status !== 'VERIFIED') return;
  const { kind, state, facts } = context;
  parent.dataset['element'] = metadata.mapping.elementId;
  parent.dataset['kind'] = kind;
  const items = facts?.state === 'READY' ? facts.items : [];
  const selected = controlsAt(items, metadata.mapping.source);
  const control = selected[0];
  const analysis = inspection?.analysis.state === 'READY' ? inspection.analysis.items : [];
  const heading = (text: string) => add(parent, 'h4', text);
  function ref(node: HTMLElement, source: SourceReference | null | undefined) {
    if (!source?.start) return;
    const location = source.file + ':' + source.start.line;
    const link = add(
      node,
      open ? 'button' : 'small',
      location.slice(location.lastIndexOf('/') + 1),
      'overview-ref',
    );
    link.title = location + ':' + source.start.column;
    if (link instanceof HTMLButtonElement && open) {
      link.type = 'button';
      link.dataset['ref'] = link.title;
      link.setAttribute('aria-label', label(language, 'openSource') + ' · ' + link.title);
      link.onclick = () => void open(source);
      if (focus === link.title) link.dataset['restore'] = '';
    }
  }
  function line(name: string, value: string, source?: SourceReference | null, container = parent) {
    const row = add(container, 'div', '', 'overview-line');
    if (name) add(row, 'span', name);
    add(row, 'code', value);
    ref(row, source);
  }
  if (state) {
    const row = add(parent, 'div', '', 'overview-state');
    row.dataset['state'] = state;
    row.setAttribute('role', 'status');
    add(row, 'span', t('Trạng thái', 'Status', 'ページ上の状態'));
    add(
      row,
      'strong',
      state === 'disabled'
        ? t('Đang khóa', 'Disabled', '無効')
        : state === 'readonly'
          ? t('Chỉ đọc', 'Read-only', '読み取り専用')
          : state === 'aria'
            ? 'aria-disabled="true"'
            : t('Đang bật', 'Enabled', '有効'),
    );
  }
  if (control?.bindings?.length) {
    heading(
      kind === 'select'
        ? t('Giá trị và tùy chọn trong mã', 'Binding and options', 'バインドと選択肢')
        : t('Liên kết và ràng buộc trong mã', 'Binding and validation', 'バインドと入力条件'),
    );
    for (const b of control.bindings)
      line(
        b.name === 'options'
          ? t('Nguồn tùy chọn', 'Options from', '選択肢の取得元')
          : b.name === 'staticOptions'
            ? t('Tùy chọn tĩnh', 'Static options', '固定の選択肢')
            : b.name,
        b.expression,
        b.source,
      );
  }
  const rawRules = new Set<string>();
  if (control?.disabled.length) {
    heading(
      kind === 'field' || kind === 'select'
        ? t('Điều kiện để chỉnh sửa', 'Requirements to edit', '編集条件')
        : t('Điều kiện kích hoạt', 'Requirements to enable', '有効にする条件'),
    );
    const list = add(parent, 'ul', '', 'overview-rules');
    for (const rule of control.disabled) {
      const row = add(list, 'li');
      const description = add(
        row,
        'span',
        rule.expression === 'true'
          ? t(
              'Ràng buộc luôn bật trong JSX',
              'Restriction always applies in JSX',
              'JSX では常に制限されます',
            )
          : rule.expression === 'false'
            ? t(
                'Ràng buộc luôn tắt trong JSX',
                'Restriction never applies in JSX',
                'JSX では制限されません',
              )
            : describeGuard(rule.expression, language, false, rule.notes),
      );
      description.title = rule.expression;
      rawRules.add(rule.expression);
      ref(row, rule.source);
    }
  } else {
    for (const fact of analysis.filter((i) => i.group === 'disabled').slice(0, 2))
      line(label(language, 'disabled'), findingTitle(language, fact), fact.evidence?.source);
  }
  if (control?.visible.length) {
    heading(t('Hiển thị khi', 'Shown when', '表示条件'));
    for (const rule of control.visible.slice(0, 3))
      line('', describeGuard(rule.expression, language, true, rule.notes), rule.source);
  }
  const actions = selected.flatMap((c) => (c.action ? [c.action] : [])).slice(0, 3);
  if (actions.length) {
    heading(
      kind === 'link'
        ? t('Điều hướng', 'Navigation', '遷移先')
        : t('Luồng xử lý', 'Action flow', '処理の流れ'),
    );
    for (const action of actions) {
      const targets = action.effects.filter((e) => e.type === 'api' || e.type === 'navigation');
      const group = add(parent, 'div', '', 'overview-action');
      const inferred = action.effects.find((e) => e.inferred);
      const effects = targets.length ? targets : inferred ? [inferred] : action.effects.slice(0, 1);
      line(action.event, action.handler, action.source, group);
      if (action.when)
        rawRules.add(action.event + ' · ' + label(language, 'onlyWhen') + ' ' + action.when);
      for (const effect of effects.slice(0, 3)) {
        const path = effect.via?.map((v) => v.name) ?? [];
        if (path.length > 1) add(group, 'code', path.join(' → '), 'overview-path');
        line(
          effect.type === 'api'
            ? 'API'
            : effect.type === 'navigation'
              ? label(language, 'navigation')
              : '',
          [doubtOf(effect, language), effect.text + (effect.times ? ' ×' + effect.times : '')]
            .filter(Boolean)
            .join(' · '),
          effect.source,
          group,
        );
        if (effect.when)
          rawRules.add(effect.text + ' · ' + label(language, 'onlyWhen') + ' ' + effect.when);
      }
      if (!effects.length) add(group, 'small', label(language, 'unknown'));
      if (action.limited || targets.length > 3)
        add(group, 'small', label(language, 'partialAnalysis'));
    }
    add(
      parent,
      'small',
      t(
        'Đường đi trong mã nguồn. Chưa quan sát thực thi.',
        'Source path only. Execution has not been observed.',
        'ソース上の経路です。実行は未確認です。',
      ),
      'overview-note',
    );
  } else if (kind === 'link' || kind === 'button') {
    const steps = analysis
      .filter((i) => ['handler', 'api', 'navigation'].includes(i.group))
      .slice(0, 4);
    if (steps.length) {
      heading(label(language, 'interaction'));
      for (const step of steps)
        line(
          confidenceText(language, step.confidence),
          findingTitle(language, step),
          step.evidence?.source,
        );
      add(parent, 'small', label(language, 'sourceOnly'), 'overview-note');
    }
  }
  if (rawRules.size) {
    const details = add(parent, 'details', '', 'overview-code');
    details.open = expanded;
    add(details, 'summary', t('Biểu thức điều kiện', 'Source conditions', '条件式')).dataset[
      'ref'
    ] = 'conditions';
    for (const rule of rawRules) add(details, 'code', rule);
  }
  if (kind === 'component' || kind === 'table') {
    const data = items.filter((i) => i.kind === 'data');
    if (data.length) {
      heading(t('Dữ liệu của component', 'Component data', 'コンポーネントのデータ'));
      for (const d of data.slice(0, 5)) {
        const step = d.steps[0];
        const origin = d.steps
          .filter((s) => ['prop', 'state', 'derived', 'hook', 'item', 'context'].includes(s.type))
          .slice(0, 4);
        const path = origin.map((s) => s.name).join(' ← ');
        line(
          step ? label(language, stepLabels[step.type]) : d.name,
          path || step?.code || d.name,
          step?.source,
        );
        if (kind === 'table') {
          for (const source of d.steps
            .filter((s) => s.type === 'derived' && s.code?.includes('.slice('))
            .slice(0, 2))
            line(
              t('Phạm vi dòng', 'Row range', '行の範囲'),
              source.code ?? source.name,
              source.source,
            );
        }
        for (const api of d.apis.slice(0, 2))
          line(
            'API',
            (api.status && api.status !== 'VERIFIED'
              ? label(language, api.status === 'INFERRED' ? 'inferred' : 'unknown') + ' · '
              : '') +
              (api.method ?? label(language, 'methodUnknown')) +
              ' ' +
              api.endpoint,
            api.source,
          );
      }
    }
    if (kind === 'table') {
      const filters = items
        .filter((i) => i.kind === 'condition' && i.effect === 'filter')
        .slice(0, 3);
      if (filters.length) heading(t('Bộ lọc trong mã', 'Source filters', '絞り込み条件'));
      for (const filter of filters) {
        if (filter.kind === 'condition') line(filter.target, filter.expression, filter.source);
      }
    }
  }
  if (kind === 'text' || kind === 'table' || kind === 'component') {
    for (const group of ['value', 'visibility'] as const) {
      const rows = analysis.filter((i) => i.group === group).slice(0, 2);
      if (rows.length) heading(label(language, group));
      for (const row of rows)
        line(
          confidenceText(language, row.confidence),
          findingTitle(language, row),
          row.evidence?.source,
        );
    }
  }
  if (kind === 'field' || kind === 'select') {
    add(
      parent,
      'small',
      t(
        'Chỉ đọc JSX. Không thu thập giá trị trong ô.',
        'JSX only. Field values stay private.',
        'JSX のみ。入力値は取得しません。',
      ),
      'overview-note',
    );
    if (facts?.state === 'ANALYZING') add(parent, 'small', label(language, 'loading'));
    else if (!control) add(parent, 'small', label(language, 'noSource'));
    else if (facts?.candidates && facts.candidates > 1)
      add(
        parent,
        'small',
        label(language, 'ambiguousPlace').replace('{count}', String(facts.candidates)),
      );
  }
  if (
    (kind === 'button' || kind === 'link') &&
    !control &&
    !analysis.length &&
    facts?.state === 'FAILED'
  )
    add(parent, 'small', label(language, 'noSource'));
  if (!parent.childElementCount) return;
  parent.hidden = false;
  (focus === 'conditions'
    ? parent.querySelector<HTMLElement>('summary')
    : parent.querySelector<HTMLElement>('[data-restore]')
  )?.focus({ preventScroll: true });
}
