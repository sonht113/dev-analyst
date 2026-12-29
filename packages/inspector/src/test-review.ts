import type {
  TestShape,
  TestScenario,
  TestPlan,
  TestRunEvidence,
  TestTarget,
  BranchGaps,
} from '@devanalyst/core';
/** Targets that a local draft renders in jsdom. This module cannot import runtime values from core. */
export function isRendered(
  target: Pick<TestTarget, 'renderButton' | 'renderControl' | 'renderForm'>,
) {
  return !!(target.renderButton || target.renderControl || target.renderForm);
}
export type ReviewRow = {
  id: string;
  original?: TestScenario;
  selected: boolean;
  input: string;
  expected: string;
  note: string;
  edited: boolean;
  // Rule IDs with versions. Present only while both values match the specification.
  requirements?: string[] | undefined;
  rule?: string;
};
/** Reserved domains, so these samples cannot identify a person or a server. */
const samples = /(?<![\w.+-])(?:sample@|https:\/\/)example\.com(?![\w.:/-])/g;
export function safe(input: string) {
  const value = input.replace(samples, '');
  return (
    input.length <= 160 &&
    !/\p{Cc}|@|:\/\/|bearer\s|password|passwd|secret|token|credential|[A-Za-z0-9+/=_-]{32,}/iu.test(
      value,
    )
  );
}
const sensitive =
  /password|secret|token|credential|authorization|api_?key|private_?key|__proto__|^constructor$|^prototype$/i;
// The declared type gives no structure here, so only size, text and names can be checked.
export function cleanJson(value: unknown, depth = 0): unknown {
  if (depth > 8) throw Error();
  if (Array.isArray(value) && value.length <= 32) return value.map((v) => cleanJson(v, depth + 1));
  if (value && typeof value === 'object' && !Array.isArray(value))
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => {
        if (name.length > 64 || sensitive.test(name)) throw Error();
        return [name, cleanJson(item, depth + 1)];
      }),
    );
  if (
    value === null ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && safe(value))
  )
    return value;
  throw Error();
}
function clean(value: unknown, shape: TestShape): unknown {
  if (
    (typeof value === 'string' && !safe(value)) ||
    (typeof value === 'number' && !Number.isFinite(value))
  )
    throw Error();
  switch (shape.kind) {
    case 'json':
      return cleanJson(value);
    case 'map':
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const entries = Object.entries(value);
        if (
          entries.length > 32 ||
          entries.some(([name]) => name.length > 64 || sensitive.test(name))
        )
          break;
        return Object.fromEntries(entries.map(([name, item]) => [name, clean(item, shape.item)]));
      }
      break;
    case 'union':
      for (const option of shape.options) {
        try {
          return clean(value, option);
        } catch {
          // Try the next declared alternative.
        }
      }
      break;
    case 'array':
      if (Array.isArray(value) && value.length <= 32) return value.map((v) => clean(v, shape.item));
      break;
    case 'record':
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.keys(value).every((name) => Object.hasOwn(shape.fields, name))
      ) {
        return Object.fromEntries(
          Object.entries(shape.fields).flatMap(([name, item]) => {
            if (!Object.hasOwn(value, name) && shape.optional?.includes(name)) return [];
            if (!Object.hasOwn(value, name) || sensitive.test(name)) throw Error();
            return [[name, clean(Reflect.get(value, name), item)]];
          }),
        );
      }
      break;
    case 'enum':
      if (shape.values.some((v) => v === value)) return value;
      break;
    case 'null':
      if (value === null) return value;
      break;
    default:
      if (typeof value === shape.kind) return value;
  }
  throw Error();
}
/** The arguments as compact JSON, or nothing when they do not fit the declared parameters. */
export function validArgs(raw: string, plan: TestPlan) {
  if (raw.length > 4096) return;
  try {
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values) || values.length !== plan.parameters.length) return;
    return JSON.stringify(plan.parameters.map(({ shape }, i) => clean(values[i], shape)));
  } catch {
    return;
  }
}
function validExpected(raw: string, plan: TestPlan) {
  if (raw.length > 1024 || !raw.trim()) return;
  try {
    const value: unknown = JSON.parse(raw);
    if (plan.resultShape) return JSON.stringify(clean(value, plan.resultShape));
    const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
    if (!plan.returns.some((type) => type === (kind === 'object' ? 'record' : kind))) return;
    if (typeof value === 'object') return JSON.stringify(cleanJson(value));
    if (
      (typeof value === 'string' && !safe(value)) ||
      (typeof value === 'number' && !Number.isFinite(value))
    )
      return;
    return JSON.stringify(value);
  } catch {
    return;
  }
}
/** The JSON form of an answer that is only missing its double quotes. */
export function quoted(raw: string, plan: TestPlan) {
  try {
    JSON.parse(raw);
    return;
  } catch {
    const text = JSON.stringify(raw.trim());
    return validExpected(text, plan) === undefined ? undefined : text;
  }
}
const plainText = (value: unknown) =>
  typeof value === 'string' && value === value.trim() && !!value;
