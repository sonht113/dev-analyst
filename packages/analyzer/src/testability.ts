import ts from 'typescript';
import type { TestTarget } from '@devanalyst/core';
import type { StaticProject } from './project.js';
import type { AnalysisBudget } from './analysis-options.js';
import { moduleLoad } from './module-load.js';
import { callable, inspectCalls, type PurityContext } from './purity.js';
import { sourceOf } from './syntax.js';
import { parameterShape, resultAnnotation, resultPlan, simpleType } from './test-results.js';

type Classification = Pick<TestTarget, 'kind' | 'reason' | 'async' | 'notes'>;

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
  if (simpleType(checker.getTypeFromTypeNode(node))) return true;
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
  if (asynchronous && !resultAnnotation(value, checker))
    return { kind: 'dependency', reason: 'async' };
  const context: PurityContext = { project, budget, timezone: false, values: new Map() };
  const reason = inspectCalls(context, value, new Set());
  if (reason !== 'standalone')
    return { kind: reason === 'effects' ? 'dependency' : 'unknown', reason };
  // The function itself is pure. Importing it can still run code from its module and packages.
  const load = moduleLoad(context, sourceOf(value).file);
  if (load === 'live') return { kind: 'dependency', reason: 'effects' };
  if (
    !resultPlan(checker, value, budget) ||
    !value.parameters.every(
      (p) =>
        !p.dotDotDotToken &&
        (parameterShape(checker, p, budget) || simpleInput(p.type, checker, budget)),
    )
  )
    return { kind: 'unknown', reason: 'types' };
  const notes: NonNullable<TestTarget['notes']> = [
    ...(load === 'code' ? (['load'] as const) : []),
    ...(context.timezone ? (['timezone'] as const) : []),
  ];
  return {
    kind: 'unit',
    reason: 'standalone',
    ...(asynchronous ? { async: true } : {}),
    ...(notes.length ? { notes } : {}),
  };
}
