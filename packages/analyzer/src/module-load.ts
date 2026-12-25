import ts from 'typescript';
import { unwrap } from './syntax.js';
import {
  callable,
  inertEnum,
  inertValue,
  resolved,
  type Callable,
  type PurityContext,
} from './purity.js';

/**
 * What importing a module does besides defining data and functions.
 * `code` runs packages or project setup. `live` reaches the browser, network, process or a throw.
 */
export type ModuleLoad = 'inert' | 'code' | 'live';

// Language globals only build values. Any other global can reach a live system.
const language = new Set(
  (
    'undefined NaN Infinity Array BigInt Boolean Date Error Intl JSON Map Math Number Object Promise ' +
    'RegExp Set String Symbol TypeError URL URLSearchParams WeakMap WeakSet decodeURIComponent ' +
    'encodeURIComponent isFinite isNaN parseFloat parseInt'
  ).split(' '),
);
const asset = /\.(?:avif|css|gif|ico|jpe?g|json|less|mp[34]|png|scss|svg|webp|woff2?)(?:\?\w+)?$/;

export function moduleLoad(context: PurityContext, root: string): ModuleLoad {
  const { project, budget } = context;
  const { checker } = project;
  const seen = new Set([root]);
  const entered = new Set<ts.Node>();
  let load: ModuleLoad = 'inert';

  function executed(node: ts.Node): void {
    // Reading import.meta.env supplies build settings and contacts nothing.
    if (load === 'live' || ts.isTypeNode(node) || ts.isMetaProperty(node)) return;
    budget.check();
    if (ts.isThrowStatement(node)) {
      load = 'live';
      return;
    }
    // A function only runs here when this module calls it.
    if (callable(node) || ts.isMethodDeclaration(node) || ts.isAccessor(node)) return;
    if (ts.isClassLike(node)) {
      for (const clause of node.heritageClauses ?? []) executed(clause);
      for (const member of node.members)
        if (ts.isClassStaticBlockDeclaration(member)) executed(member.body);
        else if (
          ts.isPropertyDeclaration(member) &&
          member.initializer &&
          member.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)
        )
          executed(member.initializer);
      return;
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const callee = unwrap(node.expression);
      enter(callee);
      // Array methods run their callback now. A package may only store it.
      if (ts.isPropertyAccessExpression(callee) && !fromPackage(callee))
        for (const argument of node.arguments ?? []) enter(unwrap(argument));
    }
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const label =
        (ts.isPropertyAccessExpression(parent) ||
          ts.isPropertyAssignment(parent) ||
          ts.isVariableDeclaration(parent) ||
          ts.isEnumMember(parent)) &&
        parent.name === node;
      if (!label && !checker.getSymbolAtLocation(node) && !language.has(node.text)) load = 'live';
      return;
    }
    ts.forEachChild(node, executed);
  }
  function enter(node: ts.Node) {
    const decl = ts.isIdentifier(node) ? resolved(checker, node)?.valueDeclaration : node;
    const target: ts.Node | undefined =
      decl && ts.isVariableDeclaration(decl) && decl.initializer ? unwrap(decl.initializer) : decl;
    if (!target || !callable(target) || entered.has(target)) return;
    entered.add(target);
    body(target);
  }
  function body(fn: Callable) {
    if (!fn.body) return;
    if (ts.isBlock(fn.body)) for (const statement of fn.body.statements) executed(statement);
    else executed(fn.body);
  }
  /** True when the receiver is an import without source here, or a value made by one. */
  function fromPackage(input: ts.Node, depth = 0): boolean {
    let base = unwrap(input);
    while (
      ts.isPropertyAccessExpression(base) ||
      ts.isCallExpression(base) ||
      ts.isNewExpression(base)
    )
      base = unwrap(base.expression);
    const symbol = ts.isIdentifier(base) ? checker.getSymbolAtLocation(base) : undefined;
    if (!symbol) return false;
    const target = resolved(checker, base);
    if (symbol.flags & ts.SymbolFlags.Alias && !target?.declarations?.length) return true;
    const decl = target?.valueDeclaration;
    return (
      depth < 6 &&
      !!decl &&
      ts.isVariableDeclaration(decl) &&
      !!decl.initializer &&
      fromPackage(decl.initializer, depth + 1)
    );
  }
  function run(node: ts.Node) {
    if (load === 'inert') load = 'code';
    executed(node);
  }
  function follow(statement: ts.ImportDeclaration | ts.ExportDeclaration, file: string) {
    if (
      ts.isImportDeclaration(statement)
        ? statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
        : statement.isTypeOnly || !statement.moduleSpecifier
    )
      return;
    const target = project.imports.get(file)?.find((item) => item.node === statement)?.target;
    if (target && project.files.has(target)) {
      seen.add(target);
      return;
    }
    const specifier = statement.moduleSpecifier;
    if (load === 'inert') load = 'code';
    // A project file that cannot be read could do anything.
    if (
      !specifier ||
      !ts.isStringLiteral(specifier) ||
      (specifier.text.startsWith('.') && !asset.test(specifier.text))
    )
      load = 'live';
  }

  for (const file of seen) {
    const source = project.files.get(file);
    if (!source) return 'live';
    for (const statement of source.statements) {
      if ((load as ModuleLoad) === 'live') return 'live';
      if (
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement) ||
        ts.isFunctionDeclaration(statement) ||
        (ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression))
      )
        continue;
      if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement))
        follow(statement, file);
      else if (ts.isEnumDeclaration(statement)) {
        if (!inertEnum(context, statement)) run(statement);
      } else if (ts.isVariableStatement(statement)) {
        for (const { name, initializer } of statement.declarationList.declarations)
          if (initializer && !(ts.isIdentifier(name) && inertValue(context, initializer)))
            run(initializer);
      } else if (ts.isExportAssignment(statement)) {
        if (!inertValue(context, statement.expression)) run(statement.expression);
      } else run(statement);
    }
  }
  return load;
}
