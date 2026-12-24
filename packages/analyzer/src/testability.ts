import ts from 'typescript';
import type { TestTarget } from '@devanalyst/core';
import type { StaticProject } from './project.js';
import type { AnalysisBudget } from './analysis-options.js';
import { sourceOf, unwrap } from './syntax.js';
import { shapeReader } from './scenario-values.js';

type Classification = Pick<TestTarget, 'kind' | 'reason' | 'async'>;
type Callable = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;
function callable(node: ts.Node): node is Callable {
  return (
    ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)
  );
}

const scalar =
  ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Null;
function simpleResult(type: ts.Type): boolean {
  return type.isUnion() ? type.types.every(simpleResult) : !!(type.flags & scalar);
}

// The closed compiler host deliberately has no standard library. Follow explicit
// array and record syntax instead of assuming that an unresolved type is usable.
function simpleInput(
  node: ts.TypeNode | undefined,
  checker: ts.TypeChecker,
  budget: AnalysisBudget,
  depth = 0,
): boolean {
  budget.check();
  if (!node || depth > 6) return false;
  const nested = (type: ts.TypeNode | undefined) => simpleInput(type, checker, budget, depth + 1);
  if (ts.isArrayTypeNode(node)) return nested(node.elementType);
  if (ts.isTypeOperatorNode(node))
    return node.operator === ts.SyntaxKind.ReadonlyKeyword && nested(node.type);
  if (ts.isUnionTypeNode(node)) return node.types.length <= 16 && node.types.every(nested);
  if (simpleResult(checker.getTypeFromTypeNode(node))) return true;
  let record: ts.TypeLiteralNode | ts.InterfaceDeclaration;
  if (ts.isTypeLiteralNode(node)) record = node;
  else if (ts.isTypeReferenceNode(node)) {
    const ref = checker.getSymbolAtLocation(node.typeName);
    const symbol = ref && ref.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(ref) : ref;
    const decl = symbol?.declarations?.[0];
    if (!decl || symbol?.declarations?.length !== 1) return false;
    if (ts.isTypeAliasDeclaration(decl)) return nested(decl.type);
    if (!ts.isInterfaceDeclaration(decl) || decl.heritageClauses) return false;
    record = decl;
  } else return false;
  return (
    record.members.length <= 32 &&
    record.members.every(
      (m) => ts.isPropertySignature(m) && !ts.isComputedPropertyName(m.name) && nested(m.type),
    )
  );
}

function safeInitializer(node: ts.Node): boolean {
  return (
    callable(node) ||
    ts.isStringLiteralLike(node) ||
    ts.isNumericLiteral(node) ||
    [ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.NullKeyword].includes(
      node.kind,
    )
  );
}

function inertModule(project: StaticProject, file: string, seen: Set<string>): boolean {
  if (seen.has(file)) return true;
  if (seen.size >= 16) return false;
  seen.add(file);
  const sf = project.files.get(file);
  if (!sf) return false;
  for (const stmt of sf.statements) {
    if (
      ts.isInterfaceDeclaration(stmt) ||
      ts.isTypeAliasDeclaration(stmt) ||
      ts.isFunctionDeclaration(stmt)
    )
      continue;
    if (ts.isImportDeclaration(stmt) || ts.isExportDeclaration(stmt)) {
      if (
        ts.isImportDeclaration(stmt)
          ? stmt.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
          : stmt.isTypeOnly || !stmt.moduleSpecifier
      )
        continue;
      const target = project.imports.get(file)?.find((item) => item.node === stmt)?.target;
      if (!target || !inertModule(project, target, seen)) return false;
      continue;
    }
    if (
      ts.isVariableStatement(stmt) &&
      stmt.declarationList.flags & ts.NodeFlags.Const &&
      stmt.declarationList.declarations.every(
        (d) => ts.isIdentifier(d.name) && d.initializer && safeInitializer(unwrap(d.initializer)),
      )
    )
      continue;
    if (ts.isExpressionStatement(stmt) && ts.isStringLiteral(stmt.expression)) continue;
    return false;
  }
  return true;
}

