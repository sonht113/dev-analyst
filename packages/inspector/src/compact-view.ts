import { describeDestination } from './model-settings.js';
import type {
  AiDestination,
  ComponentAction,
  ComponentControl,
  ComponentItem,
  InspectorItem,
  SourceReference,
} from '@devanalyst/core';
import { translatedLabels, type TranslationSnapshot } from './component-client.js';
import { label, confidenceText, type DisplayLanguage } from './inspection-strings.js';
import { actionText, describeGuard, doubtOf, effectText, outcomes, words } from './qa-cases.js';
import type { ElementMetadata } from './metadata.js';
import { within } from './business-flow.js';

function same(a: SourceReference, b: SourceReference) {
  return (
    a.file === b.file &&
    !!a.start &&
    a.start.line === b.start?.line &&
    a.start.column === b.start.column
  );
}

/** Compare declaration identities, never similar variable or handler names. */
export function affectedControls(current: ComponentControl, controls: readonly ComponentControl[]) {
  const keys = new Set(current.action?.effects.flatMap((effect) => effect.stateKey ?? []));
  const depends = (gate: ComponentControl['visible'][number]) =>
    !!gate.stateKey && keys.has(gate.stateKey);
  return controls.flatMap((other) => {
    if (same(current.source, other.source)) return [];
    const visible = other.visible.filter(depends),
      disabled = other.disabled.filter(depends);
    return visible.length || disabled.length ? [{ label: other.label, visible, disabled }] : [];
  });
}

export function compactScope(
  items: readonly ComponentItem[],
  source: SourceReference,
  root: boolean,
) {
  const controls = items.filter((item): item is ComponentControl => item.kind === 'control');
  const local = controls.filter((c) => !c.related);
  const exact = local.filter((c) => same(source, c.source));
  const selected = exact.length ? exact : local.filter((c) => within(source, c.source));
  const whole = !exact.length && root;
  const scoped = whole ? local : selected;
  const automatic = whole
    ? items.filter(
        (item): item is ComponentAction => item.kind === 'action' && item.event.startsWith('use'),
      )
    : [];
  return { controls, exact, scoped, automatic };
}

export interface Preview {
  metadata: ElementMetadata;
  source: SourceReference;
  root: boolean;
  purpose?: (InspectorItem & { destination?: AiDestination | undefined }) | undefined;
}

function add<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  cls: string,
  text?: string,
) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}
const clip = (v: string, n = 72) => (v.length > n ? v.slice(0, n - 1) + '…' : v);

