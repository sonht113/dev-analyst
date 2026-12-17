import { expect, test } from 'vitest';
import { reviewDiff } from './review-diff.js';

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
