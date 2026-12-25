import ts from 'typescript';
import type { SourceDefinition } from '@devanalyst/core';
import { maxUsages, type ComponentTracer } from './component-trace.js';
import { callable } from './purity.js';
import { sourceOf, unwrap } from './syntax.js';
import { isPrivateElement } from './component-text.js';

function runs(node: ts.Node): boolean {
  return (
    ts.isFunctionDeclaration(node) ||
    (ts.isVariableDeclaration(node) && !!node.initializer && callable(unwrap(node.initializer)))
  );
}
// Only examine controls, existing preview blocks and declarations reachable from
// them. No second program, import resolution, source read or textual name search.
export function collectDefinitions(
  tracer: ComponentTracer,
  roots: ReadonlySet<ts.Node>,
  privateAncestor: (node: ts.Node) => boolean,
) {
  const { model } = tracer;
  const byFile: Record<string, SourceDefinition[]> = {};
  const seen = new Set<ts.Node>();
  let count = 0;
  const full = () => count >= 4096 || seen.size >= 50000;
  function visit(node: ts.Node, depth: number): void {
    if (full() || seen.has(node) || depth > 96 || ts.isTypeNode(node) || isPrivateElement(node))
      return;
    model.budget.check();
    seen.add(node);
    if (ts.isIdentifier(node)) resolve(node, depth);
    else ts.forEachChild(node, (child) => visit(child, depth + 1));
  }
  function resolve(node: ts.Identifier, depth: number) {
    const parent = node.parent;
    if (
      node.getWidth() > 160 ||
      ts.isJsxClosingElement(parent) ||
      ((ts.isJsxOpeningElement(parent) || ts.isJsxSelfClosingElement(parent)) &&
        parent.tagName === node) ||
      ('name' in parent &&
        parent.name === node &&
        !ts.isPropertyAccessExpression(parent) &&
        !ts.isShorthandPropertyAssignment(parent))
    )
      return;
    const token = sourceOf(node);
    function add(
      name: ts.Node,
      scope: ts.Node,
      kind: SourceDefinition['kind'],
      site?: SourceDefinition['site'],
      spread = false,
    ) {
      if (full() || name === node || privateAncestor(scope)) return;
      const target = sourceOf(name);
      if (!model.project.hashes[target.file] || !model.project.hashes[token.file]) return;
      const edge: SourceDefinition = {
        token,
        target,
        scope: sourceOf(scope),
        kind,
        ...(site ? { site } : {}),
        ...(spread ? { spread: true as const } : {}),
        ...(runs(name.parent) ? { callable: true as const } : {}),
      };
      (byFile[token.file] ??= []).push(edge);
      count++;
      visit(scope, depth + 1);
    }
    const spread = ts.isJsxSpreadAttribute(parent) ? parent : undefined;
    const rest = spread && tracer.restOf(node);
    if (rest) {
      const sites = tracer.usages.get(rest.component) ?? [];
      if (sites.length >= maxUsages) return;
      // Attributes written after the spread replace what the caller passed.
      const attributes = spread.parent.properties;
      const later = new Set(
        attributes
          .slice(attributes.findIndex((item) => item === spread) + 1)
          .flatMap((item) => (ts.isJsxAttribute(item) ? [item.name.getText()] : [])),
      );
      for (const site of sites) {
        if (privateAncestor(site.element)) continue;
        for (const [name, { attribute }] of site.props) {
          if (rest.taken.has(name) || later.has(name) || name === 'key' || name === 'ref') continue;
          const mount = {
            owner: tracer.referenceOf(rest.component),
            mount: sourceOf(site.element),
            ambiguous: sites.length > 1,
          };
          add(attribute.name, attribute, 'prop', mount, true);
        }
      }
      return;
    }
    const member = ts.isPropertyAccessExpression(parent) && parent.name === node;
    const prop = tracer.propOf(member ? parent : node);
    if (prop) {
      const owner = prop.component.fn?.parameters[0]?.name;
      if (!owner || (member ? !ts.isIdentifier(owner) : !ts.isObjectBindingPattern(owner))) return;
      const sites = tracer.usages.get(prop.component) ?? [];
      if (sites.length >= maxUsages) return;
      for (const site of sites) {
        const binding = site.props.get(prop.name);
        if (!binding || privateAncestor(site.element)) continue;
        add(binding.attribute.name, binding.attribute, 'prop', {
          owner: tracer.referenceOf(prop.component),
          mount: sourceOf(site.element),
          ambiguous: sites.length > 1,
        });
      }
      return;
    }
    if (member) return;
    const symbol = model.valueSymbol(node);
    if (!symbol || model.mutated.has(symbol)) return;
    const canonical = model.canonical(symbol);
    if (model.mutated.has(canonical) || canonical.declarations?.length !== 1) return;
    const decl = canonical.declarations[0];
    if (!decl || model.components.has(decl)) return;
    if (ts.isBindingElement(decl) && ts.isArrayBindingPattern(decl.parent)) {
      const variable = decl.parent.parent;
      if (
        ts.isVariableDeclaration(variable) &&
        model.constant(variable) &&
        variable.initializer &&
        ts.isCallExpression(variable.initializer) &&
        ['useState', 'useReducer'].includes(model.reactCall(variable.initializer) ?? '')
      ) {
        add(decl.name, variable, 'local');
      }
      return;
    }
    const imported = canonical !== symbol;
    if (imported) {
      const binding = symbol.declarations?.[0];
      if (!binding || !(ts.isImportSpecifier(binding) || ts.isImportClause(binding))) return;
      const clause = ts.isImportSpecifier(binding) ? binding.parent.parent : binding;
      if (
        clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
        (ts.isImportSpecifier(binding) && binding.isTypeOnly)
      )
        return;
    }
    if (!imported && decl.getSourceFile() !== node.getSourceFile()) return;
    if (ts.isFunctionDeclaration(decl) && decl.name && decl.body)
      add(decl.name, decl, imported ? 'import' : 'function');
    else if (
      ts.isVariableDeclaration(decl) &&
      ts.isIdentifier(decl.name) &&
      decl.initializer &&
      model.constant(decl)
    ) {
      if (model.components.has(decl.initializer)) return;
      const stmt = decl.parent.parent;
      add(
        decl.name,
        ts.isVariableStatement(stmt) && stmt.declarationList.declarations.length === 1
          ? stmt
          : decl,
        imported ? 'import' : 'local',
      );
    }
  }
  for (const root of roots) {
    if (full()) break;
    if (!privateAncestor(root)) visit(root, 0);
  }
  return byFile;
}
