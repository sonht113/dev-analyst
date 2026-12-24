import ts from 'typescript';

/** Names required from a dependency. Null requests the whole module. */
export function importedNames(node: ts.Node): string[] | null {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (!clause) return null;
    const names = clause.name ? ['default'] : [];
    if (clause.namedBindings) {
      if (!ts.isNamedImports(clause.namedBindings)) return null;
      for (const item of clause.namedBindings.elements)
        names.push((item.propertyName ?? item.name).text);
    }
    return names.length ? names : null;
  }
  if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause))
    return node.exportClause.elements.map((item) => (item.propertyName ?? item.name).text);
  return null;
}

/** Map public exports to their original names, including aliases and grouped imports.
 * Leave executable modules, side-effect imports and export stars intact. */
export type Bindings = Map<string, string[]>;
export function barrelEdges(file: ts.SourceFile, budget: { check(): void }) {
  if (file.statements.length > 256) return null;
  const declarations = new Map<string, ts.TypeAliasDeclaration | ts.InterfaceDeclaration>();
  const edges = new Map<ts.Node, Bindings>();
  const locals = new Map<string, { node: ts.Node; original: string }>();
  for (const node of file.statements) {
    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause))
      continue;
    if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) {
      if (
        declarations.has(node.name.text) ||
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
      )
        return null;
      declarations.set(node.name.text, node);
      continue;
    }
    if (!ts.isImportDeclaration(node) || !node.importClause) return null;
    if (node.importClause.phaseModifier === ts.SyntaxKind.TypeKeyword) edges.set(node, new Map());
    const { name, namedBindings } = node.importClause;
    if (name) locals.set(name.text, { node, original: 'default' });
    if (namedBindings) {
      if (!ts.isNamedImports(namedBindings)) return null;
      for (const binding of namedBindings.elements)
        locals.set(binding.name.text, {
          node,
          original: (binding.propertyName ?? binding.name).text,
        });
    }
  }
  for (const node of file.statements) {
    if (
      !ts.isExportDeclaration(node) ||
      !node.exportClause ||
      !ts.isNamedExports(node.exportClause)
    )
      continue;
    for (const binding of node.exportClause.elements) {
      const name = (binding.propertyName ?? binding.name).text;
      const edge = node.moduleSpecifier ? { node, original: name } : locals.get(name);
      if (!edge) return null;
      const names = edges.get(edge.node) ?? new Map<string, string[]>();
      names.set(binding.name.text, [edge.original]);
      edges.set(edge.node, names);
    }
  }
  if (!edges.size) return null;
  // Include imports used by a locally declared type, even through another
  // alias. Over-approximate by counting all identifiers, including keys.
  let work = 0;
  const references = new Map<string, Set<string>>();
  for (const [name, decl] of declarations) {
    const refs = new Set<string>();
    const stack: ts.Node[] = [decl];
    while (stack.length) {
      const node = stack.pop();
      if (!node || ++work > 16384) return null;
      budget.check();
      if (ts.isIdentifier(node) && (locals.has(node.text) || declarations.has(node.text)))
        refs.add(node.text);
      ts.forEachChild(node, (child) => {
        stack.push(child);
      });
    }
    references.set(name, refs);
  }
  for (const name of declarations.keys()) {
    const pending = new Set([name]);
    for (const key of pending) {
      if (++work > 16384) return null;
      for (const ref of references.get(key) ?? []) pending.add(ref);
      const imported = locals.get(key);
      if (imported) {
        const bindings = edges.get(imported.node);
        const names = bindings?.get(name) ?? [];
        names.push(imported.original);
        bindings?.set(name, names);
      }
    }
  }
  return edges;
}
