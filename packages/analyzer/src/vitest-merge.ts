import ts from 'typescript';
import { isRendered, type ReviewedCases, type TestTarget } from '@devanalyst/core';
import { hasSyntaxErrors, validSourceSyntax } from './instrumentation.js';
import { formatAssertion, quote, vitestLocation, type Names } from './vitest-draft.js';

/** An existing test that already checks one approved case. */
interface ExistingTest {
  /** Line of its assertion. */
  line: number;
  /** Suite titles, then the test title. Absent when a title is computed at run time. */
  path?: string[];
}
export type VitestMerge =
  | { kind: 'unsupported' }
  | { kind: 'duplicate'; tests: (ExistingTest & { id: string })[] }
  | { kind: 'conflicting'; ids: string[] }
  | {
      kind: 'merge';
      addition: string;
      suite: string;
      skipped: string[];
      /** Same literal inputs, but no proven exact result. These cases remain in the addition. */
      related?: string[];
      lines: { id: string; line: number; title: string }[];
    };

// Compare only direct, literal arguments. Never evaluate expressions from a test file.
function literal(node: ts.Expression, depth = 0): string | undefined {
  if (depth > 24) return;
  if (ts.isStringLiteralLike(node)) return JSON.stringify(node.text);
  if (ts.isNumericLiteral(node)) return node.text;
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  )
    return '-' + node.operand.text;
  if (
    [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(
      node.kind,
    )
  )
    return node.getText();
  if (ts.isObjectLiteralExpression(node)) {
    const parts = [];
    for (const prop of node.properties) {
      if (
        !ts.isPropertyAssignment(prop) ||
        (!ts.isIdentifier(prop.name) && !ts.isStringLiteral(prop.name))
      )
        return;
      const value = literal(prop.initializer, depth + 1);
      if (value === undefined) return;
      parts.push(JSON.stringify(prop.name.text) + ':' + value);
    }
    return '{' + parts.join(',') + '}';
  }
  if (ts.isArrayLiteralExpression(node)) return literals(node.elements, depth + 1);
  return undefined;
}
function literals(nodes: readonly ts.Expression[], depth: number): string | undefined {
  const values = nodes.map((n) => literal(n, depth));
  if (values.every((v) => v !== undefined)) return '[' + values.join(',') + ']';
  return undefined;
}

// Return a literal expectation only when the matcher pins down one value.
// undefined and NaN are distinct from the quoted JSON strings "undefined" and "NaN".
function exactResult(name: string, args: readonly ts.Expression[]): string | undefined {
  if (!args.length) {
    if (name === 'toBeNull') return 'null';
    if (name === 'toBeUndefined') return 'undefined';
    if (name === 'toBeNaN') return 'NaN';
    return;
  }
  if (args.length !== 1) return;
  let value = args[0];
  if (name === 'toBeOneOf') {
    if (!value || !ts.isArrayLiteralExpression(value) || value.elements.length !== 1) return;
    value = value.elements[0];
  } else if (name !== 'toBe' && name !== 'toEqual' && name !== 'toStrictEqual') return;
  if (
    !value ||
    (name !== 'toStrictEqual' &&
      (ts.isArrayLiteralExpression(value) || ts.isObjectLiteralExpression(value)))
  )
    return;
  return literal(value);
}

