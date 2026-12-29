// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { ComponentEffect, RequestNote, SourceReference } from '@devanalyst/core';
import { certaintyOf, doubtOf, effectText } from './qa-cases.js';
import { noteText, showRequest, showStatus, togetherText } from './request-trace.js';

const at = (line: number, file = 'src/orders.ts'): SourceReference => ({
  file,
  start: { line, column: 3 },
  end: { line, column: 20 },
});
const effect = (change: Partial<ComponentEffect> = {}): ComponentEffect => ({
  type: 'api',
  moment: 'start',
  text: 'POST /api/orders',
  source: at(12),
  affects: [],
  owner: 'save',
  when: null,
  response: null,
  payload: null,
  goesTo: null,
  ...change,
});
const kinds = [
  'argument',
  'environment',
  'override',
  'defaults',
  'rewrite',
  'interceptor',
  'client',
  'options',
  'dynamic',
] as const satisfies readonly RequestNote['kind'][];
const show = (shown: ComponentEffect, open?: (source: SourceReference) => unknown) => {
  showStatus(document.body, shown, ['Fresh', '10:20:30'], 'en');
  showRequest(document.body, shown, [shown], ['Fresh', '10:20:30'], 'en', open);
  return document.body;
};
afterEach(() => document.body.replaceChildren());

it('labels only what source does not settle', () => {
  expect(certaintyOf(effect({ status: 'VERIFIED' }))).toBe('verified');
  // A dynamic segment is known to be dynamic. The analyzer decides that, not the text.
  expect(certaintyOf(effect({ status: 'VERIFIED', text: 'GET /orders/${id}' }))).toBe('verified');
  expect(certaintyOf(effect({ text: 'GET /orders/${id}' }))).toBe('inferred');
  expect(certaintyOf(effect({ text: '? /orders' }))).toBe('unknown');
  // An uncertain call path never hides an unknown address, and never becomes a verified one.
  expect(certaintyOf(effect({ status: 'UNKNOWN', inferred: true }))).toBe('unknown');
  expect(certaintyOf(effect({ status: 'VERIFIED', inferred: true }))).toBe('inferred');

  expect(doubtOf(effect({ status: 'VERIFIED' }), 'en')).toBe('');
  expect(doubtOf(effect({ status: 'INFERRED' }), 'en')).toBe('INFERRED');
  expect(doubtOf(effect({ type: 'navigation', text: '?tab=open' }), 'en')).toBe('');
  expect(doubtOf(effect({ type: 'navigation', text: '/orders/${id}' }), 'en')).toBe('');
  expect(doubtOf(effect({ type: 'call', text: 'save()' }), 'en')).toBe('UNKNOWN');

  expect(effectText(effect({ status: 'VERIFIED', times: 2 }), 'en')).toBe(
    'Send request POST /api/orders ×2',
  );
  expect(effectText(effect({ status: 'UNKNOWN' }), 'vi')).toBe('Chưa xác định · POST /api/orders');
});

it('counts the requests that start together, including repeated calls', () => {
  const first = effect({ batch: 0 }),
    twice = effect({ batch: 0, times: 2 }),
    later = effect({ batch: 1 }),
    alone = effect();
  const all = [first, twice, later, alone];
  expect(togetherText(first, all, 'en')).toBe('Starts together with 2 other requests');
  expect(togetherText(first, [first, effect({ batch: 0 })], 'en')).toBe(
    'Starts together with 1 other request',
  );
  expect(togetherText(later, all, 'en')).toBeNull();
  expect(togetherText(alone, all, 'en')).toBeNull();
});

it('shows status, reading time, cache, call path and the source of every assumption', () => {
  const open = vi.fn();
  const hop = { name: 'useOrders.approve', source: at(4, 'src/use-orders.ts') };
  const note = { kind: 'rewrite' as const, source: at(9, 'src/http.ts') };
  const box = show(effect({ status: 'UNKNOWN', via: [hop], notes: [note] }), open);

  const status = box.querySelector<HTMLElement>('.request-status');
  expect(status?.dataset['certainty']).toBe('unknown');
  expect(status?.textContent).toBe('UNKNOWN');
  expect(status?.title).toBe('UNKNOWN · Fresh · 10:20:30');
  expect(box.querySelector('p')?.textContent).toBe('Fresh · 10:20:30');
  expect(box.textContent).toContain('Call path · useOrders.approve → POST /api/orders');
  expect(box.querySelector('li')?.textContent).toBe(
    noteText('rewrite', 'en') + ' · src/http.ts:9:3',
  );
  const buttons = [...box.querySelectorAll('button')];
  for (const button of buttons) button.click();
  expect(open.mock.calls.map(([source]) => source)).toEqual([hop.source, at(12), note.source]);
  expect(buttons.at(-1)?.title).toContain('src/http.ts:9:3');
});

it('keeps locations readable when no editor is available and treats source text as text', () => {
  const box = show(
    effect({
      status: 'INFERRED',
      via: [{ name: '<img src=x>', source: at(1) }],
      notes: [{ kind: 'environment', source: { file: 'src/env.ts', start: null, end: null } }],
    }),
  );
  expect(box.querySelector('button,img')).toBeNull();
  expect(box.textContent).toContain('<img src=x>');
  expect(box.querySelector('li')?.textContent).toMatch(/ · src\/env\.ts$/);
});

it('claims nothing more about a request that source settles on its own', () => {
  const box = show(effect({ status: 'VERIFIED' }));
  expect([...box.children].map((node) => node.textContent)).toEqual([
    'VERIFIED',
    'Fresh · 10:20:30',
  ]);
});

it('explains every kind of assumption in each language', () => {
  for (const language of ['vi', 'en', 'ja'] as const) {
    const texts = kinds.map((kind) => noteText(kind, language));
    expect(new Set(texts).size).toBe(kinds.length);
    expect(texts.every(Boolean)).toBe(true);
  }
});
