import { expect, it } from 'vitest';
import type { TestTarget } from '@devanalyst/core';
import { buildVitestDraft, verifyVitestDraft } from './vitest-draft.js';
import { planVitestMerge } from './vitest-merge.js';

const target: TestTarget = {
  name: 'total',
  kind: 'unit',
  reason: 'standalone',
  id: 'target',
  revision: '1'.repeat(64),
  via: [],
  manifests: [],
  tests: [],
  source: { file: 'src/total.ts', start: { line: 1, column: 17 }, end: null },
};
const rows = [{ id: 'R1', input: '[1]', expected: '0' }];
const names = { suite: 'Approved', cases: [{ id: 'R1', title: 'Single' }] };
it('awaits typed async results and merges only exact structured assertions', () => {
  const asyncTarget = { ...target, async: true as const };
  const cases = [{ id: 'R1', input: '[1]', expected: '{"values":[1,2]}' }];
  const draft = buildVitestDraft(asyncTarget, cases, names);
  expect(draft.code).toContain('expect(await subject(1)).toStrictEqual({"values":[1,2]})');
  expect(() =>
    verifyVitestDraft(draft.code.replace('await ', ''), asyncTarget, cases, names),
  ).toThrow();
  expect(planVitestMerge(draft.code, draft.file, asyncTarget, cases, names).kind).toBe('duplicate');
});

function compareMatchers(matchers: string[], expected = '0') {
  const original = [
    "import { test as run, expect as verify } from 'vitest';",
    "import { total as invoke } from './total.js';",
    ...matchers.map(
      (matcher, i) => `run('manual ${i}',()=>verify(invoke(1), 'existing').${matcher});`,
    ),
  ].join('\n');
  return planVitestMerge(
    original,
    'src/total.test.ts',
    target,
    [{ id: 'R1', input: '[1]', expected }],
    names,
  );
}

it.each([
  ['toEqual(0)', '0'],
  ['toStrictEqual(-3.5)', '-3.5'],
  ["toStrictEqual('注文')", '"注文"'],
  ['toEqual(false)', 'false'],
  ['toBeNull()', 'null'],
  ['toBeOneOf([true])', 'true'],
])('recognizes an exact scalar result from %s', (matcher, expected) => {
  expect(compareMatchers([matcher], expected)).toEqual({
    kind: 'duplicate',
    tests: [{ id: 'R1', line: 3, path: ['manual 0'] }],
  });
});

it('compares values across matchers and gives conflicting exact results precedence', () => {
  expect(compareMatchers(['toBe(0)', 'toStrictEqual(0)', 'toEqual(0)', 'toBeFalsy()'])).toEqual({
    kind: 'duplicate',
    tests: [{ id: 'R1', line: 3, path: ['manual 0'] }],
  });
  for (const other of [
    'toEqual("0")',
    'toStrictEqual(-0)',
    'toBeOneOf([1])',
    'toBeNull()',
    'toBeNaN()',
    'toBeUndefined()',
  ]) {
    expect(compareMatchers(['toBe(0)', other])).toEqual({ kind: 'conflicting', ids: ['R1'] });
  }
  expect(compareMatchers(['toBeNull()'], '"null"').kind).toBe('conflicting');
  expect(compareMatchers(['toBeUndefined()'], '"undefined"').kind).toBe('conflicting');
});

it.each([
  'toBeFalsy()',
  'toBeTruthy()',
  'toBeDefined()',
  'toBeCloseTo(0)',
  'toBeGreaterThan(-1)',
  'toContain(0)',
  'toBeOneOf([0, 1])',
  'toBeOneOf([])',
  'toMatchObject({})',
  'not.toEqual(1)',
  'toEqual(lookup())',
  'toStrictEqual(expect.any(Number))',
  'toEqual()',
  'toBeNull(0)',
])('keeps the exact assertion when %s only shares its input', (matcher) => {
  const result = compareMatchers([matcher]);
  expect(result).toMatchObject({ kind: 'merge', skipped: [], related: ['R1'] });
  if (result.kind === 'merge') expect(result.addition).toContain('verify(invoke(1)).toBe(0)');
});