/** The only input from the page is bounded public metadata used locally for the title. */
export function renderCompact(
  parent: HTMLElement,
  preview: Preview,
  items: readonly ComponentItem[],
  screen: TranslationSnapshot,
  language: DisplayLanguage,
  numeric: string | undefined,
  disclosure: (parent: Node, key: string, open: boolean) => HTMLDetailsElement,
  open: ((source: SourceReference) => Promise<void>) | undefined,
) {
  const { t } = words(language);
  const { metadata, source, purpose } = preview;
  const { controls, exact, scoped, automatic } = compactScope(items, source, preview.root);
  const card = add(parent, 'div', 'quick-summary');
  const translations = translatedLabels(items, screen);
  function fold(node: HTMLElement, key: string, title: string) {
    const el = disclosure(node, 'quick:' + key, false);
    el.className = 'quick-fold';
    const heading = el.querySelector('summary');
    if (heading) heading.textContent = title;
    return el;
  }
  const text = (metadata.text || metadata.accessibleLabel).trim();
  const region = !exact.length && (preview.root || scoped.length > 0 || metadata.childCount > 1);
  const tag = metadata.tag;
  const type =
    tag === 'button'
      ? t('Nút', 'Button', 'ボタン')
      : tag === 'a'
        ? t('Liên kết', 'Link', 'リンク')
        : tag === 'main'
          ? t('Trang', 'Page', 'ページ')
          : region
            ? t('Khu vực', 'Region', '領域')
            : '<' + tag + '>';
  const visibleLabel = !region && !metadata.truncated ? text : '';
  const raw = visibleLabel || exact[0]?.label || metadata.mapping.component?.name || tag;
  const title = translations.get(raw) || (!region && numeric) || raw;
  const line = add(card, 'div', 'quick-title');
  add(line, 'span', 'quick-type', type);
  add(line, 'strong', '', clip(title, 56)).title = title;
  if (title !== raw) add(line, 'span', 'quick-raw', clip(raw, 42)).title = raw;
  if (purpose) {
    const ai = add(card, 'p', 'quick-purpose', clip(purpose.description, 190));
    ai.lang = 'vi';
    ai.title = purpose.description;
    add(
      card,
      'small',
      'quick-note',
      t('AI · đã lưu đệm', 'AI · cached', 'AI · キャッシュ') +
        ' · ' +
        confidenceText(language, purpose.confidence) +
        (purpose.destination ? ' · ' + describeDestination(purpose.destination) : ''),
    ).title = purpose.analyzedAt;
  }
  let guardGroup = 0;
  function gates(
    node: HTMLElement,
    control: Pick<ComponentControl, 'visible' | 'disabled'>,
    when?: string | null,
  ) {
    if (!control.visible.length && !control.disabled.length && !when) return;
    const row = add(node, 'div', 'quick-gate');
    const code = fold(
      row,
      'guards:' + guardGroup++,
      t('Điều kiện trong mã nguồn', 'Source conditions', 'ソースの条件'),
    );
    for (const [kind, values, op] of [
      ['visible', control.visible, '&&'],
      ['disabled', control.disabled, '||'],
    ] as const) {
      if (!values.length) continue;
      const visible = kind === 'visible';
      const title = visible
        ? t('Hiển thị khi', 'Shown when', '表示条件')
        : t('Điều kiện để mở khóa', 'Requirements to enable', '有効にする条件');
      add(row, 'strong', '', title);
      const list = add(row, 'ul', '');
      for (const guard of values)
        add(list, 'li', '', describeGuard(guard.expression, language, visible, guard.notes));
      add(code, 'span', 'quick-note', visible ? title : t('Khóa khi', 'Disabled if', '無効条件'));
      const expression = values
        .map(({ expression }) =>
          values.length > 1 && /\|\||&&/.test(expression) ? '(' + expression + ')' : expression,
        )
        .join(' ' + op + ' ');
      add(code, 'code', 'quick-code', expression);
    }
    if (when) {
      add(
        code,
        'span',
        'quick-note',
        t('Điều kiện trong hàm xử lý', 'Handler condition', 'ハンドラーの条件'),
      );
      add(code, 'code', 'quick-code', when);
    }
    row.append(code);
  }
  function sourceLink(node: HTMLElement, ref: SourceReference) {
    if (!ref.start) return;
    const value = ref.file + ':' + ref.start.line;
    if (!open) {
      add(node, 'code', '', value);
      return;
    }
    const btn = add(node, 'button', 'component-link', value);
    btn.type = 'button';
    btn.addEventListener('click', () => void open(ref));
  }
  const step = (node: HTMLElement, a: ComponentAction, trigger: string) => {
    const summary = add(node, 'div', 'quick-flow');
    add(summary, 'span', '', clip(trigger, 48));
    const start = a.effects.filter((e) => e.moment === 'start');
    const main = start.find((e) => e.type === 'api' || e.type === 'navigation') ?? start[0];
    if (main) {
      add(summary, 'span', 'quick-arrow', '→');
      const change =
        main.type === 'state' && /^set(\w+)\(\(?([\w$]+)\)?\s*=>\s*\2\s*\+\s*1\)$/.exec(main.text);
      const description =
        change && change[1]
          ? t('Tăng ', 'Increment ', '加算 ') +
            change[1].replace(/^./, (c) => c.toLowerCase()) +
            ' (+1)'
          : main.type === 'api' && !doubtOf(main, language)
            ? main.text
            : effectText(main, language);
      add(
        summary,
        main.type === 'api' ? 'code' : 'span',
        '',
        clip((main.when ? main.when + ' → ' : '') + description),
      ).title = main.text;
    }
    if (main?.type === 'api') {
      const after = a.effects.find((e) => e.moment === 'after' && !e.when);
      if (after) {
        add(summary, 'span', 'quick-arrow', '→');
        add(
          summary,
          'span',
          '',
          label(language, 'summaryOnSuccess') + ' · ' + clip(effectText(after, language), 48),
        );
      }
    }
  };
  function phases(node: HTMLElement, a: ComponentAction) {
    for (const phase of outcomes(a, language)) {
      const row = add(node, 'div', 'quick-phase');
      row.dataset['moment'] = phase.moment;
      add(row, 'strong', '', phase.name);
      for (const effect of phase.effects)
        add(row, 'p', '', (effect.when ? effect.when + ' → ' : '') + effectText(effect, language));
    }
    if (!a.effects.length)
      add(node, 'p', 'quick-note', label(language, 'unknown') + ' · ' + a.handler);
    if (a.limited) add(node, 'p', 'quick-note', label(language, 'partialAnalysis'));
  }
  function evidence(node: HTMLElement, control: ComponentControl) {
    sourceLink(node, control.source);
    const a = control.action;
    if (!a) return;
    add(node, 'code', 'quick-code', a.event + ' → ' + a.handler);
    for (const e of a.effects) {
      add(node, 'code', 'quick-code', e.code || e.text);
      sourceLink(node, e.source);
    }
  }
  const single = exact.length === 1 ? exact[0] : undefined;
  if (single) {
    const a = single.action;
    if (a) step(card, a, actionText(a, title, language));
    gates(card, single, a?.when);
    const affected = affectedControls(single, controls);
    if (affected.length) {
      const impacts =
        affected.length === 1
          ? add(card, 'div', 'quick-impact')
          : fold(
              card,
              'impacts',
              t('Ảnh hưởng liên quan', 'Related effects', '影響先') + ' · ' + affected.length,
            );
      for (const item of affected) {
        const area = affected.length === 1 ? impacts : add(impacts, 'div', 'quick-impact');
        add(
          area,
          'strong',
          '',
          t('Ảnh hưởng đến ', 'Affects ', '影響先 ') + (translations.get(item.label) ?? item.label),
        );
        gates(area, item);
      }
    }
    if (a)
      phases(fold(card, 'result', t('Kết quả và lỗi', 'Outcomes and errors', '結果とエラー')), a);
    evidence(fold(card, 'source', t('Mã nguồn liên quan', 'Related source', '関連ソース')), single);
  } else {
    const flows = scoped.filter((c) => c.action || c.visible.length || c.disabled.length);
    const auto = t('Tự chạy', 'Automatic', '自動実行');
    const primary = automatic.find(
      (a) => a.source.file === source.file && a.effects.some((e) => e.type === 'api'),
    );
    if (primary) step(card, primary, auto);
    const autoGroup =
      automatic.length > 1 ? fold(card, 'automatic', auto + ' · ' + automatic.length) : card;
    for (const [i, a] of automatic.entries()) {
      const api = a.effects.find((e) => e.type === 'api');
      const first = a.effects[0];
      const subject = api?.text ?? (first ? effectText(first, language) : a.event);
      const row = fold(
        autoGroup,
        'auto:' + i,
        (autoGroup === card ? auto + ' · ' : '') + clip(subject, 52),
      );
      if (a.when) add(row, 'code', 'quick-code', a.when);
      phases(row, a);
      sourceLink(row, a.source);
    }
    const groups = new Map<string, ComponentControl[]>();
    for (const control of flows) {
      const owner = control.owner;
      const id = JSON.stringify([owner.file, owner.start]);
      const group = groups.get(id) ?? [];
      group.push(control);
      groups.set(id, group);
    }
    const limit = 4;
    let extra: HTMLElement | undefined;
    const ordered = [...groups].sort(
      ([, a], [, b]) => Number(b.some((c) => !!c.action)) - Number(a.some((c) => !!c.action)),
    );
    for (const [index, [key, group]] of ordered.entries()) {
      const first = group[0];
      if (!first) continue;
      if (index === limit && groups.size > limit + 1)
        extra = fold(
          card,
          'other',
          label(language, 'showMore').replace('{count}', String(groups.size - limit)),
        );
      const examples = [
        ...new Set(
          group.flatMap((c) =>
            c.action && !c.label.startsWith('<') ? [translations.get(c.label) ?? c.label] : [],
          ),
        ),
      ];
      const hint = examples.slice(0, 2).join(' · ');
      const title = clip(hint || first.owner.name, 40) + ' · ' + group.length;
      const groupNode = groups.size > 1 ? fold(extra ?? card, key, title) : card;
      if (groups.size > 1 && hint) {
        const head = groupNode.querySelector('summary');
        if (head) add(head, 'span', 'quick-example', first.owner.name);
      }
      group.forEach((control, i) => {
        if (groups.size === 1 && i === limit && group.length > limit + 1) {
          extra = fold(
            card,
            'other',
            label(language, 'showMore').replace('{count}', String(group.length - limit)),
          );
        }
        const a = control.action;
        const name = translations.get(control.label) ?? control.label;
        const row = fold(
          groups.size === 1 && extra ? extra : groupNode,
          key + ':' + i,
          clip(a ? actionText(a, name, language) : name),
        );
        gates(row, control, a?.when);
        if (a) {
          step(row, a, a.event);
          phases(row, a);
        }
        sourceLink(row, control.source);
      });
    }
    if (!flows.length && !automatic.length && !purpose)
      add(
        card,
        'p',
        'quick-note',
        t(
          'Chưa tìm thấy thao tác cho phần tử này.',
          'No action found for this element.',
          'この要素の操作は見つかりません。',
        ),
      );
  }
  const scope = items.find((item) => item.kind === 'scope');
  if (scoped.length || automatic.length) {
    const note = add(
      card,
      'small',
      'quick-note',
      t('Suy luận từ mã nguồn', 'Inferred from source', 'ソースから推定'),
    );
    if (scope)
      note.title =
        label(language, 'inferred') +
        ' · ' +
        scope.observedAt +
        ' · ' +
        label(language, scope.reused ? 'fresh' : 'miss');
  }
}
