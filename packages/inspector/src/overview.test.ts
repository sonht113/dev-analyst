import { expect, it } from 'vitest';
import type { ComponentControl } from '@devanalyst/core';
import { controlsAt, overviewKind } from './overview.js';

it('only associates conditions with the exact selected JSX opening', () => {
  const file = 'src/App.tsx';
  const start = { line: 5, column: 2 };
  const source = { file, start, end: null };
  const selected: ComponentControl = {
    kind: 'control',
    owner: { name: 'App', file, start },
    label: 'Save',
    source,
    visible: [],
    disabled: [],
  };
  const items = [
    { ...selected, related: true },
    { ...selected, source: { ...source, file: 'src/Other.tsx' } },
    { ...selected, source: { ...source, start: { ...start, column: 12 } } },
    { ...selected, source: { ...source, start: { ...start, line: 6 } } },
    selected,
  ];
  expect(controlsAt(items, source)).toEqual([selected]);
  expect(controlsAt(items, { ...source, start: null })).toEqual([]);
});

it('prioritizes the selected control over its component boundary', () => {
  expect(overviewKind('button', undefined, true)).toBe('button');
  expect(overviewKind('span', 'link', false)).toBe('link');
  expect(overviewKind('div', 'grid', true)).toBe('table');
  expect(overviewKind('textarea', undefined, false)).toBe('field');
  expect(overviewKind('select', undefined, true)).toBe('select');
  expect(overviewKind('p', undefined, false)).toBe('text');
  expect(overviewKind('div', undefined, true)).toBe('component');
});
