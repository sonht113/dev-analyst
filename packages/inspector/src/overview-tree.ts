import type { ComponentNode, ComponentReference, SourceReference } from '@devanalyst/core';
import { componentChain, type ComponentSnapshot } from './component-client.js';
import { setIcon } from './inspection-panel.js';
import { label, type DisplayLanguage, type Label } from './inspection-strings.js';
import { resolveElementSource, type ComponentBoundary } from './mapping-runtime.js';
import { privateElement } from './metadata.js';

export function treeNote(entry: ComponentNode, language: DisplayLanguage): string {
  const { count, relation } = entry;
  const keys = { each: 'relationEach', when: 'relationWhen', unless: 'relationUnless' } as const;
  const condition =
    relation.type === 'always'
      ? ''
      : label(language, keys[relation.type]).replace(
          '{expression}',
          () => relation.expression ?? '',
        );
  return [count > 1 ? '×' + count : '', condition].filter(Boolean).join(' · ');
}

function matches(reference: ComponentReference, source: SourceReference) {
  return (
    reference.file === source.file &&
    reference.start.line === source.start?.line &&
    reference.start.column === source.start.column
  );
}

type Path = readonly ComponentReference[];

/** A row describes a declaration path. Repeated rows may have several live DOM roots. */
function belongsTo(path: Path, chain: readonly ComponentBoundary[], root: Element) {
  return (
    chain[path.length - 1]?.element === root &&
    path.every((reference, index) => {
      const boundary = chain[path.length - 1 - index];
      return boundary && matches(reference, boundary.component.source);
    })
  );
}

function instances(root: Element, path: Path) {
  const results: Element[] = [];
  const target = path.at(-1);
  const realm = root.ownerDocument.defaultView;
  if (!target || !realm || !root.isConnected || privateElement(root))
    return { results, limited: false };
  // Limit lookups to the original mapped component and bound work on large lists.
  const walker = root.ownerDocument.createTreeWalker(root, 1);
  let budget = 1500;
  for (let element: Node | null = root; element; element = walker.nextNode()) {
    if (--budget < 0 || results.length >= 32) return { results, limited: true };
    if (!(element instanceof realm.Element)) continue;
    const mapping = resolveElementSource(element);
    if (
      mapping.status === 'VERIFIED' &&
      mapping.component &&
      matches(target, mapping.component.source) &&
      !privateElement(element)
    ) {
      const chain = componentChain(element);
      if (
        chain[0]?.element === element &&
        belongsTo(path, chain, root) &&
        (element.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true) &&
        element.getClientRects().length
      )
        results.push(element);
    }
    if (path.length === 1) break;
  }
  return { results, limited: false };
}

function add<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  cls = '',
  text = '',
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  if (node instanceof HTMLButtonElement) node.type = 'button';
  parent.append(node);
  return node;
}

interface Row {
  path: Path;
  name: HTMLButtonElement;
  children: HTMLUListElement;
  toggle: HTMLButtonElement;
  parent: Row | undefined;
}

function expand(row: Row, open: boolean) {
  row.children.hidden = !open;
  row.toggle.setAttribute('aria-expanded', String(open));
}