it('ignores assertions for other targets, inputs, skipped tests and asynchronous chains', () => {
  const original = [
    "import {it,expect} from 'vitest';",
    "import {total,other} from './total';",
    "it('other',()=>expect(other(1)).toEqual(0));",
    "it('different',()=>expect(total(2)).toStrictEqual(0));",
    "it.skip('skipped',()=>expect(total(1)).toEqual(0));",
    "it('async',()=>expect(total(1)).resolves.toEqual(0));",
  ].join('\n');
  const result = planVitestMerge(original, 'src/total.test.ts', target, rows, names);
  expect(result.kind).toBe('merge');
  expect(result).not.toHaveProperty('related');
});

it('appends only new assertions, reuses aliases and finds duplicates across regenerated titles', () => {
  const original = [
    '\uFEFF// leave me',
    "import {test as run, expect as verify,describe as group} from 'vitest';",
    "import {total as invoke} from './total';",
    "group('earlier',()=>{run('old',()=>verify(invoke(1)).toBe(0))});",
  ].join('\r\n');
  const cases = [...rows, { id: 'R2', input: JSON.stringify([[{ key: 'value' }]]), expected: '2' }];
  const labels = { suite: 'Approved', cases: [...names.cases, { id: 'R2', title: 'More' }] };
  const file = 'src/total.spec.ts';
  const result = planVitestMerge(original, file, target, cases, labels);
  if (result.kind !== 'merge') throw Error('Expected a merge preview');
  expect(result.skipped).toEqual(['R1']);
  expect(result.addition).not.toContain('import ');
  expect(result.addition).toContain('run("R2 · More"');
  expect(result.addition.replaceAll('\r\n', '')).not.toContain('\n');
  const updated = original + result.addition;
  expect(updated.split('\r\n')[Number(result.lines[0]?.line) - 1]).toContain(
    'verify(invoke([{"key":"value"}])).toBe(2)',
  );
  expect(planVitestMerge(updated, file, target, cases, { ...labels, suite: 'Other name' })).toEqual(
    {
      kind: 'duplicate',
      tests: [
        { id: 'R1', line: 4, path: ['earlier', 'old'] },
        {
          id: 'R2',
          line: result.lines[0]?.line,
          path: ['DevAnalyst · total · Approved', 'R2 · More'],
        },
      ],
    },
  );
  expect(
    planVitestMerge(updated, file, target, [{ id: 'R1', input: '[1]', expected: '42' }], names),
  ).toEqual({ kind: 'conflicting', ids: ['R1'] });
});