const dataMethods = new Set([
  'filter',
  'reduce',
  'map',
  'every',
  'some',
  'includes',
  'slice',
  'find',
  'join',
  'trim',
  'toLowerCase',
  'toUpperCase',
  'startsWith',
  'endsWith',
]);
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
function inspectCalls(
  project: StaticProject,
  fn: Callable,
  budget: AnalysisBudget,
  stack: Set<ts.Node>,
): Classification['reason'] {
  if (stack.has(fn) || stack.size >= 8) return 'limit';
  if (
    fn.asteriskToken ||
    (stack.size > 0 && fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword))
  )
    return 'effects';
  stack.add(fn);
  let reason: Classification['reason'] = 'standalone';
  function visit(node: ts.Node): void {
    if (reason !== 'standalone' || ts.isTypeNode(node)) return;
    budget.check();
    if (
      ts.isNewExpression(node) ||
      ts.isThrowStatement(node) ||
      ts.isDeleteExpression(node) ||
      ts.isPostfixUnaryExpression(node) ||
      ts.isTaggedTemplateExpression(node) ||
      node.kind === ts.SyntaxKind.ThisKeyword ||
      (ts.isPrefixUnaryExpression(node) &&
        [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator)) ||
      (ts.isBinaryExpression(node) &&
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
    ) {
      reason = 'effects';
      return;
    }
    if (ts.isCallExpression(node) && !ts.isIdentifier(node.expression)) {
      if (
        !ts.isPropertyAccessExpression(node.expression) ||
        !dataMethods.has(node.expression.name.text)
      ) {
        reason = 'effects';
        return;
      }
    }
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      if (
        (ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent)) &&
        parent.name === node
      )
        return;
      const ref = ts.isShorthandPropertyAssignment(parent)
        ? project.checker.getShorthandAssignmentValueSymbol(parent)
        : project.checker.getSymbolAtLocation(node);
      const symbol =
        ref && ref.flags & ts.SymbolFlags.Alias ? project.checker.getAliasedSymbol(ref) : ref;
      const decl = symbol?.valueDeclaration;
      if (!decl) {
        reason = 'unresolved';
        return;
      }
      if (
        decl === fn ||
        (callable(decl) &&
          decl.name !== node &&
          decl.pos >= fn.pos &&
          decl.end <= fn.end &&
          decl.getSourceFile() === fn.getSourceFile() &&
          decl.pos <= node.pos &&
          decl.end >= node.end)
      ) {
        reason = 'limit';
        return;
      }
      if (decl.getSourceFile() !== fn.getSourceFile() || decl.pos < fn.pos || decl.end > fn.end) {
        const helper =
          ts.isVariableDeclaration(decl) && decl.initializer ? unwrap(decl.initializer) : decl;
        if (callable(helper) && helper.body) reason = inspectCalls(project, helper, budget, stack);
        else reason = 'effects';
        return;
      }
    }
    ts.forEachChild(node, visit);
  }
  for (const parameter of fn.parameters) {
    if (!ts.isIdentifier(parameter.name)) visit(parameter.name);
    if (parameter.initializer) visit(parameter.initializer);
  }
  if (fn.body) visit(fn.body);
  stack.delete(fn);
  return reason;
}

export function classifyTarget(
  project: StaticProject,
  symbol: ts.Symbol,
  value: ts.Node,
  budget: AnalysisBudget,
): Classification {
  const checker = project.checker;
  const module = checker.getSymbolAtLocation(value.getSourceFile());
  if (!callable(value) || !value.body) return { kind: 'component', reason: 'local' };
  if (/^use[A-Z0-9]/.test(symbol.name)) return { kind: 'hook', reason: 'hook' };
  if (
    !module ||
    !checker
      .getExportsOfModule(module)
      .some(
        (entry) =>
          entry.name === symbol.name &&
          (entry === symbol ||
            (entry.flags & ts.SymbolFlags.Alias && checker.getAliasedSymbol(entry) === symbol)),
      )
  )
    return { kind: 'component', reason: 'local' };
  const asynchronous = value.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
  const result = resultAnnotation(value, checker);
  if (asynchronous && !result) return { kind: 'dependency', reason: 'async' };
  if (!inertModule(project, sourceOf(value).file, new Set()))
    return { kind: 'dependency', reason: 'effects' };
  const reason = inspectCalls(project, value, budget, new Set());
  if (reason !== 'standalone')
    return { kind: reason === 'effects' ? 'dependency' : 'unknown', reason };
  const signature = checker.getSignatureFromDeclaration(value);
  const shape = shapeReader(checker, budget)(result);
  if (
    !signature ||
    value.asteriskToken ||
    value.typeParameters ||
    (!simpleResult(
      result ? checker.getTypeFromTypeNode(result) : checker.getReturnTypeOfSignature(signature),
    ) &&
      shape?.kind !== 'array' &&
      shape?.kind !== 'record') ||
    !value.parameters.every((p) => !p.dotDotDotToken && simpleInput(p.type, checker, budget))
  )
    return { kind: 'unknown', reason: 'types' };
  return { kind: 'unit', reason: 'standalone', ...(asynchronous ? { async: true } : {}) };
}
