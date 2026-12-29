// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import type { ComponentControl, InspectorItem, SourceReference } from '@devanalyst/core';
import type { ComponentSnapshot, createComponentClient } from './component-client.js';
import type { InspectionSnapshot } from './inspection-client.js';
import type { ElementMetadata } from './metadata.js';
import type { SourceBlock } from './source-model.js';
import { createSourcePanel } from './source-panel.js';

type Preview = ReturnType<typeof createComponentClient>['previewStep'];
const file = 'src/Page.tsx';
const listing = [
  'export function Page() {',
  '  return (',
  '    <main>',
  '      <button onClick={send}>',
  '        Save',
  '      </button>',
  '    </main>',
  '  );',
  '}',
].join('\n');
const full = "import { send } from './api';\n\n" + listing;
const opening = '<button onClick={send}>';
const range = (from: [number, number], to: [number, number], path = file): SourceReference => ({
  file: path,
  start: { line: from[0], column: from[1] },
  end: { line: to[0], column: to[1] },
});
const element = range([6, 7], [6, 7 + opening.length]);
const component: SourceBlock = {
  source: range([3, 1], [11, 2]),
  code: listing,
  scope: 'component',
  // The same `send` has another number in this listing.
  links: [
    { index: 4, row: 3, column: 23, length: 4, kind: 'import' },
    { index: 5, row: 0, column: 16, length: 4, kind: 'function' },
  ],
};
const request: SourceBlock = {
  source: range([2, 1], [2, 25], 'src/api.ts'),
  code: "fetch('/api/orders', {});",
};
const now = '2026-12-28T00:00:00Z';
const jsx: InspectorItem = {
  id: 'jsx',
  group: 'purpose',
  confidence: 'VERIFIED',
  title: 'JSX',
  description: '',
  evidence: { source: element, code: opening },
  trace: [],
  analyzedAt: now,
  cacheStatus: 'fresh',
};
const owner = { name: 'Page', file, start: { line: 3, column: 1 } };
const control: ComponentControl = {
  kind: 'control',
  source: element,
  owner,
  label: 'Save',
  visible: [],
  disabled: [],
  canViewFile: true,
  links: [{ index: 0, row: 0, column: 17, length: 4, kind: 'import' }],
  action: {
    kind: 'action',
    label: 'Save',
    event: 'onClick',
    target: 'button',
    handler: 'send',
    when: null,
    limited: false,
    source: element,
    effects: [
      {
        type: 'api',
        moment: 'start',
        text: 'POST /api/orders',
        source: request.source,
        affects: [],
        owner: 'send',
        when: null,
        response: null,
        payload: null,
        goesTo: null,
      },
    ],
  },
};
const controls: ComponentSnapshot = {
  requestId: 'controls',
  state: 'READY',
  version: 1,
  component: owner,
  candidates: 1,
  completion: 'complete',
  error: null,
  limited: false,
  items: [control],
};
const mapping: ElementMetadata['mapping'] = {
  status: 'VERIFIED',
  elementId: 'element',
  revision: 'revision',
  source: element,
  component: null,
  runtimeId: 'runtime',
  strategy: 'compile-time-ref-v1',
  observedAt: now,
  cache: 'none',
};
const metadata: ElementMetadata = {
  tag: 'button',
  namespace: null,
  attributes: {},
  text: 'Save',
  japaneseText: [],
  accessibleLabel: 'Save',
  labelSource: 'text',
  childCount: 0,
  context: 'document',
  truncated: false,
  redacted: false,
  observedAt: now,
  sourceStatus: 'VERIFIED',
  mapping,
  source: element,
  cache: 'none',
};
function inspection(state: 'ANALYZING' | 'READY', items: InspectorItem[]): InspectionSnapshot {
  const lane: InspectionSnapshot['analysis'] = {
    state,
    items,
    error: null,
    completion: 'complete',
    limited: false,
    cache: 'miss',
  };
  return {
    requestId: 'inspection',
    elementId: 'element',
    revision: 'revision',
    version: 1,
    translation: lane,
    analysis: lane,
    ai: lane,
    followups: [],
  };
}

function setup() {
  const technical = document.createElement('details');
  const editElement = document.createElement('button');
  technical.append(editElement);
  document.body.append(technical);
  const calls: { step: Parameters<Preview>[0]; answer: (blocks: SourceBlock[]) => void }[] = [];
  // The client answers one request at a time, so a new one ends the previous one empty.
  const preview: Preview = (step) => {
    calls.at(-1)?.answer([]);
    return new Promise((answer) => calls.push({ step, answer }));
  };
  // Opening the file needs a trusted click, which jsdom cannot create.
  const listeners = vi.spyOn(HTMLButtonElement.prototype, 'addEventListener');
  const panel = createSourcePanel(
    { technical, editElement, openEvidence: undefined, editPosition: () => {} },
    preview,
    () => {},
  );
  const index = listeners.mock.contexts.findIndex(
    (item) => item instanceof HTMLElement && item.className === 'src-whole',
  );
  const listener = listeners.mock.calls[index]?.[1];
  listeners.mockRestore();
  const settle = () => new Promise((done) => setTimeout(done));
  const find = (selector: string) => {
    const found = technical.querySelector<HTMLElement>(selector);
    if (!found) throw new Error('Missing ' + selector);
    return found;
  };
  return {
    calls,
    find,
    shown: () => technical.querySelector('.src-code pre')?.textContent ?? '',
    pressed: () =>
      [...technical.querySelectorAll<HTMLElement>('.src-row[aria-pressed=true]')].map(
        (row) => row.dataset['kind'],
      ),
    render: (analysis: InspectionSnapshot, snapshot: ComponentSnapshot | null = controls) =>
      panel.render('en', metadata, snapshot, analysis),
    async answer(...blocks: SourceBlock[]) {
      calls.at(-1)?.answer(blocks);
      await settle();
    },
    async toggleFile() {
      const trusted = new Proxy(new MouseEvent('click'), {
        get: (event, key) => (key === 'isTrusted' ? true : Reflect.get(event, key, event)),
      });
      if (typeof listener === 'function') listener.call(find('.src-whole'), trusted);
      await settle();
    },
  };
}
const ready = inspection('READY', [jsx]);
beforeEach(() => document.body.replaceChildren());