it('replaces only the expectation of a generated test and leaves tests written by hand', () => {
  const file = 'src/total.test.ts';
  const cases = [
    { id: 'R1', input: '[1]', expected: '50' },
    { id: 'R2', input: '[2]', expected: '"it\'s \\"new\\""' },
    { id: 'R3', input: '[3]', expected: '{"sum":3}' },
    { id: 'M4', input: '[4]', expected: '4' },
    { id: 'R5', input: '[5]', expected: '5' },
  ];
  const labels = {
    suite: 'Approved',
    cases: cases.map(({ id }) => ({ id, title: 'title ' + id })),
  };
  const original = [
    "import { describe, expect, it } from 'vitest';",
    "import { total as subject } from './total.js';",
    "describe('mine', () => {",
    "  it('R1 · total is 250', () => {",
    '    // checked with the team',
    '    expect(subject(1)).toBe(250);',
    '  });',
    "  it('R7 · old text', () => expect(subject(2)).toBe('old'));",
    "  it('R3 · a record', () => {",
    '    expect(subject(3)).toStrictEqual({',
    '      sum: 1,',
    '    });',
    '  });',
    "  it('by hand', () => expect(subject(5)).toBe(5));",
    '});',
    '',
  ].join('\r\n');
  const result = planVitestMerge(original, file, target, cases, labels);
  if (result.kind !== 'merge') throw Error('Expected a change to review');
  expect(result.updates).toEqual([
    {
      id: 'R1',
      line: 6,
      before: "'R1 · total is 250' → toBe(250)",
      after: "'R1 · title R1' → toBe(50)",
    },
    {
      id: 'R2',
      line: 8,
      before: "'R7 · old text' → toBe('old')",
      after: `'R7 · title R2' → toBe('it\\'s "new"')`,
    },
    {
      id: 'R3',
      line: 10,
      before: "'R3 · a record' → toStrictEqual({ sum: 1, })",
      after: `'R3 · title R3' → toStrictEqual({"sum":3})`,
    },
  ]);
  expect(result.skipped).toEqual(['R5']);
  expect(result.lines.map(({ id }) => id)).toEqual(['M4']);
  expect(result.content).toBe(
    original
      .replace("'R1 · total is 250'", "'R1 · title R1'")
      .replace('toBe(250)', 'toBe(50)')
      .replace("'R7 · old text'", "'R7 · title R2'")
      .replace("toBe('old')", `toBe('it\\'s "new"')`)
      .replace("'R3 · a record'", "'R3 · title R3'")
      .replace('toStrictEqual({\r\n      sum: 1,\r\n    })', 'toStrictEqual({"sum":3})') +
      result.addition,
  );
  // Lines and titles come from the changed file, because that is what runs.
  expect(result.tests).toEqual([
    { id: 'R1', line: 6, path: ['mine', 'R1 · title R1'] },
    { id: 'R2', line: 8, path: ['mine', 'R7 · title R2'] },
    { id: 'R3', line: 10, path: ['mine', 'R3 · title R3'] },
    { id: 'R5', line: 12, path: ['mine', 'by hand'] },
  ]);
  const content = result.content.split('\r\n');
  for (const { id, line } of [...result.tests, ...result.lines])
    expect(content[line - 1]).toContain('expect(subject(' + id.slice(1) + ')).');
  expect(planVitestMerge(result.content, file, target, cases, labels).kind).toBe('duplicate');

  const only = planVitestMerge(original, file, target, cases.slice(0, 1), labels);
  expect(only).toMatchObject({ kind: 'merge', addition: '', lines: [], skipped: [] });

  for (const other of [
    // The same input has a second answer, so replacing one would leave a contradiction.
    "it('R9 · again', () => expect(subject(1)).toBe(250));",
    "it('again', () => expect(subject(1)).toEqual(7));",
  ])
    expect(planVitestMerge(original + other, file, target, cases.slice(0, 1), labels)).toEqual({
      kind: 'conflicting',
      ids: ['R1'],
    });
  expect(
    planVitestMerge(
      original.replace("'R1 · total is 250'", "'total is 250'"),
      file,
      target,
      cases.slice(0, 1),
      labels,
    ),
  ).toEqual({ kind: 'conflicting', ids: ['R1'] });
});

it('names the existing test of each case only when its titles are fixed', () => {
  const find = (...tests: string[]) => {
    const original = [
      "import {it, expect, describe} from 'vitest';",
      "import {total} from './total.js';",
      ...tests,
    ].join('\n');
    const result = planVitestMerge(original, 'src/total.test.ts', target, rows, names);
    return result.kind === 'duplicate' ? result.tests : result.kind;
  };
  const check = '()=>expect(total(1)).toBe(0)';
  const nested = `describe('a',()=>{describe(\`b\`,()=>{it('c',()=>{\nexpect(total(1)).toBe(0)})})});`;
  expect(find(nested)).toEqual([{ id: 'R1', line: 4, path: ['a', 'b', 'c'] }]);
  for (const dynamic of [
    'it(`case ${1}`,' + check + ');',
    "describe(total.name,()=>{it('c'," + check + ')});',
  ]) {
    expect(find(dynamic)).toEqual([{ id: 'R1', line: 3 }]);
    // A later test with fixed titles can still identify the case.
    expect(find(dynamic, "it('fixed'," + check + ');')).toEqual([
      { id: 'R1', line: 4, path: ['fixed'] },
    ]);
  }
});

