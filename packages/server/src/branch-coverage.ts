import { lstat, open } from 'node:fs/promises';
import type { BranchGaps } from '@devanalyst/core';

const maxReportBytes = 1024 * 1024;
const maxPositions = 32;

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function position(value: unknown, lines: string[], end = false) {
  if (!object(value)) return;
  const { line, column } = value;
  if (!count(line)) return;
  const text = lines[line - 1];
  if (text === undefined) return;
  // Vitest can omit the last column after remapping. Only link the exact start.
  if (end && column === null) return { line, column: text.length + 1 };
  if (!count(column) || column > text.length) return;
  return { line, column: column + 1 };
}

/** Istanbul uses one-based lines and zero-based UTF-16 columns. An implicit
 * else may have no range. Never substitute the parent condition's location. */
export function branchGaps(
  report: unknown,
  file: string,
  source: string,
  summary: { total: number; covered: number },
): BranchGaps {
  if (!object(report) || Object.keys(report).length !== 1) return 'invalid';
  const row = report[file];
  if (!object(row) || row['path'] !== file) return 'invalid';
  const { b, branchMap, inputSourceMap } = row;
  if (!object(b) || !object(branchMap) || Object.keys(b).length !== Object.keys(branchMap).length)
    return 'invalid';
  // The runners remap TS themselves. A second, source-provided mapping may
  // point at another revision or file and isn't an editor navigation grant.
  if (/^\s*\/[/*][#@]\s*sourceMappingURL=/m.test(source)) return 'unmapped';
  if (inputSourceMap != null) {
    if (!object(inputSourceMap)) return 'unmapped';
    const contents = inputSourceMap['sourcesContent'];
    const sources = inputSourceMap['sources'];
    if (
      !Array.isArray(sources) ||
      sources.length !== 1 ||
      typeof sources[0] !== 'string' ||
      !Array.isArray(contents) ||
      contents.length !== 1 ||
      contents[0] !== source
    )
      return 'unmapped';
  }
  const lines = source.split(/\r\n?|\n/);
  const missed: { line: number; column: number }[] = [];
  let total = 0,
    covered = 0,
    unmapped = 0,
    omitted = 0;
  for (const [key, values] of Object.entries(b)) {
    const branch = branchMap[key];
    if (!/^\d+$/.test(key) || !object(branch) || !Array.isArray(values) || !values.length)
      return 'invalid';
    const locations = branch['locations'];
    if (!Array.isArray(locations) || locations.length !== values.length) return 'invalid';
    for (const [index, hits] of values.entries()) {
      if (!count(hits)) return 'invalid';
      total++;
      if (hits > 0) {
        covered++;
        continue;
      }
      const loc: unknown = locations[index];
      const start = object(loc) && position(loc['start'], lines);
      const end = object(loc) && position(loc['end'], lines, true);
      if (
        !start ||
        !end ||
        start.line > end.line ||
        (start.line === end.line && start.column >= end.column)
      ) {
        unmapped++;
      } else if (missed.length < maxPositions) missed.push(start);
      else omitted++;
    }
  }
  if (total !== summary.total || covered !== summary.covered) return 'invalid';
  return { missed, unmapped, omitted };
}

export async function readBranches(
  path: string,
  file: string,
  source: string,
  summary: { total: number; covered: number },
): Promise<BranchGaps> {
  try {
    const before = await lstat(path);
    if (!before.isFile() || before.nlink !== 1 || before.size > maxReportBytes) return 'invalid';
    const report = await open(path, 'r');
    try {
      const stat = await report.stat();
      if (stat.dev !== before.dev || stat.ino !== before.ino || stat.size !== before.size)
        return 'invalid';
      const bytes = Buffer.alloc(stat.size + 1);
      const { bytesRead } = await report.read(bytes);
      if (bytesRead !== stat.size) return 'invalid';
      return branchGaps(JSON.parse(bytes.toString('utf8', 0, bytesRead)), file, source, summary);
    } finally {
      await report.close();
    }
  } catch {
    return 'invalid';
  }
}
