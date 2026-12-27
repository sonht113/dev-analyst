import { expect, it } from 'vitest';
import { branchGaps } from './branch-coverage.js';

const file = 'fee.ts';
const source = 'if (n) return 1;\r\nreturn 0;';
const summary = { total: 2, covered: 1 };
const start = { line: 1, column: 7 };
const end = { line: 1, column: 16 };
const row = {
  path: file,
  b: { 0: [0, 1] },
  branchMap: { 0: { locations: [{ start, end }, {}] } },
};
it('links only zero-hit ranges with an exact valid start on the selected source', () => {
  expect(branchGaps({ [file]: row }, file, source, summary)).toEqual({
    missed: [{ line: 1, column: 8 }],
    omitted: 0,
    unmapped: 0,
  });
  for (const loc of [
    {},
    { start, end: start },
    { start, end: { line: 3, column: 1 } },
    { start: { line: 1, column: -1 }, end },
    { start: { line: 1, column: null }, end },
    { start: { line: 1, column: 40 }, end: { line: 2, column: 1 } },
  ]) {
    const branchMap = { 0: { locations: [loc, {}] } };
    expect(branchGaps({ [file]: { ...row, branchMap } }, file, source, summary)).toEqual({
      missed: [],
      omitted: 0,
      unmapped: 1,
    });
  }
});

it('rejects inconsistent, stale or ambiguous reports and bounds the result', () => {
  for (const change of [
    { path: 'other.ts' },
    { b: { 0: [0] } },
    { b: { 0: [0, 0] } },
    { b: { 0: [0, -1] } },
    { branchMap: {} },
  ])
    expect(branchGaps({ [file]: { ...row, ...change } }, file, source, summary)).toBe('invalid');
  expect(branchGaps({ [file]: row, other: row }, file, source, summary)).toBe('invalid');
  for (const sourcesContent of [[], ['old'], [source, source]]) {
    expect(
      branchGaps({ [file]: { ...row, inputSourceMap: { sourcesContent } } }, file, source, summary),
    ).toBe('unmapped');
  }
  const many = {
    path: file,
    b: { 0: Array(35).fill(0) },
    branchMap: { 0: { locations: Array(35).fill({ start, end }) } },
  };
  expect(branchGaps({ [file]: many }, file, source, { total: 35, covered: 0 })).toMatchObject({
    omitted: 3,
    unmapped: 0,
  });
});