/** Turn typed text into JSON. A text result needs no quotes, for example ￥50. */
export function answer(raw: string, plan: TestPlan) {
  const text = raw.trim();
  if (!text || validExpected(text, plan) !== undefined || text.startsWith('"')) return text;
  const json = JSON.stringify(text);
  return validExpected(json, plan) === undefined ? text : json;
}
/** The shortest text that `answer` turns back into the same JSON. */
export function shown(expected: string, plan: TestPlan) {
  try {
    const value: unknown = JSON.parse(expected);
    if (typeof value === 'string' && plainText(value) && answer(value, plan) === expected)
      return value;
  } catch {
    // Show an incomplete answer as it was typed.
  }
  return expected;
}
const maxCell = 60;
function cell(value: unknown) {
  if (value === undefined) return '—';
  const text = typeof value === 'string' && plainText(value) ? value : JSON.stringify(value);
  return text.length > maxCell ? text.slice(0, maxCell) + '…' : text;
}
/**
 * Only the fields that decide the result, one line for each record. Equal neighbours of a long list
 * share one line. Absent when the plan has no such fields or the input is incomplete.
 */
export function inputRows(raw: string, plan: TestPlan) {
  const { reads } = plan;
  if (!reads) return;
  let argument: unknown;
  try {
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values) || values.length !== 1) return;
    argument = values[0];
  } catch {
    return;
  }
  const items: unknown[] = Array.isArray(argument) ? argument : [argument];
  const lines: { cells: string[]; count: number }[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const cells = reads.map((name) =>
      cell(Object.hasOwn(item, name) ? Reflect.get(item, name) : undefined),
    );
    const last = lines.at(-1);
    if (items.length > 4 && last?.cells.every((text, i) => text === cells[i])) last.count++;
    else lines.push({ cells, count: 1 });
  }
  return lines;
}
/** The call as a developer would read it, for inputs without a field table. */
export function callText(name: string, raw: string) {
  let args = raw;
  try {
    const values: unknown = JSON.parse(raw);
    if (Array.isArray(values)) args = values.map((value) => JSON.stringify(value)).join(', ');
  } catch {
    // Show the incomplete input for correction.
  }
  return name + '(' + (args.length > 200 ? args.slice(0, 200) + '…' : args) + ')';
}
type ReviewIssue = 'invalid' | 'unquoted' | 'conflict' | 'duplicate' | 'missing';
type ReviewedCase = { id: string; input: string; expected: string; requirements?: string[] };

function branchEvidence(value: unknown): value is BranchGaps {
  if (value === 'invalid' || value === 'unmapped' || value === 'unavailable') return true;
  if (!value || typeof value !== 'object') return false;
  const count = (n: unknown) =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1048576;
  return (
    'omitted' in value &&
    count(value.omitted) &&
    'unmapped' in value &&
    count(value.unmapped) &&
    'missed' in value &&
    Array.isArray(value.missed) &&
    value.missed.length <= 32 &&
    value.missed.every(
      (p: unknown) =>
        !!p &&
        typeof p === 'object' &&
        'line' in p &&
        count(p.line) &&
        p.line !== 0 &&
        'column' in p &&
        count(p.column) &&
        p.column !== 0,
    )
  );
}

