import { glossaryTranslation } from './glossary.js';
import { validDestination } from './model-settings.js';
import type {
  TestReport,
  CaseComparisonIntent,
  TestDraftIntent,
  ComponentItem,
  ComponentRequest,
  QaDraft,
  ComponentReference,
  ComponentUpdate,
  RequestNote,
  RoutePayload,
  ScreenTranslation,
  TranslationLanguage,
} from '@devanalyst/core';
import {
  resolveComponentBoundary,
  resolveComponentId,
  resolveElementSource,
  type ComponentBoundary,
} from './mapping-runtime.js';

/** What to describe. Names, files and positions only; never DOM text or values. */
export interface ComponentTarget {
  readonly explore?: 'controls' | 'impact';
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
  readonly reason?: ComponentUpdate['reason'];
  readonly candidates: number;
  readonly items: readonly ComponentItem[];
  readonly version: number;
}
export type TranslationEntry = ScreenTranslation['items'][number];
export interface TranslationSnapshot {
  readonly language: TranslationLanguage;
  readonly state: ScreenTranslation['state'] | 'WAITING';
  readonly error: string | null;
  readonly completed: number;
  readonly total: number;
  readonly version: number;
  readonly texts: ReadonlyMap<string, TranslationEntry>;
  readonly selected?: ReadonlyMap<string, TranslationEntry>;
}

// Only exact source digests enter either map. The server resolves the project
// glossary first. A full screen result wins over an independent AI selection.
export function resolveTranslation(
  screen: TranslationSnapshot | null | undefined,
  id: string,
  original?: string,
): TranslationEntry | undefined {
  if (!screen) return;
  const prepared = screen.texts.get(id);
  const selected = screen.selected?.get(id);
  if (prepared?.origin === 'glossary') return prepared;
  if (selected?.origin === 'glossary') return selected;
  if (prepared || selected) return prepared ?? selected;
  const text = original && glossaryTranslation(original, screen.language);
  return text ? { id, text, origin: 'glossary' } : undefined;
}

