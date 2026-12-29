import ts from 'typescript';
import type { CaseComparison, ReviewedCases, SourceReference } from '@devanalyst/core';
import { AnalysisStop, type AnalysisBudget } from './analysis-options.js';
import { sourceOf } from './syntax.js';
import {
  callable,
  compareValues,
  inferValue,
  safeText,
  type Comparison,
  type Condition,
  type Data,
} from './scenario-values.js';

type Compared = Omit<CaseComparison, 'target'>;
type Finding = CaseComparison['findings'][number];
type Explanation = Exclude<Finding, { kind: 'unused' }>;
type Ordering = CaseComparison['gaps'][number]['operator'];
type Answer = (condition: Condition) => boolean;
interface Outcome {
  readonly id: string;
  readonly input: string;
  readonly expected: Data;
  readonly value: Data;
  readonly matches: boolean;
  readonly conditions: readonly Condition[];
}

/** The same limit, with the limit itself moved to the other side. */
const neighbor: Readonly<Record<Ordering, Ordering>> = {
  '>': '>=',
  '>=': '>',
  '<': '<=',
  '<=': '<',
};
const priority = ['boundary', 'inverse', 'value'] as const;
/** Alternative evaluations per request. Twelve cases rarely need more than a few dozen. */
const maxTrials = 600;

function isOrdering(operator: Comparison | undefined): operator is Ordering {
  return !!operator && Object.hasOwn(neighbor, operator);
}
function isRecord(value: Data): value is Record<string, Data> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
/** Object.is on scalars, as in the generated assertions. Property order does not matter. */
function same(a: Data, b: Data): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, i) => same(item, b[i] ?? null));
  if (!isRecord(a) || !isRecord(b)) return Object.is(a, b);
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && same(a[key] ?? null, b[key] ?? null))
  );
}

/** Which parts of the inputs an evaluation used. Items of one list share a path. */
class Usage {
  readonly leaves = new Map<string, Set<string>>();
  readonly #used = new Set<string>();
  #paths = new Map<object, string>();

  start(names: readonly string[], args: readonly Data[]): void {
    this.#paths = new Map();
    for (const [index, name] of names.entries()) this.#visit(args[index] ?? null, name);
  }
  #visit(value: Data, path: string): void {
    if (value && typeof value === 'object') {
      this.#paths.set(value, path);
      const nested = Array.isArray(value)
        ? value.some((item) => item && typeof item === 'object')
          ? value.map((item) => [path + '[]', item] as const)
          : []
        : Object.entries(value).map(([key, item]) => [path + '.' + key, item] as const);
      for (const [at, item] of nested) this.#visit(item, at);
      if (nested.length) return;
    }
    const values = this.leaves.get(path) ?? new Set();
    this.leaves.set(path, values.add(JSON.stringify(value)));
  }
  read(from: string | object, key?: string): void {
    const path = typeof from === 'string' ? from : this.#paths.get(from);
    if (path) this.#used.add(key === undefined ? path : path + '.' + key);
  }
  /** Data returned as it came in is used completely. */
  returned(value: Data): void {
    if (!value || typeof value !== 'object') return;
    const path = this.#paths.get(value);
    if (path) this.#used.add(path + '*');
    else for (const item of Object.values(value)) this.returned(item);
  }
  /** Inputs that vary between the cases although no evaluation read them. */
  ignored(): string[] {
    const whole = [...this.#used].filter((path) => path.endsWith('*')).map((p) => p.slice(0, -1));
    return [...this.leaves]
      .filter(
        ([path, values]) =>
          values.size > 1 &&
          !this.#used.has(path) &&
          !whole.some((prefix) => path.startsWith(prefix)),
      )
      .map(([path]) => path);
  }
}
/** The input with one path left out, to find cases that differ only there. */
function without(value: Data, path: string, at: string): Data {
  if (at === path) return null;
  if (Array.isArray(value)) return value.map((item) => without(item, path, at + '[]'));
  return isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, without(item, path, at + '.' + key)]),
      )
    : value;
}

/**
 * Evaluate approved cases from syntax and look for a single condition that explains a difference.
 * No project code runs. An explanation must correct a differing case and keep every matching one.
 */
