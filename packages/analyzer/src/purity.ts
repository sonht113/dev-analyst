import ts from 'typescript';
import type { TestTarget } from '@devanalyst/core';
import type { StaticProject } from './project.js';
import type { AnalysisBudget } from './analysis-options.js';
import { unwrap } from './syntax.js';

export type Callable = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;
export type Reason = TestTarget['reason'];
export interface PurityContext {
  readonly project: StaticProject;
  readonly budget: AnalysisBudget;
  /** Set when a result depends on the time zone of the machine that runs the test. */
  timezone: boolean;
  readonly values: Map<ts.Node, boolean>;
}
export function callable(node: ts.Node): node is Callable {
  return (
    ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)
  );
}
export function assigns(kind: ts.SyntaxKind) {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}
export function steps(node: ts.Node): node is ts.PrefixUnaryExpression | ts.PostfixUnaryExpression {
  return (
    ts.isPostfixUnaryExpression(node) ||
    (ts.isPrefixUnaryExpression(node) &&
      [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator))
  );
}

// The closed host has no standard library, so a real global has no symbol at all.
// An unresolved import does have one and is never mistaken for a global.
function isGlobal(checker: ts.TypeChecker, node: ts.Node, names: ReadonlySet<string>): boolean {
  if (!ts.isIdentifier(node) || !names.has(node.text)) return false;
  // The checker supplies its own undeclared symbol for undefined.
  return !checker.getSymbolAtLocation(node)?.declarations?.length;
}
const conversions = new Set([
  'Number',
  'String',
  'Boolean',
  'parseInt',
  'parseFloat',
  'isNaN',
  'isFinite',
  'encodeURIComponent',
  'decodeURIComponent',
]);
const constants = new Set(['undefined', 'NaN', 'Infinity']);
const collections = new Set(['Set', 'Map']);
const statics = new Map<string, ReadonlySet<string>>([
  [
    'Math',
    new Set(['abs', 'ceil', 'floor', 'max', 'min', 'pow', 'round', 'sign', 'sqrt', 'trunc']),
  ],
  [
    'Number',
    new Set(['isFinite', 'isInteger', 'isNaN', 'isSafeInteger', 'parseFloat', 'parseInt']),
  ],
  ['Array', new Set(['from', 'isArray', 'of'])],
  ['JSON', new Set(['parse', 'stringify'])],
  ['Object', new Set(['entries', 'fromEntries', 'keys', 'values'])],
  ['String', new Set(['fromCharCode', 'fromCodePoint'])],
  ['Date', new Set(['UTC'])],
]);
const dataMethods = new Set([
  'at',
  'charAt',
  'charCodeAt',
  'codePointAt',
  'concat',
  'endsWith',
  'entries',
  'every',
  'filter',
  'find',
  'findIndex',
  'flat',
  'flatMap',
  'forEach',
  'get',
  'getUTCDate',
  'getUTCDay',
  'getUTCFullYear',
  'getUTCMonth',
  'has',
  'includes',
  'indexOf',
  'join',
  'keys',
  'lastIndexOf',
  'map',
  'match',
  'normalize',
  'padEnd',
  'padStart',
  'reduce',
  'repeat',
  'replace',
  'replaceAll',
  'slice',
  'some',
  'split',
  'startsWith',
  'substring',
  'toFixed',
  'toLowerCase',
  'toUpperCase',
  'trim',
  'trimEnd',
  'trimStart',
  'values',
]);
// These return a new container, so changing it cannot be observed by a caller.
const copies = new Set(['concat', 'filter', 'flat', 'flatMap', 'map', 'slice', 'split']);
const mutators = new Set([
  'add',
  'clear',
  'delete',
  'fill',
  'pop',
  'push',
  'reverse',
  'set',
  'shift',
  'sort',
  'splice',
  'unshift',
]);
const dateMethods = new Set([
  'add',
  'date',
  'day',
  'daysInMonth',
  'diff',
  'endOf',
  'format',
  'hour',
  'isAfter',
  'isBefore',
  'isSame',
  'isSameOrAfter',
  'isSameOrBefore',
  'isValid',
  'locale',
  'minute',
  'month',
  'second',
  'startOf',
  'subtract',
  'toISOString',
  'tz',
  'utc',
  'valueOf',
  'year',
]);

