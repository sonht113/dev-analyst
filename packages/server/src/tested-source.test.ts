import { expect, it } from 'vitest';
import type { SourceDefinition, SourceReference } from '@devanalyst/core';
import { excerptRanges, testedRanges } from './tested-source.js';

const at = (file: string, from: number, to = from): SourceReference => ({
  file,
  start: { line: from, column: 1 },
  end: { line: to, column: 80 },
});
const edge = (token: SourceReference, scope: SourceReference, site = false): SourceDefinition => ({
  token,
  target: scope,
  scope,
  kind: 'local',
  ...(site
    ? {
        site: {
          owner: { name: 'App', file: 'a.tsx', start: { line: 1, column: 1 } },
          mount: token,
          ambiguous: false,
        },
      }
    : {}),
});

it('follows the code a function uses, nearest first, without its callers or repeats', () => {
  const tested = at('a.ts', 10, 20);
  const helper = at('b.ts', 1, 5);
  const constant = at('c.ts', 1);
  const definitions = {
    'a.ts': [
      edge(at('a.ts', 12), helper),
      edge(at('a.ts', 13), helper),
      // Recursion and local declarations are already part of the function.
      edge(at('a.ts', 14), tested),
      edge(at('a.ts', 15), at('a.ts', 11)),
      edge(at('a.ts', 16), at('caller.tsx', 1), true),
      edge(at('a.ts', 30), at('other.ts', 1)),
    ],
    'b.ts': [edge(at('b.ts', 2), constant), edge(at('b.ts', 3), tested)],
  };
  expect(testedRanges({ definitions }, tested)).toEqual([tested, helper, constant]);
  expect(testedRanges({}, tested)).toEqual([tested]);
});

it('stops after 16 ranges', () => {
  const definitions = {
    'a.ts': Array.from({ length: 40 }, (_, i) => edge(at('a.ts', 1), at(i + '.ts', 1))),
  };
  expect(testedRanges({ definitions }, at('a.ts', 1))).toHaveLength(16);
});

it('splits a long function at line ends without losing or repeating a line', () => {
  const body = Array.from(
    { length: 90 },
    (_, i) => '  const v' + i + " = '" + 'x'.repeat(40) + "';",
  );
  const lines = ['// before', 'export function long() {', ...body, '}', '// after'];
  for (const eol of ['\n', '\r\n']) {
    const text = lines.join(eol);
    const range = {
      file: 'a.ts',
      start: { line: 2, column: 8 },
      end: { line: 93, column: 2 },
    };
    const parts = excerptRanges(text, range);
    const rows = text.split('\n');
    const read = ({ start, end }: SourceReference) => {
      if (!start || !end) throw Error('Missing position');
      return rows
        .slice(start.line - 1, end.line)
        .map((row, i, all) =>
          row.slice(i ? 0 : start.column - 1, i === all.length - 1 ? end.column - 1 : undefined),
        )
        .join('\n');
    };
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => read(part).length <= 2048)).toBe(true);
    expect(parts.map(read).join('\n')).toBe(
      text.slice(text.indexOf('function'), -('// after'.length + eol.length)),
    );
  }
  const short = at('a.ts', 1);
  expect(excerptRanges('// one line', short)).toEqual([short]);
});