export function compareCases(
  checker: ts.TypeChecker,
  root: ts.Node,
  rows: ReviewedCases,
  hashes: Readonly<Record<string, string>>,
  budget: AnalysisBudget,
): Compared {
  const origin = sourceOf(root).file;
  const names = callable(root)
    ? root.parameters.map((p) => (ts.isIdentifier(p.name) ? p.name.text : ''))
    : [];
  const result: Compared = { cases: [], findings: [], gaps: [], limited: false };
  const usage = new Usage();
  const outcomes: Outcome[] = [];

  /** Text only from the selected file. Other files are named by position. */
  function describe(node: ts.Node): { source: SourceReference; text?: string } | undefined {
    const source = sourceOf(node);
    if (!hashes[source.file]) return;
    const text = node.getText().replace(/\s+/g, ' ').trim();
    return {
      source,
      ...(source.file === origin && text && safeText(text) ? { text } : {}),
    };
  }
  function evaluate(input: string, answer?: Answer) {
    const args: unknown = JSON.parse(input);
    if (!Array.isArray(args)) return {};
    const conditions: Condition[] = [];
    let stopped: ts.Node | undefined;
    if (!answer) usage.start(names, args);
    const value = inferValue(checker, root, args, budget, {
      condition(condition) {
        conditions.push(condition);
        return answer ? answer(condition) : condition.outcome;
      },
      read(from, key) {
        if (!answer) usage.read(from, key);
      },
      stop(node) {
        stopped = node;
      },
    });
    if (value !== undefined && !answer) usage.returned(value);
    return { value, conditions, stopped };
  }

  function compare(): void {
    for (const { id, input, expected: answer } of rows) {
      const { value, conditions = [], stopped } = evaluate(input);
      if (value === undefined) {
        const stop = stopped && describe(stopped);
        result.cases.push({ id, state: 'unknown', ...(stop ? { stop } : {}) });
        continue;
      }
      const expected: Data = JSON.parse(answer);
      const matches = same(value, expected);
      const actual = Object.is(value, -0) ? '-0' : JSON.stringify(value);
      outcomes.push({ id, input, expected, value, matches, conditions });
      result.cases.push({
        id,
        state: matches ? 'match' : 'differ',
        ...(actual.length <= 240 ? { actual } : {}),
      });
    }
    findGaps();
    if (outcomes.some((item) => !item.matches)) {
      explain();
      findIgnored();
    }
  }

  /** A limit that no case reaches exactly, so an off-by-one error there would stay hidden. */
  function findGaps(): void {
    const limits = new Map<ts.Node, { operator: Ordering; value: number; reached: boolean }>();
    const constant = (node: ts.Node) => inferValue(checker, node, [], budget);
    for (const { node, operator, left, right } of outcomes.flatMap((item) => item.conditions)) {
      if (!isOrdering(operator) || typeof left !== 'number' || typeof right !== 'number') continue;
      const known = limits.get(node);
      if (known) known.reached ||= left === right;
      else if (ts.isBinaryExpression(node)) {
        const [a, b] = [constant(node.left), constant(node.right)];
        const value = typeof b === 'number' ? b : a;
        if (typeof value === 'number' && (a === undefined || b === undefined))
          limits.set(node, { operator, value, reached: left === right });
      }
    }
    for (const [node, { operator, value, reached }] of limits) {
      const at = reached ? undefined : describe(node);
      if (!at) continue;
      if (result.gaps.length < 8) result.gaps.push({ ...at, operator, value });
      else result.limited = true;
    }
  }

  function explain(): void {
    let trials = 0;
    /** The cases that a different answer corrects. Undefined when it breaks a matching case. */
    function corrects(node: ts.Node, answer: Answer): string[] | undefined {
      const fixed: string[] = [];
      for (const item of outcomes) {
        if (!item.conditions.some((condition) => condition.node === node)) continue;
        if (++trials > maxTrials) {
          result.limited = true;
          return;
        }
        const { value } = evaluate(item.input, (condition) =>
          condition.node === node ? answer(condition) : condition.outcome,
        );
        const correct = value !== undefined && same(value, item.expected);
        if (item.matches && !correct) return;
        if (!item.matches && correct) fixed.push(item.id);
      }
      return fixed;
    }
    const key = ({ left, right, outcome }: Condition) => JSON.stringify([left, right, outcome]);
    const found: Explanation[] = [];
    const differing = outcomes.filter((item) => !item.matches);
    const nodes = new Set(differing.flatMap((item) => item.conditions.map((c) => c.node)));
    for (const node of nodes) {
      const at = describe(node);
      if (!at) continue;
      const seen = (items: readonly Outcome[]) => [
        ...new Map(
          items
            .flatMap((item) => item.conditions)
            .filter((condition) => condition.node === node)
            .map((condition) => [key(condition), condition]),
        ).values(),
      ];
      const conditions = seen(differing);
      const operator = conditions[0]?.operator;
      const options: Explanation[] = [];
      const add = (
        kind: Explanation['kind'],
        used: readonly Condition[],
        cases: string[] | undefined,
        replacement?: Ordering,
      ) => {
        if (cases?.length)
          options.push({
            kind,
            ...at,
            ...(operator ? { operator } : {}),
            ...(replacement ? { replacement } : {}),
            operands: used.slice(0, 4).map(({ left, right, outcome }) => ({
              ...(left === undefined ? {} : { left }),
              ...(right === undefined ? {} : { right }),
              outcome,
            })),
            cases,
          });
      };
      const exact = conditions.filter((c) => typeof c.left === 'number' && c.left === c.right);
      if (isOrdering(operator) && exact.length) {
        const replacement = neighbor[operator];
        const cases = corrects(
          node,
          ({ left = null, right = null, outcome }) =>
            compareValues(replacement, left, right) ?? outcome,
        );
        add('boundary', exact, cases, replacement);
      }
      // One pair of values cannot show that the whole condition is reversed.
      if (seen(outcomes).length > 1)
        add(
          'inverse',
          conditions,
          corrects(node, ({ outcome }) => !outcome),
        );
      // Several wrong values can meet in one list, so collect them before checking each one's part.
      const correct = (chosen: readonly Condition[]) => {
        const keys = new Set(chosen.map(key));
        return corrects(node, (o) => (keys.has(key(o)) ? !o.outcome : o.outcome));
      };
      let values: Condition[] = [];
      for (const condition of conditions.slice(0, 8))
        if (correct([...values, condition])) values.push(condition);
      const corrected = correct(values);
      for (const condition of corrected?.length ? [...values] : []) {
        const others = values.filter((item) => item !== condition);
        if (correct(others)?.length === corrected?.length) values = others;
      }
      add('value', values, corrected);
      const [best] = options.sort(
        (a, b) =>
          b.cases.length - a.cases.length || priority.indexOf(a.kind) - priority.indexOf(b.kind),
      );
      if (best) found.push(best);
    }
    found.sort(
      (a, b) =>
        b.cases.length - a.cases.length || priority.indexOf(a.kind) - priority.indexOf(b.kind),
    );
    if (found.length > 3) result.limited = true;
    result.findings.push(...found.slice(0, 3));
  }

  /** Two cases that differ only in one unread input, yet have different approved answers. */
  function findIgnored(): void {
    for (const path of usage.ignored()) {
      const groups = new Map<string, Outcome[]>();
      for (const item of outcomes) {
        const args: Data = JSON.parse(item.input);
        const rest = JSON.stringify(
          Array.isArray(args) ? args.map((arg, i) => without(arg, path, names[i] ?? '')) : args,
        );
        groups.set(rest, [...(groups.get(rest) ?? []), item]);
      }
      const cases = [...groups.values()]
        .filter((group) => group.some((item) => !same(item.expected, group[0]?.expected ?? null)))
        .flatMap((group) => group.filter((item) => !item.matches).map((item) => item.id));
      const name = /^[^.[]+/.exec(path)?.[0];
      const parameter = callable(root)
        ? root.parameters.find((p) => ts.isIdentifier(p.name) && p.name.text === name)
        : undefined;
      if (!cases.length || !parameter || path.length > 160) continue;
      if (result.findings.length >= 4) {
        result.limited = true;
        return;
      }
      result.findings.unshift({ kind: 'unused', source: sourceOf(parameter), input: path, cases });
    }
  }

  try {
    compare();
  } catch (error) {
    if (!(error instanceof AnalysisStop)) throw error;
    result.limited = true;
    for (const { id } of rows.slice(result.cases.length))
      result.cases.push({ id, state: 'unknown' });
  }
  return result;
}
