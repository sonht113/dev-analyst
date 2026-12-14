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
} from '@sonht113/core';
import {
  componentChain,
  componentTarget,
  type ComponentSnapshot,
  type ComponentTarget,
  type TranslationSnapshot,
} from './component-client.js';
import { label, type DisplayLanguage, type Label } from './inspection-strings.js';
import { resolveElementSource, type ComponentBoundary } from './mapping-runtime.js';
import { privateElement } from './metadata.js';

const GROUP_THRESHOLD = 12,
  CONDITION_LIMIT = 6,
  DATA_LIMIT = 5,
  ACTION_LIMIT = 6;

const squash = (value: string): string => value.replace(/\s+/g, ' ').trim();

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

/** Renders what one component does in five sections; a section without content is left out. */
export function createComponentView(
  container: HTMLElement,
  options: {
    /** Requests the facts of one component; called again with the same target on every render. */
    readonly describe: (target: ComponentTarget) => void;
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
  function row(text: ComponentText, parent: HTMLElement): void {
    const item = make('li', parent);
    item.dataset['testid'] = 'translation-row';
    make('span', item, 'ja', text.text).lang = 'ja';
    const translated = translations?.texts.get(text.id);
    const value = make(
      'span',
      item,
      translated ? 'vi' : 'vi pending',
      translated?.text ??
        (['AI_DISABLED', 'FAILED'].includes(translations?.state ?? '') ? '—' : '…'),
    );
    value.lang = 'vi';
    if (translated)
      value.title = t(translated.origin === 'glossary' ? 'originGlossary' : 'originAi');
  }
  function renderTexts(texts: readonly ComponentText[], name: string): void {
    const unique = [...new Map(texts.map((text) => [text.id, text])).values()];
    if (!unique.length) return;
    const node = section('translation', 'sectionTranslation', unique.length);
    const missing = unique.filter((text) => !translations?.texts.has(text.id)).length;
    const note = translationNote(missing);
    if (note) make('p', node, 'section-note', note).dataset['testid'] = 'translation-note';
    // Order is a local reading aid; which texts exist is decided by source only.
    const element = !path.length ? boundary : shownBoundary();
    const rendered = element ? renderedText(element) : '';
    const shown = rendered ? unique.filter((text) => isRendered(text.text, rendered)) : unique;
    const hidden = unique.filter((text) => !shown.includes(text));
    const list = (items: readonly ComponentText[], parent: HTMLElement) => {
      const node = make('ul', parent, 'translations');
      items.forEach((text) => row(text, node));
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
    const children = nodes.filter((node) => node.depth > 0);
    const root = nodes[0];
    if (!children.length || !root) return;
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
      const notes = [
        ...(entry.count > 1 ? [`×${entry.count}`] : []),
        ...(entry.relation.type === 'each'
          ? [fill('relationEach', { expression: entry.relation.expression ?? '' })]
          : entry.relation.type === 'when'
            ? [fill('relationWhen', { expression: entry.relation.expression ?? '' })]
            : entry.relation.type === 'unless'
              ? [fill('relationUnless', { expression: entry.relation.expression ?? '' })]
              : []),
      ];
      if (notes.length) make('span', item, 'tree-note', ` ${notes.join(' · ')}`);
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
      const codes = [
        ...new Set(
          data.steps.flatMap((step) => (step.code && step.type !== 'initial' ? [step.code] : [])),
        ),
      ];
      if (codes.length)
        make('pre', group, 'source-code', codes.slice(0, 5).join('\n')).tabIndex = 0;
      for (const api of data.apis) {
        const line = make('p', group, 'api-line');
        make('code', line, '', endpoint(api.method, api.endpoint));
        line.append(` → ${api.response ? '' : t('responseUnknown')}`);
        if (api.response) make('code', line, '', api.response);
      }
      if (data.updates.length) {
        const line = make('p', group, 'section-note', t('updatedBy') + ' ');
        data.updates.forEach((update, position) => {
          if (position) line.append(', ');
          make('code', line, '', update.code ?? update.name);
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
  function renderConditions(
    items: readonly ComponentCondition[],
    known: ReadonlyMap<string, string>,
  ): void {
    if (!items.length) return;
    const node = section('conditions', 'sectionConditions');
    rest(node, 'conditions', items, CONDITION_LIMIT, (condition, parent) => {
      const entry = make('div', parent, 'condition');
      entry.dataset['effect'] = condition.effect;
      const line = make('p', entry);
      line.append(
        fill(conditionLabels[condition.effect][condition.branch === 'when' ? 0 : 1], {
          target: withTranslation(condition.target, known),
        }) + ' ',
      );
      make('code', line, '', condition.expression);
      if (condition.notes.length) make('p', entry, 'section-note code', condition.notes.join('\n'));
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
  function outcome(item: HTMLElement, effect: ComponentEffect, shared: string | null): void {
    item.dataset['effect'] = effect.type;
    if (effect.onError) make('span', item, 'on-error', t('onError') + ' ');
    item.append(t(effectLabels[effect.type]) + ' ');
    make('code', item, '', effect.text);
    if (effect.response) {
      item.append(' → ');
      make('code', item, '', effect.response);
    }
    if (effect.owner) item.append(` (${effect.owner})`);
    if (effect.affects.length)
      item.append(` · ${fill('affects', { names: effect.affects.join(', ') })}`);
    const when = [shared, effect.when].filter(Boolean).join(' && ');
    if (when) {
      const guard = make('span', item, 'section-note', ` · ${t('onlyWhen')} `);
      make('code', guard, '', when);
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
        const main =
          action.effects.find((effect) => effect.type === 'api') ??
          action.effects.find((effect) => effect.type === 'navigation') ??
          action.effects[0];
        if (main) summary.append(` → ${t(effectLabels[main.type])} ${main.text}`);
        if (action.effects.length > 1) summary.append(` +${action.effects.length - 1}`);
      }
      if (action.when) {
        const guard = make('p', entry, 'section-note', t('onlyWhen') + ' ');
        make('code', guard, '', action.when);
      }
      const list = make('ol', entry, 'effects');
      for (const effect of action.effects) {
        outcome(make('li', list), effect, null);
      }
      if (action.limited) make('p', entry, 'section-note', t('more'));
    });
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

  function render(snapshot: ComponentSnapshot | null): void {
    const root = container.getRootNode();
    const focused = root instanceof ShadowRoot ? root.activeElement : null;
    const focus =
      focused instanceof HTMLElement && container.contains(focused)
        ? focused.dataset['focus']
        : undefined;
    const scroller = container.parentElement;
    const scroll = scroller?.scrollTop ?? 0;
    container.replaceChildren();
    const target = current();
    if (!target) return;
    if (target.ancestors.length || path.length) {
      const trail = make('nav', container, 'component-trail');
      trail.setAttribute('aria-label', t('trail'));
      if (path.length) {
        const back = make('button', trail, 'component-link', '← ' + t('back'));
        back.type = 'button';
        back.dataset['focus'] = 'back';
        back.addEventListener('click', () => {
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
    }
    const texts = only(items, 'text');
    if (!(boundary && privateElement(boundary.element))) renderTexts(texts, target.component.name);
    renderTree(only(items, 'node'));
    renderData(only(items, 'data'));
    const known = new Map(texts.map((text) => [text.text, text.id]));
    renderConditions(only(items, 'condition'), known);
    renderActions(only(items, 'action'), known);
    if (snapshot?.state === 'READY') {
      if (!container.querySelector('section')) {
        const empty = make('p', container, 'section-note', t('nothingToShow'));
        empty.dataset['testid'] = 'component-state';
      }
      notes(snapshot);
    }
    if (scroller) scroller.scrollTop = scroll;
    if (focus)
      container
        .querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)
        ?.focus({ preventScroll: true });
  }

  return {
    update(
      next: ComponentBoundary | null,
      active: boolean,
      nextLanguage: DisplayLanguage,
      snapshot: () => ComponentSnapshot | null,
      prepared: TranslationSnapshot,
    ): void {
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
          path = [];
          opened.clear();
          if (container.parentElement) container.parentElement.scrollTop = 0;
        }
      }
      const target = current();
      container.hidden = !active || !target;
      if (container.hidden || !target) return;
      options.describe(target);
      language = nextLanguage;
      translations = prepared;
      const value = snapshot();
      const nextStamp = [
        chainKey,
        path.length,
        target.component.name,
        value?.requestId,
        value?.version,
        prepared.version,
        language,
      ].join('|');
      if (nextStamp === stamp && container.childElementCount) return;
      stamp = nextStamp;
      render(value);
    },
    /** Component currently described; differs from the hovered one after following a name. */
    current: (): ComponentReference | null => current()?.component ?? null,
    reset(): void {
      boundary = null;
      chainKey = '';
      chain = [];
      path = [];
      hovered = null;
      stamp = '';
      opened.clear();
      container.replaceChildren();
    },
  };
}
