import ts from 'typescript';
import { posix } from 'node:path';
import { DevAnalystError, type ReviewedCases, type TestTarget } from '@devanalyst/core';

export type Names = { suite: string; cases: readonly { id: string; title: string }[] };
function invalid(): never {
  throw new DevAnalystError('AI_INVALID_OUTPUT', 'The draft failed its structural checks.');
}
export function quote(value: unknown, indent?: number) {
  const json = JSON.stringify(value, null, indent);
  if (json === undefined) invalid();
  return json.replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function vitestLocation(target: TestTarget) {
  const file = target.source.file;
  if (
    target.kind !== 'unit' ||
    !/\.(?:ts|tsx)$/.test(file) ||
    /\.d\.ts$|\.(?:test|spec)\.tsx?$/.test(file) ||
    !/^[A-Za-z_$][\w$]*$/.test(target.name)
  )
    invalid();
  const stem = posix.basename(file).replace(/\.tsx?$/, '');
  if (!stem || /[?#\\]/.test(stem)) invalid();
  const output = file.replace(/\.tsx?$/, '.test.ts');
  const specifier = './' + stem + '.js';
  // The declaration was checked for a named export in the worker. Resolve the
  // generated relative import in a closed host with only that exact module.
  const resolved = ts.resolveModuleName(
    specifier,
    '/' + output,
    { moduleResolution: ts.ModuleResolutionKind.Bundler },
    {
      fileExists: (path) => path === '/' + file,
      readFile: () => undefined,
    },
  ).resolvedModule;
  if (resolved?.resolvedFileName !== '/' + file) invalid();
  return { file: output, specifier };
}
export function formatAssertion(
  row: ReviewedCases[number],
  expect = 'expect',
  subject = 'subject',
  compact = false,
) {
  const args: unknown = JSON.parse(row.input);
  if (!Array.isArray(args)) invalid();
  const start = expect + '(' + subject + '(';
  const end = ')).toBe(' + quote(JSON.parse(row.expected)) + ');';
  const inline = start + args.map((value) => quote(value)).join(', ') + end;
  if (compact || inline.length <= 88 || !args.some((value) => value && typeof value === 'object'))
    return inline;
  // Strip the outer argument-list brackets, preserving nested arrays and quoted strings.
  return start + quote(args, 2).slice(1, -1).replaceAll('\n', '\n    ') + end;
}

/** Validate the entire program, including imports, block structure and exact data literals. */
export function verifyVitestDraft(
  code: string,
  target: TestTarget,
  rows: ReviewedCases,
  names: Names,
) {
  const { file, specifier } = vitestLocation(target);
  if (Buffer.byteLength(code) > 32768 || !rows.length || rows.length > 12) invalid();
  const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const diagnostics = ts.transpileModule(code, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).diagnostics;
  if (diagnostics?.length) invalid();
  const [runner, subject, suite] = ast.statements;
  if (
    ast.statements.length !== 3 ||
    !runner ||
    !subject ||
    !suite ||
    !ts.isImportDeclaration(runner) ||
    runner.getText() !== "import { describe, expect, it } from 'vitest';" ||
    !ts.isImportDeclaration(subject) ||
    subject.getText() !== 'import { ' + target.name + ' as subject } from ' + quote(specifier) + ';'
  )
    invalid();
  function body(stmt: ts.Statement, fn: string, label: string) {
    if (!ts.isExpressionStatement(stmt) || !ts.isCallExpression(stmt.expression)) invalid();
    const call = stmt.expression;
    const [title, callback] = call.arguments;
    if (
      !ts.isIdentifier(call.expression) ||
      call.expression.text !== fn ||
      call.questionDotToken ||
      call.typeArguments ||
      call.arguments.length !== 2 ||
      !title ||
      !ts.isStringLiteral(title) ||
      title.text !== label ||
      !callback ||
      !ts.isArrowFunction(callback) ||
      callback.modifiers?.length ||
      callback.parameters.length ||
      !ts.isBlock(callback.body)
    )
      invalid();
    return callback.body.statements;
  }
  const entries = body(suite, 'describe', names.suite);
  if (entries.length !== rows.length || names.cases.length !== rows.length) invalid();
  return rows.map((row, i) => {
    const entry = entries[i],
      name = names.cases.find((n) => n.id === row.id);
    if (!entry || !name) invalid();
    const statements = body(entry, 'it', row.id + ' · ' + name.title);
    const assertion = statements[0];
    if (
      statements.length !== 1 ||
      !assertion ||
      !ts.isExpressionStatement(assertion) ||
      (assertion.getText() !== formatAssertion(row) &&
        assertion.getText() !== formatAssertion(row, 'expect', 'subject', true))
    )
      invalid();
    return { id: row.id, line: ast.getLineAndCharacterOfPosition(assertion.getStart()).line + 1 };
  });
}

export function buildVitestDraft(target: TestTarget, rows: ReviewedCases, names: Names) {
  const { file, specifier } = vitestLocation(target);
  function render(compact: boolean) {
    const parts = [
      "import { describe, expect, it } from 'vitest';",
      'import { ' + target.name + ' as subject } from ' + quote(specifier) + ';',
      '',
      'describe(' + quote(names.suite) + ', () => {',
    ];
    for (const row of rows) {
      const name = names.cases.find((item) => item.id === row.id);
      if (!name) invalid();
      parts.push(
        '  it(' + quote(row.id + ' · ' + name.title) + ', () => {',
        '    ' + formatAssertion(row, 'expect', 'subject', compact),
        '  });',
      );
    }
    return [...parts, '});', ''].join('\n');
  }
  const formatted = render(false);
  const code = Buffer.byteLength(formatted) > 32768 ? render(true) : formatted;
  return { file, code, lines: verifyVitestDraft(code, target, rows, names) };
}
