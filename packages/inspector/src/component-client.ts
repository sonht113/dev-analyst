import type {
  ComponentItem,
  ComponentReference,
  ComponentUpdate,
  RoutePayload,
  ScreenTranslation,
  TranslationLanguage,
} from '@sonht113/core';
import {
  resolveComponentBoundary,
  resolveElementSource,
  type ComponentBoundary,
} from './mapping-runtime.js';

/** What to describe. Names, files and positions only; never DOM text or values. */
export interface ComponentTarget {
  readonly component: ComponentReference;
  readonly revision: string | null;
  readonly ancestors: readonly ComponentReference[];
  readonly instance: { readonly index: number; readonly total: number } | null;
}
export interface ComponentSnapshot {
  readonly requestId: string;
  readonly component: ComponentReference;
  readonly state: ComponentUpdate['state'];
  readonly error: string | null;
  readonly completion: ComponentUpdate['completion'];
  readonly limited: boolean;
  readonly candidates: number;
  readonly items: readonly ComponentItem[];
  readonly version: number;
}
export interface TranslationSnapshot {
  readonly language: TranslationLanguage;
  readonly state: ScreenTranslation['state'] | 'WAITING';
  readonly error: string | null;
  readonly completed: number;
  readonly total: number;
  readonly version: number;
  readonly texts: ReadonlyMap<string, ScreenTranslation['items'][number]>;
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, length: number): value is string =>
  typeof value === 'string' && value.length <= length;
const optional = (value: unknown, length: number): boolean => value === null || text(value, length);
const count = (value: unknown, maximum: number): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= maximum;
const digest = (value: unknown): boolean =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const errorCode = (value: unknown): boolean =>
  value === null || (typeof value === 'string' && /^[A-Z_]{1,64}$/.test(value));
const list = (value: unknown, maximum: number, check: (item: unknown) => boolean): boolean =>
  Array.isArray(value) && value.length <= maximum && value.every(check);
const file = (value: unknown): boolean =>
  text(value, 1024) &&
  value.length > 0 &&
  !value.startsWith('/') &&
  !/[\\:\0]/.test(value) &&
  !value.split('/').includes('..');
const position = (value: unknown): boolean =>
  record(value) && count(value['line'], 10_000_000) && count(value['column'], 10_000_000);
const source = (value: unknown): boolean =>
  record(value) &&
  file(value['file']) &&
  (value['start'] === null || position(value['start'])) &&
  (value['end'] === null || position(value['end']));
const reference = (value: unknown): boolean =>
  record(value) && text(value['name'], 160) && file(value['file']) && position(value['start']);
const step = (value: unknown): boolean =>
  record(value) &&
  text(value['type'], 32) &&
  text(value['name'], 160) &&
  optional(value['owner'], 160) &&
  optional(value['code'], 320) &&
  (value['source'] === null || source(value['source']));
const api = (value: unknown): boolean =>
  record(value) &&
  optional(value['method'], 16) &&
  text(value['endpoint'], 320) &&
  optional(value['response'], 320) &&
  source(value['source']);
const effect = (value: unknown): boolean =>
  record(value) &&
  text(value['type'], 32) &&
  text(value['text'], 320) &&
  optional(value['owner'], 160) &&
  optional(value['when'], 320) &&
  ['start', 'after', 'error', 'always'].includes(String(value['moment'])) &&
  optional(value['response'], 320) &&
  (value['payload'] === undefined || optional(value['payload'], 320)) &&
  (value['goesTo'] === undefined || optional(value['goesTo'], 160)) &&
  list(value['affects'], 4, (item) => text(item, 160)) &&
  source(value['source']);
const parts = (value: unknown): boolean =>
  record(value) &&
  ['all', 'any'].includes(String(value['operator'])) &&
  typeof value['negated'] === 'boolean' &&
  list(value['items'], 8, (item) => text(item, 320)) &&
  Array.isArray(value['items']) &&
  value['items'].length > 1;