export function resolved(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  const parent = node.parent as ts.Node | undefined;
  const ref =
    parent && ts.isShorthandPropertyAssignment(parent)
      ? checker.getShorthandAssignmentValueSymbol(parent)
      : checker.getSymbolAtLocation(node);
  return ref && ref.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(ref) : ref;
}
/** The initializer of a `const`, followed through imports. */
export function constant(checker: ts.TypeChecker, node: ts.Node): ts.Node | undefined {
  const decl = resolved(checker, node)?.valueDeclaration;
  return decl &&
    ts.isVariableDeclaration(decl) &&
    ts.isIdentifier(decl.name) &&
    decl.initializer &&
    ts.isVariableDeclarationList(decl.parent) &&
    decl.parent.flags & ts.NodeFlags.Const
    ? unwrap(decl.initializer)
    : undefined;
}
function staticCall(checker: ts.TypeChecker, callee: ts.Expression): boolean {
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    !!statics.get(callee.expression.text)?.has(callee.name.text) &&
    !checker.getSymbolAtLocation(callee.expression)
  );
}

/** Only the published default export of dayjs. A project wrapper is inspected as source. */
function dayjsImport(checker: ts.TypeChecker, node: ts.Node): boolean {
  if (!ts.isIdentifier(node)) return false;
  const decl = checker.getSymbolAtLocation(node)?.declarations?.[0];
  return (
    !!decl &&
    ts.isImportClause(decl) &&
    ts.isStringLiteral(decl.parent.moduleSpecifier) &&
    decl.parent.moduleSpecifier.text === 'dayjs'
  );
}
/** A date built from an explicit value. `dayjs()` reads the clock and is not accepted. */
export function dateValue(checker: ts.TypeChecker, input: ts.Node, depth = 0): boolean {
  const node = unwrap(input);
  if (depth > 12) return false;
  if (ts.isIdentifier(node)) {
    const init = constant(checker, node);
    return !!init && dateValue(checker, init, depth + 1);
  }
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  const [first] = node.arguments;
  const explicit = !!first && !(ts.isIdentifier(first) && first.text === 'undefined');
  if (dayjsImport(checker, callee)) return explicit;
  if (!ts.isPropertyAccessExpression(callee)) return false;
  if (dayjsImport(checker, callee.expression))
    return ['tz', 'utc'].includes(callee.name.text) && explicit;
  return (
    (['add', 'endOf', 'locale', 'startOf', 'subtract', 'tz', 'utc'].includes(callee.name.text) ||
      // These read a part without an argument and return a changed copy with one.
      (!!first && ['date', 'day', 'hour', 'month', 'year'].includes(callee.name.text))) &&
    dateValue(checker, callee.expression, depth + 1)
  );
}
function dateCall(checker: ts.TypeChecker, call: ts.CallExpression): boolean {
  const callee = call.expression;
  return (
    dateValue(checker, call) ||
    (ts.isPropertyAccessExpression(callee) &&
      dateMethods.has(callee.name.text) &&
      dateValue(checker, callee.expression))
  );
}
function fixedLocale(checker: ts.TypeChecker, node: ts.Expression | undefined): boolean {
  if (!node) return false;
  const value = ts.isIdentifier(node) ? constant(checker, node) : unwrap(node);
  return !!value && ts.isStringLiteralLike(value);
}
function numberFormat(checker: ts.TypeChecker, input: ts.Node): boolean {
  const target = unwrap(input);
  const node = ts.isIdentifier(target) ? constant(checker, target) : target;
  return (
    !!node &&
    ts.isNewExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === 'NumberFormat' &&
    isGlobal(checker, node.expression.expression, new Set(['Intl'])) &&
    fixedLocale(checker, node.arguments?.[0])
  );
}
function numeric(checker: ts.TypeChecker, input: ts.Node): boolean {
  const node = unwrap(input);
  const type = checker.getNonNullableType(checker.getTypeAtLocation(node));
  if (type.flags & ts.TypeFlags.NumberLike) return true;
  if (!ts.isCallExpression(node)) return false;
  return (
    isGlobal(checker, node.expression, new Set(['Number', 'parseInt', 'parseFloat'])) ||
    (staticCall(checker, node.expression) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.getText() === 'Math')
  );
}
/** Accept only methods that return a new value. Reject anything the project itself declares. */
function dataCall(checker: ts.TypeChecker, call: ts.CallExpression): boolean {
  const callee = call.expression;
  if (
    !ts.isPropertyAccessExpression(callee) ||
    checker.getSymbolAtLocation(callee.name)?.valueDeclaration
  )
    return false;
  const method = callee.name.text;
  if (dataMethods.has(method)) return true;
  if (method === 'format') return numberFormat(checker, callee.expression);
  if (method === 'toLocaleString')
    return numeric(checker, callee.expression) && fixedLocale(checker, call.arguments[0]);
  if (!['test', 'exec'].includes(method)) return false;
  // Global and sticky expressions remember a position between calls.
  const target = unwrap(callee.expression);
  const regex = ts.isIdentifier(target) ? constant(checker, target) : target;
  return !!regex && ts.isRegularExpressionLiteral(regex) && !/[gy][a-z]*$/.test(regex.text);
}
function pureConstruction(checker: ts.TypeChecker, node: ts.NewExpression): boolean {
  if (isGlobal(checker, node.expression, collections) || numberFormat(checker, node)) return true;
  const [value, ...rest] = node.arguments ?? [];
  // Other date constructions depend on the clock or the local time zone.
  return (
    isGlobal(checker, node.expression, new Set(['Date'])) &&
    !rest.length &&
    !!value &&
    ts.isCallExpression(value) &&
    staticCall(checker, value.expression)
  );
}