export function createOverviewTree(
  select: (element: Element) => void,
  highlight: (elements: readonly Element[]) => void,
  openSource: ((source: SourceReference) => Promise<void>) | undefined,
) {
  const section = document.createElement('details');
  section.className = 'component-section overview-tree';
  section.dataset['section'] = 'structure';
  section.hidden = true;
  const heading = add(add(section, 'summary'), 'h3');
  const list = add(section, 'ul', 'component-tree');
  const message = add(section, 'div', 'section-note');
  message.setAttribute('role', 'status');
  const picker = add(section, 'div', 'tree-picker');
  const instance = document.createElement('span');
  instance.className = 'tree-instance';
  let root: Element | null = null;
  let selected: Element | null = null;
  let selection: Element | null = null;
  let activeRow: Row | undefined;
  let language: DisplayLanguage = 'en';
  let nodes: readonly ComponentNode[] = [];
  let snapshotVersion = -1;
  let rows: Row[] = [];
  let revision = '';
  const t = (key: Label) => label(language, key);

  function clearPicker() {
    picker.replaceChildren();
    picker.remove();
    message.textContent = '';
    highlight([]);
  }
  function reset() {
    if (!root) return;
    clearPicker();
    section.hidden = true;
    root = selected = null;
    selection = null;
    activeRow = undefined;
    nodes = [];
    snapshotVersion = -1;
    rows = [];
    list.replaceChildren();
  }
  function preview(button: HTMLButtonElement, targets: () => Element[]) {
    const show = () => highlight(targets());
    const hide = () => highlight([]);
    button.addEventListener('pointerenter', show);
    button.addEventListener('pointerleave', hide);
    button.addEventListener('focus', show);
    button.addEventListener('blur', hide);
  }
  function choose(row: Row) {
    clearPicker();
    if (!root) return;
    const { results, limited } = instances(root, row.path);
    const [first] = results;
    if (first && results.length === 1 && !limited) {
      select(first);
      return;
    }
    row.name.parentElement?.after(message);
    message.textContent = limited
      ? t('treeLimited')
      : results.length
        ? t('treeChoose')
        : t('treeMissing');
    if (!results.length) return;
    message.after(picker);
    results.forEach((element, index) => {
      const button = add(picker, 'button', '', '#' + (index + 1));
      button.setAttribute('aria-label', row.name.textContent + ' ' + (index + 1));
      if (element === selected) button.setAttribute('aria-current', 'true');
      const valid = () => root && instances(root, row.path).results[index] === element;
      preview(button, () => (valid() ? [element] : []));
      button.addEventListener('click', () => {
        if (!valid()) return choose(row);
        row.name.focus({ preventScroll: true });
        clearPicker();
        select(element);
      });
    });
  }
  function showPosition() {
    instance.remove();
    if (!activeRow || !root || !selected || selected === root) return;
    const { results, limited } = instances(root, activeRow.path);
    const index = results.indexOf(selected);
    if (index < 0 || (results.length < 2 && !limited)) return;
    instance.textContent = '#' + (index + 1);
    activeRow.name.after(instance);
  }
  function changed(records: readonly MutationRecord[]) {
    return (
      root &&
      selected !== root &&
      !section.hidden &&
      records.some((record) => record.type === 'childList' && root?.contains(record.target))
    );
  }
  function draw() {
    clearPicker();
    heading.textContent = t('sectionStructure');
    list.replaceChildren();
    rows = [];
    const stack: Row[] = [];
    for (const node of nodes) {
      stack.length = node.depth;
      const parent = stack.at(-1);
      if (node.depth && !parent) continue;
      const item = add(parent?.children ?? list, 'li');
      item.dataset['depth'] = String(node.depth);
      const line = add(item, 'div', 'tree-row');
      const toggle = add(line, 'button', 'tree-toggle');
      toggle.hidden = true;
      toggle.setAttribute('aria-label', t('treeBranch').replace('{name}', node.name));
      const name = add(line, 'button', node.depth ? 'tree-name' : 'tree-name tree-root', node.name);
      const note = treeNote(node, language);
      if (note) add(line, 'span', 'tree-note', note);
      const reference = node.reference;
      const path =
        reference && (!parent || parent.path.length) ? [...(parent?.path ?? []), reference] : [];
      const row = { path, name, parent, toggle, children: add(item, 'ul') };
      if (parent) parent.toggle.hidden = false;
      stack.push(row);
      rows.push(row);
      expand(row, true);
      toggle.addEventListener('click', () => {
        clearPicker();
        expand(row, !!row.children.hidden);
      });
      name.disabled = !path.length;
      preview(name, () => (root ? instances(root, path).results : []));
      name.addEventListener('click', () => choose(row));
      if (reference && openSource) {
        const source = add(line, 'button', 'tree-source');
        setIcon(source, 'file', t('openSource') + ' · ' + node.name);
        source.title += ' · ' + reference.file + ':' + reference.start.line;
        source.addEventListener(
          'click',
          () =>
            void openSource({
              file: reference.file,
              start: reference.start,
              end: reference.start,
            }),
        );
      }
    }
    selected = null;
  }

  function update(
    scope: ComponentBoundary,
    active: ComponentBoundary,
    targetElement: Element,
    snapshot: ComponentSnapshot | null,
    locale: DisplayLanguage,
    initiallyOpen = true,
  ) {
    const element = scope.element;
    if (root && (!root.contains(element) || privateElement(root))) reset();
    if (!root || root === element) {
      const mapping = resolveElementSource(element);
      if (mapping.status !== 'VERIFIED' || !snapshot || snapshot.state !== 'READY') {
        if (
          root &&
          (mapping.status !== 'VERIFIED' ||
            mapping.revision !== revision ||
            snapshot?.state === 'FAILED')
        )
          reset();
        return;
      }
      if (
        root !== element ||
        revision !== mapping.revision ||
        snapshot.version !== snapshotVersion
      ) {
        const next = snapshot.items.filter((item) => item.kind === 'node');
        if (!next.length || next[0]?.depth !== 0) return reset();
        snapshotVersion = snapshot.version;
        const changed = !root || JSON.stringify(nodes) !== JSON.stringify(next);
        if (root !== element) section.open = initiallyOpen;
        root = element;
        nodes = next;
        revision = mapping.revision;
        if (changed) {
          language = locale;
          draw();
        }
      }
    }
    if (language !== locale) {
      language = locale;
      draw();
    }
    section.hidden = false;
    if (active.element === selected && selection === targetElement) return;
    selection = targetElement;
    selected = active.element;
    clearPicker();
    const chain = componentChain(selected);
    const matches = rows.filter((row) => root && belongsTo(row.path, chain, root));
    const current = matches.length === 1 ? matches[0] : undefined;
    activeRow = current;
    showPosition();
    for (const row of rows) row.name.removeAttribute('aria-current');
    if (!current) return;
    current.name.setAttribute('aria-current', 'true');
    for (let parent = current.parent; parent; parent = parent.parent) expand(parent, true);
    const bounds = list.getBoundingClientRect();
    const target = current.name.getBoundingClientRect();
    if (target.top < bounds.top || target.bottom > bounds.bottom)
      list.scrollTop += target.top - bounds.top - bounds.height / 2;
  }
  return { section, update, reset, clearPicker, showPosition, changed };
}