function item(value: unknown): value is ComponentItem {
  if (!record(value)) return false;
  switch (value['kind']) {
    case 'text':
      return (
        digest(value['id']) &&
        text(value['text'], 500) &&
        text(value['component'], 160) &&
        source(value['source'])
      );
    case 'node': {
      const relation = value['relation'];
      return (
        count(value['depth'], 8) &&
        text(value['name'], 160) &&
        count(value['count'], 999) &&
        record(relation) &&
        ['always', 'when', 'unless', 'each'].includes(String(relation['type'])) &&
        optional(relation['expression'], 320) &&
        (value['reference'] === null || reference(value['reference']))
      );
    }
    case 'data':
      return (
        text(value['name'], 160) &&
        list(value['steps'], 10, step) &&
        list(value['apis'], 4, api) &&
        list(value['updates'], 4, step)
      );
    case 'condition':
      return (
        ['component', 'part', 'text', 'disabled', 'filter'].includes(String(value['effect'])) &&
        text(value['target'], 160) &&
        ['when', 'unless'].includes(String(value['branch'])) &&
        text(value['expression'], 320) &&
        (value['parts'] === null || parts(value['parts'])) &&
        list(value['notes'], 3, (note) => text(note, 320)) &&
        source(value['source'])
      );
    case 'action':
      return (
        text(value['event'], 160) &&
        text(value['target'], 160) &&
        optional(value['label'], 160) &&
        text(value['handler'], 320) &&
        optional(value['when'], 320) &&
        list(value['effects'], 12, effect) &&
        typeof value['limited'] === 'boolean' &&
        source(value['source'])
      );
    default:
      return false;
  }
}
export function isComponentUpdate(value: unknown): value is ComponentUpdate {
  return (
    record(value) &&
    typeof value['requestId'] === 'string' &&
    /^[a-f0-9-]{36}$/.test(value['requestId']) &&
    ['ANALYZING', 'READY', 'FAILED'].includes(String(value['state'])) &&
    errorCode(value['error']) &&
    ['complete', 'partial'].includes(String(value['completion'])) &&
    typeof value['limited'] === 'boolean' &&
    typeof value['reset'] === 'boolean' &&
    count(value['candidates'], 999) &&
    list(value['items'], 32, item)
  );
}
export function isScreenTranslation(value: unknown): value is ScreenTranslation {
  return (
    record(value) &&
    ['vi', 'en'].includes(String(value['language'])) &&
    ['TRANSLATING', 'READY', 'FAILED', 'AI_DISABLED'].includes(String(value['state'])) &&
    errorCode(value['error']) &&
    count(value['completed'], 100_000) &&
    count(value['total'], 100_000) &&
    list(
      value['items'],
      32,
      (entry) =>
        record(entry) &&
        digest(entry['id']) &&
        text(entry['text'], 1500) &&
        entry['text'].length > 0 &&
        ['glossary', 'ai'].includes(String(entry['origin'])),
    )
  );
}

const toReference = (boundary: ComponentBoundary): ComponentReference | null => {
  const { name, source } = boundary.component;
  return source.start && name
    ? { name: name.slice(0, 160), file: source.file, start: source.start }
    : null;
};
/** Components around an element, nearest first, from recorded source ownership only. */
export function componentChain(element: Element): ComponentBoundary[] {
  const chain: ComponentBoundary[] = [];
  let current: Element | null = element;
  while (current && chain.length < 8) {
    const boundary = resolveComponentBoundary(current);
    if (!boundary) break;
    if (toReference(boundary)) chain.push(boundary);
    const root: Node = boundary.element.getRootNode();
    current =
      boundary.element.parentElement ??
      (root.nodeType === 11 && 'host' in root ? (root.host as Element) : null);
  }
  return chain;
}
/** Position among equal components under one parent, which lets Node pick the exact JSX place. */
function instanceOf(
  chain: readonly ComponentBoundary[],
  index: number,
): ComponentTarget['instance'] {
  const own = chain[index],
    parent = chain[index + 1];
  if (!own || !parent) return null;
  const walker = parent.element.ownerDocument.createTreeWalker(parent.element, 1);
  let position = -1,
    total = 0,
    visited = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (++visited > 1500) return null;
    const element = node as Element;
    const mapping = resolveElementSource(element);
    if (mapping.status !== 'VERIFIED' || mapping.component?.id !== own.component.id) continue;
    if (resolveComponentBoundary(element)?.element !== element) continue;
    if (element === own.element) position = total;
    total++;
  }
  return position >= 0 && total <= 1000 ? { index: position, total } : null;
}
export function componentTarget(
  chain: readonly ComponentBoundary[],
  index = 0,
): ComponentTarget | null {
  const boundary = chain[index];
  const component = boundary ? toReference(boundary) : null;
  if (!boundary || !component) return null;
  const mapping = resolveElementSource(boundary.element);
  return {
    component,
    revision: mapping.status === 'VERIFIED' ? mapping.revision : null,
    ancestors: chain.slice(index + 1).flatMap((item) => toReference(item) ?? []),
    instance: instanceOf(chain, index),
  };
}