it('avoids binding and suite collisions, skips identical generated cases and declines unsafe merges', () => {
  const file = 'src/total.test.ts';
  const original =
    "import {it} from 'vitest'; const subject=0, describe=1, expect=2; it('DevAnalyst · total · Approved',()=>{});";
  const change = planVitestMerge(original, file, target, rows, names);
  if (change.kind !== 'merge') throw Error('Expected a merge preview');
  expect(change.suite).toBe('DevAnalyst · total · Approved (2)');
  expect(change.addition).toContain('expect1(subject1(1)).toBe(0)');
  expect(change.addition).toContain('total as subject1');
  const initial = buildVitestDraft(target, rows, names);
  expect(planVitestMerge(initial.code, file, target, rows, names).kind).toBe('duplicate');
  for (const code of [
    "import {it} from '@jest/globals';",
    "import {it} from 'vitest'; const x = ",
    "it('unknown',()=>{});",
    original + '\0',
    original + ' '.repeat(262144),
  ]) {
    expect(planVitestMerge(code, file, target, rows, names).kind).toBe('unsupported');
  }
  expect(planVitestMerge(original, 'src/other.test.ts', target, rows, names).kind).toBe(
    'unsupported',
  );
});

it('checks every statement and assertion of a Vitest draft', () => {
  const { file, code, lines } = buildVitestDraft(target, rows, names);
  expect(file).toBe('src/total.test.ts');
  expect(lines).toEqual([{ id: 'R1', line: 6 }]);
  for (const bad of [
    code.replace('it(', 'it.skip('),
    code.replace('it(', 'it.only('),
    code.replace('total.js', 'other.js'),
    code.replace('total as', 'other as'),
    code.replace('subject(1)', 'subject(2)'),
    code.replace('toBe(0)', 'toBe(subject(1))'),
    code.replace('toBe(0)', 'toBe(1)'),
    code.replace('it(', 'process.exit(); it('),
    code.replace('expect(subject(1)).toBe(0);', ''),
    code + 'import "other";',
    code.replace('it(', 'it(' + '('),
  ])
    expect(() => verifyVitestDraft(bad, target, rows, names)).toThrow();
  expect(() => buildVitestDraft({ ...target, kind: 'hook' }, rows, names)).toThrow();
  expect(() => buildVitestDraft(target, rows, { ...names, cases: [] })).toThrow();
});

it('quotes Unicode and executable-looking titles and data as literals in a Vitest draft', () => {
  const title = '注文 "50"\n"); throw Error(); //\u2028';
  const { code } = buildVitestDraft(
    target,
    [{ id: 'R1', input: JSON.stringify([title]), expected: JSON.stringify(title) }],
    { suite: title, cases: [{ id: 'R1', title }] },
  );
  expect(code).toContain('\\u2028');
  expect(code.split('\n')).toHaveLength(9);
});

it('keeps multiline fixtures readable and locates later assertions in drafts and CRLF merges', () => {
  const cases = [
    {
      id: 'R2',
      input: JSON.stringify([[{ name: 'long name '.repeat(8), quantity: 3 }]]),
      expected: '3',
    },
    ...rows,
  ];
  const labels = { suite: names.suite, cases: [...names.cases, { id: 'R2', title: 'Nested' }] };
  const draft = buildVitestDraft(target, cases, labels);
  expect(draft.code).toContain('expect(subject(\n      [\n        {');
  expect(draft.code.split('\n')[Number(draft.lines[1]?.line) - 1]).toContain('expect(subject(1))');
  expect(() =>
    verifyVitestDraft(draft.code.replace('"quantity": 3', '"quantity": 4'), target, cases, labels),
  ).toThrow();
  const original = "import {expect,it} from 'vitest';\r\n";
  const merged = planVitestMerge(original, draft.file, target, cases, labels);
  if (merged.kind !== 'merge') throw Error('Expected a merge');
  const updated = original + merged.addition;
  expect(updated.replaceAll('\r\n', '')).not.toContain('\n');
  expect(updated.split('\r\n')[Number(merged.lines[1]?.line) - 1]).toContain('expect(subject(1))');
  expect(planVitestMerge(updated, draft.file, target, cases, labels).kind).toBe('duplicate');
});

