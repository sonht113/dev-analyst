import { tokenize } from '@devanalyst/inspector/tokenize';

export function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export interface DiffLine {
  kind: 'old' | 'new' | 'same';
  source: string;
  left: number | null;
  right: number | null;
}

/** Each source line is emitted once per side. Cap the LCS table for newline-heavy inputs. */
export function diffLines(before: string, after: string, start: number) {
  const old = before.split(/\r?\n/);
  const next = after.split(/\r?\n/);
  const lines: DiffLine[] = [];
  let i = 0,
    j = 0,
    added = 0,
    removed = 0;
  function line(kind: 'old' | 'new' | 'same') {
    lines.push({
      kind,
      left: kind === 'new' ? null : start + i,
      right: kind === 'old' ? null : start + j,
      source: (kind === 'new' ? next[j] : old[i]) ?? '',
    });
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
  return { lines, added, removed };
}

/** Zip each run separately. A shared line always starts a fresh pair. */
export function pairLines(lines: readonly DiffLine[]) {
  const pairs: { left?: DiffLine; right?: DiffLine }[] = [];
  let left = 0,
    right = 0;
  for (const line of lines) {
    if (line.kind === 'same') {
      pairs.push({ left: line, right: line });
      left = right = pairs.length;
    } else {
      const index = line.kind === 'old' ? left++ : right++;
      const pair = (pairs[index] ??= {});
      if (line.kind === 'old') pair.left = line;
      else pair.right = line;
    }
  }
  return pairs;
}

export function highlight(source: string) {
  return tokenize(source)
    .map(({ kind, text }) =>
      kind === 'plain'
        ? escapeHtml(text)
        : '<span class="tok-' + kind + '">' + escapeHtml(text) + '</span>',
    )
    .join('');
}

function diffSection(before: string, after: string, start: number, prefix: string) {
  const { lines, added, removed } = diffLines(before, after, start);
  const code = new Map(
    lines.map((line) => {
      const sign = line.kind === 'old' ? '-' : line.kind === 'new' ? '+' : ' ';
      return [line, `<code><span class="sign">${sign} </span>${highlight(line.source)}</code>`];
    }),
  );
  const anchor = (line: DiffLine) =>
    prefix + (line.left === null ? 'r' + line.right : 'l' + line.left);
  const inline = lines
    .map(
      (line) =>
        `<div data-line="${anchor(line)}" class="line ${line.kind}"><i>${line.left ?? ''}</i><i>${line.right ?? ''}</i>${code.get(line)}</div>`,
    )
    .join('');
  function cell(side: 'left' | 'right', line?: DiffLine) {
    return line
      ? `<div class="cell ${line.kind}" data-line="${anchor(line)}"><i>${line[side]}</i>${code.get(line)}</div>`
      : '<div class="gap" aria-hidden="true"></div>';
  }
  const split = pairLines(lines)
    .map(
      ({ left, right }) => `<div class="pair">${cell('left', left)}${cell('right', right)}</div>`,
    )
    .join('');
  return { inline, split, added, removed };
}
export function reviewDiff(
  before: string,
  after: string,
  start: number,
  parts?: readonly { before: string; after: string; line: number; column: number; file?: string }[],
) {
  const sections = parts
    ? parts.map((part, index) => {
        const id = 'part' + index;
        const title =
          '<div class="part" data-line="' +
          id +
          '">' +
          (part.file ? escapeHtml(part.file) + ' · ' : '') +
          part.line +
          ':' +
          part.column +
          '</div>';
        const item = diffSection(part.before, part.after, part.line, id);
        return { ...item, inline: title + item.inline, split: title + item.split };
      })
    : [diffSection(before, after, start, '')];
  const added = sections.reduce((n, s) => n + s.added, 0);
  const removed = sections.reduce((n, s) => n + s.removed, 0);
  return {
    html: `<div class="inline">${sections.map((s) => s.inline).join('')}</div><div class="split" hidden>${sections.map((s) => s.split).join('')}</div>`,
    added,
    removed,
  };
}