export function translatedLabels(items: readonly ComponentItem[], screen: TranslationSnapshot) {
  const translations = new Map<string, string>();
  for (const item of items) {
    if (item.kind !== 'text') continue;
    const translated = resolveTranslation(screen, item.id, item.text);
    if (translated) translations.set(item.text, translated.text);
  }
  return translations;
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
const sourceLinks = (value: unknown) =>
  value === undefined ||
  list(
    value,
    128,
    (link) =>
      record(link) &&
      count(link['row'], 262144) &&
      count(link['column'], 262144) &&
      count(link['length'], 160) &&
      link['length'] !== 0 &&
      count(link['index'], 511) &&
      ['prop', 'local', 'function', 'import'].includes(String(link['kind'])) &&
      (link['candidate'] === undefined || source(link['candidate'])),
  );
const reference = (value: unknown): boolean =>
  record(value) && text(value['name'], 160) && file(value['file']) && position(value['start']);
const step = (value: unknown): boolean =>
  record(value) &&
  text(value['type'], 32) &&
  text(value['name'], 160) &&
  optional(value['owner'], 160) &&
  optional(value['code'], 320) &&
  (value['source'] === null || source(value['source']));
const certainty = (value: unknown): boolean =>
  value === undefined || ['VERIFIED', 'INFERRED', 'UNKNOWN'].includes(String(value));
const noteKinds: Record<RequestNote['kind'], true> = {
  argument: true,
  environment: true,
  override: true,
  defaults: true,
  rewrite: true,
  interceptor: true,
  client: true,
  options: true,
  dynamic: true,
};
const requestEvidence = (value: Record<string, unknown>): boolean =>
  certainty(value['status']) &&
  (value['notes'] === undefined ||
    list(
      value['notes'],
      4,
      (note) =>
        record(note) && Object.hasOwn(noteKinds, String(note['kind'])) && source(note['source']),
    ));
const whole = (value: unknown, min: number, max: number): boolean =>
  value === undefined || (Number.isInteger(value) && Number(value) >= min && Number(value) <= max);
const api = (value: unknown): boolean =>
  record(value) &&
  requestEvidence(value) &&
  (value['inferred'] === undefined || value['inferred'] === true) &&
  optional(value['method'], 16) &&
  text(value['endpoint'], 320) &&
  optional(value['response'], 320) &&
  source(value['source']);
const gate = (value: unknown) =>
  record(value) &&
  text(value['expression'], 320) &&
  source(value['source']) &&
  list(value['notes'], 3, (n) => text(n, 320)) &&
  (value['stateKey'] === undefined || digest(value['stateKey']));
const effect = (value: unknown): boolean =>
  record(value) &&
  requestEvidence(value) &&
  whole(value['batch'], 0, 11) &&
  whole(value['times'], 2, 24) &&
  text(value['type'], 32) &&
  text(value['text'], 320) &&
  (value['code'] === undefined || text(value['code'], 320)) &&
  optional(value['owner'], 160) &&
  optional(value['when'], 320) &&
  ['start', 'after', 'error', 'always'].includes(String(value['moment'])) &&
  optional(value['response'], 320) &&
  (value['payload'] === undefined || optional(value['payload'], 320)) &&
  (value['goesTo'] === undefined || optional(value['goesTo'], 160)) &&
  (value['stateKey'] === undefined || digest(value['stateKey'])) &&
  (value['inferred'] === undefined || value['inferred'] === true) &&
  (value['derived'] === undefined ||
    list(
      value['derived'],
      3,
      (step) => record(step) && text(step['name'], 160) && source(step['source']),
    )) &&
  (value['via'] === undefined ||
    list(
      value['via'],
      8,
      (step) => record(step) && text(step['name'], 160) && source(step['source']),
    )) &&
  list(value['affects'], 4, (item) => text(item, 160)) &&
  source(value['source']);
const parts = (value: unknown): boolean =>
  record(value) &&
  ['all', 'any'].includes(String(value['operator'])) &&
  typeof value['negated'] === 'boolean' &&
  list(value['items'], 8, (item) => text(item, 320)) &&
  Array.isArray(value['items']) &&
  value['items'].length > 1;
function dynamicLabel(value: unknown): boolean {
  return (
    value === undefined ||
    (record(value) &&
      position(value['start']) &&
      Array.isArray(value['choices']) &&
      value['choices'].length > 0 &&
      list(value['choices'], 8, (choice) => text(choice, 80) && choice.length > 0))
  );
}
function item(value: unknown): value is ComponentItem {
  if (!record(value)) return false;
  switch (value['kind']) {
    case 'qaDraft':
      return (
        ['en', 'vi', 'ja'].includes(String(value['language'])) &&
        text(value['title'], 150) &&
        text(value['given'], 500) &&
        Array.isArray(value['steps']) &&
        value['steps'].length > 0 &&
        list(value['steps'], 5, (s) => text(s, 240)) &&
        text(value['expected'], 500)
      );
    case 'scope':
      return (
        typeof value['reused'] === 'boolean' &&
        list(value['files'], 8, file) &&
        text(value['observedAt'], 32) &&
        Number.isFinite(Date.parse(value['observedAt']))
      );
    case 'impact':
      return (
        reference(value['owner']) &&
        (value['relation'] === 'action' || value['relation'] === 'data') &&
        list(value['ancestors'], 6, reference) &&
        text(value['api'], 320) &&
        certainty(value['status']) &&
        text(value['trigger'], 320) &&
        optional(value['when'], 320) &&
        source(value['source']) &&
        source(value['origin'])
      );
    case 'control': {
      const action = value['action'];
      return (
        reference(value['owner']) &&
        text(value['label'], 160) &&
        source(value['source']) &&
        (value['canViewFile'] === undefined || value['canViewFile'] === true) &&
        sourceLinks(value['links']) &&
        (value['bindings'] === undefined ||
          list(
            value['bindings'],
            12,
            (entry) =>
              record(entry) &&
              text(entry['name'], 160) &&
              text(entry['expression'], 320) &&
              source(entry['source']),
          )) &&
        list(value['visible'], 12, gate) &&
        list(value['disabled'], 8, gate) &&
        (value['related'] === undefined || typeof value['related'] === 'boolean') &&
        (action === undefined || (record(action) && action['kind'] === 'action' && item(action)))
      );
    }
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
        dynamicLabel(value['dynamicLabel']) &&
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
        dynamicLabel(value['dynamicLabel']) &&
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
function validGrant(value: unknown) {
  return (
    record(value) &&
    typeof value['id'] === 'string' &&
    /^[a-f0-9-]{36}$/.test(value['id']) &&
    digest(value['revision'])
  );
}
function validPart(value: unknown) {
  return (
    record(value) &&
    validGrant(value) &&
    count(value['part'], 256) &&
    count(value['total'], 256) &&
    count(value['bytes'], 262144) &&
    !!value['part'] &&
    !!value['total'] &&
    !!value['bytes']
  );
}
function validPlan(value: unknown): boolean {
  const scalar = (v: unknown) =>
    v === null || typeof v === 'boolean' || Number.isFinite(v) || text(v, 160);
  let nodes = 0;
  function shape(v: unknown, depth = 0): boolean {
    if (!record(v) || depth > 8 || ++nodes > 80) return false;
    switch (v['kind']) {
      case 'array':
      case 'map':
        return shape(v['item'], depth + 1);
      case 'record':
        return (
          record(v['fields']) &&
          Object.entries(v['fields']).every(([k, s]) => k.length <= 64 && shape(s, depth + 1)) &&
          (v['optional'] === undefined || list(v['optional'], 80, (k) => text(k, 64)))
        );
      case 'enum':
        return list(v['values'], 16, scalar);
      case 'union':
        return list(v['options'], 8, (option) => shape(option, depth + 1));
      case 'number':
      case 'string':
      case 'boolean':
      case 'null':
      case 'json':
        return true;
      default:
        return false;
    }
  }
  return (
    record(value) &&
    typeof value['partial'] === 'boolean' &&
    count(value['omitted'], 100000) &&
    list(value['parameters'], 8, (p) => record(p) && text(p['name'], 64) && shape(p['shape'])) &&
    list(value['returns'], 6, (k) =>
      ['number', 'boolean', 'string', 'null', 'record', 'array'].includes(String(k)),
    ) &&
    (value['resultShape'] === undefined || shape(value['resultShape'])) &&
    list(value['rules'], 16, (r) => record(r) && source(r['source']) && text(r['text'], 180)) &&
    list(
      value['cases'],
      12,
      (c) =>
        record(c) &&
        count(c['rule'], 15) &&
        text(c['input'], 4096) &&
        ['base', 'branch', 'boundary', 'empty', 'single', 'mixed', 'uniform'].includes(
          String(c['kind']),
        ) &&
        (c['expected'] === undefined || scalar(c['expected'])) &&
        (c['expectedJson'] === undefined ||
          (c['expected'] === undefined && text(c['expectedJson'], 1024))),
    )
  );
}
const validReason = (v: unknown) =>
  v === undefined ||
  (typeof v === 'string' &&
    [
      'fileBudget',
      'timeBudget',
      'analysisBudget',
      'resultBudget',
      'callerUnknown',
      'testScope',
    ].includes(v));
function validComparison(value: unknown): boolean {
  const scalar = (v: unknown) =>
    v === undefined ||
    v === null ||
    typeof v === 'boolean' ||
    text(v, 160) ||
    (typeof v === 'number' && Number.isFinite(v));
  const place = (v: unknown): v is Record<string, unknown> =>
    record(v) && source(v['source']) && (v['text'] === undefined || text(v['text'], 160));
  const oneOf = (v: unknown, names: readonly string[]) =>
    typeof v === 'string' && names.includes(v);
  const ordering = ['>', '>=', '<', '<='];
  const ids = (v: unknown) => list(v, 12, (id) => text(id, 7));
  return (
    record(value) &&
    text(value['target'], 36) &&
    typeof value['limited'] === 'boolean' &&
    list(
      value['cases'],
      12,
      (item) =>
        record(item) &&
        text(item['id'], 7) &&
        oneOf(item['state'], ['match', 'differ', 'unknown']) &&
        (item['actual'] === undefined || text(item['actual'], 240)) &&
        (item['stop'] === undefined || place(item['stop'])),
    ) &&
    list(
      value['findings'],
      4,
      (item) =>
        place(item) &&
        ids(item['cases']) &&
        (item['kind'] === 'unused'
          ? text(item['input'], 160)
          : oneOf(item['kind'], ['boundary', 'inverse', 'value']) &&
            (item['operator'] === undefined ||
              oneOf(item['operator'], [...ordering, '===', '!=='])) &&
            (item['replacement'] === undefined || oneOf(item['replacement'], ordering)) &&
            list(
              item['operands'],
              4,
              (pair) =>
                record(pair) &&
                scalar(pair['left']) &&
                scalar(pair['right']) &&
                typeof pair['outcome'] === 'boolean',
            )),
    ) &&
    list(
      value['gaps'],
      8,
      (item) =>
        place(item) &&
        oneOf(item['operator'], ordering) &&
        typeof item['value'] === 'number' &&
        Number.isFinite(item['value']),
    )
  );
}
function validReport(value: unknown): boolean {
  const uuid = (v: unknown) => typeof v === 'string' && /^[a-f0-9-]{36}$/.test(v);
  const runnerFile = (f: unknown) =>
    record(f) && file(f['file']) && list(f['runners'], 2, (r) => r === 'vitest' || r === 'jest');
  return (
    record(value) &&
    validReason(value['reason']) &&
    (value['graph'] === undefined || digest(value['graph'])) &&
    (value['generation'] === undefined || typeof value['generation'] === 'boolean') &&
    (value['draft'] === undefined || validDraft(value['draft'])) &&
    (value['review'] === undefined ||
      (record(value['review']) &&
        uuid(value['review']['target']) &&
        validPlan(value['review']['plan']))) &&
    (value['comparison'] === undefined || validComparison(value['comparison'])) &&
    uuid(value['snapshot']) &&
    uuid(value['inspection']) &&
    digest(value['revision']) &&
    text(value['observedAt'], 32) &&
    Number.isFinite(Date.parse(value['observedAt'])) &&
    typeof value['limited'] === 'boolean' &&
    list(
      value['context'],
      4,
      (entry) => record(entry) && source(entry['source']) && text(entry['code'], 320),
    ) &&
    list(value['candidates'], 8, source) &&
    list(
      value['targets'],
      8,
      (t) =>
        record(t) &&
        uuid(t['id']) &&
        (t['async'] === undefined || t['async'] === true) &&
        (t['notes'] === undefined ||
          list(t['notes'], 2, (note) => note === 'load' || note === 'timezone')) &&
        (t['renderButton'] === undefined || t['renderButton'] === true) &&
        (t['renderControl'] === undefined ||
          (t['kind'] === 'component' &&
            t['renderButton'] === undefined &&
            ['submit', 'text', 'checkbox'].some((v) => v === t['renderControl']))) &&
        (t['renderForm'] === undefined ||
          (t['kind'] === 'component' &&
            t['renderButton'] === undefined &&
            t['renderControl'] === undefined &&
            validForm(t['renderForm']))) &&
        (t['possibleForm'] === undefined || t['possibleForm'] === true) &&
        (t['formIssue'] === undefined ||
          (t['renderForm'] === undefined &&
            ['props', 'submit', 'fields', 'store'].some((v) => v === t['formIssue']))) &&
        digest(t['revision']) &&
        text(t['name'], 160) &&
        source(t['source']) &&
        list(t['via'], 8, source) &&
        Array.isArray(t['via']) &&
        t['via'].length > 0 &&
        ['unit', 'component', 'hook', 'dependency', 'unknown'].includes(String(t['kind'])) &&
        [
          'standalone',
          'local',
          'hook',
          'async',
          'effects',
          'types',
          'unresolved',
          'limit',
        ].includes(String(t['reason'])) &&
        (t['preview'] === undefined || text(t['preview'], 640)) &&
        list(t['manifests'], 2, runnerFile) &&
        list(
          t['tests'],
          4,
          (f) =>
            record(f) &&
            runnerFile(f) &&
            ['file', 'import', 'call'].includes(String(f['reference'])),
        ),
    )
  );
}
/** The panel shows only this part. The server keeps the complete template. */
function validForm(form: unknown) {
  return (
    record(form) &&
    record(form['submit']) &&
    text(form['submit']['callback'], 64) &&
    list(
      form['fields'],
      16,
      (field) => record(field) && text(field['name'], 64) && text(field['control'], 16),
    )
  );
}
function validDraft(d: unknown) {
  if (
    !record(d) ||
    (d['runner'] !== undefined && d['runner'] !== 'jest') ||
    !text(d['target'], 36) ||
    !text(d['grant'], 36) ||
    !file(d['file']) ||
    (!(d['stage'] === 'ready' && d['destination'] === null) &&
      (!record(d['destination']) ||
        !text(d['destination']['model'], 160) ||
        !['claude', 'codex'].includes(String(d['destination']['provider']))))
  )
    return false;
  if (d['stage'] === 'preview')
    return (
      text(d['payload'], 16000) &&
      count(d['bytes'], 16000) &&
      new TextEncoder().encode(d['payload']).length === d['bytes']
    );
  if (!text(d['code'], 32768) || !d['code']) return false;
  const { part } = d;
  if (
    part !== undefined &&
    !(record(part) && count(part['index'], 64) && !!part['index'] && count(part['total'], 64))
  )
    return false;
  // Lines refer to the complete code, which is checked again after the last part.
  const lineCount = part === undefined ? d['code'].split('\n').length : 32768;
  return (
    d['stage'] === 'ready' &&
    (d['actions'] === undefined ||
      (record(d['actions']) &&
        count(d['actions']['port'], 65535) &&
        !!d['actions']['port'] &&
        typeof d['actions']['write'] === 'boolean' &&
        (d['actions']['merge'] === undefined || typeof d['actions']['merge'] === 'boolean') &&
        typeof d['actions']['run'] === 'boolean')) &&
    list(
      d['lines'],
      12,
      (l) => record(l) && text(l['id'], 7) && count(l['line'], lineCount) && l['line'] !== 0,
    )
  );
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
    validReason(value['reason']) &&
    typeof value['reset'] === 'boolean' &&
    count(value['candidates'], 999) &&
    list(value['items'], 32, item) &&
    (value['tests'] === undefined || validReport(value['tests'])) &&
    (value['fileGrant'] === undefined || validGrant(value['fileGrant'])) &&
    (value['filePart'] === undefined || validPart(value['filePart'])) &&
    (value['snippets'] === undefined ||
      list(
        value['snippets'],
        3,
        (snippet) =>
          record(snippet) &&
          source(snippet['source']) &&
          (snippet['canViewFile'] === undefined || snippet['canViewFile'] === true) &&
          sourceLinks(snippet['links']) &&
          (snippet['selection'] === undefined || source(snippet['selection'])) &&
          (snippet['scope'] === undefined ||
            snippet['scope'] === 'component' ||
            snippet['scope'] === 'element') &&
          (snippet['totalLines'] === undefined ||
            (count(snippet['totalLines'], 262145) && snippet['totalLines'] !== 0)) &&
          text(snippet['code'], 4096) &&
          !!snippet['code'],
      ))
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
        validDestination(entry['destination']) &&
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
/** Position among equal components directly under one parent, so Node can pick the JSX place. */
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
    if (resolveComponentId(element) !== own.component.id) continue;
    if (resolveComponentBoundary(element)?.element !== element) continue;
    // The same component mounted deeper, by a table or a dialog in between, is not a sibling.
    const above = element.parentElement;
    if (above && resolveComponentBoundary(above)?.element !== parent.element) continue;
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
    exploring = false,
    stopped = false;
  const cache = new Map<string, ComponentSnapshot>();
  // The worker has an 8 s analysis budget and up to 5 s of startup grace.
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let controls: ComponentTarget | null = null;
  type Snippets = NonNullable<ComponentUpdate['snippets']>;
  let preview: {
    id: string;
    finish: (snippets: Snippets) => void;
    accept: (update: ComponentUpdate) => void;
  } | null = null;
  let pending: { id: string; finish: (draft: QaDraft | null, code: string) => void } | null = null;
  let tests:
    | {
        id: string;
        finish: (report?: TestReport, error?: string) => void;
        accept: (update: ComponentUpdate) => void;
      }
    | undefined;
  function clearRequest(): void {
    tests?.finish();
    preview?.finish([]);
    pending?.finish(null, 'SOURCE_CHANGED');
    controls = null;
    clearTimeout(deadline);
    signature = '';
    current = null;
  }
  /** Both languages are kept, so switching back shows known translations at once. */
  const texts: Record<TranslationLanguage, Map<string, ScreenTranslation['items'][number]>> = {
    vi: new Map(),
    en: new Map(),
  };
  // Selection results are short-lived and never affect screen progress.
  const selected = new Map<string, TranslationEntry>();
  let translation: Omit<TranslationSnapshot, 'texts' | 'selected'> = {
    language: 'vi',
    state: 'WAITING',
    error: null,
    completed: 0,
    total: 0,
    version: 0,
  };
  function describe(target: ComponentTarget, retry = false): void {
    if (stopped) return;
    const key = JSON.stringify([target, options.route().pathname, options.route().hashPath]);
    const failed = current?.error === 'BRIDGE_DISCONNECTED';
    // The render loop repeats this call; a refused send is retried at most once a second.
    if (signature === key && !(failed && Date.now() - attempted >= 1000)) return;
    tests?.finish();
    clearTimeout(deadline);
    preview?.finish([]);
    pending?.finish(null, 'SOURCE_CHANGED');
    controls = target.explore === 'controls' ? target : null;
    signature = key;
    attempted = Date.now();
    exploring = Boolean(target.explore);
    const known = exploring ? undefined : cache.get(key);
    if (known) {
      cache.delete(key);
      cache.set(key, known);
      current = { ...known, version: ++version };
      options.changed();
      return;
    }
    const requestId = crypto.randomUUID();
    current = {
      requestId,
      component: target.component,
      state: 'ANALYZING',
      error: null,
      completion: 'complete',
      limited: false,
      candidates: 0,
      // Another instance of the same component may have different callbacks and labels.
      items: [],
      version: ++version,
    };
    if (!options.send('component.request', { requestId, ...target, route: options.route() })) {
      current = { ...current, state: 'FAILED', error: 'BRIDGE_DISCONNECTED' };
    } else {
      deadline = setTimeout(() => {
        if (current?.requestId !== requestId || current.state !== 'ANALYZING') return;
        if (!retry) {
          clearRequest();
          describe(target, true);
          return;
        }
        current = {
          ...current,
          state: 'FAILED',
          error: 'ANALYSIS_TIMEOUT',
          items: [],
          version: ++version,
        };
        options.changed();
      }, 15_000);
    }
    options.changed();
  }
  return {
    describe(target: ComponentTarget): void {
      describe(target);
    },
    testTargets(
      snapshot: string,
      inspection: string,
      target?: string,
      draft?: {
        intent: TestDraftIntent | { action: 'compare'; compare: CaseComparisonIntent };
        signal: AbortSignal;
        failed: (error: string) => void;
      },
    ): Promise<TestReport | undefined> {
      tests?.finish();
      return new Promise((resolve) => {
        if (stopped || !controls || current?.state !== 'READY' || current.requestId !== snapshot)
          return resolve(undefined);
        const id = crypto.randomUUID();
        const route = options.route(),
          origin = controls;
        let parts: string[] = [];
        /** Joins the messages of a long draft. A gap or a repeated part rejects the whole draft. */
        function accept(update: ComponentUpdate) {
          const { tests: report, error } = update;
          const ready = report?.draft?.stage === 'ready' ? report.draft : undefined;
          if (error || update.items.length || !report || !ready?.part)
            return finish(
              update.state === 'READY' && !error && !update.items.length && !parts.length
                ? report
                : undefined,
              error ?? undefined,
            );
          const { part, ...complete } = ready;
          parts = [...parts, ready.code];
          const last = part.index === part.total;
          if (part.index !== parts.length || last !== (update.state === 'READY')) return finish();
          if (!last) return;
          complete.code = parts.join('');
          finish(validDraft(complete) ? { ...report, draft: complete } : undefined);
        }
        const abort = () => {
          if (tests?.id !== id) return;
          if (draft && target)
            options.send('component.request', {
              ...origin,
              requestId: crypto.randomUUID(),
              route,
              tests: { snapshot, inspection, target, draft: { action: 'cancel', requestId: id } },
            });
          finish(undefined, draft?.signal.aborted ? 'CANCELLED' : 'AI_TIMEOUT');
        };
        const timer = setTimeout(
          () => {
            if (draft) abort();
            else finish();
          },
          draft ? 125000 : 15000,
        );
        function finish(report?: TestReport, error?: string) {
          if (tests?.id !== id) return;
          draft?.signal.removeEventListener('abort', abort);
          if (error) draft?.failed(error);
          clearTimeout(timer);
          tests = undefined;
          resolve(
            report &&
              report.snapshot === snapshot &&
              report.inspection === inspection &&
              (draft
                ? draft.intent.action === 'compare'
                  ? report.comparison?.target
                  : report.draft?.target
                : report.review?.target) === target &&
              controls?.revision === report.revision
              ? report
              : undefined,
          );
        }
        tests = { id, finish, accept };
        if (draft?.signal.aborted) return finish();
        draft?.signal.addEventListener('abort', abort, { once: true });
        if (
          !options.send('component.request', {
            ...controls,
            requestId: id,
            route: options.route(),
            tests: {
              snapshot,
              inspection,
              ...(target ? { target } : {}),
              ...(draft?.intent.action === 'compare'
                ? { compare: draft.intent.compare }
                : draft
                  ? { draft: draft.intent }
                  : {}),
            },
          })
        )
          finish(undefined, 'BRIDGE_DISCONNECTED');
      });
    },
    previewStep(
      step: NonNullable<ComponentRequest['step']>,
      signal?: AbortSignal,
    ): Promise<Snippets> {
      preview?.finish([]);
      return new Promise((resolve) => {
        if (
          !controls ||
          current?.state !== 'READY' ||
          current.requestId !== step.snapshot ||
          signal?.aborted ||
          stopped
        )
          return resolve([]);
        let id = crypto.randomUUID();
        const target = controls,
          route = options.route();
        const timer = setTimeout(() => finish([]), step.file ? 10000 : 5000);
        let grant: ComponentUpdate['fileGrant'],
          previous: ComponentUpdate['filePart'],
          bytes = 0;
        const abort = () => finish([]);
        signal?.addEventListener('abort', abort, { once: true });
        function sendFile(key: string, cancel = false) {
          return (
            step.file &&
            options.send('component.request', {
              ...target,
              requestId: cancel ? crypto.randomUUID() : id,
              route,
              step: {
                ...step,
                file: {
                  inspection: step.file.inspection,
                  grant: key,
                  ...(cancel ? { cancel: true } : {}),
                },
              },
            })
          );
        }
        function finish(snippets: Snippets) {
          clearTimeout(timer);
          signal?.removeEventListener('abort', abort);
          if (preview?.id !== id) return;
          preview = null;
          if (!snippets.length && grant && (!previous || previous.part !== previous.total))
            sendFile(grant.id, true);
          resolve(snippets);
        }
        let block: Snippets[number] | undefined;
        function accept(update: ComponentUpdate) {
          if (update.state === 'FAILED' || update.error || update.items.length) return finish([]);
          if (step.file) {
            if (!crypto.subtle) return finish([]);
            if (!grant) {
              if (
                !update.fileGrant ||
                update.filePart ||
                update.snippets ||
                update.state !== 'READY' ||
                !update.reset
              )
                return finish([]);
              grant = update.fileGrant;
              id = crypto.randomUUID();
              preview = { id, finish, accept };
              if (!sendFile(grant.id)) finish([]);
              return;
            }
            const meta = update.filePart,
              piece = update.snippets?.[0];
            if (
              !meta ||
              update.fileGrant ||
              !piece ||
              update.snippets?.length !== 1 ||
              piece.source.start?.line !== 1 ||
              piece.source.start.column !== 1 ||
              !piece.source.end ||
              meta.id !== grant.id ||
              meta.revision !== grant.revision ||
              meta.part !== (previous?.part ?? 0) + 1 ||
              meta.part > meta.total ||
              update.reset !== !previous ||
              (update.state === 'READY') !== (meta.part === meta.total) ||
              (previous && (previous.total !== meta.total || previous.bytes !== meta.bytes)) ||
              (block && JSON.stringify(block.source) !== JSON.stringify(piece.source))
            )
              return finish([]);
            previous = meta;
            bytes += new TextEncoder().encode(piece.code).length;
            if (bytes > meta.bytes) return finish([]);
            block = { source: piece.source, code: (block?.code ?? '') + piece.code };
            if (update.state === 'READY') {
              if (bytes !== meta.bytes) return finish([]);
              const complete = block;
              void crypto.subtle
                .digest('SHA-256', new TextEncoder().encode(complete.code))
                .then((hash) => {
                  const hex = Array.from(new Uint8Array(hash), (byte) =>
                    byte.toString(16).padStart(2, '0'),
                  ).join('');
                  finish(hex === meta.revision ? [complete] : []);
                })
                .catch(() => finish([]));
            }
            return;
          }
          if (update.filePart || update.fileGrant) return finish([]);
          if (step.expand === undefined)
            return finish(update.state === 'READY' ? (update.snippets ?? []) : []);
          const part = update.snippets?.[0];
          if (
            !part ||
            update.snippets?.length !== 1 ||
            part.totalLines !== undefined ||
            update.reset !== !block ||
            (block && JSON.stringify(block.source) !== JSON.stringify(part.source))
          )
            return finish([]);
          const code = (block?.code ?? '') + part.code;
          if (code.length > 256 * 1024) return finish([]);
          block = { ...(block ?? part), code };
          if (update.state === 'READY') finish([block]);
        }
        preview = { id, finish, accept };
        if (
          !options.send('component.request', {
            ...controls,
            requestId: id,
            route: options.route(),
            step,
          })
        )
          finish([]);
      });
    },
    draft(index: number, language: QaDraft['language']): Promise<QaDraft> {
      return new Promise((resolve, reject) => {
        if (!current || current.state !== 'READY' || !controls || pending || stopped) {
          reject(new Error('AI_UNAVAILABLE'));
          return;
        }
        const id = crypto.randomUUID();
        const timer = setTimeout(() => finish(null, 'AI_TIMEOUT'), 305000);
        function finish(draft: QaDraft | null, code: string) {
          clearTimeout(timer);
          if (pending?.id === id) pending = null;
          if (draft && draft.language === language) resolve(draft);
          else reject(new Error(code));
        }
        pending = { id, finish };
        if (
          !options.send('component.request', {
            ...controls,
            requestId: id,
            route: options.route(),
            qa: { snapshot: current.requestId, index, language },
          })
        )
          finish(null, 'BRIDGE_DISCONNECTED');
      });
    },
    accept(input: unknown): boolean {
      if (!isComponentUpdate(input)) return false;
      if (tests?.id === input.requestId) {
        tests.accept(input);
        return true;
      }
      // A valid Tests reply can arrive after cancellation or a selection change.
      // Drop it without fulfilling another request or tearing down the bridge.
      if (input.tests)
        return (
          input.requestId !== preview?.id &&
          input.requestId !== pending?.id &&
          input.requestId !== current?.requestId
        );
      if (preview?.id === input.requestId) {
        preview.accept(input);
        return true;
      }
      if (pending?.id === input.requestId) {
        const draft = input.items[0];
        pending.finish(
          input.state === 'READY' && draft?.kind === 'qaDraft' ? draft : null,
          input.error ?? 'AI_INVALID_OUTPUT',
        );
        return true;
      }
      if (!current || current.requestId !== input.requestId || current.state !== 'ANALYZING')
        return true;
      if (input.state !== 'ANALYZING') clearTimeout(deadline);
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
        reason: input.reason,
        candidates: input.candidates,
        items,
        version: ++version,
      };
      if (input.state === 'READY' && !exploring) {
        // Bound both entry count and the total retained items on large screens.
        let retained = current.items.length;
        for (const entry of cache.values()) retained += entry.items.length;
        for (const [key, entry] of cache) {
          if (cache.size < 32 && retained <= 1200) break;
          retained -= entry.items.length;
          cache.delete(key);
        }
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
    rememberSelection(language: TranslationLanguage, entry: TranslationEntry): void {
      if (stopped || language !== translation.language) return;
      if (selected.size >= 64 && !selected.has(entry.id))
        selected.delete(selected.keys().next().value ?? '');
      selected.set(entry.id, entry);
      translation = { ...translation, version: translation.version + 1 };
      // The caller emits the inspection change after updating both snapshots.
    },
    resetTranslations(): void {
      selected.clear();
      texts.vi.clear();
      texts.en.clear();
      translation = {
        ...translation,
        state: 'WAITING',
        error: null,
        completed: 0,
        total: 0,
        version: translation.version + 1,
      };
      options.changed();
    },
    /** Shows another target language. The caller tells Node, which prepares the missing texts. */
    setLanguage(language: TranslationLanguage): void {
      if (stopped || language === translation.language) return;
      selected.clear();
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
      selected.clear();
      translation = { ...translation, version: translation.version + 1 };
      cache.clear();
      clearRequest();
      options.changed();
    },
    cancel: clearRequest,
    getSnapshot: (): ComponentSnapshot | null => current,
    getTranslations: (): TranslationSnapshot => ({
      ...translation,
      texts: texts[translation.language],
      selected,
    }),
    stop(): void {
      stopped = true;
      clearRequest();
      cache.clear();
      texts.vi.clear();
      texts.en.clear();
    },
  };
}
