import { businessFlows } from './business-flow.js';
import { effectText } from './qa-cases.js';
import { treeNote } from './overview-tree.js';
import { renderCompact, type Preview } from './compact-view.js';
import type { PreparedTranslation } from './inspection-client.js';
import { toolBar, showTool, type Tool, type ToolOptions } from './analysis-tools.js';
import type {
  ComponentAction,
  ComponentCondition,
  ComponentData,
  ComponentEffect,
  ComponentItem,
  ComponentNode,
  ComponentReference,
  ComponentStep,
  ComponentText,
  SourceReference,
} from '@devanalyst/core';
import {
  componentChain,
  componentTarget,
  type ComponentSnapshot,
  type ComponentTarget,
  type TranslationSnapshot,
} from './component-client.js';
import { inlineCode, paintCopyableBlock, type CodeLine } from './code-view.js';
import { label, type DisplayLanguage, type Label } from './inspection-strings.js';
import { resolveElementSource, type ComponentBoundary } from './mapping-runtime.js';
import { privateElement, type ElementMetadata } from './metadata.js';

const GROUP_THRESHOLD = 12,
  CONDITION_LIMIT = 6,
  DATA_LIMIT = 5,
  ACTION_LIMIT = 6,
  SUMMARY_LIMIT = 4;

const squash = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Match only this instance's visible label. Never put browser text in a component snapshot. */
function activeLabel(items: readonly ComponentItem[], metadata: ElementMetadata | null) {
  if (!metadata || metadata.redacted || metadata.truncated) return null;
  const { mapping, text } = metadata;
  if (mapping.status !== 'VERIFIED' || !mapping.source.start) return null;
  const { file, start } = mapping.source;
  for (const item of items) {
    if (item.kind !== 'action' && item.kind !== 'condition') continue;
    const label = item.dynamicLabel;
    if (
      !label ||
      item.source.file !== file ||
      label.start.line !== start.line ||
      label.start.column !== start.column
    )
      continue;
    const match = label.choices.find((choice) => choice === text);
    if (match) return { start, match };
  }
  return null;
}

/**
 * Text currently rendered inside one component, read locally to order the list and never sent.
 * Private subtrees and field values are skipped.
 */
export function renderedText(boundary: ComponentBoundary): string {
  const { element, component } = boundary;
  const own = resolveElementSource(element);
  // A component that renders a fragment has several root elements. Siblings from the same JSX
  // element are other instances of the component, so their text does not belong to this one.
  const roots = [...(element.parentElement?.children ?? [element])].slice(0, 64).filter((item) => {
    if (item === element) return true;
    const mapping = resolveElementSource(item);
    return (
      mapping.status === 'VERIFIED' &&
      own.status === 'VERIFIED' &&
      mapping.component?.id === component.id &&
      mapping.elementId !== own.elementId
    );
  });
  const parts: string[] = [];
  const hidden = (node: Node) =>
    node.nodeType === 1 &&
    (privateElement(node as Element) || /^(?:script|style)$/i.test(node.nodeName));
  let budget = 4000;
  for (const root of roots) {
    if (hidden(root)) continue;
    const walker = root.ownerDocument.createTreeWalker(root, 5, {
      acceptNode: (node) => (hidden(node) ? 2 : 1),
    });
    for (let node: Node | null = root; node && budget-- > 0; node = walker.nextNode())
      if (node.nodeType === 3) parts.push(node.nodeValue ?? '');
      else
        for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
          const value = (node as Element).getAttribute(name);
          if (value) parts.push(value);
        }
  }
  return squash(parts.join(' ')).replace(/ /g, '');
}
/** A source text is on screen when every literal part around its placeholders is rendered. */
export function isRendered(text: string, rendered: string): boolean {
  const parts = text
    .split(/\{[^{}]*\}/)
    .map((part) => part.replace(/\s+/g, ''))
    .filter(Boolean);
  return parts.length > 0 && parts.every((part) => rendered.includes(part));
}

const eventLabels: Readonly<Record<string, Label>> = {
  onClick: 'eventClick',
  onDoubleClick: 'eventDoubleClick',
  onChange: 'eventChange',
  onInput: 'eventChange',
  onSubmit: 'eventSubmit',
  onKeyDown: 'eventKey',
  onKeyUp: 'eventKey',
  onFocus: 'eventFocus',
  onBlur: 'eventBlur',
};
const stepLabels: Readonly<Record<ComponentStep['type'], Label>> = {
  prop: 'stepProp',
  item: 'stepItem',
  derived: 'stepDerived',
  state: 'stepState',
  initial: 'stepInitial',
  hook: 'stepHook',
  context: 'stepContext',
  call: 'stepCall',
  constant: 'stepConstant',
  input: 'stepInput',
  unknown: 'stepUnknown',
};
const effectLabels: Readonly<Record<ComponentEffect['type'], Label>> = {
  api: 'effectApi',
  state: 'effectState',
  navigation: 'effectNavigation',
  'side-effect': 'effectSide',
  call: 'effectCall',
  unknown: 'effectUnknown',
};

/** The same moments, worded around the request when the action calls one. */
const apiMomentLabels: Readonly<Record<ComponentEffect['moment'], Label>> = {
  start: 'momentStart',
  after: 'apiSuccess',
  error: 'apiFailure',
  always: 'apiSettled',
};
const momentLabels: Readonly<Record<ComponentEffect['moment'], Label>> = {
  start: 'momentStart',
  after: 'momentAfter',
  error: 'momentError',
  always: 'momentAlways',
};
/** Loading flags and cleared fields that no analyzed component reads: real, but rarely the point. */
export const isMinor = ({ type, text, affects }: ComponentEffect): boolean =>
  type === 'state' &&
  !affects.length &&
  /^\w+\((?:''|""|``|null|undefined|true|false)?\)$/.test(text);

