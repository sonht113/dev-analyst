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
type ApprovedTest = ExistingTest & { id: string };
/** One generated test whose expectation changes. Its input and every other test stay as they are. */
interface TestUpdate {
  id: string;
  line: number;
  before: string;
  after: string;
}
export type VitestMerge =
  | { kind: 'unsupported' }
  | { kind: 'duplicate'; tests: ApprovedTest[] }
  | { kind: 'conflicting'; ids: string[] }
  | {
      kind: 'merge';
      /** The complete file after this change. */
      content: string;
      /** New tests at the end of the file. Empty when only existing tests change. */
      addition: string;
      suite: string;
      updates: TestUpdate[];
      /** Approved cases that live in existing tests: the updated and the skipped ones. */
      tests: ApprovedTest[];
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

interface KnownTest extends ExistingTest {
  /** Only for a test that DevAnalyst generated: where its title and its matcher are. */
  generated?: { id: string; title: ts.StringLiteralLike; matcher: { start: number; end: number } };
}
/** Exact results for one input, and how many tests state one. Weaker checks are not counted. */
interface KnownInput {
  results: Map<string, KnownTest>;
  exact: number;
}
const generatedTitle = /^([RM][1-9]\d{0,5}) · /;

function knownAssertions(ast: ts.SourceFile, bindings: Map<string, string>, asynchronous = false) {
  const known = new Map<string, KnownInput>();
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
    // No results means input overlap only. A weaker check cannot veto an exact match.
    const found = known.get(input) ?? { results: new Map<string, KnownTest>(), exact: 0 };
    known.set(input, found);
    if (expected === undefined) return;
    found.exact++;
    if (found.results.get(expected)?.path) return;
    const id =
      path && title && ts.isStringLiteralLike(title) && generatedTitle.exec(title.text)?.[1];
    found.results.set(expected, {
      line: ast.getLineAndCharacterOfPosition(call.getStart(ast)).line + 1,
      ...(path ? { path } : {}),
      ...(id
        ? {
            generated: {
              id,
              title,
              matcher: { start: call.expression.name.getStart(ast), end: call.end },
            },
          }
        : {}),
    });
  }
  for (const statement of ast.statements)
    if (ts.isExpressionStatement(statement)) visit(statement.expression, []);
  return known;
}

/** Keep the quotes that the file already uses. */
function quoteLike(value: unknown, sample: string) {
  const text = quote(value);
  return typeof value === 'string' && sample.startsWith("'")
    ? "'" + text.slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'") + "'"
    : text;
}

/**
 * Change an existing test file from the same approved rows and provider titles as the checked
 * draft. New cases go to the end. A generated test gets the new expectation of its own input.
 * Tests written by hand are never edited.
 */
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
  const skipped: string[] = [],
    related: string[] = [],
    conflicts: string[] = [];
  const edits: { start: number; end: number; text: string }[] = [];
  const updates: TestUpdate[] = [];
  const fresh = rows.filter((row) => {
    const existing = known.get(JSON.stringify(JSON.parse(row.input)));
    if (!existing) return true;
    if (!existing.exact) {
      related.push(row.id);
      return true;
    }
    const value: unknown = JSON.parse(row.expected);
    const [only] = existing.results.values();
    const name = names.cases.find((item) => item.id === row.id);
    if (existing.results.size === 1 && existing.results.has(JSON.stringify(value)))
      skipped.push(row.id);
    else if (existing.exact === 1 && only?.generated && name) {
      const { id, title, matcher } = only.generated;
      const style = title.getText(ast);
      const changes = [
        {
          start: title.getStart(ast),
          end: title.end,
          text: quoteLike(id + ' · ' + name.title, style),
        },
        {
          ...matcher,
          text:
            (value !== null && typeof value === 'object' ? 'toStrictEqual' : 'toBe') +
            '(' +
            quoteLike(value, style) +
            ')',
        },
      ];
      const show = (texts: string[]) => texts.map((text) => text.replace(/\s+/g, ' ')).join(' → ');
      edits.push(...changes);
      updates.push({
        id: row.id,
        line: only.line,
        before: show(changes.map(({ start, end }) => original.slice(start, end))),
        after: show(changes.map(({ text }) => text)),
      });
    } else conflicts.push(row.id);
    return false;
  });
  if (conflicts.length) return { kind: 'conflicting', ids: conflicts };
  let edited = original;
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start))
    edited = edited.slice(0, start) + text + edited.slice(end);
  const after = edits.length
    ? ts.createSourceFile(file, edited, ts.ScriptTarget.Latest, true)
    : ast;
  // Read the result again, so a run is matched against the titles that are really in the file.
  const results = edits.length ? knownAssertions(after, bindings, target.async) : known;
  const tests: ApprovedTest[] = [];
  for (const row of rows) {
    if (fresh.includes(row)) continue;
    const found = results
      .get(JSON.stringify(JSON.parse(row.input)))
      ?.results.get(JSON.stringify(JSON.parse(row.expected)));
    if (!found) return unsupported;
    const { line, path } = found;
    tests.push({ id: row.id, line, ...(path ? { path } : {}) });
  }
  if (!fresh.length && !updates.length) return { kind: 'duplicate', tests };
  if (!fresh.length)
    return Buffer.byteLength(edited) > 256 * 1024 || !validSourceSyntax(file, edited)
      ? unsupported
      : {
          kind: 'merge',
          content: edited,
          addition: '',
          suite: '',
          updates,
          tests,
          skipped,
          lines: [],
        };

  // Outside those expectations, preserve the file byte-for-byte: comments, aliases, BOM, line ends.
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
    after.getLineAndCharacterOfPosition(edited.length).line + prefix.split('\n').length;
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
  if (Buffer.byteLength(edited + rendered.addition) > 256 * 1024) rendered = render(true);
  if (rendered.kind !== 'merge') return unsupported;
  const { addition, lines } = rendered;
  const content = edited + addition;
  if (Buffer.byteLength(content) > 256 * 1024 || !validSourceSyntax(file, content))
    return unsupported;
  return {
    kind: 'merge',
    content,
    addition,
    suite,
    updates,
    tests,
    skipped,
    lines,
    ...(related.length ? { related } : {}),
  };
}
