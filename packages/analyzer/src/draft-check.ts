import ts from 'typescript';
import { z } from 'zod';
import type { SourceReference } from '@devanalyst/core';
import { AnalysisBudget, type ResolvedAnalyzerOptions } from './analysis-options.js';
import { loadProject } from './project.js';
import { virtualRoot } from './syntax.js';

export const draftSchema = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  updated: z.string().min(1).max(262144),
  ranges: z
    .array(
      z.strictObject({
        start: z.int().nonnegative(),
        end: z.int().positive(),
        length: z.int().positive().max(8192),
      }),
    )
    .min(2)
    .max(4)
    .optional(),
});
export type DraftInput = z.infer<typeof draftSchema>;
export type DraftCheck = Awaited<ReturnType<typeof checkDraftSource>>;
type Issue = { code: number; start: number; message: string };

// Structured edits can leave old diagnostics between two changed values on a single line.
function structuredAlignment(
  before: string,
  after: string,
  ranges: NonNullable<DraftInput['ranges']>,
) {
  let old = 0,
    next = 0;
  const gaps = ranges.map(({ start, end, length }) => {
    const boundary = next + start - old;
    if (
      start < old ||
      end <= start ||
      end > before.length ||
      boundary + length > after.length ||
      before.slice(old, start) !== after.slice(next, boundary)
    )
      throw new Error('Invalid draft range');
    const gap = { start: next, end: boundary, shift: old - next };
    old = end;
    next = boundary + length;
    return gap;
  });
  if (before.slice(old) !== after.slice(next)) throw new Error('Invalid draft suffix');
  gaps.push({ start: next, end: after.length + 1, shift: old - next });
  return ({ start }: Issue) => {
    const gap = gaps.find((g) => g.start <= start && start < g.end);
    return gap ? start + gap.shift : -1;
  };
}

// Match unchanged prefix/suffix offsets exactly. In a rewritten middle, use only
// unique unchanged lines as anchors. Do not cancel coincident error counts.
function alignment(before: string, after: string) {
  let left = 0,
    right = 0;
  const n = Math.min(before.length, after.length);
  while (left < n && before[left] === after[left]) left++;
  while (right < n - left && before[before.length - 1 - right] === after[after.length - 1 - right])
    right++;
  function lines(text: string) {
    const result = new Map<string, number>();
    let at = 0;
    for (const line of text.split('\n')) {
      result.set(line, result.has(line) ? -1 : at);
      at += line.length + 1;
    }
    return result;
  }
  const old = lines(before),
    next = lines(after);
  return (item: Issue) => {
    // An existing diagnostic can cover an entire opening tag whose width just changed.
    if (item.start < left) return item.start;
    if (item.start >= after.length - right) return item.start + before.length - after.length;
    const start = after.lastIndexOf('\n', item.start - 1) + 1;
    const end = after.indexOf('\n', item.start);
    const line = after.slice(start, end < 0 ? after.length : end);
    const was = old.get(line);
    if (was !== undefined && was >= 0 && next.get(line) === start) return was + item.start - start;
    return -1;
  };
}
function scan(program: ts.Program, file: string, budget: AnalysisBudget) {
  const sf = program.getSourceFile(virtualRoot + file);
  if (!sf || program.getSyntacticDiagnostics(sf).length) throw new Error('Unsupported draft');
  const checker = program.getTypeChecker();
  const issues: Issue[] = [];
  const symbols = new Set<string>();
  const missing = new Set<string>();
  const diagnostics = program.getSemanticDiagnostics(sf);
  if (diagnostics.length > 1024) throw new Error('Diagnostic limit');
  for (const d of diagnostics) {
    budget.check();
    if (d.category !== ts.DiagnosticCategory.Error || d.start === undefined) continue;
    issues.push({
      start: d.start,
      code: d.code,
      message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
    });
  }
  function visit(node: ts.Node) {
    budget.node();
    if (ts.isIdentifier(node)) {
      const symbol = checker.getSymbolAtLocation(node);
      if (symbol) symbols.add(node.text + '#' + symbol.flags);
      else missing.add(node.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return {
    sf,
    issues,
    symbols,
    missing,
    disabled: !program.getCompilerOptions().checkJs && /\.[cm]?jsx?$/.test(file),
  };
}
const difference = (left: Set<string>, right: Set<string>) =>
  [...left].filter((key) => !right.has(key)).length;
export async function checkDraftSource(
  options: ResolvedAnalyzerOptions,
  source: SourceReference,
  draft: DraftInput,
) {
  const budget = new AnalysisBudget(options.limits);
  let incomplete = false;
  const project = await loadProject(
    options,
    [source],
    budget,
    () => {
      incomplete = true;
    },
    { partial: true },
  );
  const file = source.file;
  const original = project.files.get(file)?.text;
  if (!original || project.hashes[file] !== draft.revision) return { state: 'stale' as const };
  const before = scan(project.checkProgram(file, original), file, budget);
  const after = scan(project.checkProgram(file, draft.updated), file, budget);
  const offset = draft.ranges
    ? structuredAlignment(original, draft.updated, draft.ranges)
    : alignment(original, draft.updated);
  const key = (d: Issue, start: number) => JSON.stringify([file, start, d.code, d.message]);
  const previous = new Map<string, number>();
  for (const d of before.issues) {
    const id = key(d, d.start);
    previous.set(id, (previous.get(id) ?? 0) + 1);
  }
  const fresh = after.issues.filter((item) => {
    const id = key(item, offset(item)),
      count = previous.get(id) ?? 0;
    if (!count) return true;
    previous.set(id, count - 1);
    return false;
  });
  budget.check();
  const unresolved =
    [...project.imports.values()].some((items) => items.some((item) => !item.target)) ||
    after.issues.some((item) => item.code === 2307 || item.code === 7026);
  // Raw compiler text can contain source literals, paths and dependency details.
  // It is used only for identity within this worker.
  return {
    state: 'checked' as const,
    hashes: project.dependencyHashes,
    missing: project.missingDependencies,
    aliases: project.sourceAliases,
    report: {
      observedAt: budget.timestamp,
      files: project.files.size,
      partial:
        incomplete ||
        unresolved ||
        before.disabled ||
        after.disabled ||
        /^[ \t]*\/\/[ \t]*@ts-nocheck/m.test(original) ||
        /^[ \t]*\/\/[ \t]*@ts-nocheck/m.test(draft.updated),
      before: before.issues.length,
      after: after.issues.length,
      added: fresh.length,
      removed: before.issues.length - after.issues.length + fresh.length,
      symbolsAdded: difference(after.symbols, before.symbols),
      symbolsRemoved: difference(before.symbols, after.symbols),
      unresolvedAdded: difference(after.missing, before.missing),
      issues: fresh.slice(0, 12).map((item) => {
        const point = after.sf.getLineAndCharacterOfPosition(item.start);
        return { code: item.code, line: point.line + 1, column: point.character + 1 };
      }),
    },
  };
}
