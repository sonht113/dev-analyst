import ts from 'typescript';
import type { SemanticModel } from './semantic.js';
import type { Evidence } from '@devanalyst/core';
import { evidenceOf, sourceOf, textOf } from './syntax.js';

/** Find lexical declarations, without executing getters, calls or resolving current values. */
function lexicalDeclarations(model: SemanticModel, expression: ts.Node): ts.Node[] {
  const bindings = new Set<ts.Node>();
  const stack = [expression];
  let visited = 0;
  while (stack.length && visited++ < 100 && bindings.size < 4) {
    model.budget.check();
    const node = stack.pop();
    if (!node) break;
    if (ts.isIdentifier(node)) {
      const symbol = model.symbol(node);
      const declaration = symbol ? model.canonical(symbol).valueDeclaration : undefined;
      if (declaration && model.project.files.has(sourceOf(declaration).file)) {
        let origin: ts.Node = declaration;
        if (ts.isBindingElement(origin)) {
          while (origin.parent && !ts.isVariableDeclaration(origin) && !ts.isParameter(origin))
            origin = origin.parent;
        }
        if (ts.isVariableDeclaration(origin) || ts.isParameter(origin)) bindings.add(origin);
      }
    }
    ts.forEachChild(node, (child) => {
      stack.push(child);
    });
  }
  return [...bindings];
}
export function valueBindings(model: SemanticModel, expression: ts.Node): string[] {
  return [
    ...new Set(lexicalDeclarations(model, expression).map((node) => textOf(node).slice(0, 240))),
  ];
}
/**
 * Computed variables of the expression's own file, whole, so each can be checked against its source.
 * Parameters are left out: they name an input without saying how it is produced.
 */
export function declarationsOf(
  model: SemanticModel,
  expression: ts.Node,
): { declarations?: Evidence[] } {
  const file = sourceOf(expression).file;
  const declarations = lexicalDeclarations(model, expression)
    .filter(
      (node) =>
        ts.isVariableDeclaration(node) &&
        !!node.initializer &&
        sourceOf(node).file === file &&
        textOf(node).length <= 240,
    )
    .map(evidenceOf);
  return declarations.length ? { declarations } : {};
}