/** Decide whether evaluating a constant, and everything it reads, only produces data. */
export function inertValue(context: PurityContext, input: ts.Node): boolean {
  const { project, budget, values } = context;
  budget.check();
  const { checker } = project;
  const node = unwrap(input);
  const known = values.get(node);
  if (known !== undefined) return known;
  // A cycle between constants cannot be evaluated while loading.
  values.set(node, false);
  const result = inspect();
  values.set(node, result);
  return result;

  function all(nodes: readonly ts.Node[]) {
    return nodes.every((item) => inertValue(context, item));
  }
  // A callback passed here runs while the module loads.
  function immediate(nodes: readonly ts.Node[]) {
    return nodes.every((item) => {
      const value = unwrap(item);
      const target = ts.isIdentifier(value)
        ? (constant(checker, value) ?? resolved(checker, value)?.valueDeclaration ?? value)
        : value;
      return callable(target)
        ? inspectCalls(context, target, new Set()) === 'standalone'
        : inertValue(context, value);
    });
  }
  function inspect(): boolean {
    if (
      callable(node) ||
      ts.isStringLiteralLike(node) ||
      ts.isNumericLiteral(node) ||
      ts.isRegularExpressionLiteral(node) ||
      ts.isOmittedExpression(node) ||
      [ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.NullKeyword].includes(
        node.kind,
      )
    )
      return true;
    if (ts.isIdentifier(node)) {
      if (isGlobal(checker, node, conversions) || isGlobal(checker, node, constants)) return true;
      const decl = resolved(checker, node)?.valueDeclaration;
      if (!decl) return false;
      if (ts.isEnumDeclaration(decl)) return inertEnum(context, decl);
      if (ts.isFunctionDeclaration(decl)) return true;
      const value = constant(checker, node);
      return !!value && inertValue(context, value);
    }
    if (ts.isArrayLiteralExpression(node)) return all(node.elements);
    if (ts.isSpreadElement(node)) return all([node.expression]);
    if (ts.isObjectLiteralExpression(node))
      return node.properties.every((property) => {
        if (
          property.name &&
          ts.isComputedPropertyName(property.name) &&
          !all([property.name.expression])
        )
          return false;
        if (ts.isPropertyAssignment(property)) return all([property.initializer]);
        if (ts.isSpreadAssignment(property)) return all([property.expression]);
        if (ts.isShorthandPropertyAssignment(property)) return all([property.name]);
        return ts.isMethodDeclaration(property);
      });
    if (ts.isTemplateExpression(node)) return all(node.templateSpans.map((s) => s.expression));
    if (ts.isPrefixUnaryExpression(node)) {
      const { operand } = node;
      return !steps(node) && all([operand]);
    }
    if (ts.isBinaryExpression(node))
      return !assigns(node.operatorToken.kind) && all([node.left, node.right]);
    if (ts.isConditionalExpression(node))
      return all([node.condition, node.whenTrue, node.whenFalse]);
    if (ts.isPropertyAccessExpression(node)) return all([node.expression]);
    if (ts.isElementAccessExpression(node)) return all([node.expression, node.argumentExpression]);
    if (ts.isNewExpression(node))
      return pureConstruction(checker, node) && immediate(node.arguments ?? []);
    if (ts.isCallExpression(node))
      return (
        immediate(node.arguments) &&
        (isGlobal(checker, node.expression, conversions) ||
          staticCall(checker, node.expression) ||
          (ts.isPropertyAccessExpression(node.expression) &&
            dataCall(checker, node) &&
            all([node.expression.expression])))
      );
    return false;
  }
}
export function inertEnum(context: PurityContext, node: ts.EnumDeclaration): boolean {
  return node.members.every(
    (member) =>
      !member.initializer ||
      context.project.checker.getConstantValue(member) !== undefined ||
      inertValue(context, member.initializer),
  );
}

