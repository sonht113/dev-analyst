import { describe, expect, it } from 'vitest';
import type { ComponentAction, ComponentControl, SourceReference } from '@devanalyst/core';
import { businessFlows } from './business-flow.js';

const source = (line: number, file = 'src/Page.tsx'): SourceReference => ({
  file,
  start: { line, column: 2 },
  end: { line, column: 10 },
});
const range = { ...source(10), end: { line: 16, column: 2 } };
const action: ComponentAction = {
  kind: 'action',
  event: 'onClick',
  label: 'Save',
  handler: 'save',
  target: 'button',
  source: source(10),
  when: null,
  effects: [],
  limited: false,
};
const control = (ref: SourceReference): ComponentControl => ({
  kind: 'control',
  source: ref,
  owner: { name: 'Page', file: ref.file, start: { line: 1, column: 1 } },
  label: 'Save',
  visible: [],
  disabled: [],
  action,
});
const automatic = { ...action, event: 'useEffect', target: '[]' };

describe('business flow selection', () => {
  it('includes the selected tag and nested controls, excluding siblings, equal lines from other files and effects outside the selection', () => {
    const own = control(source(10)),
      nested = control(source(14));
    const items = [
      own,
      nested,
      control(source(16)),
      control(source(12, 'src/Child.tsx')),
      automatic,
    ];
    expect(businessFlows(items, range, false).map((flow) => flow.control)).toEqual([own, nested]);
    expect(businessFlows(items, { ...range, end: null }, false)).toEqual([]);
  });
  it('includes child workflows and automatic effects at the component root without linking unrelated state matches', () => {
    const child = control(source(14, 'src/Child.tsx'));
    expect(businessFlows([child, { ...child, related: true }, automatic], range, true)).toEqual([
      { control: child, action },
      { action: automatic },
    ]);
  });
});
