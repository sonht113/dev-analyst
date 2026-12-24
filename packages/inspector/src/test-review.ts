import type { TestShape, TestScenario, TestPlan } from '@devanalyst/core';
export type ReviewRow = {
  id: string;
  original?: TestScenario;
  selected: boolean;
  input: string;
  expected: string;
  note: string;
  edited: boolean;
};
function safe(value: string) {
  return (
    value.length <= 160 &&
    !/\p{Cc}|@|:\/\/|bearer\s|password|passwd|secret|token|credential|[A-Za-z0-9+/=_-]{32,}/iu.test(
      value,
    )
  );
}
function clean(value: unknown, shape: TestShape): unknown {
  if (
    (typeof value === 'string' && !safe(value)) ||
    (typeof value === 'number' && !Number.isFinite(value))
  )
    throw Error();
  switch (shape.kind) {
    case 'array':
      if (Array.isArray(value) && value.length <= 32) return value.map((v) => clean(v, shape.item));
      break;
    case 'record':
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.keys(value).length === Object.keys(shape.fields).length
      ) {
        return Object.fromEntries(
          Object.entries(shape.fields).map(([name, item]) => {
            if (
              !Object.hasOwn(value, name) ||
              /password|secret|token|credential|authorization|api_?key|private_?key|__proto__|^constructor$|^prototype$/i.test(
                name,
              )
            )
              throw Error();
            return [name, clean(Reflect.get(value, name), item)];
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
    if (!plan.returns.some((type) => (type === 'null' ? value === null : typeof value === type)))
      return;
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
export function assessReview(plan: TestPlan, rows: ReviewRow[]) {
  const issues = new Map<string, 'invalid' | 'conflict' | 'duplicate' | 'missing'>();
  const unique = new Map<string, { id: string; input: string; expected: string }>();
  for (const row of rows) {
    if (!row.selected) continue;
    const input = validArgs(row.input, plan);
    const expected = validExpected(row.expected, plan);
    if (input === undefined || expected === undefined) {
      issues.set(row.id, input !== undefined && !row.expected.trim() ? 'missing' : 'invalid');
      continue;
    }
    const prior = unique.get(input);
    if (!prior) unique.set(input, { id: row.id, input, expected });
    else if (prior.expected === expected) issues.set(row.id, 'duplicate');
    else {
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
        cases: ReadonlyArray<Readonly<{ id: string; input: string; expected: string }>>;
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
