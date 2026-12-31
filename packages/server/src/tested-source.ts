import type { ScreenAnalysisResult, SourceReference } from '@devanalyst/core';
import { contains } from './flow-context.js';

const maxRanges = 16;
/** An excerpt for the provider holds at most 2,048 characters. */
const maxExcerpt = 2000;

/** The tested declaration first, then the constants and helpers it uses, nearest first. */
export function testedRanges(
  result: Pick<ScreenAnalysisResult, 'definitions'>,
  tested: SourceReference,
): SourceReference[] {
  const ranges = [tested];
  for (const range of ranges) {
    for (const edge of result.definitions?.[range.file] ?? []) {
      // A prop leads to one of the callers, which a test replaces with its own values.
      if (edge.site || !contains(range, edge.token.start)) continue;
      if (ranges.length >= maxRanges) return ranges;
      const { scope } = edge;
      if (!ranges.some((known) => known.file === scope.file && contains(known, scope.start)))
        ranges.push(scope);
    }
  }
  return ranges;
}

/** Splits a long declaration at line ends, because a larger excerpt would be refused. */
export function excerptRanges(text: string, range: SourceReference): SourceReference[] {
  const { file, start, end } = range;
  if (!start || !end) return [];
  const lines = text.split('\n');
  const parts: SourceReference[] = [];
  let from = start;
  let size = 0;
  for (let line = start.line; line <= end.line; line++) {
    const first = line === start.line ? start.column - 1 : 0;
    const last = line === end.line ? end.column - 1 : (lines[line - 1]?.length ?? 0);
    const length = last - first + 1;
    if (size && size + length > maxExcerpt) {
      const previous = line - 1;
      const column = (lines[previous - 1]?.length ?? 0) + 1;
      parts.push({ file, start: from, end: { line: previous, column } });
      from = { line, column: 1 };
      size = 0;
    }
    size += length;
  }
  parts.push({ file, start: from, end });
  return parts;
}