/** All approved IDs must occur exactly once, including cases omitted by a merge. */
export function validRun(value: unknown, cases: readonly ReviewedCase[]): value is TestRunEvidence {
  if (
    !value ||
    typeof value !== 'object' ||
    !('branches' in value) ||
    !branchEvidence(value.branches) ||
    !('observedAt' in value) ||
    typeof value.observedAt !== 'number' ||
    !Number.isSafeInteger(value.observedAt) ||
    value.observedAt <= 0 ||
    value.observedAt > 8640000000000000 ||
    !('passed' in value) ||
    !('failed' in value) ||
    !('skipped' in value)
  )
    return false;
  const remaining = new Set(cases.map((c) => c.id));
  for (const ids of [value.passed, value.failed, value.skipped]) {
    if (!Array.isArray(ids) || ids.length > 12) return false;
    for (const id of ids) if (typeof id !== 'string' || !remaining.delete(id)) return false;
  }
  return !remaining.size && Array.isArray(value.skipped) && value.skipped.length < cases.length;
}
export function assessReview(plan: TestPlan, rows: ReviewRow[]) {
  const issues = new Map<string, ReviewIssue>();
  const unique = new Map<string, ReviewedCase>();
  for (const row of rows) {
    if (!row.selected) continue;
    const input = validArgs(row.input, plan);
    const expected = validExpected(row.expected, plan);
    if (input === undefined || expected === undefined) {
      if (input === undefined) issues.set(row.id, 'invalid');
      else if (!row.expected.trim()) issues.set(row.id, 'missing');
      else issues.set(row.id, quoted(row.expected, plan) ? 'unquoted' : 'invalid');
      continue;
    }
    const prior = unique.get(input);
    const { requirements } = row;
    if (!prior)
      unique.set(input, {
        id: row.id,
        input,
        expected,
        ...(requirements ? { requirements: [...requirements] } : {}),
      });
    else if (prior.expected === expected) {
      issues.set(row.id, 'duplicate');
      // Merging equal cases must not lose the second rule.
      if (requirements)
        prior.requirements = [...new Set([...(prior.requirements ?? []), ...requirements])];
    } else {
      issues.set(prior.id, 'conflict');
      issues.set(row.id, 'conflict');
    }
  }
  const ready =
    rows.length <= 12 && unique.size > 0 && [...issues.values()].every((v) => v === 'duplicate');
  return { issues, ready, cases: ready ? [...unique.values()] : [] };
}
/** The first problem that keeps the cases from being confirmed, with every case that has it. */
export function reviewBlocker(plan: TestPlan, rows: ReviewRow[]) {
  if (!rows.some((row) => row.selected)) return { kind: 'empty' as const, ids: [] };
  const issues = [...assessReview(plan, rows).issues];
  for (const [, kind] of issues)
    if (kind !== 'duplicate')
      return { kind, ids: issues.filter((issue) => issue[1] === kind).map(([id]) => id) };
  return undefined;
}

