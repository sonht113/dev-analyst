import { describeGuard } from './qa-cases.js';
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

it('keeps both operands on renamed guards and scopes the absence to the selected site', () => {
  const start = { line: 12, column: 1 };
  const source = { file: 'src/Foo.tsx', start, end: null };
  const result = qaCases(
    [
      {
        kind: 'control',
        label: 'Add',
        source,
        owner: { name: 'Buy', file: source.file, start },
        visible: [{ expression: "layout !== 'table'", source, notes: [] }],
        disabled: [{ expression: 'qty>=available', source, notes: [] }],
      },
    ],
    'en',
  );
  expect(result.cases[0]?.given).toContain('!(qty >= available)');
  expect(result.cases[1]?.expected).toContain('Hidden at this JSX site');
  expect(result.cases[1]?.expected).toContain("layout !== 'table'");
  expect(result.cases[2]?.given).toContain('qty >= available');
  expect(result.cases.find((row) => row.title.includes('qty === available'))?.expected).toContain(
    'restricted',
  );
});

it('uses the comparison in the declaration even when a flag has a misleading name', () => {
  for (const flag of ['soldOut', 'flag']) {
    const notes = [flag + ' = stock > 0'];
    expect(describeGuard(flag, 'en', true, notes)).toBe('stock > 0');
    expect(describeGuard('!' + flag, 'en', true, notes)).toBe('!(stock > 0)');
    expect(describeGuard(flag, 'en', true, [...notes, flag + ' = stock < 0'])).toBe(
      'Require ' + flag,
    );
  }
});
