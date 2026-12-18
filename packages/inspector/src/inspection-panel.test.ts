import { expect, it } from 'vitest';
import { businessLoading, factText } from './inspection-panel.js';

it.each([
  ['handler', 'onClick: exportCsv', 'onClick: exportCsv'],
  ['handler', 'onClick: () => void reload(true)', 'onClick: reload(true)'],
  [
    'handler',
    'onChange: (event) => setRole(event.target.value)',
    'onChange: setRole(event.target.value)',
  ],
  ['handler', 'onClick: async () => {\n  await save();\n}', 'onClick: { await save(); }'],
  ['navigation', 'href: /orders', '/orders'],
  ['navigation', 'react-router-dom:NavLink: /settings', '/settings'],
  ['navigation', 'react-router-dom:Link: UNKNOWN (`/orders/${order.id}`)', '`/orders/${order.id}`'],
  ['api', 'POST /api/orders', 'POST /api/orders'],
  ['api', 'UNKNOWN method /api/orders', '/api/orders'],
  ['api', 'PATCH UNKNOWN endpoint', 'PATCH UNKNOWN endpoint'],
] as const)('shortens a %s fact: %s', (group, title, expected) => {
  expect(factText({ group, title })).toBe(expected);
});
it('bounds long expressions to one line', () => {
  const text = factText({ group: 'handler', title: 'onClick: ' + 'x'.repeat(200) });
  expect(text).toHaveLength(48);
  expect(text.endsWith('…')).toBe(true);
});

it('shows source preparation before inference and keeps an indicator during a refresh', () => {
  const waiting = { state: 'NOT_ANALYZED', error: null } as const;
  expect(businessLoading(waiting, waiting)).toBe('preparingBusiness');
  expect(businessLoading({ state: 'QUEUED', error: null }, { state: 'STALE', error: null })).toBe(
    'preparingBusiness',
  );
  for (const state of ['QUEUED', 'ANALYZING'] as const)
    expect(businessLoading({ state: 'READY', error: null }, { state, error: null })).toBe(
      'analyzingBusiness',
    );
});
it('stops loading on completion, failure, invalidation or unavailable evidence', () => {
  const ready = { state: 'READY', error: null } as const;
  expect(businessLoading(ready, ready)).toBeNull();
  for (const error of ['AI_DISABLED', 'NO_SOURCE_EVIDENCE', 'ROUTE_EXCLUDED', 'PRIVATE_CONTEXT'])
    expect(businessLoading(ready, { state: 'NOT_ANALYZED', error })).toBeNull();
  expect(businessLoading(ready, { state: 'FAILED', error: 'AI_TIMEOUT' })).toBeNull();
  for (const state of ['FAILED', 'STALE'] as const)
    expect(
      businessLoading({ state, error: null }, { state: 'NOT_ANALYZED', error: null }),
    ).toBeNull();
});
