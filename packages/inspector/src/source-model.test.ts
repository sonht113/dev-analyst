import { describe, expect, it } from 'vitest';
import type {
  ComponentControl,
  ComponentEffect,
  InspectorItem,
  SourceReference,
} from '@devanalyst/core';
import type { ComponentSnapshot } from './component-client.js';
import { editTargetAt, fileLinks, locationKey, matchingBlock, sourceRows } from './source-model.js';

const ref = (line: number, file = 'src/Page.tsx'): SourceReference => ({
  file,
  start: { line, column: 2 },
  end: { line, column: 40 },
});
const jsx = ref(20);
const evidence: InspectorItem = {
  id: 'jsx',
  group: 'purpose',
  confidence: 'VERIFIED',
  title: 'JSX',
  description: '',
  evidence: { source: jsx, code: '<button onClick={send}>' },
  trace: [],
  analyzedAt: '2026-12-22T00:00:00Z',
  cacheStatus: 'fresh',
};
const owner = { name: 'Page', file: jsx.file, start: { line: 1, column: 1 } };
const setup: ComponentEffect = {
  type: 'state',
  moment: 'start',
  text: 'setBusy(true)',
  source: ref(10),
  affects: [],
  owner: 'send',
  when: null,
  response: null,
  payload: null,
  goesTo: null,
};
const control: ComponentControl = {
  kind: 'control',
  source: jsx,
  owner,
  label: 'Save',
  visible: [],
  disabled: [{ expression: '!ready', source: ref(7), notes: [] }],
  action: {
    kind: 'action',
    label: 'Save',
    event: 'onClick',
    target: 'button',
    handler: 'send',
    when: null,
    limited: false,
    source: jsx,
    effects: [
      setup,
      {
        ...setup,
        type: 'api',
        source: ref(15),
        text: 'POST /save',
        via: [{ name: 'send', source: ref(9) }],
      },
    ],
  },
};
const snapshot: ComponentSnapshot = {
  state: 'READY',
  version: 1,
  requestId: 'snapshot',
  component: owner,
  candidates: 1,
  completion: 'complete',
  error: null,
  limited: false,
  items: [{ ...control, source: ref(18) }, control, { ...control, related: true }],
};
describe('source locations', () => {
  it('shows only evidence for the exact JSX origin, without requiring a controls preview', () => {
    const rows = sourceRows(
      'vi',
      jsx,
      'button',
      [{ ...evidence, evidence: { source: ref(20, 'src/Other.tsx'), code: '<Wrong/>' } }, evidence],
      null,
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.code).toBe('<button onClick={send}>');
    expect(rows[0]?.step).toBeUndefined();
  });
  it('does not promote stale, unknown or adjacent evidence to the selected JSX', () => {
    const findings: InspectorItem[] = [
      { ...evidence, cacheStatus: 'stale' },
      { ...evidence, confidence: 'UNKNOWN' },
      { ...evidence, evidence: { source: ref(19), code: '<Other/>' } },
    ];
    expect(sourceRows('en', jsx, 'button', findings, null).rows[0]?.code).toBeUndefined();
  });
  it('keeps original item and effect ordinals across excluded siblings, derived rows and folded phases', () => {
    const { rows } = sourceRows('en', jsx, 'button', [], snapshot);
    expect(rows.map((r) => r.kind)).toEqual(['jsx', 'disabled', 'action', 'state', 'hop', 'api']);
    expect(rows[1]?.step).toEqual({ snapshot: 'snapshot', item: 1, group: 'disabled', index: 0 });
    expect(rows[1]?.name).toBe('!ready');
    expect(rows[3]?.group).toBeTruthy();
    expect(rows[5]?.step).toEqual({ snapshot: 'snapshot', item: 1, group: 'effect', index: 1 });
    expect(rows[4]?.step).toEqual({ ...rows[5]?.step, via: 0 });
    expect(sourceRows('en', jsx, 'button', [], { ...snapshot, state: 'FAILED' }).rows).toHaveLength(
      1,
    );
  });
  it('selects a containing block by file and half-open coordinates and retains its expansion ordinal', () => {
    const blocks = [
      { source: ref(9, 'src/Other.tsx'), code: 'other' },
      { source: ref(9), code: 'valid', totalLines: 47 },
    ];
    expect(matchingBlock(blocks, ref(9))).toEqual({ ordinal: 1, block: blocks[1] });
    expect(matchingBlock(blocks, { ...ref(9), start: ref(9).end })).toBeUndefined();
    expect(matchingBlock(blocks, ref(10))).toBeUndefined();
    expect(matchingBlock(blocks, { ...jsx, start: null, end: null })).toBeUndefined();
  });
});