function within(node: ts.Node, fn: ts.Node) {
  return node.getSourceFile() === fn.getSourceFile() && node.pos >= fn.pos && node.end <= fn.end;
}
/** True for a container created inside the function, so changing it has no outside effect. */
function fresh(checker: ts.TypeChecker, input: ts.Node, fn: ts.Node, depth = 0): boolean {
  const node = unwrap(input);
  if (depth > 6) return false;
  if (ts.isArrayLiteralExpression(node) || ts.isObjectLiteralExpression(node)) return true;
  if (ts.isNewExpression(node)) return isGlobal(checker, node.expression, collections);
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const { expression, name } = node.expression;
    if (staticCall(checker, node.expression))
      return ['Array', 'Object'].includes(expression.getText());
    if (checker.getSymbolAtLocation(name)?.valueDeclaration) return false;
    return (
      copies.has(name.text) ||
      (['reverse', 'sort'].includes(name.text) && fresh(checker, expression, fn, depth + 1))
    );
  }
  if (!ts.isIdentifier(node)) return false;
  const decl = checker.getSymbolAtLocation(node)?.valueDeclaration;
  if (!decl || !within(decl, fn)) return false;
  const value = constant(checker, node);
  if (value) return fresh(checker, value, fn, depth + 1);
  // The accumulator of reduce starts as the literal supplied by this function.
  const callback = decl.parent;
  const call = callback.parent as ts.Node | undefined;
  return (
    ts.isParameter(decl) &&
    callable(callback) &&
    callback.parameters[0] === decl &&
    !!call &&
    ts.isCallExpression(call) &&
    call.arguments[0] === callback &&
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === 'reduce' &&
    !!call.arguments[1] &&
    fresh(checker, call.arguments[1], fn, depth + 1)
  );
}
/** Reassigning a local, or one level of a container created here, stays inside the call. */
function localTarget(checker: ts.TypeChecker, input: ts.Node, fn: ts.Node): boolean {
  const node = unwrap(input);
  if (ts.isIdentifier(node)) {
    const decl = checker.getSymbolAtLocation(node)?.valueDeclaration;
    return !!decl && (ts.isVariableDeclaration(decl) || ts.isParameter(decl)) && within(decl, fn);
  }
  return (
    (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
    fresh(checker, node.expression, fn)
  );
}

/** Follow every declaration a function can reach and stop at anything observable outside it. */
export function inspectCalls(context: PurityContext, fn: Callable, stack: Set<ts.Node>): Reason {
  const { checker } = context.project;
  if (stack.has(fn) || stack.size >= 8) return 'limit';
  if (
    fn.asteriskToken ||
    (stack.size > 0 && fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword))
  )
    return 'effects';
  stack.add(fn);
  let reason: Reason = 'standalone';
  function methodCall(node: ts.CallExpression): boolean {
    const callee = node.expression;
    if (dateCall(checker, node)) {
      context.timezone = true;
      return true;
    }
    if (staticCall(checker, callee) || dataCall(checker, node)) return true;
    if (!ts.isPropertyAccessExpression(callee)) return false;
    const member = checker.getSymbolAtLocation(callee.name)?.valueDeclaration;
    if (!member) return mutators.has(callee.name.text) && fresh(checker, callee.expression, fn);
    // For example ROUTE.detail(id), where the project declares the table and the function.
    const value = ts.isPropertyAssignment(member) ? unwrap(member.initializer) : undefined;
    if (!value || !callable(value)) return false;
    reason = inspectCalls(context, value, stack);
    return true;
  }
  function visit(node: ts.Node): void {
    if (reason !== 'standalone' || ts.isTypeNode(node)) return;
    context.budget.check();
    const changed = steps(node)
      ? node.operand
      : ts.isDeleteExpression(node)
        ? node.expression
        : ts.isBinaryExpression(node) && assigns(node.operatorToken.kind)
          ? node.left
          : undefined;
    if (
      (changed && !localTarget(checker, changed, fn)) ||
      (ts.isNewExpression(node) && !pureConstruction(checker, node)) ||
      ts.isThrowStatement(node) ||
      ts.isTaggedTemplateExpression(node) ||
      ts.isMetaProperty(node) ||
      node.kind === ts.SyntaxKind.ThisKeyword
    ) {
      reason = 'effects';
      return;
    }
    if (ts.isCallExpression(node)) {
      if (dayjsImport(checker, node.expression)) {
        if (!dateValue(checker, node)) {
          reason = 'effects';
          return;
        }
        context.timezone = true;
      } else if (!ts.isIdentifier(node.expression) && !methodCall(node)) {
        reason = 'effects';
        return;
      }
    }
    if (ts.isIdentifier(node)) {
      identifier(node);
      return;
    }
    ts.forEachChild(node, visit);
  }
  function identifier(node: ts.Identifier): void {
    const parent = node.parent;
    if (
      (ts.isPropertyAccessExpression(parent) ||
        ts.isPropertyAssignment(parent) ||
        ts.isMethodDeclaration(parent)) &&
      parent.name === node
    )
      return;
    if (ts.isBindingElement(parent) && parent.propertyName === node) return;
    if (dayjsImport(checker, node)) {
      const called =
        (ts.isCallExpression(parent) && parent.expression === node) ||
        (ts.isPropertyAccessExpression(parent) &&
          ts.isCallExpression(parent.parent) &&
          parent.parent.expression === parent &&
          dateValue(checker, parent.parent));
      if (!called) reason = 'effects';
      return;
    }
    const decl = resolved(checker, node)?.valueDeclaration;
    if (!decl) {
      if (
        isGlobal(checker, node, constants) ||
        isGlobal(checker, node, conversions) ||
        (ts.isNewExpression(parent) && parent.expression === node) ||
        (ts.isPropertyAccessExpression(parent) &&
          ((ts.isCallExpression(parent.parent) &&
            parent.parent.expression === parent &&
            staticCall(checker, parent)) ||
            (ts.isNewExpression(parent.parent) && numberFormat(checker, parent.parent))))
      )
        return;
      reason = 'unresolved';
      return;
    }
    if (
      decl === fn ||
      (callable(decl) &&
        decl.name !== node &&
        within(decl, fn) &&
        decl.pos <= node.pos &&
        decl.end >= node.end)
    ) {
      reason = 'limit';
      return;
    }
    if (within(decl, fn)) return;
    const value = constant(checker, node);
    const helper = value ?? decl;
    if (callable(helper) && helper.body) reason = inspectCalls(context, helper, stack);
    else if (
      ts.isEnumDeclaration(decl) ? !inertEnum(context, decl) : !value || !inertValue(context, value)
    )
      reason = 'effects';
  }
  for (const parameter of fn.parameters) {
    if (!ts.isIdentifier(parameter.name)) visit(parameter.name);
    if (parameter.initializer) visit(parameter.initializer);
  }
  if (fn.body) visit(fn.body);
  stack.delete(fn);
  return reason;
}
