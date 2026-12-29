import ts from 'typescript';
import type { TestShape } from '@devanalyst/core';
import type { AnalysisBudget } from './analysis-options.js';
import { constant } from './purity.js';
import { unwrap } from './syntax.js';

export type Scalar = number | string | boolean | null;
export type Data = Scalar | Data[] | { [key: string]: Data };
export function safeName(name: string) {
  return (
    /^[a-zA-Z_$][\w$]{0,63}$/.test(name) &&
    !/password|passwd|secret|token|authorization|credential|api_?key|private_?key|__proto__|^constructor$|^prototype$/i.test(
      name,
    )
  );
}
/** Reserved domains, so these samples cannot identify a person or a server. */
const samples = /(?<![\w.+-])(?:sample@|https:\/\/)example\.com(?![\w.:/-])/g;
export function safeText(value: string) {
  const text = value.replace(samples, '');
  return (
    value.length <= 160 &&
    !/\p{Cc}|@|:\/\/|bearer\s|password|passwd|secret|token|credential|[A-Za-z0-9+/=_-]{32,}/iu.test(
      text,
    )
  );
}
export function declaration(checker: ts.TypeChecker, node: ts.Node) {
  const ref = checker.getSymbolAtLocation(node);
  const symbol = ref && ref.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(ref) : ref;
  const decl = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
  return decl && ts.isVariableDeclaration(decl) && decl.initializer
    ? unwrap(decl.initializer)
    : decl;
}
export function literal(node: ts.Node): Scalar | undefined {
  if (ts.isStringLiteralLike(node) && safeText(node.text)) return node.text;
  if (ts.isNumericLiteral(node) && Number.isFinite(Number(node.text))) return Number(node.text);
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  )
    return -Number(node.operand.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
}
const utilities = new Set([
  'Array',
  'NonNullable',
  'Omit',
  'Partial',
  'Pick',
  'Readonly',
  'ReadonlyArray',
  'Record',
  'Required',
]);
/** The closed host has no standard library, so built-in utility types have no symbol. */
export function utilityName(checker: ts.TypeChecker, node: ts.TypeNode): string | undefined {
  return ts.isTypeReferenceNode(node) &&
    ts.isIdentifier(node.typeName) &&
    utilities.has(node.typeName.text) &&
    !checker.getSymbolAtLocation(node.typeName)?.declarations?.length
    ? node.typeName.text
    : undefined;
}
type RecordShape = Extract<TestShape, { kind: 'record' }>;
/** The first usable alternative of a union. Null is covered by a separate case. */
export function mainShape(shape: TestShape): TestShape {
  if (shape.kind !== 'union') return shape;
  return shape.options.find((option) => option.kind !== 'null') ?? shape;
}
export function shapeReader(checker: ts.TypeChecker, budget: AnalysisBudget) {
  let visits = 0;
  // The browser accepts up to 80 nested shapes. Larger records are not practical to fill in.
  function size(shape: TestShape): number {
    if (shape.kind === 'array' || shape.kind === 'map') return 1 + size(shape.item);
    const parts =
      shape.kind === 'record'
        ? Object.values(shape.fields)
        : shape.kind === 'union'
          ? shape.options
          : [];
    return parts.reduce((total, part) => total + size(part), 1);
  }
  /** Only `keyof` can exceed the enum limit, and only as an intermediate step. */
  function fits(shape: TestShape): boolean {
    if (shape.kind === 'enum') return shape.values.length <= 16;
    if (shape.kind === 'array' || shape.kind === 'map') return fits(shape.item);
    if (shape.kind === 'union') return shape.options.every(fits);
    return shape.kind !== 'record' || Object.values(shape.fields).every(fits);
  }
  function read(node: ts.TypeNode | undefined): TestShape | undefined {
    const shape = visit(node, 0);
    return shape && size(shape) <= 80 && fits(shape) ? shape : undefined;
  }
  function visit(node: ts.TypeNode | undefined, depth: number): TestShape | undefined {
    budget.check();
    if (!node || depth > 8 || ++visits > 512) return;
    if (ts.isParenthesizedTypeNode(node)) return visit(node.type, depth + 1);
    if (ts.isTypeOperatorNode(node))
      return node.operator === ts.SyntaxKind.ReadonlyKeyword
        ? visit(node.type, depth + 1)
        : node.operator === ts.SyntaxKind.KeyOfKeyword
          ? keysOf(node.type, depth)
          : literals(node);
    if (ts.isArrayTypeNode(node)) {
      const item = visit(node.elementType, depth + 1);
      return item ? { kind: 'array', item } : undefined;
    }
    if (node.kind === ts.SyntaxKind.NumberKeyword) return { kind: 'number' };
    if (node.kind === ts.SyntaxKind.BooleanKeyword) return { kind: 'boolean' };
    if (node.kind === ts.SyntaxKind.StringKeyword) return { kind: 'string' };
    if (node.kind === ts.SyntaxKind.UnknownKeyword) return { kind: 'json' };
    if (ts.isLiteralTypeNode(node)) {
      if (node.literal.kind === ts.SyntaxKind.NullKeyword) return { kind: 'null' };
      const value = literal(node.literal);
      return value === undefined ? undefined : { kind: 'enum', values: [value] };
    }
    if (ts.isUnionTypeNode(node)) return union(node.types, depth);
    if (ts.isIntersectionTypeNode(node)) return merge(node.types, depth);
    if (ts.isIndexedAccessTypeNode(node)) return member(node, depth) ?? literals(node);
    if (ts.isTypeQueryNode(node)) return literals(node);
    if (ts.isTypeLiteralNode(node)) return members(node.members, depth);
    if (!ts.isTypeReferenceNode(node)) return;
    const utility = utilityName(checker, node);
    if (utility) return builtIn(utility, node.typeArguments ?? [], depth);
    if (node.typeArguments?.length) return;
    const decl = declaration(checker, node.typeName);
    if (!decl) return;
    if (ts.isTypeAliasDeclaration(decl)) return visit(decl.type, depth + 1);
    if (ts.isEnumDeclaration(decl)) return enumeration(decl.members);
    if (ts.isEnumMember(decl)) return enumeration([decl]);
    if (!ts.isInterfaceDeclaration(decl) || decl.typeParameters) return;
    const own = members(decl.members, depth);
    const bases = decl.heritageClauses?.flatMap((clause) => [...clause.types]) ?? [];
    if (!own || !bases.length) return own;
    const inherited: RecordShape[] = [];
    for (const base of bases) {
      const parent = base.typeArguments ? undefined : declaration(checker, base.expression);
      const shape =
        parent && ts.isInterfaceDeclaration(parent) && !parent.heritageClauses
          ? members(parent.members, depth + 1)
          : parent && ts.isTypeAliasDeclaration(parent)
            ? visit(parent.type, depth + 1)
            : undefined;
      if (shape?.kind !== 'record') return;
      inherited.push(shape);
    }
    return combine([...inherited, own]);
  }
  function members(list: readonly ts.TypeElement[], depth: number): RecordShape | undefined {
    const fields: Record<string, TestShape> = {};
    const optional: string[] = [];
    for (const field of list) {
      if (
        !ts.isPropertySignature(field) ||
        !ts.isIdentifier(field.name) ||
        !safeName(field.name.text)
      )
        return;
      const shape = visit(field.type, depth + 1);
      if (!shape) return;
      fields[field.name.text] = shape;
      if (field.questionToken) optional.push(field.name.text);
    }
    return { kind: 'record', fields, ...(optional.length ? { optional } : {}) };
  }
  function keysOf(node: ts.TypeNode, depth: number): TestShape | undefined {
    const shape = visit(node, depth + 1);
    const names = shape?.kind === 'record' ? Object.keys(shape.fields) : [];
    return names.length && names.length <= 80 ? { kind: 'enum', values: names } : undefined;
  }
  /** Follow `Detail['items'][number]` through the declared record or array. */
  function member(node: ts.IndexedAccessTypeNode, depth: number): TestShape | undefined {
    const shape = visit(node.objectType, depth + 1);
    if (shape?.kind === 'array' && node.indexType.kind === ts.SyntaxKind.NumberKeyword)
      return shape.item;
    if (shape?.kind !== 'record' || !ts.isLiteralTypeNode(node.indexType)) return;
    const name = literal(node.indexType.literal);
    return typeof name === 'string' && Object.hasOwn(shape.fields, name)
      ? shape.fields[name]
      : undefined;
  }
  function combine(shapes: readonly RecordShape[]): RecordShape {
    const fields: Record<string, TestShape> = {};
    const optional = new Set<string>();
    for (const shape of shapes)
      for (const [name, field] of Object.entries(shape.fields)) {
        fields[name] = field;
        if (shape.optional?.includes(name)) optional.add(name);
        else optional.delete(name);
      }
    return { kind: 'record', fields, ...(optional.size ? { optional: [...optional] } : {}) };
  }
  function merge(nodes: readonly ts.TypeNode[], depth: number): RecordShape | undefined {
    const shapes: RecordShape[] = [];
    for (const node of nodes) {
      const shape = visit(node, depth + 1);
      if (shape?.kind !== 'record') return;
      shapes.push(shape);
    }
    return combine(shapes);
  }
  // JSON cannot carry undefined, so that alternative is left to the caller to report.
  function union(nodes: readonly ts.TypeNode[], depth: number): TestShape | undefined {
    const values: Scalar[] = [];
    const options: TestShape[] = [];
    for (const node of nodes) {
      if (node.kind === ts.SyntaxKind.UndefinedKeyword) continue;
      const shape = visit(node, depth + 1);
      if (!shape) return;
      if (shape.kind === 'enum') values.push(...shape.values);
      else if (shape.kind === 'null') values.push(null);
      else if (shape.kind === 'union') options.push(...shape.options);
      else options.push(shape);
    }
    if (values.length > 16) return;
    if (!options.length) return values.length ? { kind: 'enum', values } : undefined;
    if (values.length)
      options.push(
        values.every((value) => value === null) ? { kind: 'null' } : { kind: 'enum', values },
      );
    return options.length === 1
      ? options[0]
      : options.length <= 8
        ? { kind: 'union', options }
        : undefined;
  }
  function enumeration(list: readonly ts.EnumMember[]): TestShape | undefined {
    const values = list.map((member) => checker.getConstantValue(member));
    if (values.some((value) => typeof value === 'string' && !safeText(value))) return;
    const known = values.filter((value) => value !== undefined);
    if (!known.length || known.length !== values.length) return;
    if (known.length <= 16) return { kind: 'enum', values: known };
    if (known.every((value) => typeof value === 'string')) return { kind: 'string' };
    return known.every((value) => typeof value === 'number') ? { kind: 'number' } : undefined;
  }
  /** Resolve forms such as `keyof T` or `(typeof options)[number]['value']` to literals. */
  function literals(node: ts.TypeNode): TestShape | undefined {
    const type = checker.getTypeFromTypeNode(node);
    const values: Scalar[] = [];
    for (const part of type.isUnion() ? type.types : [type]) {
      if (part.isStringLiteral() && safeText(part.value)) values.push(part.value);
      else if (part.isNumberLiteral()) values.push(part.value);
      else if (part.flags & ts.TypeFlags.Null) values.push(null);
      else if (part.flags & ts.TypeFlags.Undefined) continue;
      else if (type.isUnion()) return;
      else if (part.flags & ts.TypeFlags.String) return { kind: 'string' };
      else if (part.flags & ts.TypeFlags.Number) return { kind: 'number' };
      else return;
    }
    return values.length && values.length <= 16 ? { kind: 'enum', values } : undefined;
  }
  function builtIn(
    name: string,
    args: readonly ts.TypeNode[],
    depth: number,
  ): TestShape | undefined {
    const [subject, second] = args;
    if (name === 'Record') {
      const keys = visit(subject, depth + 1);
      const item = visit(second, depth + 1);
      if (!keys || !item) return;
      if (keys.kind === 'string') return { kind: 'map', item };
      if (keys.kind !== 'enum') return;
      const names = keys.values.filter((key) => typeof key === 'string');
      if (names.length !== keys.values.length || !names.every(safeName)) return;
      return { kind: 'record', fields: Object.fromEntries(names.map((key) => [key, item])) };
    }
    const shape = visit(subject, depth + 1);
    if (!shape) return;
    if (name === 'Array' || name === 'ReadonlyArray') return { kind: 'array', item: shape };
    if (name === 'NonNullable') return mainShape(shape);
    if (name === 'Readonly' || shape.kind === 'json' || shape.kind === 'map') return shape;
    if (shape.kind !== 'record') return;
    if (name === 'Partial') return { ...shape, optional: Object.keys(shape.fields) };
    if (name === 'Required') return { kind: 'record', fields: shape.fields };
    const keys = visit(second, depth + 1);
    if (keys?.kind !== 'enum') return;
    const listed = new Set(keys.values);
    const kept = Object.keys(shape.fields).filter((key) => listed.has(key) === (name === 'Pick'));
    const optional = shape.optional?.filter((key) => kept.includes(key));
    return {
      kind: 'record',
      fields: Object.fromEntries(
        Object.entries(shape.fields).filter(([key]) => kept.includes(key)),
      ),
      ...(optional?.length ? { optional } : {}),
    };
  }
  return read;
}

