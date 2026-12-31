import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { planMutants, planVitestMerge } from '@devanalyst/analyzer';
import { expect, it } from 'vitest';
import { literalGlob, runMutants, runSeconds, runVitest } from './test-runner.js';

const source = [
  'export function fee(total: number) {',
  '  if (total >= 100) return 0;',
  '  return 20;',
  '}',
  '',
].join('\n');
const draftFor = (rows: readonly [string, number, number][]) => {
  const code = [
    "import { describe, expect, it } from 'vitest';",
    "import { fee as subject } from './fee.js';",
    "describe('fee', () => {",
    ...rows.map(
      ([id, input, expected]) =>
        `  it('${id} · case', () => { expect(subject(${input})).toBe(${expected}); });`,
    ),
    '});',
    '',
  ].join('\n');
  return {
    stage: 'ready' as const,
    target: randomUUID(),
    grant: randomUUID(),
    destination: null,
    file: 'fee.test.ts',
    code,
    subject: 'fee.ts',
    lines: rows.map(([id], index) => ({ id, line: index + 4 })),
  };
};

it('runs a draft inside route folders without matching their sibling', async () => {
  const root = await mkdtemp(resolve('tests/fixtures/.route-folder-'));
  const folder = 'orders/[id]/(tabs)';
  const draft = draftFor([['R1', 50, 20]]);
  try {
    await writeFile(join(root, 'package.json'), '{"type":"module"}');
    // As a glob, `[id]` also matches the folder `i`.
    for (const path of [folder, 'orders/i/(tabs)', 'orders/i/tabs']) {
      await mkdir(join(root, path), { recursive: true });
      await writeFile(join(root, path, draft.subject), source);
      await writeFile(join(root, path, draft.file), path === folder ? draft.code : 'throw 1;');
    }
    const result = await runVitest(
      root,
      { ...draft, file: folder + '/' + draft.file, subject: folder + '/' + draft.subject },
      new AbortController().signal,
      async () => true,
    );
    expect(result).toMatchObject({ failed: [], coverage: { statements: '66.6% (2/3)' } });
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 30000);

it('keeps unusual but unsafe paths out of the runner', async () => {
  const draft = draftFor([['R1', 50, 20]]);
  for (const file of ['a*.test.ts', '{a,b}.test.ts', '!a.test.ts', 'a?.test.ts', 'a.ts'])
    expect(
      await runVitest('/', { ...draft, file }, new AbortController().signal, async () => true),
    ).toBe('error');
  expect(literalGlob('app/[...slug]/(a)/@b/$c.test.ts')).toBe(
    'app/[[]...slug[\\]]/[(]a[)]/[@]b/[$]c.test.ts',
  );
});

it('gives component drafts time for every case', () => {
  const rows = Array.from({ length: 12 }, (_, index) => ['R' + index, 1, 1] as const);
  const draft = draftFor(rows.map(([id, a, b]) => [id, a, b]));
  expect(runSeconds(draft)).toBe(30);
  expect(runSeconds({ ...draft, file: 'Form.component.test.ts' })).toBe(150);
});

it.each(['vitest', 'jest'])(
  'maps uncovered branches to TypeScript using %s',
  async (runner) => {
    const root = await mkdtemp(resolve('tests/fixtures/.coverage-'));
    const originalSource = [
      'type Amount = number;',
      'export function fee(total: Amount): number {',
      '  if (total < 0) {',
      '    return -1;',
      '  }',
      '  return 20;',
      '}',
      '',
    ].join('\n');
    const draft = draftFor([['R1', 50, 20]]);
    if (runner === 'jest') draft.code = draft.code.replace("from 'vitest'", "from '@jest/globals'");
    try {
      await writeFile(join(root, 'package.json'), '{"type":"module"}');
      await writeFile(join(root, draft.subject), originalSource);
      await writeFile(join(root, draft.file), draft.code);
      const result = await runVitest(
        root,
        {
          ...draft,
          originalSource,
          ...(runner === 'jest' ? { runner: 'jest' } : {}),
        },
        new AbortController().signal,
        async () => true,
      );
      expect(result).toMatchObject({
        failed: [],
        branches: {
          missed: [{ line: 3, column: runner === 'jest' ? 18 : 3 }],
          omitted: 0,
          unmapped: 0,
        },
      });
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  },
  40000,
);

it('discards the run when its dependency check changes after launch', async () => {
  const root = await mkdtemp(resolve('tests/fixtures/.coverage-'));
  const draft = draftFor([['R1', 50, 20]]);
  let checks = 0;
  try {
    await writeFile(join(root, 'package.json'), '{"type":"module"}');
    await writeFile(join(root, draft.subject), source);
    await writeFile(join(root, draft.file), draft.code);
    const result = await runVitest(
      root,
      { ...draft, originalSource: source },
      new AbortController().signal,
      async () => ++checks === 1,
    );
    expect(checks).toBe(2);
    expect(result).toBe('error');
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 40000);

it('runs a file that already has every case and finds the test of each one', async () => {
  const root = await mkdtemp(resolve('tests/fixtures/.existing-'));
  const signal = new AbortController().signal;
  const code = [
    "import { describe, expect, it } from 'vitest';",
    "import { fee } from './fee.js';",
    "describe('outer', () => { describe('inner', () => {",
    "  it('below the limit', () => { expect(fee(50)).toBe(20); });",
    '}); });',
    "it('at the limit', () => { expect(fee(100)).toBe(20); });",
    "it('unrelated', () => { expect(1).toBe(1); });",
  ].join('\n');
  const cases = [
    { id: 'R1', input: '[50]', expected: '20' },
    { id: 'R2', input: '[100]', expected: '20' },
  ];
  const point = { line: 1, column: 1 };
  const change = planVitestMerge(
    code,
    'fee.test.ts',
    {
      id: 'fee',
      name: 'fee',
      kind: 'unit',
      reason: 'standalone',
      revision: '1'.repeat(64),
      via: [],
      manifests: [],
      tests: [],
      source: { file: 'fee.ts', start: point, end: null },
    },
    cases,
    { suite: 'fee', cases: cases.map(({ id }) => ({ id, title: id })) },
  );
  if (change.kind !== 'duplicate') throw Error('Expected existing cases');
  try {
    await writeFile(join(root, 'package.json'), '{"type":"module"}');
    await writeFile(join(root, 'fee.ts'), source);
    await writeFile(join(root, 'fee.test.ts'), code);
    const draft = { ...draftFor([['R1', 50, 20]]), covered: change.tests };
    expect(await runVitest(root, draft, signal, async () => true)).toMatchObject({
      failed: ['R2'],
      unmatched: [],
      existing: { passed: 1, failed: 0, skipped: 0 },
    });
    expect(await readFile(join(root, 'fee.test.ts'), 'utf8')).toBe(code);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 30000);

it('separates caught, missed, stuck and unusable faults without changing the source', async () => {
  // Vitest resolves from the workspace, so the isolated project stays inside it.
  const root = await mkdtemp(resolve('tests/fixtures/.mutants-'));
  const signal = new AbortController().signal;
  const current = () => Promise.resolve(true);
  try {
    await writeFile(join(root, 'package.json'), '{"type":"module"}');
    await writeFile(join(root, 'fee.ts'), source);
    const weak = draftFor([
      ['R1', 50, 20],
      ['R2', 150, 0],
    ]);
    await writeFile(join(root, weak.file), weak.code);
    expect(await runVitest(root, weak, signal, current)).toMatchObject({ failed: [] });
    const plan = planMutants(source, 'fee.ts', 'fee');
    expect(plan.mutants.map((m) => m.after)).toEqual(['false', 'total > 100']);
    const before = await runMutants(root, weak, signal, current, plan);
    expect(before.results.map(({ outcome, by }) => ({ outcome, by }))).toEqual([
      { outcome: 'caught', by: ['R2'] },
      { outcome: 'missed', by: [] },
    ]);
    // The missing boundary case closes the gap.
    const strong = draftFor([
      ['R1', 50, 20],
      ['R2', 150, 0],
      ['R3', 100, 0],
    ]);
    await writeFile(join(root, strong.file), strong.code);
    const after = await runMutants(root, strong, signal, current, plan);
    expect(after.results.map((r) => r.outcome)).toEqual(['caught', 'caught']);
    expect(after.results[1]?.by).toEqual(['R3']);

    const fault = { id: 'X1', line: 1, before: 'a', after: 'b' };
    const unusual = {
      omitted: 3,
      mutants: [
        { ...fault, code: "throw new Error('broken module')" },
        { ...fault, code: 'export function fee() { while (true); }' },
        { ...fault, code: source },
      ],
    };
    const report = await runMutants(root, strong, signal, current, unusual, {
      each: 4000,
      total: 11000,
    });
    expect(report.omitted).toBe(3);
    expect(report.results.map((r) => r.outcome).slice(0, 2)).toEqual(['failed', 'timeout']);
    // A replacement that the test never imports must not count as missed.
    const unused = await runMutants(
      root,
      { ...strong, subject: 'other.ts' },
      signal,
      current,
      plan,
    );
    expect(unused.results.map((r) => r.outcome)).toEqual(['failed', 'failed']);
    const aborted = await runMutants(root, strong, AbortSignal.abort(), current, plan);
    expect(aborted.results.map((r) => r.outcome)).toEqual(['skipped', 'skipped']);
    const exhausted = await runMutants(root, strong, signal, current, plan, {
      each: 1000,
      total: 0,
    });
    expect(exhausted.results.map((r) => r.outcome)).toEqual(['skipped', 'skipped']);
    expect(await readFile(join(root, 'fee.ts'), 'utf8')).toBe(source);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

// `pnpm test:versions` repeats this file on Vite 7, which compiles with esbuild instead of Oxc.
it('compiles component JSX and follows tsconfig paths with the installed Vite', async () => {
  const root = await mkdtemp(resolve('apps/playground-react/.devanalyst-runner-'));
  try {
    await mkdir(join(root, 'src/ui'), { recursive: true });
    const files = {
      'package.json': '{"type":"module"}',
      // The host keeps JSX for its own compiler, so the runner must not depend on this option.
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          jsx: 'preserve',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          paths: {
            '@/*': ['./src/*'],
            '@/ui/*': ['./missing/*', './src/ui/*'],
            '#label': ['./src/label.ts'],
          },
        },
      }),
      'src/label.ts': "export const label = 'Save';\n",
      'src/ui/Text.tsx':
        "import { label } from '#label';\nexport const Text = () => <b>{label}</b>;\n",
      'src/Save.tsx':
        "import { Text } from '@/ui/Text';\nexport const Save = () => <button><Text /></button>;\n",
      'src/Save.component.test.ts': [
        "import { createElement } from 'react';",
        "import { renderToStaticMarkup } from 'react-dom/server';",
        "import { describe, expect, it } from 'vitest';",
        "import { Save as subject } from '@/Save';",
        "describe('Save', () => {",
        "  it('R1 · case', () => { expect(renderToStaticMarkup(createElement(subject))).toBe('<button><b>Save</b></button>'); });",
        "  it('R2 · case', () => { expect(renderToStaticMarkup(createElement(subject))).toBe('other'); });",
        '});',
        '',
      ].join('\n'),
    };
    for (const [file, code] of Object.entries(files)) await writeFile(join(root, file), code);
    const result = await runVitest(
      root,
      {
        stage: 'ready',
        target: randomUUID(),
        grant: randomUUID(),
        destination: null,
        file: 'src/Save.component.test.ts',
        code: files['src/Save.component.test.ts'],
        lines: [
          { id: 'R1', line: 6 },
          { id: 'R2', line: 7 },
        ],
      },
      new AbortController().signal,
      () => Promise.resolve(true),
    );
    expect(result).toMatchObject({ failed: ['R2'] });
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 40000);

it.each(['vitest', 'jest'] as const)(
  'follows project aliases of a function using %s',
  async (runner) => {
    const root = await mkdtemp(resolve('tests/fixtures/.alias-'));
    try {
      await mkdir(join(root, 'src/utils'), { recursive: true });
      const files = {
        'package.json': '{"type":"module"}',
        // Vite templates keep the paths in a referenced file.
        'tsconfig.json': '{"files":[],"references":[{"path":"./tsconfig.app.json"}]}',
        'tsconfig.app.json': JSON.stringify({
          compilerOptions: {
            module: 'ESNext',
            moduleResolution: 'Bundler',
            paths: { '@/*': ['./src/*'], '@role': ['./src/role.ts'] },
          },
        }),
        'src/role.ts': "export enum Role {\n  Main = 'MAIN',\n}\n",
        'src/labels.ts': "export const labels = { MAIN: 'Main contact' };\n",
        'src/utils/contact.ts':
          "import { labels } from '@/labels';\nimport { Role } from '@role';\n" +
          'export const contact = (role: string) => (role === Role.Main ? labels.MAIN : null);\n',
        'src/utils/contact.test.ts': [
          `import { describe, expect, it } from '${runner === 'jest' ? '@jest/globals' : 'vitest'}';`,
          "import { contact as subject } from './contact.js';",
          "describe('contact', () => {",
          "  it('R1 · case', () => { expect(subject('MAIN')).toBe('Main contact'); });",
          "  it('R2 · case', () => { expect(subject('SUB')).toBe('Main contact'); });",
          '});',
          '',
        ].join('\n'),
      };
      for (const [file, code] of Object.entries(files)) await writeFile(join(root, file), code);
      const result = await runVitest(
        root,
        {
          stage: 'ready',
          target: randomUUID(),
          grant: randomUUID(),
          destination: null,
          file: 'src/utils/contact.test.ts',
          code: files['src/utils/contact.test.ts'],
          lines: [
            { id: 'R1', line: 4 },
            { id: 'R2', line: 5 },
          ],
          ...(runner === 'jest' ? { runner } : {}),
        },
        new AbortController().signal,
        () => Promise.resolve(true),
      );
      expect(result).toMatchObject({ failed: ['R2'] });
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  },
  40000,
);
