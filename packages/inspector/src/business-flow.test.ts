import { describe, expect, it } from 'vitest';
import type {
  ComponentAction,
  ComponentControl,
  ComponentEffect,
  SourceReference,
} from '@devanalyst/core';
import { businessFlows, diagramShare, effectGroups, stepScrollOffset } from './business-flow.js';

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

describe('business flow preparation', () => {
  const setup: ComponentEffect = {
    type: 'state',
    text: 'setBusy(true)',
    owner: 'save',
    source: source(11),
    when: null,
    moment: 'start',
    response: null,
    payload: null,
    goesTo: null,
    affects: [],
  };
  const clear = { ...setup, text: "setNotice('')" };
  it('folds consecutive setup setters and keeps original proof indexes', () => {
    const steps: ComponentEffect[] = [
      { ...setup, moment: 'after' },
      setup,
      { ...setup, text: 'setError(false)' },
      clear,
      { ...setup, type: 'api', text: 'POST /save' },
      clear,
    ];
    expect(effectGroups(steps, 'start').map((group) => group.map((step) => step.index))).toEqual([
      [1, 2, 3],
      [4],
      [5],
    ]);
  });
  it('keeps separate conditions, owners, significant effects and other phases visible', () => {
    for (const change of [
      { when: 'valid' },
      { owner: 'other' },
      { source: source(12, 'src/Other.tsx') },
      { inferred: true },
      { text: 'setApproved(false)' },
      { moment: 'after' },
    ] as const) {
      expect(
        effectGroups([setup, { ...clear, ...change }, setup], 'start').every(
          (group) => group.length === 1,
        ),
      ).toBe(true);
    }
    expect(
      effectGroups(
        [setup, clear].map((effect) => ({ ...effect, moment: 'always' })),
        'always',
      ),
    ).toHaveLength(2);
  });
});

it('bounds diagram resizing, including extreme drag coordinates', () => {
  expect([-50, 35, 42.7, 60, 100, NaN, Infinity].map(diagramShare)).toEqual([
    35, 35, 43, 60, 60, 45, 45,
  ]);
});

describe('keeping a selected diagram step visible', () => {
  it('leaves visible steps in place and brings a clipped edge just inside the viewport', () => {
    expect(stepScrollOffset(25, 75, 100)).toBe(0);
    expect(stepScrollOffset(-12, 30, 100)).toBe(-16);
    expect(stepScrollOffset(90, 142, 100)).toBe(46);
  });
  it('centers an oversized step without drifting on subsequent resizes', () => {
    expect(stepScrollOffset(30, 180, 100)).toBe(55);
    expect(stepScrollOffset(-25, 125, 100)).toBe(0);
  });
});