/** Holds the described component and the translations prepared for this screen. */
export function createComponentClient(options: {
  readonly send: (type: 'component.request', payload: unknown) => boolean;
  readonly route: () => RoutePayload;
  readonly changed: () => void;
}) {
  let current: ComponentSnapshot | null = null,
    signature = '',
    version = 0,
    attempted = 0,
    stopped = false;
  const cache = new Map<string, ComponentSnapshot>();
  /** Both languages are kept, so switching back shows known translations at once. */
  const texts: Record<TranslationLanguage, Map<string, ScreenTranslation['items'][number]>> = {
    vi: new Map(),
    en: new Map(),
  };
  let translation: Omit<TranslationSnapshot, 'texts'> = {
    language: 'vi',
    state: 'WAITING',
    error: null,
    completed: 0,
    total: 0,
    version: 0,
  };
  return {
    describe(target: ComponentTarget): void {
      if (stopped) return;
      const key = JSON.stringify([target, options.route().pathname, options.route().hashPath]);
      const failed = current?.error === 'BRIDGE_DISCONNECTED';
      // The render loop repeats this call; a refused send is retried at most once a second.
      if (signature === key && !(failed && Date.now() - attempted >= 1000)) return;
      signature = key;
      attempted = Date.now();
      const known = cache.get(key);
      if (known) {
        current = { ...known, version: ++version };
        options.changed();
        return;
      }
      const same =
        current?.component.file === target.component.file &&
        current.component.name === target.component.name;
      const requestId = crypto.randomUUID();
      current = {
        requestId,
        component: target.component,
        state: 'ANALYZING',
        error: null,
        completion: 'complete',
        limited: false,
        candidates: 0,
        // A refresh of the same component keeps its last facts until the new ones arrive.
        items: same ? (current?.items ?? []) : [],
        version: ++version,
      };
      if (!options.send('component.request', { requestId, ...target, route: options.route() })) {
        current = { ...current, state: 'FAILED', error: 'BRIDGE_DISCONNECTED' };
      }
      options.changed();
    },
    accept(input: unknown): boolean {
      if (!isComponentUpdate(input)) return false;
      if (!current || current.requestId !== input.requestId) return true;
      const items =
        input.state === 'ANALYZING' && !input.items.length
          ? current.items
          : [...(input.reset ? [] : current.items), ...input.items].slice(0, 600);
      current = {
        ...current,
        state: input.state,
        error: input.error,
        completion: input.completion,
        limited: input.limited,
        candidates: input.candidates,
        items,
        version: ++version,
      };
      if (input.state === 'READY') {
        if (cache.size >= 32) cache.delete(cache.keys().next().value ?? '');
        cache.set(signature, current);
      }
      options.changed();
      return true;
    },
    acceptTranslation(input: unknown): boolean {
      if (!isScreenTranslation(input)) return false;
      const known = texts[input.language];
      for (const entry of input.items) {
        if (known.size >= 5000 && !known.has(entry.id))
          known.delete(known.keys().next().value ?? '');
        known.set(entry.id, entry);
      }
      // Sent before this tab's change of language was received.
      if (input.language !== translation.language) return true;
      translation = {
        language: input.language,
        state: input.state,
        error: input.error,
        completed: input.completed,
        total: input.total,
        version: translation.version + 1,
      };
      options.changed();
      return true;
    },
    /** Shows another target language. The caller tells Node, which prepares the missing texts. */
    setLanguage(language: TranslationLanguage): void {
      if (stopped || language === translation.language) return;
      translation = {
        language,
        state: 'WAITING',
        error: null,
        completed: 0,
        total: 0,
        version: translation.version + 1,
      };
      options.changed();
    },
    /** Source or route changed: prepared facts are requested again, translations stay valid. */
    invalidate(): void {
      cache.clear();
      signature = '';
      options.changed();
    },
    cancel(): void {
      signature = '';
      current = null;
    },
    getSnapshot: (): ComponentSnapshot | null => current,
    getTranslations: (): TranslationSnapshot => ({
      ...translation,
      texts: texts[translation.language],
    }),
    stop(): void {
      stopped = true;
      current = null;
      cache.clear();
      texts.vi.clear();
      texts.en.clear();
    },
  };
}
