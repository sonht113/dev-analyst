import ts from 'typescript';
import type { TestPlan, TestShape } from '@devanalyst/core';
import type { AnalysisBudget } from './analysis-options.js';
import { callable, dateValue, type Callable } from './purity.js';
import { declaration, shapeReader, utilityName } from './scenario-values.js';
import { unwrap } from './syntax.js';

type Kinds = TestPlan['returns'];
const anything: Kinds = ['record', 'array', 'string', 'number', 'boolean', 'null'];
const scalar =
  ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Null;

/** Undefined cannot be written as JSON, so it is accepted here and never offered as a result. */
export function simpleType(type: ts.Type): boolean {
  if (!type.isUnion()) return !!(type.flags & scalar);
  const rest = type.types.filter((item) => !(item.flags & ts.TypeFlags.Undefined));
  return rest.length > 0 && rest.every(simpleType);
}
function simpleKinds(type: ts.Type): Kinds {
  if (type.isUnion()) return [...new Set(type.types.flatMap(simpleKinds))];
  if (type.flags & ts.TypeFlags.BooleanLike) return ['boolean'];
  if (type.flags & ts.TypeFlags.NumberLike) return ['number'];
  if (type.flags & ts.TypeFlags.StringLike) return ['string'];
  if (type.flags & ts.TypeFlags.Null) return ['null'];
  return [];
}
function shapeKinds(shape: TestShape): Kinds {
  if (shape.kind === 'json') return anything;
  if (shape.kind === 'union') return [...new Set(shape.options.flatMap(shapeKinds))];
  if (shape.kind === 'map') return ['record'];
  if (shape.kind !== 'enum') return [shape.kind];
  return [
    ...new Set(
      shape.values.map((value) => (value === null ? 'null' : (typeof value as Kinds[number]))),
    ),
  ];
}

// The closed compiler has no ambient Promise declaration. Only unwrap an explicit
// return type on an async function, never a user-defined class or an arbitrary thenable.
export function resultAnnotation(fn: Callable, checker: ts.TypeChecker) {
  const type = fn.type;
  if (!fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) return type;
  if (
    type &&
    ts.isTypeReferenceNode(type) &&
    ts.isIdentifier(type.typeName) &&
    type.typeName.text === 'Promise' &&
    type.typeArguments?.length === 1 &&
    !checker.getSymbolAtLocation(type.typeName)?.declarations?.length
  )
    return type.typeArguments[0];
  return undefined;
}

/** A declared type whose values can be written as JSON, even when some fields are unreadable. */
function writable(checker: ts.TypeChecker, node: ts.TypeNode, depth = 0): boolean {
  if (depth > 8) return false;
  const nested = (type: ts.TypeNode) => writable(checker, type, depth + 1);
  if (ts.isUnionTypeNode(node)) {
    const rest = node.types.filter((type) => type.kind !== ts.SyntaxKind.UndefinedKeyword);
    return rest.length > 0 && rest.every(nested);
  }
  if (ts.isIntersectionTypeNode(node)) return node.types.every(nested);
  if (ts.isArrayTypeNode(node)) return nested(node.elementType);
  if (ts.isParenthesizedTypeNode(node) || ts.isTypeOperatorNode(node)) return nested(node.type);
  if (ts.isTypeLiteralNode(node) || ts.isIndexedAccessTypeNode(node) || ts.isLiteralTypeNode(node))
    return true;
  if (ts.isTypeReferenceNode(node)) {
    if (utilityName(checker, node)) return (node.typeArguments ?? []).every(nested);
    const decl = declaration(checker, node.typeName);
    if (decl && ts.isTypeAliasDeclaration(decl)) return nested(decl.type);
    return (
      !!decl &&
      (ts.isInterfaceDeclaration(decl) ||
        ts.isEnumDeclaration(decl) ||
        ts.isEnumMember(decl) ||
        ts.isTypeParameterDeclaration(decl))
    );
  }
  return [
    ts.SyntaxKind.StringKeyword,
    ts.SyntaxKind.NumberKeyword,
    ts.SyntaxKind.BooleanKeyword,
    ts.SyntaxKind.UnknownKeyword,
    ts.SyntaxKind.ObjectKeyword,
  ].includes(node.kind);
}

const methods: Record<string, Kinds> = {
  ...Object.fromEntries(
    (
      'format join normalize padEnd padStart repeat replace replaceAll substring toFixed ' +
      'toISOString toLocaleString toLowerCase toUpperCase trim trimEnd trimStart'
    )
      .split(' ')
      .map((name) => [name, ['string']]),
  ),
  ...Object.fromEntries(
    'endsWith every has includes isAfter isBefore isSame isValid some startsWith test'
      .split(' ')
      .map((name) => [name, ['boolean']]),
  ),
  ...Object.fromEntries(
    'diff findIndex indexOf lastIndexOf valueOf'.split(' ').map((name) => [name, ['number']]),
  ),
  ...Object.fromEntries(
    'filter flat flatMap map sort split'.split(' ').map((name) => [name, ['array']]),
  ),
};