/**
 * What an action does when its request succeeds: the first navigation, else the first change that
 * some component shows, else the first other step that is not a minor one. Source order only.
 */
export function successOutcome(action: ComponentAction): ComponentEffect | undefined {
  if (!action.effects.some((effect) => effect.type === 'api')) return undefined;
  const after = action.effects.filter(
    (effect) => !effect.when && (effect.moment === 'after' || effect.moment === 'always'),
  );
  return (
    after.find((effect) => effect.type === 'navigation') ??
    after.find((effect) => effect.type === 'state' && effect.affects.length > 0) ??
    after.find((effect) => !isMinor(effect))
  );
}
export interface ConditionGroup {
  /** The expression without its own negation; empty when `parts` describes it. */
  readonly expression: string;
  readonly parts: ComponentCondition['parts'];
  readonly members: readonly {
    readonly condition: ComponentCondition;
    /** The effect applies when the expression, or the list in `parts`, holds. */
    readonly positive: boolean;
  }[];
}
/** Conditions that depend on the same expression belong together, whichever way they read it. */
export function groupConditions(items: readonly ComponentCondition[]): readonly ConditionGroup[] {
  const groups = new Map<string, ConditionGroup>();
  items.forEach((condition, index) => {
    const { parts, expression, branch, effect } = condition;
    const inverted = !parts && /^![\w.]+$/.test(expression);
    const core = inverted ? expression.slice(1) : expression;
    const key =
      effect === 'filter'
        ? `filter:${index}`
        : JSON.stringify(parts ? [parts.operator, parts.items] : core);
    const positive = (branch === 'when') !== (parts ? parts.negated : inverted);
    const group = groups.get(key);
    groups.set(key, {
      expression: parts ? '' : core,
      parts,
      members: [...(group?.members ?? []), { condition, positive }],
    });
  });
  return [...groups.values()];
}

// Only one numeric slot may be filled locally. Never infer a template from a partial label.
export function numericTranslation(
  original: string,
  items: readonly ComponentItem[],
  screen: TranslationSnapshot,
): PreparedTranslation | null {
  let match: PreparedTranslation | null = null;
  for (const item of items) {
    if (item.kind !== 'text') continue;
    const slots = item.text.match(/\{[^{}]+\}/g);
    const slot = slots?.[0];
    if (!slot || slots?.length !== 1) continue;
    const start = item.text.indexOf(slot);
    const prefix = item.text.slice(0, start).trimEnd();
    const suffix = item.text.slice(start + slot.length).trimStart();
    if (!original.startsWith(prefix) || !original.endsWith(suffix)) continue;
    const value = original.slice(prefix.length, original.length - suffix.length).trim();
    if (!/^[0-9０-９]{1,16}$/.test(value)) continue;
    const translated = screen.texts.get(item.id);
    if (match || !translated || !translated.text.includes(slot)) return null;
    match = {
      text: translated.text.replace(slot, value),
      origin: translated.origin,
      partial: false,
    };
  }
  return match;
}

