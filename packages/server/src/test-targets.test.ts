import { expect, it } from 'vitest';
import type {
  ComponentFlow,
  ComponentReference,
  ScreenAnalysisResult,
  SourceReference,
} from '@devanalyst/core';
import { targetPaths } from './test-targets.js';

const at = (file: string, line: number, last = line): SourceReference => ({
  file,
  start: { line, column: 1 },
  end: { line: last, column: 80 },
});
const component = (name: string, line = 5): ComponentReference => ({
  name,
  file: 'src/' + name + '.tsx',
  start: { line, column: 7 },
});
const [label, row, field, editor, other, page] = [
  'Label',
  'Row',
  'Field',
  'Editor',
  'Other',
  'Page',
].map((name) => component(name)) as [
  ComponentReference,
  ComponentReference,
  ComponentReference,
  ComponentReference,
  ComponentReference,
  ComponentReference,
];
const element = ({ file }: ComponentReference) => at(file, 20);
const name = ({ file }: ComponentReference) => at(file, 5);
/** `parents` are the components that render each component. */
function screen(parents: readonly [ComponentReference, readonly ComponentReference[]][]) {
  const scopes = [label, row, field, editor, other, page].map((item) => [
    item.file,
    [
      {
        component: at(item.file, 5, 60),
        ...(item === editor || item === other ? { formExport: name(item) } : {}),
        complete: true,
        elements: [element(item)],
      },
    ],
  ]);
  const result: ScreenAnalysisResult = {
    componentScopes: Object.fromEntries(scopes),
    completion: 'complete',
    components: parents.map(([reference, list]): ComponentFlow => ({
      reference,
      texts: [],
      children: [],
      data: [],
      conditions: [],
      actions: [],
      routed: [],
      usages: list.map((parent) => ({
        parent,
        single: true,
        data: [],
        conditions: [],
        actions: [],
      })),
    })),
    hashes: {},
    missing: [],
    diagnostics: [],
    durationMs: 1,
  };
  return (selected: ComponentReference, ...ancestors: ComponentReference[]) => {
    const sites = [
      ...(result.components.find((flow) => flow.reference === selected)?.usages ?? []),
    ];
    const { paths, limited } = targetPaths(result, element(selected), {
      component: selected,
      selected: sites.length === 1 ? sites[0] : undefined,
      sites,
      limited: false,
      ancestors,
    });
    expect(limited).toBe(false);
    return [...paths.values()].map(
      ({ edge, possible }) => (possible ? 'possible ' : '') + edge.target.file,
    );
  };
}

it('finds the form that contains or mounts the selected element', () => {
  const find = screen([]);
  expect(find(editor)).toEqual([editor.file]);
  expect(find(label, editor, page)).toEqual([editor.file]);
  expect(find(page)).toEqual([]);
  expect(find(label, page)).toEqual([]);
});

it('fills the gap of a dialog without an element of its own', () => {
  const find = screen([
    [label, [row]],
    [row, [field]],
    [field, [editor]],
    [editor, [page]],
    [page, []],
  ]);
  // A portal ends the chain of enclosing elements. Without a portal the page follows.
  expect(find(label, row)).toEqual([editor.file]);
  expect(find(label, row, page)).toEqual([editor.file]);
  expect(find(row)).toEqual([editor.file]);
});

it('keeps every form that shares the field and drops those outside the enclosing page', () => {
  const find = screen([
    [label, [row]],
    [row, [field, page]],
    [field, [editor, other, field]],
    [editor, [page]],
    [other, []],
  ]);
  const possible = ['possible ' + editor.file, 'possible ' + other.file];
  expect(find(label, row)).toEqual(possible);
  // The page also renders the row directly, so the form does not have to be open.
  expect(find(label, row, page)).toEqual(possible.slice(0, 1));
});