function knownAssertions(ast: ts.SourceFile, bindings: Map<string, string>, asynchronous = false) {
  const known = new Map<string, Map<string, ExistingTest>>();
  function visit(node: ts.Node, suites: string[] | undefined) {
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return;
    const fn = bindings.get(node.expression.text);
    const callback = node.arguments[1];
    if (
      !callback ||
      (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) ||
      (ts.isFunctionExpression(callback) && callback.name) ||
      callback.parameters.length
    )
      return;
    const title = node.arguments[0];
    const path =
      suites && title && ts.isStringLiteralLike(title) ? [...suites, title.text] : undefined;
    const statements = ts.isBlock(callback.body) ? callback.body.statements : [];
    if (fn === 'describe') {
      // A local declaration can shadow an imported helper or the function under test.
      if (statements.some((item) => !ts.isExpressionStatement(item))) return;
      for (const item of statements)
        if (ts.isExpressionStatement(item)) visit(item.expression, path);
      return;
    }
    if (fn !== 'it' && fn !== 'test') return;
    const first = statements[0];
    const call = ts.isBlock(callback.body)
      ? statements.length === 1 && first && ts.isExpressionStatement(first)
        ? first.expression
        : undefined
      : callback.body;
    if (
      !call ||
      !ts.isCallExpression(call) ||
      !ts.isPropertyAccessExpression(call.expression) ||
      !ts.isIdentifier(call.expression.name) ||
      !/^to[A-Z]/.test(call.expression.name.text) ||
      ts.isOptionalChain(call)
    )
      return;
    const receiver = call.expression.expression;
    const negated = ts.isPropertyAccessExpression(receiver) && receiver.name.text === 'not';
    const expect = negated ? receiver.expression : receiver;
    if (
      !ts.isCallExpression(expect) ||
      !ts.isIdentifier(expect.expression) ||
      bindings.get(expect.expression.text) !== 'expect' ||
      ts.isOptionalChain(expect) ||
      (expect.arguments.length !== 1 &&
        !(
          expect.arguments.length === 2 &&
          expect.arguments[1] &&
          ts.isStringLiteralLike(expect.arguments[1])
        ))
    )
      return;
    const actual = expect.arguments[0];
    if (!actual || ts.isAwaitExpression(actual) !== asynchronous) return;
    const subject = ts.isAwaitExpression(actual) ? actual.expression : actual;
    if (
      !subject ||
      !ts.isCallExpression(subject) ||
      ts.isOptionalChain(subject) ||
      !ts.isIdentifier(subject.expression) ||
      bindings.get(subject.expression.text) !== 'subject'
    )
      return;
    const input = literals(subject.arguments, 0);
    if (input === undefined) return;
    const expected = negated ? undefined : exactResult(call.expression.name.text, call.arguments);
    // Empty maps represent input overlap only. A weaker check cannot veto an exact match.
    const values = known.get(input) ?? new Map<string, ExistingTest>();
    if (expected !== undefined && !values.get(expected)?.path) {
      const line = ast.getLineAndCharacterOfPosition(call.getStart(ast)).line + 1;
      values.set(expected, { line, ...(path ? { path } : {}) });
    }
    known.set(input, values);
  }
  for (const statement of ast.statements)
    if (ts.isExpressionStatement(statement)) visit(statement.expression, []);
  return known;
}