export interface ResultPlan {
  readonly returns: Kinds;
  readonly shape?: TestShape;
}
/** Describe what a reviewer may enter as the expected value. Undefined means it cannot be written. */
export function resultPlan(
  checker: ts.TypeChecker,
  fn: Callable,
  budget: AnalysisBudget,
  depth = 0,
): ResultPlan | undefined {
  budget.check();
  const annotation = resultAnnotation(fn, checker);
  if (annotation) {
    if (ts.isTypePredicateNode(annotation)) return { returns: ['boolean'] };
    const shape = shapeReader(checker, budget)(annotation);
    if (shape) {
      const returns = shapeKinds(shape);
      return returns.includes('record') || returns.includes('array')
        ? { returns, shape }
        : { returns };
    }
    const type = checker.getTypeFromTypeNode(annotation);
    if (simpleType(type)) return { returns: simpleKinds(type) };
    return writable(checker, annotation) ? { returns: anything } : undefined;
  }
  const signature = checker.getSignatureFromDeclaration(fn);
  if (!signature || !fn.body || depth > 4) return;
  const type = checker.getReturnTypeOfSignature(signature);
  if (simpleType(type)) return { returns: simpleKinds(type) };
  const found = new Set<Kinds[number]>();
  let valid = true;
  function add(kinds: Kinds) {
    for (const kind of kinds) found.add(kind);
  }
  function value(input: ts.Node, level = 0): void {
    const node = unwrap(input);
    budget.check();
    if (
      level > 12 ||
      callable(node) ||
      ts.isNewExpression(node) ||
      ts.isRegularExpressionLiteral(node) ||
      ts.isJsxElement(node) ||
      ts.isJsxSelfClosingElement(node) ||
      ts.isJsxFragment(node) ||
      dateValue(checker, node)
    ) {
      valid = false;
      return;
    }
    const kind = checker.getTypeAtLocation(node);
    if (kind.flags & ts.TypeFlags.Undefined) return;
    if (simpleType(kind)) add(simpleKinds(kind));
    else if (ts.isArrayLiteralExpression(node)) add(['array']);
    else if (ts.isObjectLiteralExpression(node)) {
      add(['record']);
      if (
        node.properties.some(
          (item) =>
            ts.isMethodDeclaration(item) ||
            ts.isAccessor(item) ||
            (ts.isPropertyAssignment(item) && callable(unwrap(item.initializer))),
        )
      )
        valid = false;
    } else if (ts.isConditionalExpression(node)) {
      value(node.whenTrue, level + 1);
      value(node.whenFalse, level + 1);
    } else if (
      ts.isBinaryExpression(node) &&
      [
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.QuestionQuestionToken,
        ts.SyntaxKind.AmpersandAmpersandToken,
      ].includes(node.operatorToken.kind)
    ) {
      value(node.left, level + 1);
      value(node.right, level + 1);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const target = declaration(
        checker,
        ts.isPropertyAccessExpression(callee) ? callee.name : callee,
      );
      const method = ts.isPropertyAccessExpression(callee) ? methods[callee.name.text] : undefined;
      if (target && callable(target)) {
        const inner = target === fn ? undefined : resultPlan(checker, target, budget, depth + 1);
        if (inner) add(inner.returns);
        else valid = false;
      } else add(method ?? anything);
    } else if (ts.isIdentifier(node)) {
      const target = declaration(checker, node);
      if (target && target !== node && !ts.isParameter(target) && !ts.isVariableDeclaration(target))
        value(target, level + 1);
      else add(anything);
    } else add(anything);
  }
  function returned(node: ts.Node): void {
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;
    if (ts.isReturnStatement(node) && node.expression) value(node.expression);
    ts.forEachChild(node, returned);
  }
  if (ts.isBlock(fn.body)) ts.forEachChild(fn.body, returned);
  else value(fn.body);
  return valid && found.size ? { returns: anything.filter((kind) => found.has(kind)) } : undefined;
}

/** Read an input, including one whose type comes only from its default value. */
export function parameterShape(
  checker: ts.TypeChecker,
  parameter: ts.ParameterDeclaration,
  budget: AnalysisBudget,
): TestShape | undefined {
  if (parameter.dotDotDotToken) return;
  if (parameter.type) return shapeReader(checker, budget)(parameter.type);
  if (!parameter.initializer) return;
  const [kind, ...rest] = simpleKinds(checker.getTypeAtLocation(parameter));
  return !rest.length && (kind === 'number' || kind === 'string' || kind === 'boolean')
    ? { kind }
    : undefined;
}