it('keeps the full file when an interrupted component listing could resume', async () => {
  const view = setup();
  view.render(ready);
  expect(view.calls.map(({ step }) => step.group)).toEqual(['component']);
  await view.toggleFile();
  await view.answer({ source: range([1, 1], [11, 2]), code: full });
  expect(view.shown()).toContain('import { send }');
  // Any other update of the panel renders the same facts again.
  view.render(ready);
  expect(view.calls).toHaveLength(2);
  expect(view.shown()).toContain('import { send }');
  expect(view.find('.src-whole').getAttribute('aria-pressed')).toBe('true');
  await view.toggleFile();
  await view.answer(component);
  expect(view.shown()).toContain('export function Page');
  expect(view.shown()).not.toContain('import { send }');
});

it('keeps the reason for a refused file when the interrupted listing loads', async () => {
  const view = setup();
  view.render(ready);
  await view.toggleFile();
  await view.answer();
  // Any other update of the panel renders the same facts again.
  view.render(ready);
  await view.answer(component);
  view.render(ready);
  expect(view.calls.map(({ step }) => step.group)).toEqual(['component', 'opening', 'component']);
  expect(view.shown()).toContain('export function Page');
  expect(view.find('.src-reader').dataset['state']).toBe('unavailable');
  expect(view.find('.src-reader').textContent).toContain('Could not verify the full file.');
  expect(view.find('.src-whole').getAttribute('aria-pressed')).toBe('false');
});

it('keeps keyboard focus on a symbol when the component listing replaces it', async () => {
  const view = setup();
  view.render(ready);
  view.find('.src-symbol').focus();
  await view.answer(component);
  expect(view.shown()).toContain('export function Page');
  const active = document.activeElement;
  expect(active?.isConnected && active.textContent).toBe('send');
  active?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(view.calls.at(-1)?.step).toMatchObject({ group: 'definition', index: 4 });
});

it('keeps focus on a symbol reached while a definition in the same listing loads', async () => {
  const view = setup();
  view.render(ready);
  await view.answer(component);
  const symbol = (name: string) => {
    const found = [...document.querySelectorAll<HTMLElement>('.src-symbol')].find(
      (item) => item.textContent === name,
    );
    if (!found) throw new Error('Missing symbol ' + name);
    return found;
  };
  symbol('Page').focus();
  symbol('Page').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  symbol('send').focus();
  await view.answer({ ...component, selection: range([3, 17], [3, 21]) });
  expect(view.find('.src-path summary').textContent).toBe('Page.tsx:3:17');
  expect(document.activeElement).toBe(symbol('send'));
  // Without another move the reader itself takes the focus, so arrow keys scroll the code.
  document.body.replaceChildren();
  const other = setup();
  other.render(ready);
  await other.answer(component);
  symbol('Page').focus();
  symbol('Page').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await other.answer({ ...component, selection: range([3, 17], [3, 21]) });
  expect(document.activeElement?.tagName).toBe('PRE');
});

it.each(['shown', 'still loading'])(
  'stays at a chosen position that is %s when facts arrive later',
  async (state) => {
    const view = setup();
    view.render(inspection('ANALYZING', []));
    view.find('.src-row[data-kind=api]').click();
    if (state === 'shown') await view.answer(request);
    view.render(ready);
    if (state !== 'shown') await view.answer(request);
    expect(view.shown()).toContain("fetch('/api/orders'");
    expect(view.pressed()).toEqual(['api']);
    expect(view.calls).toHaveLength(1);
    // The element is complete by now and can be opened from the rebuilt list.
    view.find('.src-row[data-kind=jsx]').click();
    expect(view.shown()).toContain(opening);
    await view.answer(component);
    expect(view.shown()).toContain('export function Page');
    view.find('.src-nav > button').click();
    await view.answer(request);
    expect(view.shown()).toContain("fetch('/api/orders'");
  },
);

it('follows new facts at the first position and starts again for new controls', async () => {
  const view = setup();
  view.render(inspection('ANALYZING', []));
  expect(view.shown()).toBe('');
  view.render(ready);
  expect(view.shown()).toContain(opening);
  view.find('.src-row[data-kind=api]').click();
  await view.answer(request);
  view.render(ready, { ...controls, requestId: 'later', version: 2 });
  expect(view.shown()).toContain(opening);
  expect(view.pressed()).toEqual(['jsx']);
});