it('retains the call site when two effects reach one range and a filter hides earlier rows', () => {
  const effect = { ...setup, source: ref(30), type: 'api' as const, text: 'POST /save' };
  if (!control.action) throw Error('missing action');
  const action = {
    ...control.action,
    effects: [
      setup,
      ...[8, 12].map((line) => ({ ...effect, via: [{ source: ref(line), name: 'save' }] })),
    ],
  };
  const rows = sourceRows('ja', jsx, 'button', [], {
    ...snapshot,
    items: [control, { ...control, action }],
  }).rows;
  const calls = rows.filter((r) => r.kind === 'api' && r.source.start?.line === 30);
  expect(calls.map((r) => r.step?.index)).toEqual([1, 2]);
  expect(new Set(calls.map(locationKey)).size).toBe(2);
  const [first] = calls;
  if (!first?.step) throw Error('missing effect');
  expect(locationKey({ ...first, code: 'different window' })).toBe(locationKey(first));
  expect(locationKey({ ...first, step: { ...first.step, item: 0 } })).not.toBe(locationKey(first));
});

it('rebases only exact tokens across a partial first line, Japanese, tabs, emoji and CRLF', () => {
  const source = { ...ref(2), start: { line: 2, column: 4 } };
  const link = { row: 0, column: 4, length: 4, index: 7, kind: 'function' as const };
  const snippet = {
    source,
    code: '🧾保存save()\r\n\tsave()',
    links: [link, { ...link, row: 1, column: 1, index: 8 }],
  };
  const file = { source: ref(1), code: '// head\r\n   ' + snippet.code };
  expect(fileLinks(snippet, file)).toEqual([
    { ...link, row: 1, column: 7 },
    { ...link, row: 2, column: 1, index: 8 },
  ]);
  expect(fileLinks(snippet, { ...file, code: file.code.replaceAll('save', 'stop') })).toEqual([]);
  expect(fileLinks(snippet, { ...file, source: ref(1, 'Other.tsx') })).toEqual([]);
});

