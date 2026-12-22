import { expect, it } from 'vitest';
import { occurrences, readingHistory } from './source-navigation.js';

it('keeps at most thirty distinct consecutive positions and branches only on successful navigation', () => {
  const history = readingHistory<number>();
  for (let i = 0; i < 35; i++) history.commit(String(i), i);
  expect(history.entries).toHaveLength(30);
  expect(history.entries[0]?.target).toBe(5);
  history.commit('34', 34);
  expect(history.cursor).toBe(29);
  history.commit('missing', 0, 3);
  expect(history.cursor).toBe(29);
  history.commit('8', 8, 3);
  expect(history.current?.target).toBe(8);
  history.commit('8', 8);
  expect(history.entries).toHaveLength(30);
  history.commit('40', 40);
  expect(history.entries.map((e) => e.target)).toEqual([5, 6, 7, 8, 40]);
  history.clear();
  expect(history.current).toBeUndefined();
  expect(history.entries).toHaveLength(0);
});
it('searches literal non-overlapping substrings in UTF-16 coordinates', () => {
  expect(occurrences('🧾\t保存()\n保存()', '保存(')).toEqual([3, 8]);
  expect(occurrences('aaa', 'aa')).toEqual([0]);
  expect(occurrences('abc', '')).toEqual([]);
  expect(occurrences('abc', '.*')).toEqual([]);
});
