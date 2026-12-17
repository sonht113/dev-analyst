import { tokenize } from '@sonht113/inspector/tokenize';

export function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** Each source line is emitted once per side. Cap the LCS table for newline-heavy inputs. */
export function reviewDiff(before: string, after: string, start: number) {
  const old = before.split(/\r?\n/);
  const next = after.split(/\r?\n/);
  const rows: string[] = [];
  let i = 0,
    j = 0,
    added = 0,
    removed = 0;
  function line(kind: 'old' | 'new' | 'same') {
    const left = kind === 'new' ? '' : start + i;
    const right = kind === 'old' ? '' : start + j;
    const source = (kind === 'new' ? next[j] : old[i]) ?? '';
    const code = tokenize(source)
      .map(({ kind, text }) =>
        kind === 'plain'
          ? escapeHtml(text)
          : '<span class="tok-' + kind + '">' + escapeHtml(text) + '</span>',
      )
      .join('');
    const sign = kind === 'old' ? '-' : kind === 'new' ? '+' : ' ';
    rows.push(
      `<div class="line ${kind}"><i>${left}</i><i>${right}</i><code>${sign} ${code}</code></div>`,
    );
    if (kind !== 'new') i++;
    if (kind !== 'old') j++;
    if (kind === 'new') added++;
    if (kind === 'old') removed++;
  }
  while (i < old.length && old[i] === next[j]) line('same');
  let a = old.length,
    b = next.length;
  while (a > i && b > j && old[a - 1] === next[b - 1]) {
    a--;
    b--;
  }
  const width = b - j + 1;
  const cells = (a - i + 1) * width;
  const offset = i * width + j;
  const matches = new Uint16Array(cells <= 262144 ? cells : 0);
  const at = (x: number, y: number) => matches[x * width + y - offset] ?? 0;
  if (matches.length) {
    for (let x = a - 1; x >= i; x--)
      for (let y = b - 1; y >= j; y--)
        matches[x * width + y - offset] =
          old[x] === next[y] ? 1 + at(x + 1, y + 1) : Math.max(at(x + 1, y), at(x, y + 1));
  }
  while (i < a || j < b) {
    if (i < a && j < b && old[i] === next[j]) line('same');
    else if (i < a && (j === b || at(i + 1, j) >= at(i, j + 1))) line('old');
    else line('new');
  }
  while (i < old.length) line('same');
  return { html: rows.join(''), added, removed };
}
