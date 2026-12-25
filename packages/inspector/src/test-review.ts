import type { TestShape, TestScenario, TestPlan } from '@devanalyst/core';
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
export function safe(value: string) {
  return (
    value.length <= 160 &&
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
function validArgs(raw: string, plan: TestPlan) {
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
type ReviewedCase = { id: string; input: string; expected: string; requirements?: string[] };
export function assessReview(plan: TestPlan, rows: ReviewRow[]) {
  const issues = new Map<string, 'invalid' | 'conflict' | 'duplicate' | 'missing'>();
  const unique = new Map<string, ReviewedCase>();
  for (const row of rows) {
    if (!row.selected) continue;
    const input = validArgs(row.input, plan);
    const expected = validExpected(row.expected, plan);
    if (input === undefined || expected === undefined) {
      issues.set(row.id, input !== undefined && !row.expected.trim() ? 'missing' : 'invalid');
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

export function createReview(plan: TestPlan, target: string, revision: string) {
  let counter = 0;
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
    locked = undefined;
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
  function add() {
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
    rows.unshift(row);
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
  ) {
    const own = rows.filter(
      (row) =>
        !row.requirements &&
        (row.note.trim() || (row.edited && (!row.original || row.expected.trim()))),
    );
    if (!imported.length || imported.length + own.length > 12) return false;
    independent = true;
    locked = undefined;
    const added = imported.map(({ label, rule, input, expected }): ReviewRow => ({
      id: 'M' + ++counter,
      selected: true,
      input,
      expected,
      note: '',
      edited: true,
      requirements: [label],
      rule,
    }));
    rows.splice(0, rows.length, ...added, ...own);
    // An inferred answer kept only for its note is still inferred.
    for (const row of own) if (!row.edited) edit(row, { expected: '', selected: false });
    return true;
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
  return {
    rows,
    plan,
    target,
    revision,
    edit,
    add,
    remove,
    applyRequirements,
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