export function createReview(plan: TestPlan, target: string, revision: string) {
  let counter = 0;
  // Preserve the denominator independently of selection, edits and deletion.
  let examples: { label: string; rowId: string; answered: boolean }[] = [];
  let emptyRules: readonly string[] = [];
  const rows: ReviewRow[] = plan.cases.map((original) => ({
    id: 'R' + ++counter,
    original,
    selected: original.expected !== undefined || original.expectedJson !== undefined,
    input: original.input,
    expected: original.expectedJson ?? JSON.stringify(original.expected) ?? '',
    note: '',
    edited: false,
  }));
  let independent = false;
  let locked:
    | Readonly<{
        target: string;
        revision: string;
        cases: ReadonlyArray<Readonly<ReviewedCase>>;
      }>
    | undefined;
  function edit(
    row: ReviewRow,
    change: Partial<Pick<ReviewRow, 'input' | 'expected' | 'note' | 'selected'>>,
  ) {
    if (!rows.includes(row)) return;
    // A note stays in the browser, so it does not change what was approved.
    if (Object.keys(change).some((name) => name !== 'note')) locked = undefined;
    if (change.input !== undefined && change.input !== row.input) {
      row.expected = '';
      row.edited = true;
    }
    if (change.expected !== undefined) row.edited = true;
    if (
      (change.input !== undefined && change.input !== row.input) ||
      (change.expected !== undefined && change.expected !== row.expected)
    ) {
      delete row.requirements;
      delete row.rule;
    }
    Object.assign(row, change);
  }
  function add(last = false) {
    if (rows.length >= 12) return;
    locked = undefined;
    const row: ReviewRow = {
      id: 'M' + ++counter,
      selected: true,
      input: plan.cases[0]?.input ?? '',
      note: '',
      expected: '',
      edited: true,
    };
    if (last) rows.push(row);
    else rows.unshift(row);
    return row;
  }
  function remove(row: ReviewRow) {
    const index = rows.indexOf(row);
    if (index >= 0) {
      rows.splice(index, 1);
      locked = undefined;
    }
  }
  /** Replace the previous import and unanswered suggestions. Keep the user's own cases. */
  function applyRequirements(
    imported: readonly { label: string; rule: string; input: string; expected: string }[],
    empty: readonly string[] = [],
  ) {
    const own = rows.filter(
      (row) =>
        !row.requirements &&
        (row.note.trim() || (row.edited && (!row.original || row.expected.trim()))),
    );
    if ((!imported.length && !empty.length) || imported.length + own.length > 12) return false;
    independent = true;
    locked = undefined;
    examples = [];
    const added = imported.map(({ label, rule, input, expected }): ReviewRow => {
      const id = 'M' + ++counter;
      examples.push({ label, rowId: id, answered: !!expected.trim() });
      return {
        id,
        selected: true,
        input,
        expected,
        note: '',
        edited: true,
        requirements: [label],
        rule,
      };
    });
    rows.splice(0, rows.length, ...added, ...own);
    emptyRules = empty;
    // An inferred answer kept only for its note is still inferred.
    for (const row of own) if (!row.edited) edit(row, { expected: '', selected: false });
    return true;
  }
  function coverage(run?: TestRunEvidence, duplicate = false) {
    const items = examples.map(({ label, rowId, answered }) => {
      const row = rows.find((r) => r.id === rowId);
      const linked = row?.requirements?.includes(label);
      const input = linked && row?.selected ? validArgs(row.input, plan) : undefined;
      const id = locked?.cases.find(
        (c) => c.input === input && c.requirements?.includes(label),
      )?.id;
      function state():
        | 'missing'
        | 'detached'
        | 'excluded'
        | 'unconfirmed'
        | 'pending'
        | 'skipped'
        | 'failed'
        | 'passed' {
        if (!answered) return 'missing';
        if (!linked) return 'detached';
        if (!row?.selected) return 'excluded';
        if (!id) return 'unconfirmed';
        if (duplicate || run?.skipped.includes(id)) return 'skipped';
        if (!run) return 'pending';
        if (run.failed.includes(id)) return 'failed';
        if (run.passed.includes(id)) return 'passed';
        return 'pending';
      }
      return { label, rowId, answered, id, state: state() };
    });
    const passed = items.filter((item) => item.state === 'passed').length;
    const failed = items.filter((item) => item.state === 'failed').length;
    const gaps = new Set(emptyRules);
    for (const item of items)
      if (item.state !== 'passed' && item.state !== 'failed') gaps.add(item.label);
    return {
      items,
      emptyRules,
      passed,
      failed,
      ran: passed + failed,
      answered: items.filter((item) => item.answered).length,
      confirmed: items.filter((item) => item.id).length,
      gapCount: gaps.size,
      complete: items.length > 0 && gaps.size === 0,
    };
  }
  function confirm() {
    const { ready, cases } = assessReview(plan, rows);
    locked = ready
      ? Object.freeze({
          target,
          revision,
          cases: Object.freeze(cases.map((item) => Object.freeze(item))),
        })
      : undefined;
    return locked;
  }
  /**
   * Answers that came from a person: the approved ones, or the ones ready for approval. An inferred
   * answer always agrees with its source.
   */
  function supplied() {
    return (locked?.cases ?? assessReview(plan, rows).cases).filter(
      (item) => item.requirements || rows.find((row) => row.id === item.id)?.edited,
    );
  }
  return {
    rows,
    supplied,
    plan,
    target,
    revision,
    edit,
    add,
    remove,
    applyRequirements,
    coverage,
    confirm,
    get independent() {
      return independent;
    },
    useRequirements() {
      if (independent) return;
      independent = true;
      locked = undefined;
      for (const row of rows) if (!row.edited) edit(row, { expected: '' });
    },
    get locked() {
      return locked;
    },
  };
}