/** Produce an append-only change from the same approved rows and provider titles as the checked draft. */
export function planVitestMerge(
  original: string,
  file: string,
  target: TestTarget,
  rows: ReviewedCases,
  names: Names,
): VitestMerge {
  const { specifier, file: standard } = vitestLocation(target);
  const unsupported = { kind: 'unsupported' } as const;
  if (isRendered(target)) return unsupported;
  if (
    !['.test.ts', '.spec.ts', '.test.tsx', '.spec.tsx'].some(
      (suffix) => file === standard.slice(0, -8) + suffix,
    ) ||
    !rows.length ||
    rows.length > 12 ||
    Buffer.byteLength(original) > 256 * 1024 ||
    original.includes('\uFFFD') ||
    original.includes('\0')
  )
    return unsupported;
  const ast = ts.createSourceFile(file, original, ts.ScriptTarget.Latest, true);
  if (hasSyntaxErrors(ast)) return unsupported;
  const used = new Set<string>(),
    bindings = new Map<string, string>(),
    labels = new Set<string>();
  function scan(node: ts.Node) {
    if (ts.isIdentifier(node)) used.add(node.text);
    if (ts.isStringLiteralLike(node)) labels.add(node.text);
    ts.forEachChild(node, scan);
  }
  scan(ast);
  let vitest = false;
  for (const stmt of ast.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const from = stmt.moduleSpecifier.text;
    if (['@jest/globals', 'jest', 'node:test', 'mocha'].includes(from)) return unsupported;
    const clause = stmt.importClause;
    if (!clause || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
    if (from === 'vitest') vitest = true;
    if (!clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) continue;
    for (const binding of clause.namedBindings.elements) {
      if (binding.isTypeOnly) continue;
      const name = (binding.propertyName ?? binding.name).text;
      if (from === 'vitest' && ['it', 'test', 'describe', 'expect'].includes(name))
        bindings.set(binding.name.text, name);
      if (
        [
          specifier,
          specifier.slice(0, -3),
          specifier.slice(0, -3) + (target.source.file.endsWith('.tsx') ? '.tsx' : '.ts'),
        ].includes(from) &&
        name === target.name
      )
        bindings.set(binding.name.text, 'subject');
    }
  }
  if (!vitest && ast.statements.length) return unsupported;
  const known = knownAssertions(ast, bindings, target.async);
  const tests: (ExistingTest & { id: string })[] = [];
  const skipped: string[] = [],
    related: string[] = [],
    conflicts: string[] = [];
  const fresh = rows.filter((row) => {
    const existing = known.get(JSON.stringify(JSON.parse(row.input)));
    if (!existing) return true;
    if (!existing.size) {
      related.push(row.id);
      return true;
    }
    const found = existing.get(JSON.stringify(JSON.parse(row.expected)));
    if (existing.size === 1 && found) {
      skipped.push(row.id);
      tests.push({ id: row.id, ...found });
    } else conflicts.push(row.id);
    return false;
  });
  if (conflicts.length) return { kind: 'conflicting', ids: conflicts };
  if (!fresh.length) return { kind: 'duplicate', tests };

  // Preserve the existing file byte-for-byte, including comments, aliases, BOM and line endings.
  const imports = new Map<string, string[]>();
  function bind(role: string) {
    for (const [local, name] of bindings)
      if (name === role || (role === 'it' && name === 'test')) return local;
    const from = role === 'subject' ? specifier : 'vitest',
      name = role === 'subject' ? target.name : role;
    let local = role;
    for (let i = 1; used.has(local); i++) local = role + i;
    used.add(local);
    const parts = imports.get(from) ?? [];
    parts.push(name === local ? name : name + ' as ' + local);
    imports.set(from, parts);
    return local;
  }
  const describe = bind('describe'),
    expect = bind('expect'),
    it = bind('it'),
    subject = bind('subject');
  const base = 'DevAnalyst · ' + target.name + ' · ' + names.suite;
  let suite = base;
  for (let i = 2; labels.has(suite); i++) suite = base + ' (' + i + ')';
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const prefix = original.length ? (original.endsWith('\n') ? '' : eol) + eol : '';
  const firstLine =
    ast.getLineAndCharacterOfPosition(original.length).line + prefix.split('\n').length;
  function render(compact: boolean) {
    const parts = [...imports].map(
      ([from, names]) => 'import { ' + names.join(', ') + ' } from ' + quote(from) + ';',
    );
    if (parts.length) parts.push('');
    parts.push(describe + '(' + quote(suite) + ', () => {');
    const lines = [];
    for (const row of fresh) {
      const name = names.cases.find((n) => n.id === row.id);
      if (!name) return unsupported;
      const title = row.id + ' · ' + name.title;
      parts.push(
        '  ' + it + '(' + quote(title) + ', ' + (target.async ? 'async ' : '') + '() => {',
      );
      lines.push({ id: row.id, line: firstLine + parts.length, title });
      parts.push(
        ...('    ' + formatAssertion(row, expect, subject, compact, target.async)).split('\n'),
        '  });',
      );
    }
    parts.push('});', '');
    return { kind: 'merge' as const, addition: prefix + parts.join(eol), lines };
  }
  let rendered = render(false);
  if (rendered.kind !== 'merge') return unsupported;
  if (Buffer.byteLength(original + rendered.addition) > 256 * 1024) rendered = render(true);
  if (rendered.kind !== 'merge') return unsupported;
  const { addition, lines } = rendered;
  if (
    Buffer.byteLength(original + addition) > 256 * 1024 ||
    !validSourceSyntax(file, original + addition)
  )
    return unsupported;
  return { kind: 'merge', addition, suite, skipped, lines, ...(related.length ? { related } : {}) };
}