describe('facts from the file analysis', () => {
  const at = (line: number, column: number, end: number): SourceReference => ({
    file: jsx.file,
    start: { line, column },
    end: { line, column: end },
  });
  const finding = (id: string, item: Partial<InspectorItem>, code = 'code'): InspectorItem => ({
    ...evidence,
    id,
    title: id,
    evidence: { source: at(21, 10, 20), code },
    ...item,
  });
  const value = finding('title', { group: 'value', description: '{ title }: Props' });
  const spread = finding(
    'rest',
    {
      confidence: 'UNKNOWN',
      description: 'Spread prop names and effective values are not resolved.',
      evidence: { source: at(22, 3, 12), code: '{...rest}' },
    },
    '{...rest}',
  );
  const disabled = finding('disabled: busy', {
    group: 'disabled',
    evidence: { source: at(23, 3, 18), code: 'disabled={busy}' },
  });
  const handler = finding('onClick: send', {
    group: 'handler',
    evidence: { source: at(24, 3, 18), code: 'onClick={send}' },
  });
  const call = finding('done', {
    group: 'call',
    confidence: 'UNKNOWN',
    evidence: { source: at(25, 3, 9), code: 'done()' },
  });
  const all = [evidence, value, spread, disabled, handler, call];

  it('adds the content source and open points without repeating followed conditions', () => {
    const { rows } = sourceRows('en', jsx, 'button', all, snapshot);
    expect(rows.map((r) => r.kind)).toEqual([
      'jsx',
      'value',
      'disabled',
      'action',
      'state',
      'hop',
      'api',
      'unknown',
    ]);
    expect(rows[1]).toMatchObject({ title: 'Content', name: 'title', code: 'code' });
    expect(rows[2]?.name).toBe('!ready');
    expect(rows.at(-1)).toMatchObject({
      name: '{...rest}',
      note: 'Spread prop names and effective values are not resolved.',
    });
  });
  it('waits for the component analysis before falling back to conditions and handlers', () => {
    const kinds = (state: ComponentSnapshot['state'] | null) =>
      sourceRows('en', jsx, 'button', all, state && { ...snapshot, state, items: [] }).rows.map(
        (r) => r.kind,
      );
    expect(kinds(null)).toEqual(['jsx', 'value', 'unknown']);
    expect(kinds('ANALYZING')).toEqual(['jsx', 'value', 'unknown']);
    for (const state of ['READY', 'FAILED'] as const)
      expect(kinds(state)).toEqual(['jsx', 'value', 'disabled', 'action', 'unknown', 'unknown']);
  });
  it('never lists stale findings or findings without a position', () => {
    const findings: InspectorItem[] = [
      { ...value, cacheStatus: 'stale' },
      { ...spread, evidence: null },
    ];
    expect(sourceRows('en', jsx, 'button', findings, null).rows).toHaveLength(1);
  });
  it('marks weaker evidence and folds a long list of open points', () => {
    const many = [1, 2, 3, 4, 5].map((n) => ({
      ...spread,
      id: 'u' + n,
      evidence: { source: at(30 + n, 3, 12), code: '{...rest}' },
    }));
    const inferred: InspectorItem = { ...value, confidence: 'INFERRED' };
    const { rows } = sourceRows('en', jsx, 'button', [inferred, ...many], null);
    expect(rows[1]?.title).toBe('INFERRED');
    expect(rows.filter((r) => r.kind === 'unknown').every((r) => r.group)).toBe(true);
  });
  it('edits the smallest known range around a position, never the element through another row', () => {
    const wide = finding('wide', { evidence: { source: ref(23), code: 'x' } });
    const target = editTargetAt([evidence, wide, disabled], at(23, 13, 17), jsx);
    expect(target?.id).toBe(disabled.id);
    expect(editTargetAt([evidence], jsx, jsx)).toBeNull();
    expect(editTargetAt(all, at(90, 1, 2), jsx)).toBeNull();
    const traced = finding('t', { evidence: null, trace: [jsx, at(40, 1, 60)] });
    expect(editTargetAt([traced], at(40, 5, 9), jsx)?.id).toBe('t-1');
  });
});

it('lists the source behind an address once, with the request that owns it', () => {
  if (!control.action) throw Error('missing action');
  const base = { kind: 'environment' as const, source: ref(3, 'src/http.ts') };
  const api = {
    ...setup,
    type: 'api' as const,
    text: 'GET ${API}/orders',
    status: 'INFERRED' as const,
    batch: 0,
    notes: [base],
  };
  const effects = [
    api,
    {
      ...api,
      source: ref(11),
      status: 'UNKNOWN' as const,
      notes: [
        base,
        { kind: 'rewrite' as const, source: ref(5, 'src/http.ts') },
        { kind: 'dynamic' as const, source: ref(11) },
      ],
    },
  ];
  const items = [{ ...control, disabled: [], action: { ...control.action, effects } }];
  const { rows } = sourceRows('en', jsx, 'button', [], { ...snapshot, items });
  expect(rows.map((row) => row.kind)).toEqual(['jsx', 'action', 'api', 'note', 'api', 'note']);
  expect(rows[2]?.title).toBe('INFERRED');
  expect(rows[2]?.detail).toContain('Starts together with 1 other request');
  expect(rows[3]).toMatchObject({ source: base.source, step: { index: 0, note: 0 } });
  expect(rows[4]?.title).toBe('UNKNOWN');
  expect(rows[5]).toMatchObject({ source: ref(5, 'src/http.ts'), step: { index: 1, note: 1 } });
  expect(new Set(rows.map(locationKey)).size).toBe(rows.length);
});