it('pins provider wrappers and API mocks to the selected local component template', () => {
  const button = {
    ...target,
    source: { ...target.source, file: 'src/Save.tsx' },
    name: 'Save',
    kind: 'component' as const,
    renderButton: true as const,
  };
  const environment = { redux: true, query: true, router: true, fetch: true, axios: true } as const;
  const cases = [{ id: 'R1', input: '[false]', expected: 'true' }];
  const options = { ...names, environment };
  const draft = buildVitestDraft(button, cases, options);
  for (const token of [
    'configureStore',
    'QueryClientProvider',
    'client.clear()',
    'MemoryRouter',
    'vi.unstubAllGlobals()',
    "vi.mock('axios'",
  ])
    expect(draft.code).toContain(token);
  expect(draft.code.split('\n')[(draft.lines[0]?.line ?? 0) - 1]).toContain(
    'toHaveBeenCalledTimes(1)',
  );
  expect(() => verifyVitestDraft(draft.code, button, cases, names)).toThrow();
  expect(() =>
    verifyVitestDraft(draft.code.replace('retry: false', 'retry: true'), button, cases, options),
  ).toThrow();
});

it.each([
  ['list', 200],
  ['unauthorized', 401],
  ['invalid', 422],
  ['serverError', 500],
  ['offline', 0],
] as const)('verifies both HTTP mock templates for %s', (response, status) => {
  const subject = {
    ...target,
    kind: 'component' as const,
    name: 'Submit',
    renderControl: 'submit' as const,
  };
  const options = { ...names, environment: { fetch: true, axios: true, response } as const };
  const cases = [{ id: 'R1', input: '[false]', expected: 'true' }];
  const { code } = buildVitestDraft(subject, cases, options);
  if (status) {
    expect(code.match(new RegExp('status: ' + status, 'g'))).toHaveLength(2);
    expect(code.includes('isAxiosError: true, response')).toBe(status >= 400);
  } else {
    expect(code).toContain('Failed to fetch');
    expect(code).toContain('ERR_NETWORK');
  }
  expect(() =>
    verifyVitestDraft(
      code
        .replace('preventDefault();', 'skip();')
        .replace('event.preventDefault()', 'event.skip()'),
      subject,
      cases,
      options,
    ),
  ).toThrow();
});

it('pins the endpoint table, the call counts and the query retries', () => {
  const subject = {
    ...target,
    kind: 'component' as const,
    name: 'Save',
    renderButton: true as const,
  };
  const environment = {
    fetch: true,
    query: true,
    attempts: 2,
    callbacks: 1,
    retry: 2,
    endpoints: [
      {
        method: 'POST',
        path: '/api/orders',
        body: '{"name":"Sample"}',
        replies: [
          { status: 422, body: '{"a":1}' },
          { fail: 'timeout', delay: 40 },
          { status: 204 },
        ],
        calls: { enabled: 2, disabled: 0 },
      },
    ],
  } satisfies NonNullable<Parameters<typeof buildVitestDraft>[2]['environment']>;
  const cases = [
    { id: 'R1', input: '[false]', expected: 'true' },
    { id: 'R2', input: '[true]', expected: 'false' },
  ];
  const options = {
    suite: 'Save',
    cases: cases.map(({ id }) => ({ id, title: 'case' })),
    environment,
  };
  const draft = buildVitestDraft(subject, cases, options);
  for (const part of [
    '{ status: 422, body: {"a":1} }',
    '{ fail: "timeout", delay: 40 }',
    '{ status: 204 }',
    'retry: 2, retryDelay: 0',
    'attempt <= 2',
    '"2 × POST /api/orders"',
    '"0 × POST /api/orders"',
  ])
    expect(draft.code).toContain(part);
  // Axios was not selected. Its transport is refused instead of mocked.
  expect(draft.code).not.toContain("vi.mock('axios'");
  expect(draft.code).toContain("'XMLHttpRequest'");
  const text = draft.code.split('\n');
  expect(draft.lines.map(({ line }) => text[line - 1]?.trim())).toEqual([
    'expect(onClick).toHaveBeenCalledTimes(1);',
    'expect(onClick).toHaveBeenCalledTimes(0);',
  ]);
  for (const [from, to] of [
    ['2 × POST', '1 × POST'],
    ['status: 422', 'status: 200'],
    ['expect(api.unexpected()).toEqual([]);', ''],
  ] as const)
    expect(() =>
      verifyVitestDraft(draft.code.replace(from, to), subject, cases, options),
    ).toThrow();
  const { endpoints, ...shared } = environment;
  expect(endpoints).toHaveLength(1);
  expect(() => buildVitestDraft(subject, cases, { ...options, environment: shared })).toThrow();
});