/** Renders what one component does in sections; a section without content is left out. */
export function createComponentView(
  container: HTMLElement,
  options: ToolOptions & {
    /** Requests the facts of one component; called again with the same target on every render. */
    readonly describe: (target: ComponentTarget) => void;
    readonly retry: () => void;
    readonly openEvidence?: ((source: SourceReference) => Promise<void>) | undefined;
    readonly navigated: () => void;
  },
) {
  let boundary: ComponentBoundary | null = null,
    chain: readonly ComponentBoundary[] = [],
    chainKey = '',
    /** Components opened by name, most recent last; empty follows the pointer. */
    path: ComponentTarget[] = [],
    hovered: ComponentTarget | null = null,
    stamp = '',
    language: DisplayLanguage = 'en',
    translations: TranslationSnapshot | null = null;
  let tool: Tool | null = null;
  let ideControls = false;
  let preview: Preview | null = null;
  let previewId = '';
  const filter: Parameters<typeof showTool>[5] = { query: '' };
  const opened = new Map<string, boolean>();
  container.className = 'component-view';
  const t = (key: Label): string => label(language, key);
  const fill = (key: Label, values: Readonly<Record<string, string | number>>): string =>
    t(key).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
  function make<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    parent: Node,
    className = '',
    text = '',
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    parent.appendChild(node);
    return node;
  }
  const current = (): ComponentTarget | null => path.at(-1) ?? hovered;
  function go(target: ComponentTarget): void {
    tool = null;
    delete filter.cases;
    path = [...path, target].slice(-16);
    opened.clear();
    options.navigated();
  }
  function link(
    parent: Node,
    name: string,
    target: () => ComponentTarget | null,
    key: string,
  ): HTMLButtonElement {
    const button = make('button', parent, 'component-link', name);
    button.type = 'button';
    button.dataset['focus'] = key;
    button.title = fill('viewComponent', { name });
    button.addEventListener('click', () => {
      const next = target();
      if (next) go(next);
    });
    return button;
  }
  /** Keeps the reader's choice of open groups while results and translations arrive. */
  function disclosure(parent: Node, key: string, open: boolean): HTMLDetailsElement {
    const node = make('details', parent);
    node.open = opened.get(key) ?? open;
    node.addEventListener('toggle', () => {
      if (node.isConnected) opened.set(key, node.open);
    });
    const summary = make('summary', node);
    summary.dataset['focus'] = 'open:' + key;
    return node;
  }
  function section(key: string, title: Label, count?: number): HTMLElement {
    const node = make('section', container, 'component-section');
    node.dataset['section'] = key;
    const heading = make('h3', node, '', t(title));
    if (count) make('span', heading, 'section-count', String(count));
    return node;
  }
  function rest<T>(
    parent: HTMLElement,
    key: string,
    items: readonly T[],
    limit: number,
    render: (item: T, parent: HTMLElement, index: number) => void,
  ): void {
    items.slice(0, limit).forEach((item, index) => render(item, parent, index));
    if (items.length <= limit) return;
    const more = disclosure(parent, key + ':more', false);
    const summary = more.querySelector('summary');
    if (summary) summary.textContent = fill('showMore', { count: items.length - limit });
    items.slice(limit).forEach((item, index) => render(item, more, index + limit));
  }

  // --- 1. Translations ----------------------------------------------------------------------
  function translationNote(missing: number): string {
    if (!missing || !translations) return '';
    const { state, error, completed, total } = translations;
    if (state === 'AI_DISABLED') return t('translationDisabled');
    if (state === 'FAILED') return fill('translationFailed', { error: error ?? 'UNKNOWN' });
    if (state === 'TRANSLATING') return fill('translating', { completed, total });
    return t('waitingTranslation');
  }
  function row(text: ComponentText, parent: HTMLElement, selected?: string): void {
    const item = make('li', parent);
    item.dataset['testid'] = 'translation-row';
    if (text.text === selected) item.setAttribute('aria-current', 'true');
    make('span', item, 'ja', text.text).lang = 'ja';
    const translated = translations?.texts.get(text.id);
    const value = make(
      'span',
      item,
      translated ? 'translated' : 'translated pending',
      translated?.text ??
        (['AI_DISABLED', 'FAILED'].includes(translations?.state ?? '') ? '—' : '…'),
    );
    value.lang = translations?.language ?? 'vi';
    if (translated)
      value.title = t(translated.origin === 'glossary' ? 'originGlossary' : 'originAi');
  }
  function renderTexts(
    texts: readonly ComponentText[],
    name: string,
    selected?: string,
    compact = false,
  ): void {
    const unique = [...new Map(texts.map((text) => [text.id, text])).values()];
    if (!unique.length) return;
    const node =
      selected === undefined
        ? section('translation', 'sectionTranslation', unique.length)
        : disclosure(
            container,
            compact ? 'quick:texts' : 'overview:texts',
            !compact && unique.length <= GROUP_THRESHOLD,
          );
    if (selected !== undefined) {
      node.dataset['section'] = 'translation';
      const summary = node.querySelector('summary');
      if (summary) {
        summary.textContent = t('componentTranslations');
        make('span', summary, 'section-count', String(unique.length));
      }
    }
    const missing = unique.filter((text) => !translations?.texts.has(text.id)).length;
    const note = translationNote(missing);
    if (note) make('p', node, 'section-note', note).dataset['testid'] = 'translation-note';
    // Order is a local reading aid; which texts exist is decided by source only.
    const element = selected !== undefined || !path.length ? boundary : shownBoundary();
    const rendered = element ? renderedText(element) : '';
    const shown = rendered ? unique.filter((text) => isRendered(text.text, rendered)) : unique;
    const hidden = unique.filter((text) => !shown.includes(text));
    const list = (items: readonly ComponentText[], parent: HTMLElement) => {
      const node = make('ul', parent, 'translations');
      items.forEach((text) => row(text, node, selected));
    };
    const groups = new Map<string, ComponentText[]>();
    for (const text of shown)
      groups.set(text.component, [...(groups.get(text.component) ?? []), text]);
    if (shown.length > GROUP_THRESHOLD && groups.size > 1)
      for (const [component, items] of groups) {
        const group = disclosure(node, 'texts:' + component, false);
        const summary = group.querySelector('summary');
        if (summary) {
          summary.textContent = component;
          make('span', summary, 'section-count', String(items.length));
        }
        group.dataset['component'] = component === name ? 'own' : component;
        list(items, group);
      }
    else if (shown.length) list(shown, node);
    if (hidden.length) {
      const group = disclosure(node, 'texts:hidden', !shown.length);
      const summary = group.querySelector('summary');
      if (summary) summary.textContent = fill('textsNotShown', { count: hidden.length });
      list(hidden, group);
    }
  }
  /** DOM around a component opened by name; known only when it encloses the hovered element. */
  function shownBoundary(): ComponentBoundary | null {
    const target = path.at(-1);
    return (
      chain.find(
        ({ component }) =>
          component.name === target?.component.name &&
          component.source.file === target.component.file,
      ) ?? null
    );
  }

  // --- 2. Structure -------------------------------------------------------------------------
  function renderTree(nodes: readonly ComponentNode[]): void {
    if (!nodes.some((node) => node.depth > 0)) return;
    const node = section('structure', 'sectionStructure');
    const list = make('ul', node, 'component-tree');
    const ancestors: ComponentReference[] = [];
    const origin = current();
    nodes.forEach((entry, index) => {
      const item = make('li', list);
      item.style.paddingInlineStart = `${entry.depth * 14}px`;
      item.dataset['depth'] = String(entry.depth);
      if (entry.depth) make('span', item, 'branch', '└ ').setAttribute('aria-hidden', 'true');
      const { reference } = entry;
      if (reference) ancestors[entry.depth] = reference;
      if (reference && entry.depth) {
        const parents = ancestors.slice(0, entry.depth).reverse();
        link(
          item,
          entry.name,
          () => ({
            component: reference,
            revision: null,
            ancestors: [...parents, ...(origin?.ancestors ?? [])].slice(0, 8),
            instance: null,
          }),
          `node:${index}:${entry.name}`,
        );
      } else make('span', item, entry.depth ? '' : 'tree-root', entry.name);
      const note = treeNote(entry, language);
      if (note) make('span', item, 'tree-note', ' ' + note);
    });
  }

  // --- 3. Data ------------------------------------------------------------------------------
  const endpoint = (method: string | null, url: string): string =>
    `${method ?? t('methodUnknown')} ${url}`;
  function origin(data: ComponentData): string {
    const steps = data.steps.flatMap((step, index) => {
      if (step.type === 'initial') return [];
      if (index === 0 && step.type === 'prop')
        return [fill('fromParent', { owner: step.owner ?? t('stepUnknown') })];
      const name = step.owner ? `${step.owner}.${step.name}` : step.name;
      return [`${t(stepLabels[step.type])} ${name}`];
    });
    const compact = steps.length > 3 ? [steps[0], '…', steps.at(-1)] : steps;
    return [
      ...compact,
      ...data.apis.slice(0, 1).map((api) => `API ${endpoint(api.method, api.endpoint)}`),
    ]
      .filter(Boolean)
      .join(' ← ');
  }
  function renderData(items: readonly ComponentData[]): void {
    if (!items.length) return;
    const node = section('data', 'sectionData');
    rest(node, 'data', items, DATA_LIMIT, (data, parent, index) => {
      const group = disclosure(parent, 'data:' + data.name, index === 0);
      group.classList.add('data-item');
      const summary = group.querySelector('summary');
      if (summary) {
        make('strong', summary, '', data.name);
        summary.append(` ← ${origin(data)}`);
      }
      const codes = new Map<string, CodeLine>();
      for (const { code, type, source } of data.steps)
        if (code && type !== 'initial' && !codes.has(code))
          codes.set(code, {
            code,
            line: source?.start?.line ?? null,
            file: source?.file.split('/').at(-1) ?? null,
          });
      if (codes.size) {
        const block = make('pre', group);
        block.tabIndex = 0;
        paintCopyableBlock(block, [...codes.values()].slice(0, 5), language);
      }
      for (const api of data.apis) {
        const line = make('p', group, 'api-line');
        inlineCode(line, endpoint(api.method, api.endpoint));
        line.append(` → ${api.response ? '' : t('responseUnknown')}`);
        if (api.response) inlineCode(line, api.response);
      }
      if (data.updates.length) {
        const line = make('p', group, 'section-note', t('updatedBy') + ' ');
        data.updates.forEach((update, position) => {
          if (position) line.append(', ');
          inlineCode(line, update.code ?? update.name);
          if (update.owner) line.append(` (${update.owner})`);
        });
      }
    });
  }

  // --- 4. Conditions ------------------------------------------------------------------------
  const conditionLabels: Readonly<Record<ComponentCondition['effect'], readonly [Label, Label]>> = {
    component: ['showComponentWhen', 'showComponentUnless'],
    part: ['showPartWhen', 'showPartUnless'],
    text: ['showTextWhen', 'showTextUnless'],
    disabled: ['disableWhen', 'disableUnless'],
    filter: ['filterWhen', 'filterUnless'],
  };
  /** Adds the prepared translation to a source label such as `<button> 保存`. */
  function withTranslation(value: string, known: ReadonlyMap<string, string>): string {
    const id = known.get(value.replace(/^<[^>]+>\s*/, ''));
    const translated = id ? translations?.texts.get(id)?.text : undefined;
    return translated ? `${value} (${translated})` : value;
  }
  const subject = (condition: ComponentCondition, known: ReadonlyMap<string, string>): string =>
    condition.effect === 'component'
      ? t('thisComponent')
      : condition.effect === 'text'
        ? `「${withTranslation(condition.target, known)}」`
        : withTranslation(condition.target, known);
  function requirements(parent: Node, parts: NonNullable<ComponentCondition['parts']>): void {
    const list = make('ul', parent, 'requirements');
    for (const item of parts.items) inlineCode(make('li', list), item);
  }
  function renderConditions(
    items: readonly ComponentCondition[],
    known: ReadonlyMap<string, string>,
    explained: ReadonlySet<string>,
  ): void {
    if (!items.length) return;
    const node = section('conditions', 'sectionConditions');
    // A declaration is shown once, even when several conditions read it.
    const shown = new Set(explained);
    rest(node, 'conditions', groupConditions(items), CONDITION_LIMIT, (group, parent, index) => {
      const { parts, members } = group;
      const entry = make('div', parent, 'condition');
      const [first] = members;
      if (!first) return;
      const line = make('p', entry);
      if (members.length === 1) {
        const { condition, positive } = first;
        entry.dataset['effect'] = condition.effect;
        const when = parts ? positive : condition.branch === 'when';
        line.append(
          fill(conditionLabels[condition.effect][when ? 0 : 1], {
            target: withTranslation(condition.target, known),
          }) + ' ',
        );
        if (parts) line.append(t(parts.operator === 'all' ? 'allOf' : 'anyOf'));
        else inlineCode(line, condition.expression);
        if (parts) requirements(entry, parts);
      } else {
        line.append(t('groupWhen') + ' ');
        if (parts) {
          line.append(t(parts.operator === 'all' ? 'allOf' : 'anyOf'));
          requirements(entry, parts);
        } else inlineCode(line, group.expression);
        const list = make('ul', entry, 'consequences');
        for (const { condition, positive } of members) {
          const disabled = condition.effect === 'disabled';
          make(
            'li',
            list,
            '',
            fill(
              disabled
                ? positive
                  ? 'becomesDisabled'
                  : 'becomesEnabled'
                : positive
                  ? 'becomesShown'
                  : 'becomesHidden',
              { target: subject(condition, known) },
            ),
          ).dataset['effect'] = condition.effect;
        }
      }
      const notes = [...new Set(members.flatMap(({ condition }) => condition.notes))];
      if (parts) {
        // The list repeats this code in parts, so the original stays available but closed.
        const code = disclosure(entry, `condition:${index}:${parts.items.join()}`, false);
        const summary = code.querySelector('summary');
        if (summary) summary.textContent = t('originalCode');
        paintCopyableBlock(
          make('pre', code, 'code-notes'),
          [...new Set([...members.map(({ condition }) => condition.expression), ...notes])].map(
            (value) => ({ code: value, line: null }),
          ),
          language,
        );
        return;
      }
      const fresh = notes.filter((note) => !shown.has(note));
      fresh.forEach((note) => shown.add(note));
      if (fresh.length)
        paintCopyableBlock(
          make('pre', entry, 'code-notes'),
          fresh.map((code) => ({ code, line: null })),
          language,
        );
    });
  }

  // --- 5. Actions ---------------------------------------------------------------------------
  function trigger(action: ComponentAction, known: ReadonlyMap<string, string>): string {
    if (/^use\w*Effect$/.test(action.event))
      return action.target === '[]'
        ? t('eventMount')
        : fill('eventDependencies', { target: action.target });
    const event = eventLabels[action.event];
    const id = action.label ? known.get(action.label) : undefined;
    const translated = id ? translations?.texts.get(id)?.text : undefined;
    const name = action.label
      ? `「${action.label}」${translated ? ` (${translated})` : ''}`
      : `<${action.target}>`;
    return `${event ? t(event) : action.event} ${name}`;
  }
  function outcome(
    item: HTMLElement,
    effect: ComponentEffect,
    shared: string | null,
    timed = true,
  ): void {
    item.dataset['effect'] = effect.type;
    if (timed && effect.moment !== 'start')
      make(
        'span',
        item,
        effect.moment === 'error' ? 'on-error' : 'section-note',
        t(momentLabels[effect.moment]) + ': ',
      );
    item.append((effect.inferred ? 'INFERRED · ' : '') + t(effectLabels[effect.type]) + ' ');
    inlineCode(item, effect.text);
    if (effect.payload) {
      item.append(` · ${t('apiSends')} `);
      inlineCode(item, effect.payload);
    }
    if (effect.response) {
      item.append(' → ');
      inlineCode(item, effect.response);
    }
    if (effect.goesTo) item.append(` → ${fill('goesToScreen', { name: effect.goesTo })}`);
    if (effect.owner) item.append(` (${effect.owner})`);
    if (effect.affects.length)
      item.append(` · ${fill('affects', { names: effect.affects.join(', ') })}`);
    const when = [shared, effect.when].filter(Boolean).join(' && ');
    if (when) {
      const guard = make('span', item, 'section-note', ` · ${t('onlyWhen')} `);
      inlineCode(guard, when);
    }
  }
  function renderActions(
    items: readonly ComponentAction[],
    known: ReadonlyMap<string, string>,
  ): void {
    if (!items.length) return;
    const node = section('actions', 'sectionActions');
    rest(node, 'actions', items, ACTION_LIMIT, (action, parent, index) => {
      const single = action.effects.length === 1 ? action.effects[0] : undefined;
      if (single && !action.limited) {
        const line = make('p', parent, 'action single');
        make('strong', line, '', trigger(action, known));
        line.append(' → ');
        outcome(line, single, action.when);
        return;
      }
      const entry = disclosure(parent, `action:${index}`, items.length <= 2 || index === 0);
      entry.classList.add('action');
      const summary = entry.querySelector('summary');
      if (summary) {
        make('strong', summary, '', trigger(action, known));
        // The closed line still answers "what does it do" with its most telling outcome.
        const main = mainEffect(action);
        if (main) summary.append(` → ${t(effectLabels[main.type])} ${main.text}`);
        const success = successOutcome(action);
        if (success && success !== main)
          summary.append(
            ` · ${t('summaryOnSuccess')} → ${t(effectLabels[success.type])} ${success.text}${success.goesTo ? ` (${fill('goesToScreen', { name: success.goesTo })})` : ''}`,
          );
        if (action.effects.length > 1) summary.append(` +${action.effects.length - 1}`);
      }
      if (action.when) {
        const guard = make('p', entry, 'section-note', t('onlyWhen') + ' ');
        inlineCode(guard, action.when);
      }
      // Short handlers are shown whole; in longer ones the small steps would hide the outcome.
      const minor = action.effects.length > 4 ? action.effects.filter(isMinor) : [];
      const major = action.effects.filter((effect) => !minor.includes(effect));
      const calls = action.effects.some((effect) => effect.type === 'api');
      const wording = calls ? apiMomentLabels : momentLabels;
      const moments = (['start', 'after', 'error', 'always'] as const).filter((moment) =>
        major.some((effect) => effect.moment === moment),
      );
      for (const moment of moments) {
        // The request comes first in its phase; the rest keep their source order.
        const effects = [
          ...major.filter((effect) => effect.moment === moment && effect.type === 'api'),
          ...major.filter((effect) => effect.moment === moment && effect.type !== 'api'),
        ];
        const guard = effects[0]?.when ?? null;
        const shared = effects.length > 1 && effects.every(({ when }) => when === guard);
        const phase = make('div', entry, 'phase');
        phase.dataset['moment'] = moment;
        if (moments.length > 1 || moment !== 'start' || (shared && guard)) {
          const heading = make('p', phase, 'phase-title');
          make('span', heading, moment === 'error' ? 'on-error' : '', t(wording[moment]));
          if (shared && guard) {
            const note = make('span', heading, 'section-note', ` · ${t('onlyWhen')} `);
            inlineCode(note, guard);
          }
        }
        const list = make('ol', phase, 'effects');
        for (const effect of effects)
          outcome(make('li', list), shared ? { ...effect, when: null } : effect, null, false);
      }
      if (minor.length) {
        const steps = disclosure(entry, `action:${index}:minor`, false);
        steps.classList.add('section-note');
        const summary = steps.querySelector('summary');
        if (summary) summary.textContent = fill('minorSteps', { count: minor.length });
        const list = make('ul', steps, 'effects');
        for (const effect of minor) outcome(make('li', list), effect, null);
      }
      if (action.limited) make('p', entry, 'section-note', t('more'));
    });
  }

  const mainEffect = (action: ComponentAction): ComponentEffect | undefined =>
    action.effects.find((effect) => effect.type === 'api') ??
    action.effects.find((effect) => effect.type === 'navigation') ??
    action.effects.find((effect) => !isMinor(effect)) ??
    action.effects[0];

  // --- Summary ------------------------------------------------------------------------------
  /** Restates the sections below in a few lines; every line comes from the same source facts. */
  function renderSummary(
    data: readonly ComponentData[],
    conditions: readonly ComponentCondition[],
    actions: readonly ComponentAction[],
    known: ReadonlyMap<string, string>,
  ): void {
    const node = section('summary', 'sectionSummary');
    if (!data.length && !conditions.length && !actions.length) {
      make('p', node, 'section-note', t('summaryPlain'));
      return;
    }
    const table = make('dl', node, 'summary');
    const group = <T>(
      title: Label,
      items: readonly T[],
      render: (item: T, line: HTMLElement) => void,
    ) => {
      if (!items.length) return;
      make('dt', table, '', t(title));
      const value = make('dd', table);
      for (const item of items.slice(0, SUMMARY_LIMIT)) render(item, make('p', value));
      if (items.length > SUMMARY_LIMIT)
        make(
          'p',
          value,
          'section-note',
          fill('summaryMore', { count: items.length - SUMMARY_LIMIT }),
        );
    };
    const origins = new Map<string, { api: boolean; names: string[] }>();
    for (const item of data) {
      const [api] = item.apis;
      const step = item.steps.filter(({ type }) => type !== 'initial').at(-1);
      if (!api && !step) continue;
      const key = api
        ? endpoint(api.method, api.endpoint)
        : `${t(stepLabels[step?.type ?? 'unknown'])} ${step?.owner ? `${step.owner}.` : ''}${step?.name ?? ''}`;
      const entry = origins.get(key) ?? { api: !!api, names: [] };
      origins.set(key, { ...entry, names: [...entry.names, item.name] });
    }
    group('summaryData', [...origins], ([origin, { api, names }], line) => {
      if (api) inlineCode(line, origin);
      else line.append(origin);
      line.append(` → ${names.join(', ')}`);
    });
    const automatic = (action: ComponentAction) => /^use\w*Effect$/.test(action.event);
    const act = (action: ComponentAction, line: HTMLElement) => {
      line.append(trigger(action, known));
      const main = mainEffect(action);
      if (!main) return;
      line.append(` → ${t(effectLabels[main.type])} `);
      inlineCode(line, main.text);
      const success = successOutcome(action);
      if (success && success !== main) {
        line.append(` · ${t('summaryOnSuccess')} → ${t(effectLabels[success.type])} `);
        inlineCode(line, success.text);
        if (success.goesTo) line.append(` (${fill('goesToScreen', { name: success.goesTo })})`);
      }
    };
    group(
      'summaryActions',
      actions.filter((action) => !automatic(action)),
      act,
    );
    group('summaryAutomatic', actions.filter(automatic), act);
    const limits = groupConditions(conditions).flatMap(({ parts, expression, members }) =>
      (['component', 'disabled'] as const).flatMap((effect) =>
        [true, false].flatMap((positive) => {
          const targets = members
            .filter((member) => member.condition.effect === effect && member.positive === positive)
            .map(({ condition }) => withTranslation(condition.target, known));
          return targets.length ? [{ effect, positive, parts, expression, targets }] : [];
        }),
      ),
    );
    group('summaryLimits', limits, ({ effect, positive, parts, expression, targets }, line) => {
      line.append(
        fill(conditionLabels[effect][positive ? 0 : 1], { target: targets.join(', ') }) + ' ',
      );
      if (parts)
        line.append(
          fill(parts.operator === 'all' ? 'summaryAll' : 'summaryAny', {
            count: parts.items.length,
          }),
        );
      else inlineCode(line, expression);
    });
    if (!table.childElementCount) node.remove();
  }

  function notes(snapshot: ComponentSnapshot): void {
    const values = [
      ...(snapshot.candidates > 1 ? [fill('ambiguousPlace', { count: snapshot.candidates })] : []),
      ...(snapshot.completion === 'partial' || snapshot.limited ? [t('partialAnalysis')] : []),
    ];
    for (const value of values) make('p', container, 'section-note', value);
  }
  const only = <K extends ComponentItem['kind']>(items: readonly ComponentItem[], kind: K) =>
    items.filter((item): item is Extract<ComponentItem, { kind: K }> => item.kind === kind);

  function render(
    snapshot: ComponentSnapshot | null,
    active: ReturnType<typeof activeLabel>,
    qaPanel: boolean,
    selectedControl: SourceReference | null,
    overviewText: string | undefined,
  ): void {
    const root = container.getRootNode();
    const focused = root instanceof ShadowRoot ? root.activeElement : null;
    const focus =
      focused instanceof HTMLElement && container.contains(focused)
        ? focused.dataset['focus']
        : undefined;
    const scroller = container.closest('#panel');
    const scroll = scroller?.scrollTop ?? 0;
    container.replaceChildren();
    if (overviewText !== undefined && hovered) {
      if (snapshot?.state === 'READY') {
        if (selectedControl) {
          const flows = businessFlows(snapshot.items, selectedControl, false);
          for (const { action } of flows.slice(0, 3)) {
            const primary =
              action.effects.find((e) => e.type === 'api' || e.inferred) ?? action.effects[0];
            const summary = make('div', container, 'overview-action');
            inlineCode(summary, action.handler);
            make('p', summary, '', primary ? effectText(primary, language) : 'UNKNOWN');
          }
          notes(snapshot);
        }
        renderTexts(only(snapshot.items, 'text'), hovered.component.name, overviewText);
      }
    } else renderComponent(snapshot, active, qaPanel, selectedControl);
    if (scroller) scroller.scrollTop = scroll;
    if (focus)
      container
        .querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)
        ?.focus({ preventScroll: true });
  }

  function renderComponent(
    snapshot: ComponentSnapshot | null,
    active: ReturnType<typeof activeLabel>,
    qaPanel: boolean,
    selectedControl: SourceReference | null,
  ): void {
    const target = current();
    if (!target) return;
    const quick = preview && !tool && translations && snapshot?.state === 'READY' ? preview : null;
    let tools = container;
    if (quick && snapshot && translations) {
      const text = quick.metadata.text;
      renderCompact(
        container,
        quick,
        snapshot.items,
        translations,
        language,
        /[0-9０-９]/.test(text)
          ? numericTranslation(text, snapshot.items, translations)?.text
          : undefined,
        disclosure,
        options.openEvidence,
      );
      notes(snapshot);
      renderTexts(only(snapshot.items, 'text'), target.component.name, text, true);
      const fold = disclosure(container, 'quick:tools', false);
      const summary = fold.querySelector('summary');
      if (summary) summary.textContent = t('compactTools');
      link(
        fold,
        fill('viewComponent', { name: target.component.name }),
        () => target,
        'whole-component',
      );
      tools = fold;
    }
    if (!qaPanel && (target.ancestors.length || path.length)) {
      const trail = make('nav', tools, 'component-trail');
      trail.setAttribute('aria-label', t('trail'));
      if (path.length) {
        const back = make('button', trail, 'component-link', '← ' + t('back'));
        back.type = 'button';
        back.dataset['focus'] = 'back';
        back.addEventListener('click', () => {
          tool = null;
          delete filter.cases;
          path = path.slice(0, -1);
          opened.clear();
          options.navigated();
        });
      }
      [...target.ancestors].reverse().forEach((reference, index, all) => {
        const position = all.length - 1 - index;
        link(
          trail,
          reference.name,
          () => {
            // A mounted parent is described with its own mapping; others only by name.
            const mounted = chain.findIndex(
              ({ component }) =>
                component.name === reference.name && component.source.file === reference.file,
            );
            return (
              (mounted >= 0 ? componentTarget(chain, mounted) : null) ?? {
                component: reference,
                revision: null,
                ancestors: target.ancestors.slice(position + 1),
                instance: null,
              }
            );
          },
          'trail:' + reference.name,
        );
        make('span', trail, '', '›').setAttribute('aria-hidden', 'true');
      });
      make('span', trail, 'tree-root', target.component.name);
    }
    const items = snapshot?.items ?? [];
    if (!qaPanel && (tool || snapshot?.state === 'READY'))
      toolBar(tools, language, tool, (next) => {
        tool = next;
        options.navigated();
      });
    if (quick) return;
    if (!snapshot || snapshot.state !== 'READY') {
      const message = make(
        'p',
        container,
        'section-note',
        !snapshot || snapshot.state === 'ANALYZING'
          ? t('loading')
          : snapshot.error === 'ROUTE_EXCLUDED'
            ? t('routeExcluded')
            : `${t('unavailable')} · ${snapshot.error ?? 'UNKNOWN'}`,
      );
      message.dataset['testid'] = 'component-state';
      if (preview && snapshot?.state === 'ANALYZING') {
        message.classList.add('ai-message', 'pending', 'placeholder');
        message.setAttribute('role', 'status');
      }
      if (snapshot?.state === 'FAILED' && snapshot.error !== 'ROUTE_EXCLUDED') {
        const retry = make('button', container, 'component-link', t('retry'));
        retry.type = 'button';
        retry.addEventListener('click', options.retry);
      }
    }
    if (tool) {
      if (snapshot?.state === 'READY') {
        notes(snapshot);
        showTool(container, language, tool, items, options, filter, selectedControl);
      }
    } else {
      const matches = (item: ComponentCondition | ComponentAction) =>
        active &&
        item.dynamicLabel?.start.line === active.start.line &&
        item.dynamicLabel.start.column === active.start.column &&
        item.dynamicLabel.choices.includes(active.match);
      const texts = only(items, 'text'),
        data = only(items, 'data'),
        conditions = only(items, 'condition').map((item) =>
          active && matches(item) ? { ...item, target: item.target + ' ' + active.match } : item,
        ),
        actions = only(items, 'action').map((item) =>
          active && matches(item) ? { ...item, label: active.match } : item,
        );
      const known = new Map(texts.map((text) => [text.text, text.id]));
      if (
        snapshot?.state === 'READY' &&
        (texts.length || data.length || conditions.length || actions.length)
      )
        renderSummary(data, conditions, actions, known);
      if (!(boundary && privateElement(boundary.element)))
        renderTexts(texts, target.component.name);
      renderTree(only(items, 'node'));
      renderData(data);
      renderConditions(
        conditions,
        known,
        new Set(data.flatMap(({ steps }) => steps.flatMap(({ code }) => (code ? [code] : [])))),
      );
      renderActions(actions, known);
      if (snapshot?.state === 'READY') {
        if (!container.querySelector('section')) {
          const empty = make('p', container, 'section-note', t('nothingToShow'));
          empty.dataset['testid'] = 'component-state';
        }
        notes(snapshot);
      }
    }
  }

  return {
    update(
      next: ComponentBoundary | null,
      mode: 'compact' | 'overview' | 'tester' | null,
      nextLanguage: DisplayLanguage,
      snapshot: () => ComponentSnapshot | null,
      prepared: TranslationSnapshot,
      metadata: ElementMetadata | null,
      compact: Preview | null = null,
      waiting = false,
      overviewActions = false,
    ): void {
      const qaPanel = mode === 'tester';
      const overview = mode === 'overview';
      const mapping = next ? resolveElementSource(next.element) : null;
      const key = next
        ? `${next.component.id}:${mapping?.status === 'VERIFIED' ? mapping.revision : ''}`
        : '';
      if (next?.element !== boundary?.element || key !== chainKey) {
        const moved = next?.element !== boundary?.element;
        boundary = next;
        chainKey = key;
        chain = next ? componentChain(next.element) : [];
        hovered = componentTarget(chain);
        if (moved) {
          tool = null;
          ideControls = false;
          delete filter.cases;
          filter.query = '';
          path = [];
          opened.clear();
          const scroller = container.closest('#panel');
          if (scroller) scroller.scrollTop = 0;
        }
      }
      if (qaPanel) {
        if (path.length) {
          path = [];
          delete filter.cases;
        }
        if (tool !== 'qa') ideControls = true;
        tool = 'qa';
      } else if (mode === 'compact' && ideControls) {
        tool = null;
        ideControls = false;
      }
      const target = overview ? hovered : current();
      container.hidden =
        !mode ||
        !target ||
        (overview &&
          (!metadata ||
            metadata.redacted ||
            metadata.mapping.status !== 'VERIFIED' ||
            !boundary ||
            privateElement(boundary.element)));
      if (container.hidden || !target) return;
      if (mode === 'compact' && waiting) {
        if (stamp !== 'waiting') {
          container.replaceChildren();
          make(
            'div',
            container,
            'ai-message pending placeholder',
            label(nextLanguage, 'loading'),
          ).setAttribute('role', 'status');
          stamp = 'waiting';
        }
        return;
      }
      // A controls snapshot also carries the Overview content. Keep live QA drafts intact.
      preview = mode === 'compact' && !path.length ? compact : null;
      const id =
        preview?.metadata.mapping.status === 'VERIFIED' ? preview.metadata.mapping.elementId : '';
      if (id && id !== previewId) {
        opened.clear();
        const panel = container.closest('#panel');
        if (panel) panel.scrollTop = 0;
        previewId = id;
      }
      const explore = overviewActions
        ? 'controls'
        : overview && tool !== 'qa'
          ? null
          : (tool ?? (preview ? 'controls' : null));
      options.describe(
        explore ? { ...target, explore: explore === 'impact' ? 'impact' : 'controls' } : target,
      );
      language = nextLanguage;
      translations = prepared;
      const value = snapshot();
      const matched = overview || path.length ? null : activeLabel(value?.items ?? [], metadata);
      const overviewText = overview ? metadata?.text : undefined;
      const selectedControl =
        (qaPanel || overviewActions) && metadata?.mapping.status === 'VERIFIED'
          ? metadata.mapping.source
          : null;
      const nextStamp = [
        mode,
        overviewText,
        id,
        preview?.root,
        preview?.metadata.text,
        preview?.metadata.accessibleLabel,
        preview?.purpose?.id,
        selectedControl?.file,
        selectedControl?.start?.line,
        selectedControl?.start?.column,
        tool,
        matched?.start.line,
        matched?.start.column,
        matched?.match,
        chainKey,
        path.length,
        target.component.name,
        value?.requestId,
        value?.version,
        tool && !overview ? 0 : prepared.version,
        tool === 'qa' ? options.aiState?.() : '',
        language,
      ].join('|');
      if (nextStamp === stamp && container.childElementCount) return;
      stamp = nextStamp;
      render(value, matched, qaPanel, selectedControl, overviewText);
    },
    requestControls(): boolean {
      if (!hovered || !boundary || privateElement(boundary.element)) return false;
      options.describe({ ...hovered, explore: 'controls' });
      return true;
    },
    numericLabel(
      text: string,
      snapshot: () => ComponentSnapshot | null,
      screen: TranslationSnapshot,
    ) {
      if (!hovered || !/[0-9０-９]/.test(text)) return null;
      // Overview already requested the same component, including numeric templates.
      const source = snapshot();
      if (
        source?.state !== 'READY' ||
        source.component.file !== hovered.component.file ||
        source.component.name !== hovered.component.name
      )
        return null;
      return numericTranslation(text, source.items, screen);
    },
    /** Component currently described; differs from the hovered one after following a name. */
    current: (): ComponentReference | null => current()?.component ?? null,
    get exploring() {
      return path.length > 0;
    },
    reset(): void {
      tool = null;
      ideControls = false;
      filter.query = '';
      boundary = null;
      chainKey = '';
      chain = [];
      path = [];
      delete filter.cases;
      hovered = null;
      stamp = '';
      previewId = '';
      preview = null;
      opened.clear();
      container.replaceChildren();
    },
  };
}