export function callable(
  node: ts.Node,
): node is ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression {
  return (
    ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)
  );
}
function operation(op: string, a: Data, b: Data): Scalar | undefined {
  // JSON fixtures preserve values, never object identity.
  if ((a !== null && typeof a === 'object') || (b !== null && typeof b === 'object')) return;
  if (op === '===') return a === b;
  if (op === '!==') return a !== b;
  if (typeof a === 'string' && typeof b === 'string' && op === '+' && safeText(a + b)) return a + b;
  if (typeof a !== 'number' || typeof b !== 'number') return;
  switch (op) {
    case '>':
      return a > b;
    case '>=':
      return a >= b;
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return a / b;
    case '%':
      return a % b;
  }
}

export type Comparison = '===' | '!==' | '>' | '>=' | '<' | '<=';
/** One answered condition. A bare boolean value has no operator or operands. */
export interface Condition {
  readonly node: ts.Node;
  readonly outcome: boolean;
  readonly operator?: Comparison;
  readonly left?: Scalar;
  readonly right?: Scalar;
}
/** Follows one evaluation without changing how the syntax is modelled. */
export interface Observer {
  /** The returned value continues the evaluation, so an explanation can be tried out. */
  condition(condition: Condition): boolean;
  read(from: string | Data[] | { [key: string]: Data }, key?: string): void;
  stop(node: ts.Node): void;
}
const comparisons: readonly string[] = ['===', '!==', '>', '>=', '<', '<='];
function isComparison(operator: string): operator is Comparison {
  return comparisons.includes(operator);
}
export function compareValues(operator: Comparison, left: Scalar, right: Scalar) {
  const result = operation(operator, left, right);
  return typeof result === 'boolean' ? result : undefined;
}

