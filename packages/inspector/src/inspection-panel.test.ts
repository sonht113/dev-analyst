import { expect, it } from 'vitest';
import { factText } from './inspection-panel.js';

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
