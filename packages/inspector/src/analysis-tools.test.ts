import { it, expect } from 'vitest';
import { exportCases, matchesApi, qaCases } from './analysis-tools.js';

it('matches dynamic endpoint segments without dropping HTTP methods', () => {
  expect(matchesApi('PATCH /api/orders/${id}', 'patch /api/orders/:id')).toBe(true);
  expect(matchesApi('GET /api/orders/${id}', 'PATCH /api/orders/:id')).toBe(false);
});
it('generates individual, boundary and negative cases and escapes clipboard cells', () => {
  const source = { file: 'src/Test.tsx', start: { line: 1, column: 2 }, end: null };
  const data = qaCases(
    [
      {
        kind: 'control',
        label: 'Buy | add',
        source,
        owner: { name: 'Card', file: source.file, start: source.start },
        visible: [{ expression: 'admin', source, notes: [] }],
        disabled: [
          {
            expression: 'soldOut || full',
            notes: ['soldOut = stock === 0', 'full = count >= stock'],
            source,
          },
        ],
      },
    ],
    'en',
  );
  const text = exportCases(data, 'Markdown');
  expect(text).toContain('!(admin)');
  expect(text).toContain('count === stock');
  expect(text).toContain('!(soldOut) && full');
  expect(text).toContain('Buy \\| add');
  const row = data.cases[0];
  if (!row) throw Error('Expected a test case');
  row.actual = ' +formula\nfoo';
  row.state = 1;
  expect(exportCases(data, 'TSV')).toContain("' +formula foo\tPassed");
});