// Only model the listed syntax over synthetic data. Unknown nodes stop inference.
// An expression instead of a function has a value only when it reads nothing but constants.
export function inferValue(
  checker: ts.TypeChecker,
  root: ts.Node,
  args: Data[],
  budget: AnalysisBudget,
  observer?: Observer,
): Data | undefined {
  type Env = Map<string, Data>;
  let steps = 0;
  const stop = Symbol();
  function fail(node: ts.Node): never {
    observer?.stop(node);
    throw stop;
  }
  /** A boolean input used directly as a condition. Comparisons report themselves. */
  function answer(node: ts.Node, value: Data): Data {
    if (!observer || typeof value !== 'boolean') return value;
    node = unwrap(node);
    const target = ts.isIdentifier(node) ? declaration(checker, node) : undefined;
    const direct =
      ts.isPropertyAccessExpression(node) ||
      (!!target && ts.isParameter(target)) ||
      (ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'includes');
    return direct ? observer.condition({ node, outcome: value }) : value;
  }
  function call(node: ts.Node, inputs: Data[], outer: Env, depth: number): Data {
    const fn = ts.isIdentifier(node) ? declaration(checker, node) : node;
    if (!fn || !callable(fn) || !fn.body || depth > 10) return fail(node);
    const env = new Map(ts.isIdentifier(node) ? [] : outer);
    for (const [i, p] of fn.parameters.entries()) {
      const input = inputs[i];
      if (!ts.isIdentifier(p.name) || input === undefined) return fail(p);
      env.set(p.name.text, input);
    }
    const expr = (n: ts.Node) => read(unwrap(n), env, depth);
    function statement(n: ts.Node): Data | undefined {
      if (ts.isReturnStatement(n) && n.expression) return expr(n.expression);
      if (ts.isIfStatement(n)) {
        const branch = answer(n.expression, expr(n.expression)) ? n.thenStatement : n.elseStatement;
        return branch ? statement(branch) : undefined;
      }
      if (ts.isBlock(n)) {
        for (const s of n.statements) {
          const result = statement(s);
          if (result !== undefined) return result;
        }
        return;
      }
      if (ts.isVariableStatement(n) && n.declarationList.flags & ts.NodeFlags.Const) {
        for (const decl of n.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name) || !decl.initializer || env.has(decl.name.text))
            return fail(decl);
          env.set(decl.name.text, expr(decl.initializer));
        }
        return;
      }
      return fail(n);
    }
    const result = ts.isBlock(fn.body) ? statement(fn.body) : expr(fn.body);
    return result === undefined ? fail(fn.name ?? node) : result;
  }
  function read(node: ts.Node, env: Env, depth: number): Data {
    if (++steps > 2048) return fail(node);
    budget.check();
    const sub = (n: ts.Node): Data => read(unwrap(n), env, depth);
    const test = (n: ts.Node) => answer(n, sub(n));
    const value = literal(node);
    if (value !== undefined) return value;
    if (ts.isAwaitExpression(node)) return sub(node.expression);
    if (ts.isArrayLiteralExpression(node) && node.elements.length <= 32)
      return node.elements.map(sub);
    if (ts.isObjectLiteralExpression(node) && node.properties.length <= 32) {
      const result: Record<string, Data> = {};
      for (const prop of node.properties) {
        if (
          !(ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) ||
          !ts.isIdentifier(prop.name) ||
          !safeName(prop.name.text) ||
          Object.hasOwn(result, prop.name.text)
        )
          return fail(prop);
        result[prop.name.text] = sub(ts.isPropertyAssignment(prop) ? prop.initializer : prop.name);
      }
      return result;
    }
    if (ts.isIdentifier(node)) {
      const item = env.get(node.text);
      if (item !== undefined) {
        observer?.read(node.text);
        return item;
      }
      // A constant reads only other constants. Inputs and local results stay out of its scope.
      const known = depth < 10 ? constant(checker, node) : undefined;
      if (known) return read(known, new Map(), depth + 1);
    }
    if (ts.isPrefixUnaryExpression(node)) {
      if (node.operator === ts.SyntaxKind.ExclamationToken) return !test(node.operand);
      const item = node.operator === ts.SyntaxKind.MinusToken ? sub(node.operand) : null;
      if (typeof item === 'number') return -item;
    }
    if (ts.isConditionalExpression(node))
      return test(node.condition) ? sub(node.whenTrue) : sub(node.whenFalse);
    if (ts.isPropertyAccessExpression(node)) {
      const field = checker.getSymbolAtLocation(node.name)?.valueDeclaration;
      const member = field && ts.isEnumMember(field) ? checker.getConstantValue(field) : undefined;
      if (typeof member === 'number' || (typeof member === 'string' && safeText(member)))
        return member;
      const item = sub(node.expression),
        key = node.name.text;
      if (key === 'length' && (typeof item === 'string' || Array.isArray(item))) return item.length;
      if (item && typeof item === 'object' && !Array.isArray(item) && Object.hasOwn(item, key)) {
        observer?.read(item, key);
        const value = item[key];
        if (value !== undefined) return value;
      }
    }
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.getText();
      if (op === '&&') return test(node.left) && test(node.right);
      if (op === '||') return test(node.left) || test(node.right);
      const a = sub(node.left);
      if (op === '??') return a ?? sub(node.right);
      const b = sub(node.right);
      const result = operation(op, a, b);
      if (observer && typeof result === 'boolean' && isComparison(op))
        return observer.condition({
          node,
          operator: op,
          outcome: result,
          ...(typeof a === 'object' && a ? {} : { left: a }),
          ...(typeof b === 'object' && b ? {} : { right: b }),
        });
      if (result !== undefined && (typeof result !== 'number' || Number.isFinite(result)))
        return result;
    }
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression))
        return call(node.expression, node.arguments.map(sub), env, depth + 1);
      const fn = node.expression,
        callback = node.arguments[0];
      if (!ts.isPropertyAccessExpression(fn) || !callback) return fail(node);
      const array = sub(fn.expression);
      if (!Array.isArray(array)) return fail(node);
      const apply = (...values: Data[]) => call(callback, values, env, depth + 1);
      const passes = (...values: Data[]) => {
        const result = apply(...values);
        return callable(callback) && !ts.isBlock(callback.body)
          ? answer(callback.body, result)
          : result;
      };
      switch (fn.name.text) {
        case 'map':
          return array.map((v, i) => apply(v, i));
        case 'filter':
          return array.filter((v, i) => passes(v, i));
        case 'every':
          return array.every((v, i) => passes(v, i));
        case 'some':
          return array.some((v, i) => passes(v, i));
        case 'includes': {
          const item = sub(callback);
          // Objects compare by identity, which JSON data does not have.
          if (node.arguments.length > 1 || [item, ...array].some((v) => v && typeof v === 'object'))
            break;
          return array.includes(item);
        }
        case 'reduce':
          if (node.arguments[1])
            return array.reduce<Data>((acc, v, i) => apply(acc, v, i), sub(node.arguments[1]));
      }
    }
    return fail(node);
  }
  try {
    const result = callable(root)
      ? call(root, args, new Map(), 0)
      : read(unwrap(root), new Map(), 0);
    // Bound expansion before JSON serialization, including reused nested values.
    let left = 128;
    function bounded(v: Data, depth: number): boolean {
      return (
        --left >= 0 &&
        depth <= 8 &&
        (!v || typeof v !== 'object' || Object.values(v).every((item) => bounded(item, depth + 1)))
      );
    }
    if (bounded(result, 0) && JSON.stringify(result).length <= 1024) return result;
  } catch (error) {
    if (error !== stop) throw error;
  }
}
