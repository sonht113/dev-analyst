import ts from 'typescript';
import type { TestPlan, TestShape, TestScenario } from '@devanalyst/core';
import type { StaticProject } from './project.js';
import type { AnalysisBudget } from './analysis-options.js';
import { sourceOf, unwrap } from './syntax.js';
import { parameterShape, resultPlan } from './test-results.js';
import {
  callable,
  declaration,
  inferValue,
  literal,
  mainShape,
  safeName,
  safeText,
  type Data,
  type Scalar,
} from './scenario-values.js';

function sample(shape: TestShape): Data {
  switch (shape.kind) {
    case 'record':
      return Object.fromEntries(Object.entries(shape.fields).map(([k, s]) => [k, sample(s)]));
    case 'array':
      return [sample(shape.item)];
    case 'enum':
      return shape.values[0] ?? null;
    case 'number':
      return 1;
    case 'string':
      return 'sample';
    case 'boolean':
      return true;
    case 'null':
      return null;
    case 'union':
      return sample(mainShape(shape));
    case 'json':
      return 'sample';
    case 'map':
      return { sample: sample(shape.item) };
  }
}
function record(value: Data | undefined): value is Record<string, Data> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export function suggestCases(
  project: StaticProject,
  node: ts.Node,
  kind: 'unit' | 'component',
  budget: AnalysisBudget,
): TestPlan {
  const plan: TestPlan = {
    parameters: [],
    returns: [],
    cases: [],
    rules: [],
    partial: false,
    omitted: 0,
  };
  const checker = project.checker;
  const origin = sourceOf(node);
  const comparisons: { name: string; value: Scalar; rule: number; length: boolean; op: string }[] =
    [];
  const methods = new Map<string, number>();
  const negative = new Set<string>();
  const seen = new Set<ts.Node>();
  function rule(n: ts.Node) {
    const text = n.getText().replace(/\s+/g, ' ').trim();
    const source = sourceOf(n);
    if (!safeText(text) || !project.hashes[source.file] || source.file !== origin.file) {
      plan.partial = true;
      return 0;
    }
    const existing = plan.rules.findIndex(
      (r) => r.text === text && r.source.start?.line === source.start?.line,
    );
    if (existing >= 0) return existing;
    if (plan.rules.length >= 16) {
      plan.partial = true;
      return 0;
    }
    return plan.rules.push({ source, text }) - 1;
  }
  function walk(n: ts.Node) {
    budget.check();
    if (seen.has(n) || ts.isTypeNode(n)) return;
    if (seen.size >= 512) {
      plan.partial = true;
      return;
    }
    seen.add(n);
    if (ts.isIfStatement(n)) rule(n.expression);
    if (ts.isConditionalExpression(n)) rule(n.condition);
    if (ts.isReturnStatement(n) && n.expression && n.expression.getWidth() < 100)
      rule(n.expression);
    if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken) {
      rule(n);
      if (
        ts.isIdentifier(n.operand) &&
        ts.isBinaryExpression(n.parent) &&
        n.parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      )
        negative.add(n.operand.text);
    }
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.getText();
      if (['&&', '||', '===', '!==', '>', '>=', '<', '<=', '==', '!='].includes(op)) {
        const index = rule(n);
        const reversed = literal(n.left) !== undefined;
        const value = literal(reversed ? n.left : n.right);
        const subject = reversed ? n.right : n.left;
        const length = ts.isPropertyAccessExpression(subject) && subject.name.text === 'length';
        if (value !== undefined)
          comparisons.push({
            name: length ? subject.expression.getText() : subject.getText(),
            length,
            value,
            rule: index,
            op: reversed ? ({ '>': '<', '<': '>', '>=': '<=', '<=': '>=' }[op] ?? op) : op,
          });
      }
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const method = n.expression.name.text;
      if (['filter', 'every', 'reduce'].includes(method)) {
        const callback = n.arguments[0];
        const condition = callback && ts.isArrowFunction(callback) ? callback.body : callback;
        methods.set(
          method,
          rule(condition && condition.getWidth() <= 160 ? condition : n.expression.name),
        );
      }
    }
    ts.forEachChild(n, walk);
  }
  walk(node);
  if (!plan.rules.length && ts.isArrowFunction(node)) rule(node.body);
  if (!plan.rules.length) plan.rules.push({ text: '?', source: origin });
  if (kind === 'component') {
    // Describe one failed guard at a time. The result refers to the local guard only.
    const guards: ts.Node[] = [];
    function split(n: ts.Node) {
      n = unwrap(n);
      if (
        ts.isBinaryExpression(n) &&
        n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      ) {
        split(n.left);
        split(n.right);
        return;
      }
      if (ts.isIdentifier(n)) {
        const alias = declaration(checker, n);
        if (alias && alias.getSourceFile() === node.getSourceFile() && ts.isBinaryExpression(alias))
          n = alias;
      }
      guards.push(n);
    }
    split(node);
    if (guards.length < 2 || guards.length > 10) {
      plan.partial = true;
      return plan;
    }
    const indexes = guards.map(rule);
    if (plan.partial) return plan;
    const labels = indexes.map((i) => plan.rules[i]?.text ?? '');
    const empty = labels.findIndex((text) => /\.length\s*>\s*0$/.test(text));
    const every = labels.findIndex((text) => text.includes('.every('));
    for (let i = -1; i < guards.length; i++) {
      const input = labels
        .map((text, j) => text + ' = ' + (i === j ? 'false' : 'true'))
        .join(' · ');
      plan.cases.push({
        input,
        kind: i === -1 ? 'base' : i === empty ? 'empty' : i === every ? 'mixed' : 'branch',
        rule: indexes[i] ?? 0,
        expected: i === -1,
      });
    }
    return plan;
  }
  if (!callable(node) || node.parameters.length > 8) return { ...plan, partial: true };
  for (const [index, parameter] of node.parameters.entries()) {
    const shape = parameterShape(checker, parameter, budget);
    // A destructured input has no name of its own.
    const name = ts.isIdentifier(parameter.name) ? parameter.name.text : 'arg' + (index + 1);
    if (!shape || !safeName(name)) return { ...plan, parameters: [], partial: true };
    plan.parameters.push({ name, shape });
  }
  const result = resultPlan(checker, node, budget);
  if (!result) return { ...plan, partial: true };
  plan.returns = [...result.returns];
  if (result.shape) plan.resultShape = result.shape;
  const base = plan.parameters.map((p) => sample(p.shape));
  const unique = new Set<string>();
  const only = plan.parameters.length === 1 ? plan.parameters[0]?.shape : undefined;
  const fields = only?.kind === 'array' ? only.item : only;
  const read = new Set<string>();
  let followed = true;
  function add(args: Data[], kind: TestScenario['kind'], rule = 0) {
    const input = JSON.stringify(args);
    if (unique.has(input)) return;
    unique.add(input);
    if (plan.cases.length >= 12 || input.length > 4096) {
      plan.omitted++;
      return;
    }
    const records = new Set<unknown>(Array.isArray(args[0]) ? args[0] : args);
    const expected = inferValue(checker, node, args, budget, {
      condition: ({ outcome }) => outcome,
      read(from, key) {
        if (key !== undefined && records.has(from)) read.add(key);
      },
      stop: () => undefined,
    });
    if (expected === undefined) plan.partial = true;
    followed &&= expected !== undefined;
    plan.cases.push({
      kind,
      input,
      rule,
      ...(expected === undefined
        ? {}
        : expected !== null && typeof expected === 'object'
          ? { expectedJson: JSON.stringify(expected) }
          : { expected }),
    });
  }
  // Start with a satisfying literal for each independent equality guard.
  const inputs = plan.parameters.map(({ name, shape }) => ({
    name,
    shape: mainShape(shape),
    nullable: shape.kind === 'union' && shape.options.some((option) => option.kind === 'null'),
  }));
  for (const [i, p] of inputs.entries()) {
    if (p.shape.kind === 'boolean' && negative.has(p.name)) base[i] = false;
    const guard = comparisons.find((c) => c.name === p.name);
    if (!guard) continue;
    if (guard.op === '===' && typeof guard.value === p.shape.kind) base[i] = guard.value;
    if (typeof guard.value === 'number' && Number.isSafeInteger(guard.value)) {
      const n = guard.value + (guard.op === '>' ? 1 : guard.op === '<' ? -1 : 0);
      if (p.shape.kind === 'number') base[i] = n;
      if (p.shape.kind === 'array' && guard.length && n >= 0 && n <= 32)
        base[i] = Array<Data>(n).fill(sample(p.shape.item));
    }
  }
  for (const [i, { name, shape, nullable }] of inputs.entries()) {
    const change = (value: Data, kind: TestScenario['kind'], index = 0) =>
      add(
        base.map((v, j) => (i === j ? value : v)),
        kind,
        index,
      );
    const arg = base[i];
    if (nullable) {
      change(arg ?? null, 'base');
      change(null, 'branch');
    }
    if (shape.kind === 'array') {
      const item = sample(shape.item);
      const method = methods.get('filter') ?? methods.get('every') ?? 0;
      const lengths = comparisons.filter((c) => c.name === name && c.length);
      for (const c of lengths) {
        if (typeof c.value !== 'number' || !Number.isSafeInteger(c.value)) continue;
        for (const n of [c.value - 1, c.value, c.value + 1]) {
          if (n < 0) continue;
          if (n > 32) {
            plan.omitted++;
            continue;
          }
          change(Array<Data>(n).fill(item), 'boundary', c.rule);
        }
      }
      change([], 'empty', methods.get('reduce') ?? method);
      if (record(item) && shape.item.kind === 'record') {
        const fields = shape.item.fields;
        const enumField = Object.entries(fields).find(([, s]) => s.kind === 'enum');
        if (enumField && enumField[1].kind === 'enum') {
          const [key, domain] = enumField;
          const variants = domain.values;
          const excluded = comparisons.find(
            (c) => c.name.endsWith('.' + key) && c.op === '!==',
          )?.value;
          const allowed = variants.filter((v) => v !== excluded);
          // Synthetic order fixtures exercise filtering and multiplication. Outputs
          // always come from the supported syntax, never from the fixture template.
          if (
            methods.has('filter') &&
            methods.has('reduce') &&
            fields['quantity']?.kind === 'number' &&
            fields['unitPrice']?.kind === 'number' &&
            excluded !== undefined &&
            variants.includes(excluded) &&
            allowed.length >= 3
          ) {
            const row = (
              status: Scalar | undefined,
              quantity: number,
              unitPrice: number,
              id: number,
            ) => ({
              ...item,
              ...(fields['id']?.kind === 'number' ? { id } : {}),
              [key]: status ?? null,
              quantity,
              unitPrice,
            });
            const cancelled = row(excluded, 1, 900, 2);
            const first = row(allowed[0], 2, 100, 1),
              last = row(allowed[2], 1, 50, 3);
            change([cancelled], 'single', method);
            change([first, cancelled, last], 'mixed', method);
            change([first, row(allowed[1], 3, 10, 2), last], 'mixed', method);
          }
          const rows = variants.map((v) => ({ ...item, [key]: v }));
          for (const row of rows.slice(0, 2)) change([row], 'single', method);
          change(rows.slice(0, 2), 'mixed', method);
        }
      }
      change([item], 'single', method);
      change([item, item], 'uniform', method);
      if (shape.item.kind === 'enum' && shape.item.values.length > 1)
        change(shape.item.values.slice(0, 2), 'mixed', method);
      if (
        shape.item.kind !== 'enum' &&
        (typeof item === 'number' || typeof item === 'boolean' || typeof item === 'string')
      )
        change(
          [item, typeof item === 'number' ? 0 : typeof item === 'string' ? '' : false],
          'mixed',
          method,
        );
    } else {
      change(arg ?? null, 'base');
      if (shape.kind === 'map') change({}, 'empty');
      if (shape.kind === 'record' && record(arg)) {
        const { optional } = shape;
        if (optional)
          change(
            Object.fromEntries(Object.entries(arg).filter(([key]) => !optional.includes(key))),
            'branch',
          );
        for (const [key, field] of Object.entries(shape.fields)) {
          const related = comparisons.find((c) => c.name === name + '.' + key);
          if (field.kind === 'enum' && related)
            for (const value of field.values)
              change({ ...arg, [key]: value }, 'branch', related?.rule);
          if (field.kind === 'boolean' && node.getText().includes('.' + key))
            change({ ...arg, [key]: false }, 'branch');
          if (field.kind === 'number' && node.getText().includes('.' + key))
            for (const n of [0, 2]) change({ ...arg, [key]: n }, 'boundary');
        }
      }
      for (const c of comparisons.filter((c) => c.name === name && !c.length)) {
        if (
          shape.kind === 'number' &&
          typeof c.value === 'number' &&
          Number.isSafeInteger(c.value)
        ) {
          for (const n of [c.value - 1, c.value, c.value + 1]) change(n, 'boundary', c.rule);
        } else if (shape.kind === typeof c.value) change(c.value, 'branch', c.rule);
      }
      if (shape.kind === 'enum') for (const v of shape.values) change(v, 'branch');
      if (shape.kind === 'boolean') change(!arg, 'branch');
      if (shape.kind === 'number') change(0, 'boundary');
      if (shape.kind === 'string') {
        change('', 'boundary');
        change('other', 'branch');
      }
    }
  }
  if (!plan.cases.length) add(base, 'base');
  if (followed && fields?.kind === 'record') {
    const reads = Object.keys(fields.fields).filter((name) => read.has(name));
    if (reads.length) plan.reads = reads;
  }
  return plan;
}
