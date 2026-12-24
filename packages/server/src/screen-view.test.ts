import { expect, it } from 'vitest';
import type { ComponentFlow, ComponentUsage } from '@devanalyst/core';
import { partialReason } from './partial-reason.js';
import { componentKey } from '@devanalyst/analyzer';
import {
  describeComponent,
  exploreComponent,
  indexComponents,
  orderedScreenTexts,
  screenTexts,
  selectUsage,
} from './screen-view.js';

const reference = (name: string, line = name.charCodeAt(0)) => ({
  name,
  file: `src/${name}.tsx`,
  start: { line, column: 1 },
});
const source = { file: 'src/A.tsx', start: null, end: null };
const flow = (
  name: string,
  children: readonly string[] = [],
  change: Partial<ComponentFlow> = {},
): ComponentFlow => ({
  reference: reference(name),
  texts: [{ kind: 'text', id: name, text: `テキスト${name}`, component: name, source }],
  children: children.map((child) => ({
    name: child,
    count: 1,
    relation: { type: 'always', expression: null },
    reference: reference(child),
  })),
  data: [],
  conditions: [],
  actions: [],
  usages: [],
  routed: [],
  ...change,
});
const index = (...flows: ComponentFlow[]) =>
  indexComponents({
    completion: 'complete',
    components: flows,
    hashes: {},
    missing: [],
    diagnostics: [],
    durationMs: 0,
  });
const at = (position: number, total: number) => ({
  ancestors: [reference('A')],
  instance: { index: position, total },
});

it('includes the texts and tree of nested children and stops at cycles', () => {
  const components = index(flow('A', ['B']), flow('B', ['C']), flow('C', ['A']));
  const root = components.get(componentKey(reference('A')));
  if (!root) throw new Error('Missing root');
  const { items } = describeComponent(components, root, { ancestors: [], instance: null });
  expect(items.flatMap((item) => (item.kind === 'text' ? [item.id] : []))).toEqual(['A', 'B', 'C']);
  expect(items.flatMap((item) => (item.kind === 'node' ? [[item.name, item.depth]] : []))).toEqual([
    ['A', 0],
    ['B', 1],
    ['C', 2],
    ['A', 3],
  ]);
});
it('keeps repeated descendants in the Overview tree when reusing controls', () => {
  const root = flow('A', ['B', 'C']);
  const result = {
    completion: 'complete',
    components: [root, flow('B', ['D']), flow('C', ['D']), flow('D')],
    hashes: {},
    missing: [],
    diagnostics: [],
    durationMs: 0,
  } as const;
  const components = indexComponents(result);
  const normal = describeComponent(components, root, { ancestors: [], instance: null });
  const controls = exploreComponent(
    { result, index: components, observedAt: '2026-12-18T00:00:00Z' },
    [],
    root,
    {
      requestId: 'a70b4713-a5db-4077-a97a-7b74984f374d',
      explore: 'controls',
      component: root.reference,
      revision: null,
      ancestors: [],
      instance: null,
    },
    false,
  );
  expect(controls.items.filter((item) => item.kind === 'node')).toEqual(
    normal.items.filter((item) => item.kind === 'node'),
  );
});
it('does not follow route tables into other screens', () => {
  const components = index(flow('A', ['B'], { routed: [componentKey(reference('B'))] }), flow('B'));
  expect(screenTexts(components, [...components.values()].slice(0, 1)).map(({ id }) => id)).toEqual(
    ['A'],
  );
});
it('orders texts the way the screen shows them: shared layout first, then what each mounts', () => {
  // The files are listed in an order that differs from the order of their elements on the page.
  const components = index(
    flow('Page', ['Table']),
    flow('Layout', ['Sidebar']),
    flow('Sidebar'),
    flow('Table'),
  );
  const roots = [...components.values()];
  const shown = ['src/Layout.tsx', 'src/Sidebar.tsx', 'src/Page.tsx'];
  const rank = (file: string) => {
    const found = shown.indexOf(file);
    return found < 0 ? Number.MAX_SAFE_INTEGER : found;
  };
  expect(orderedScreenTexts(components, roots, rank).map(({ id }) => id)).toEqual([
    'Layout',
    'Sidebar',
    'Page',
    'Table',
  ]);
});
it('orders the texts of one component by their place in its source', () => {
  const text = (id: string, line: number) => ({
    kind: 'text' as const,
    id,
    text: `テキスト${id}`,
    component: 'A',
    source: { file: 'src/A.tsx', start: { line, column: 1 }, end: null },
  });
  const components = index(flow('A', [], { texts: [text('later', 30), text('first', 3)] }));
  expect(
    orderedScreenTexts(components, [...components.values()], () => 0).map(({ id }) => id),
  ).toEqual(['first', 'later']);
});
it('selects the exact place only when mounted order proves it', () => {
  const usage = (name: string, single = true): ComponentUsage => ({
    parent: reference('A'),
    single,
    data: [{ kind: 'data', name, steps: [], apis: [], updates: [] }],
    conditions: [],
    actions: [],
  });
  const names = (value: ComponentFlow, position: number, total: number) => {
    const view = describeComponent(index(value), value, at(position, total));
    return [
      view.items.flatMap((item) => (item.kind === 'data' ? [item.name] : [])),
      view.candidates,
    ];
  };
  const twice = flow('B', [], { usages: [usage('first'), usage('second')] });
  expect(names(twice, 1, 2)).toEqual([['second'], 1]);
  // Three mounted instances cannot be matched to two places, so the ambiguity is reported.
  expect(names(twice, 1, 3)).toEqual([[], 2]);
  expect(names(twice, 2, 2)).toEqual([[], 2]);
  expect(
    describeComponent(index(twice), twice, {
      ancestors: [reference('C')],
      instance: { index: 0, total: 2 },
    }).candidates,
  ).toBe(2);
  const guarded = (group: number) =>
    flow('B', [], {
      usages: [
        { ...usage('first', false), siblingGroup: 1 },
        { ...usage('second', false), siblingGroup: group },
      ],
    });
  expect(names(guarded(1), 1, 2)).toEqual([['second'], 1]);
  expect(names(guarded(2), 1, 2)).toEqual([[], 2]);
  expect(names(guarded(1), 0, 1)).toEqual([[], 2]);
  const repeated = flow('B', [], { usages: [usage('first', false), usage('second')] });
  expect(names(repeated, 1, 2)).toEqual([[], 2]);
});
it('withholds items that look like secrets', () => {
  const value = flow('A', [], {
    texts: [
      {
        kind: 'text',
        id: 'x',
        text: 'api_key=sk-ant-abcdefghijklmnop1234',
        component: 'A',
        source,
      },
    ],
  });
  const view = describeComponent(index(value), value, { ancestors: [], instance: null });
  expect(view.items.some((item) => item.kind === 'text')).toBe(false);
  expect(view.limited).toBe(true);
});

