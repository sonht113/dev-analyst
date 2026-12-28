import ts from 'typescript';
import { posix } from 'node:path';
import { callSummary, endpointMocks } from './api-mocks.js';
import { formDraft } from './form-draft.js';
import {
  DevAnalystError,
  isRendered,
  type ReviewedCases,
  type TestTarget,
  type TestDraftIntent,
} from '@devanalyst/core';

export type Names = {
  runner?: 'jest';
  environment?: NonNullable<Extract<TestDraftIntent, { action: 'preview' }>['local']>;
  suite: string;
  cases: readonly { id: string; title: string }[];
};
function invalid(): never {
  throw new DevAnalystError('AI_INVALID_OUTPUT', 'The draft failed its structural checks.');
}
export function quote(value: unknown, indent?: number) {
  const json = JSON.stringify(value, null, indent);
  if (json === undefined) invalid();
  return json.replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function runnerImport(names: Names) {
  return names.runner === 'jest'
    ? "import { describe, expect, it } from '@jest/globals';"
    : "import { describe, expect, it } from 'vitest';";
}
export function vitestLocation(target: TestTarget, runner?: 'jest') {
  if (runner && target.kind !== 'unit') invalid();
  const file = target.source.file;
  if (
    (target.kind !== 'unit' && !(target.kind === 'component' && isRendered(target))) ||
    !/\.(?:ts|tsx)$/.test(file) ||
    /\.d\.ts$|\.(?:test|spec)\.tsx?$/.test(file) ||
    !/^[A-Za-z_$][\w$]*$/.test(target.name)
  )
    invalid();
  const stem = posix.basename(file).replace(/\.tsx?$/, '');
  if (!stem || /[?#\\]/.test(stem)) invalid();
  const output = file.replace(
    /\.tsx?$/,
    isRendered(target) ? '.component.test.ts' : runner ? '.jest.test.ts' : '.test.ts',
  );
  const specifier = './' + stem + '.js';
  // The declaration was checked for its export in the worker. Resolve the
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
  asynchronous = false,
) {
  const args: unknown = JSON.parse(row.input);
  if (!Array.isArray(args)) invalid();
  const start = expect + '(' + (asynchronous ? 'await ' : '') + subject + '(';
  const value: unknown = JSON.parse(row.expected);
  const matcher = value !== null && typeof value === 'object' ? 'toStrictEqual' : 'toBe';
  const end = ')).' + matcher + '(' + quote(value) + ');';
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
  const { file, specifier } = vitestLocation(target, names.runner);
  if (Buffer.byteLength(code) > 32768 || !rows.length || rows.length > 12) invalid();
  const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const diagnostics = ts.transpileModule(code, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).diagnostics;
  if (diagnostics?.length) invalid();
  if (isRendered(target)) {
    const checked = renderedDraft(target, rows, names);
    if (checked.code !== code) invalid();
    return checked.lines;
  }
  const [runner, subject, suite] = ast.statements;
  if (
    ast.statements.length !== 3 ||
    !runner ||
    !subject ||
    !suite ||
    !ts.isImportDeclaration(runner) ||
    runner.getText() !== runnerImport(names) ||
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
      (fn === 'it' && target.async
        ? callback.modifiers?.length !== 1 ||
          callback.modifiers[0]?.kind !== ts.SyntaxKind.AsyncKeyword
        : !!callback.modifiers?.length) ||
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
      (assertion.getText() !== formatAssertion(row, 'expect', 'subject', false, target.async) &&
        assertion.getText() !== formatAssertion(row, 'expect', 'subject', true, target.async))
    )
      invalid();
    return { id: row.id, line: ast.getLineAndCharacterOfPosition(assertion.getStart()).line + 1 };
  });
}

function mockSetup(env: Names['environment']) {
  if (!env?.fetch && !env?.axios) return [];
  if (env.endpoints) return endpointMocks(env, env.endpoints, quote);
  const reply = {
    empty: { status: 200, body: {} },
    list: { status: 200, body: { items: [{ id: 1, name: 'Sample' }], total: 1 } },
    unauthorized: { status: 401, body: { message: 'Unauthorized' } },
    invalid: { status: 422, body: { message: 'Invalid input' } },
    serverError: { status: 500, body: { message: 'Server error' } },
    offline: { status: 0, body: {} },
  }[env.response ?? 'empty'];
  if (!reply) invalid();
  const { status, body } = reply;
  const json = quote(body);
  const parts: string[] = [];
  if (env.fetch)
    parts.push(
      '',
      'vi.hoisted(() => {',
      "  vi.stubGlobal('fetch', vi.fn(async () => {",
      status
        ? '    return Response.json(' + json + ', { status: ' + status + ' });'
        : "    throw new TypeError('Failed to fetch');",
      '  }));',
      '});',
      'afterAll(() => { vi.unstubAllGlobals(); });',
    );
  if (env.axios)
    parts.push(
      '',
      "vi.mock('axios', () => {",
      '  const request = vi.fn(async () => {',
      ...(status
        ? [
            '    const response = { data: ' + json + ', status: ' + status + ' };',
            status >= 400
              ? "    throw Object.assign(new Error('HTTP " +
                status +
                "'), { isAxiosError: true, response });"
              : '    return response;',
          ]
        : [
            "    throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });",
          ]),
      '  });',
      '  const api = Object.assign(request, {',
      '    request, get: request, post: request, put: request, patch: request, delete: request,',
      "    create: vi.fn(), isAxiosError: (error: unknown) => error instanceof Error && 'isAxiosError' in error,",
      '  });',
      '  api.create.mockReturnValue(api);',
      '  return { default: api, isAxiosError: api.isAxiosError };',
      '});',
    );
  return parts;
}

function renderedDraft(target: TestTarget, rows: ReviewedCases, names: Names) {
  const { specifier } = vitestLocation(target);
  if (target.renderForm) {
    if (Object.keys(names.environment ?? {}).length) invalid();
    return formDraft(target, specifier, rows, names, quote);
  }
  if (names.cases.length !== rows.length) invalid();
  const env = names.environment;
  const endpoints = env?.endpoints;
  const attempts = env?.attempts ?? 1;
  if ((endpoints && !env.fetch && !env.axios) || (!endpoints && (env?.attempts || env?.callbacks)))
    invalid();
  const kind = target.renderControl ?? 'button';
  const event = kind === 'button' ? 'onClick' : kind === 'submit' ? 'onSubmit' : 'onChange';
  const element = kind === 'button' || kind === 'submit' ? 'button' : 'input';
  const interact =
    kind === 'text'
      ? [
          "      expect(control.type).toBe('text');",
          '      if (!control.disabled) {',
          "        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;",
          "        if (!set) throw new Error('Input setter unavailable');",
          attempts > 1
            ? "        set.call(control, 'Sample input ' + attempt);"
            : "        set.call(control, 'Sample input');",
          "        control.dispatchEvent(new Event('input', { bubbles: true }));",
          '      }',
        ]
      : [
          ...(kind === 'checkbox' ? ["      expect(control.type).toBe('checkbox');"] : []),
          ...(kind === 'submit'
            ? [
                "      expect(control.type).toBe('submit');",
                '      expect(control.form).not.toBeNull();',
              ]
            : []),
          '      control.click();',
        ];
  const imports: string[] = [];
  const setup: string[] = [];
  let tree = 'subject';
  const wrap: string[] = [];
  if (env?.router) {
    imports.push("import { MemoryRouter } from 'react-router-dom';");
    wrap.push(
      "      const routed = createElement(MemoryRouter, { initialEntries: ['/'] }, " + tree + ');',
    );
    tree = 'routed';
  }
  if (env?.redux) {
    imports.push(
      "import { configureStore } from '@reduxjs/toolkit';",
      "import { Provider } from 'react-redux';",
    );
    setup.push('    const store = configureStore({ reducer: (state = {}) => state });');
    wrap.push(
      '      const connected = createElement(Provider, { store, children: ' + tree + ' });',
    );
    tree = 'connected';
  }
  if (env?.query) {
    imports.push("import { QueryClient, QueryClientProvider } from '@tanstack/react-query';");
    setup.push(
      '    const client = new QueryClient({',
      '      defaultOptions: { queries: { retry: ' +
        (env.retry ? env.retry + ', retryDelay: 0' : 'false') +
        ' }, mutations: { retry: false } },',
      '    });',
    );
    wrap.push(
      '      const provided = createElement(QueryClientProvider, { client }, ' + tree + ');',
    );
    tree = 'provided';
  }
  const parts = [
    '// @vitest-environment jsdom',
    "import { describe, expect, it, vi } from 'vitest';",
    "import { createElement } from 'react';",
    "import { flushSync } from 'react-dom';",
    "import { createRoot } from 'react-dom/client';",
    ...imports,
    ...(env?.fetch || endpoints ? ["import { afterAll } from 'vitest';"] : []),
    'import { ' + target.name + ' as Subject } from ' + quote(specifier) + ';',
    ...mockSetup(env),
    '',
    'describe(' + quote(names.suite) + ', () => {',
  ];
  const lines = [];
  for (const row of rows) {
    const title = names.cases.find((n) => n.id === row.id);
    if (
      !title ||
      !['[true]', '[false]'].includes(row.input) ||
      !['true', 'false'].includes(row.expected)
    )
      invalid();
    const disabled = row.input === '[true]';
    parts.push(
      '  it(' +
        quote(row.id + ' · ' + title.title) +
        ', ' +
        (endpoints ? 'async ' : '') +
        '() => {',
      ...(endpoints ? ['    api.reset();'] : []),
      "    const host = document.createElement('div');",
      '    document.body.append(host);',
      '    const root = createRoot(host);',
      kind === 'submit'
        ? '    const onSubmit = vi.fn((event: { preventDefault(): void }) => event.preventDefault());'
        : '    const ' + event + ' = vi.fn();',
      ...setup,
      '    try {',
      '      const props = { disabled: ' + disabled + ', ' + event + ", children: 'Test' };",
      '      const subject = createElement(Subject, props);',
      ...wrap,
      '      flushSync(() => root.render(' + tree + '));',
    );
    const steps = [
      "      const control = host.querySelector('" + element + "');",
      "      if (!control) throw new Error('Expected a " + element + "');",
      '      expect(control.disabled).toBe(' + disabled + ');',
      ...interact,
    ];
    if (endpoints) {
      const expected = endpoints.map((item) => item.calls[disabled ? 'disabled' : 'enabled']);
      parts.push(
        '      await api.settled();',
        ...(attempts > 1
          ? [
              '      for (let attempt = 1; attempt <= ' + attempts + '; attempt++) {',
              ...[...steps, '      await api.settled();'].map((line) => '  ' + line),
              '      }',
            ]
          : steps),
        '      await api.settled(' + quote(expected) + ');',
        '      expect(api.unexpected()).toEqual([]);',
        '      expect(api.calls()).toEqual([',
        ...callSummary(endpoints, disabled).map((line) => '        ' + quote(line) + ','),
        '      ]);',
      );
    } else parts.push(...steps);
    lines.push({ id: row.id, line: parts.length + 1 });
    parts.push(
      '      expect(' +
        event +
        ').toHaveBeenCalledTimes(' +
        (row.expected === 'true' ? (env?.callbacks ?? 1) : 0) +
        ');',
      '    } finally {',
      '      root.unmount();',
      ...(env?.query ? ['      client.clear();'] : []),
      '      host.remove();',
      '    }',
      endpoints ? '  }, 15000);' : '  });',
    );
  }
  return { code: [...parts, '});', ''].join('\n'), lines };
}
export function buildVitestDraft(target: TestTarget, rows: ReviewedCases, names: Names) {
  const { file, specifier } = vitestLocation(target, names.runner);
  if (isRendered(target)) {
    const { code } = renderedDraft(target, rows, names);
    return { file, code, lines: verifyVitestDraft(code, target, rows, names) };
  }
  function render(compact: boolean) {
    const parts = [
      runnerImport(names),
      'import { ' + target.name + ' as subject } from ' + quote(specifier) + ';',
      '',
      'describe(' + quote(names.suite) + ', () => {',
    ];
    for (const row of rows) {
      const name = names.cases.find((item) => item.id === row.id);
      if (!name) invalid();
      parts.push(
        '  it(' +
          quote(row.id + ' · ' + name.title) +
          ', ' +
          (target.async ? 'async ' : '') +
          '() => {',
        '    ' + formatAssertion(row, 'expect', 'subject', compact, target.async),
        '  });',
      );
    }
    return [...parts, '});', ''].join('\n');
  }
  const formatted = render(false);
  const code = Buffer.byteLength(formatted) > 32768 ? render(true) : formatted;
  return { file, code, lines: verifyVitestDraft(code, target, rows, names) };
}
