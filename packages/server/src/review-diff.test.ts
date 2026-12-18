import { expect, test } from 'vitest';
import { reviewDiff, diffLines, pairLines } from './review-diff.js';

test('keeps shared lines and accounts for inserted, removed and trailing blank lines', () => {
  const diff = reviewDiff('first\r\nbefore\r\nlast', 'first\nafter\nlast\n', 18);
  expect(diff).toMatchObject({ added: 2, removed: 1 });
  expect(diff.html.match(/class="line same"/g)).toHaveLength(2);
  expect(diff.html).toContain('<i>19</i><i></i>');
  expect(diff.html).toContain('<i></i><i>21</i>');
});

test('escapes executable markup in both plain text and highlighted tokens', () => {
  const diff = reviewDiff('<script>run()</script>', '"</code><img src=x onerror=alert()>"', 1);
  expect(diff.html).not.toMatch(/<script|<img/);
  expect(diff.html).toContain('&lt;script');
  expect(diff.html).toContain('tok-string');
});

test('large unrelated excerpts keep both sides when the comparison budget is reached', () => {
  const result = reviewDiff('a\n'.repeat(550), 'b\n'.repeat(550), 1);
  expect(result).toMatchObject({ added: 550, removed: 550 });
});

test('pairs unequal change runs independently and reconstructs both sides with exact numbering', () => {
  const before = 'a\nb\n共通\n\nc\nend';
  const after = 'x\n共通\n\ny\nz\nend\n';
  const { lines, added, removed } = diffLines(before, after, 8);
  expect({ added, removed }).toEqual({ added: 4, removed: 3 });
  const rows = pairLines(lines);
  expect(rows.map((row) => [row.left?.left, row.right?.right])).toEqual([
    [8, 8],
    [9, undefined],
    [10, 9],
    [11, 10],
    [12, 11],
    [undefined, 12],
    [13, 13],
    [undefined, 14],
  ]);
  for (const side of ['left', 'right'] as const) {
    expect(rows.flatMap((row) => (row[side] ? [row[side].source] : [])).join('\n')).toBe(
      side === 'left' ? before : after,
    );
  }
});

test('keeps leading insertions and trailing deletions aligned around unchanged lines', () => {
  const { lines } = diffLines('keep\r\ndrop', 'add\nkeep', 1);
  expect(pairLines(lines)).toEqual([
    { right: lines[0] },
    { left: lines[1], right: lines[1] },
    { left: lines[2] },
  ]);
});