/** One place written by `parent`, shown inside the element of `host`. */
const place = (
  parent: string,
  host: string,
  label: string,
  change: Partial<ComponentUsage> = {},
): ComponentUsage => ({
  parent: reference(parent),
  single: true,
  hosts: { components: [reference(host)], open: false, reordered: false },
  data: [{ kind: 'data', name: label, steps: [], apis: [], updates: [] }],
  conditions: [],
  actions: [],
  ...change,
});
const inside = (host: string, position = 0, total = 1) => ({
  ancestors: [reference(host)],
  instance: { index: position, total },
});
const chosen = (...input: Parameters<typeof selectUsage>) => {
  const { usage, candidates } = selectUsage(...input);
  return usage?.data[0]?.name ?? candidates;
};

it('finds a place through the component that received it as children', () => {
  const button = flow('Button', [], {
    usages: [
      place('Page', 'Header', 'csv'),
      place('Page', 'Header', 'sync'),
      place('Row', 'Row', 'edit'),
    ],
  });
  expect(chosen(button, inside('Header', 1, 2))).toBe('sync');
  expect(chosen(button, inside('Row'))).toBe('edit');
  // One of two is hidden, or a prop decides the order: position no longer proves the place.
  expect(chosen(button, inside('Header', 0, 1))).toBe(2);
  const reordered = { components: [reference('Header')], open: false, reordered: true };
  expect(
    chosen(
      flow('Button', [], {
        usages: [place('Page', 'Header', 'a', { hosts: reordered }), place('Page', 'Header', 'b')],
      }),
      inside('Header', 0, 2),
    ),
  ).toBe(2);
});

it('does not claim a place that the document contradicts', () => {
  const button = flow('Button', [], { usages: [place('Page', 'Header', 'csv')] });
  expect(chosen(button, inside('Dialog'))).toBe(2);
  // A portal or a library leaves the path open, so the only known place stays possible.
  const open = { components: [], open: true, reordered: false };
  expect(
    chosen(
      flow('Button', [], { usages: [place('Page', 'Header', 'csv', { hosts: open })] }),
      inside('Dialog'),
    ),
  ).toBe('csv');
  expect(chosen(button, { ancestors: [], instance: null })).toBe('csv');
});

it('tells pages with the same header apart only by elements that prove one of them', () => {
  const button = flow('Button', [], {
    usages: [place('Orders', 'Header', 'csv'), place('Dash', 'Header', 'sync')],
  });
  const components = index(
    button,
    flow('Header', [], { anchored: true }),
    flow('Orders', ['Header', 'Table']),
    flow('Dash', ['Header', 'Chart']),
    flow('Table', [], { anchored: true }),
    flow('Chart', [], { anchored: true }),
  );
  const on = (...names: string[]) => ({
    index: components,
    files: new Set(names.map((name) => `src/${name}.tsx`)),
  });
  expect(chosen(button, inside('Header'))).toBe(2);
  expect(chosen(button, inside('Header'), on('Button', 'Header', 'Table'))).toBe('csv');
  expect(chosen(button, inside('Header'), on('Button', 'Header', 'Chart'))).toBe('sync');
  // Nothing indexed yet, or both seen since the screen opened.
  expect(chosen(button, inside('Header'), on('Button', 'Header'))).toBe(2);
  expect(chosen(button, inside('Header'), on('Header', 'Table', 'Chart'))).toBe(2);
});

it('marks a truncated list of controls as partial in the selected component view', () => {
  const item = flow('App', [], { controlsLimited: true });
  expect(describeComponent(index(item), item, { ancestors: [], instance: null }).limited).toBe(
    true,
  );
});

it('reports a bounded reason for truncated screens without passing through diagnostic text', () => {
  const result = {
    completion: 'partial' as const,
    components: [],
    hashes: {},
    missing: [],
    durationMs: 1,
    diagnostics: [],
  };
  expect(partialReason({ ...result, diagnostics: ['FILE_LIMIT'] }, true)).toBe('fileBudget');
  expect(partialReason({ ...result, diagnostics: ['TIME_LIMIT'] }, true)).toBe('timeBudget');
  expect(partialReason(result, false)).toBe('analysisBudget');
  expect(partialReason({ ...result, completion: 'complete' }, true)).toBe('resultBudget');
  expect(partialReason({ ...result, completion: 'complete' }, false)).toBeUndefined();
});
