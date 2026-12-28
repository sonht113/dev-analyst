import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { TestTarget } from '@devanalyst/core';
import { analyzerOptionsSchema } from './analysis-options.js';
import { analyzeTestTargets } from './test-targets.js';
import { buildVitestDraft, verifyVitestDraft } from './vitest-draft.js';

let root = '';
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'devanalyst-forms-'));
});
afterAll(() => rm(root, { recursive: true, force: true }));

interface Parts {
  imports?: string;
  props?: string;
  args?: string;
  setup?: string;
  options?: string;
  fields?: string;
  button?: string;
  submit?: string;
  open?: string;
}
const field = (name: string, extra = '', input = '<input {...field} />') =>
  `<label>${name}<Controller name="${name}" control={control} ${extra} render={({ field, fieldState }) => <>${input}{fieldState.error?.message}</>} /></label>`;
const form = ({
  imports = '',
  props = 'onSave: (values: object) => void',
  args = 'onSave',
  setup = '',
  options = "defaultValues: { name: '' }",
  fields = field('name', "rules={{ required: 'Name is required.' }}"),
  button = 'Save',
  submit = '(values) => onSave(values)',
  open = 'export function Editor',
}: Parts = {}) => `import { Controller, useForm } from 'react-hook-form';
import * as yup from 'yup';
import { yupResolver } from '@hookform/resolvers/yup';
${imports}
${open}({ ${args} }: { ${props} }) {
  const { control, handleSubmit, reset, setValue, watch } = useForm({ ${options} });
  ${setup}
  return <form onSubmit={handleSubmit(${submit})}>${fields}<button type="submit">${button}</button></form>;
}
`;
let count = 0;
async function inspect(code: string, other: Record<string, string> = {}, name = 'Editor') {
  const workspaceRoot = join(root, String(++count));
  const file = 'src/Editor.tsx';
  for (const [path, text] of Object.entries({ [file]: code, ...other })) {
    await mkdir(dirname(join(workspaceRoot, path)), { recursive: true });
    await writeFile(join(workspaceRoot, path), text);
  }
  const before = code.slice(0, code.search(new RegExp('\\b' + name + '\\b'))).split('\n');
  const { targets, plan } = await analyzeTestTargets(
    analyzerOptionsSchema.parse({ workspaceRoot, source: { include: ['**/*'] } }),
    [{ file, start: { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 }, end: null }],
    true,
  );
  const [target] = targets;
  if (!target) throw new Error('Missing target');
  const cases = (plan?.cases ?? []).map((item) => {
    const expected: unknown =
      item.expectedJson === undefined ? undefined : JSON.parse(item.expectedJson);
    const [values, props]: unknown[] = JSON.parse(item.input);
    return { kind: item.kind, values, props, expected };
  });
  return { target, plan, cases };
}

it('derives one valid, one untouched and one invalid case', async () => {
  const { target, cases } = await inspect(form());
  expect(target).toMatchObject({
    kind: 'component',
    renderForm: {
      entry: 'named',
      callbacks: ['onSave'],
      submit: { callback: 'onSave', copies: [{ text: 'Save' }] },
      fields: [{ name: 'name', control: 'text', labels: [{ text: 'name' }] }],
      providers: {},
    },
  });
  expect(cases).toEqual([
    {
      kind: 'base',
      values: { name: 'Sample' },
      props: {},
      expected: { submitted: [{ name: 'Sample' }], errors: [] },
    },
    {
      kind: 'empty',
      values: {},
      props: {},
      expected: { submitted: false, errors: ['Name is required.'] },
    },
  ]);
});

it.each<[NonNullable<TestTarget['formIssue']>, string, Parts]>([
  ['props', 'no callback', { props: 'title: string', args: 'title', submit: '() => title' }],
  [
    'props',
    'a required prop of an unknown type',
    { props: 'onSave: (values: object) => void; client: Client' },
  ],
  [
    'submit',
    'two callbacks',
    {
      props: 'onSave: () => void; onSend: () => void; draft: boolean',
      args: 'onSave, onSend, draft',
      submit: '() => { if (draft) onSave(); else onSend(); }',
    },
  ],
  ['submit', 'a submit button without fixed text', { button: '{Date.now()}' }],
  ['fields', 'a password', { fields: field('name', '', '<input type="password" {...field} />') }],
  [
    'store',
    'a store that is not exported',
    { imports: "import { useSelector } from 'react-redux';", setup: 'useSelector(() => 1);' },
  ],
])('explains %s: %s', async (issue, _, parts) => {
  const { target, plan } = await inspect(form(parts));
  expect(target).toMatchObject({ kind: 'component', formIssue: issue });
  expect(target.renderForm).toBeUndefined();
  expect(plan?.cases ?? []).toEqual([]);
});

it('recognizes only forms that a test can import', async () => {
  const declared = form({ open: 'function Editor' });
  const entry = async (code: string) => (await inspect(code)).target.renderForm?.entry;
  expect(await entry(declared + 'export default Editor;')).toBe('default');
  expect(await entry(declared + 'export default memo(Editor);')).toBe('default');
  expect(await entry(declared + 'export { Editor };')).toBe('named');
  expect(await entry(declared)).toBeUndefined();
  expect(await entry(declared + 'export default connect(Editor);')).toBeUndefined();
});

it('adds the providers that nested components need', async () => {
  const { target } = await inspect(
    form({ imports: "import { Owner } from './Owner';", fields: field('name') + '<Owner />' }),
    {
      'src/Owner.tsx': `import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { State } from './store';
export function Owner() { useSelector((state: State) => state); useQuery({}); return <Link to="/">Home</Link>; }`,
      'src/store.ts':
        "import { configureStore } from '@reduxjs/toolkit'; export const appStore = configureStore({ reducer: {} }); export type State = ReturnType<typeof appStore.getState>;",
    },
  );
  expect(target.renderForm?.providers).toEqual({
    query: true,
    router: 'react-router-dom',
    redux: { file: 'src/store.ts', name: 'appStore' },
  });
});

const checked = (rule: string, other = '', extra: Parts = {}) =>
  form({
    options: `defaultValues: { name: '', kind: 'a' }, resolver: yupResolver(yup.object({ name: ${rule}${other} }))`,
    fields: field('name') + (extra.fields ?? ''),
    ...(extra.setup ? { setup: extra.setup } : {}),
  });
const errorsOf = (cases: Awaited<ReturnType<typeof inspect>>['cases']) =>
  cases.flatMap(({ kind, values, expected }) =>
    expected && kind !== 'base' ? [[values, Reflect.get(Object(expected), 'errors')]] : [],
  );

it('reads yup limits, patterns, custom tests and the first failing message', async () => {
  const { cases } = await inspect(
    checked(
      "yup.string().required('Required.').min(3, 'Too short.').matches(/^[A-Z]/, 'Use a capital letter.').test('word', 'No digits.', (value) => !/\\d/.test(value))",
    ),
  );
  expect(cases[0]).toMatchObject({ kind: 'base', values: { name: 'Sample' } });
  expect(errorsOf(cases)).toEqual([
    [{}, ['Required.']],
    [{ name: '12' }, ['Too short.']],
    [{ name: '1.5' }, ['Use a capital letter.']],
  ]);
});

it('applies a condition to rules on both sides of it', async () => {
  const kind = `<Controller name="kind" control={control} render={({ field }) => <label>Kind<select {...field}><option value="a">First</option><option value="b">Second</option></select></label>} />`;
  const { cases } = await inspect(
    checked(
      "yup.string().when('kind', { is: 'b', then: (rule) => rule.required('Name the second kind.') }).max(4, 'Too long.')",
      '',
      { fields: kind },
    ),
  );
  expect(errorsOf(cases)).toEqual(
    expect.arrayContaining([
      [{ kind: 'Second' }, ['Name the second kind.']],
      [expect.objectContaining({ name: expect.stringMatching(/^.{5,}$/) }), ['Too long.']],
    ]),
  );
});

it('leaves results open when source does not decide them', async () => {
  const outcome = async (code: string) =>
    (await inspect(code)).cases.find((item) => item.kind === 'base')?.expected;
  // A rule from another package.
  expect(await outcome(checked("yup.string().phone('Wrong.')"))).toBeUndefined();
  // The clock is not part of the source.
  expect(
    await outcome(form({ submit: '(values) => onSave({ ...values, at: Date.now() })' })),
  ).toEqual({ submitted: [{ name: 'Sample', at: '(any)' }], errors: [] });
  // A condition from the clock could skip the call.
  expect(
    await outcome(form({ submit: '(values) => { if (Date.now() > 1) onSave(values); }' })),
  ).toBeUndefined();
});

it('follows effects, linked fields and optional props', async () => {
  const { cases, plan } = await inspect(
    form({
      imports: "import { useEffect } from 'react';",
      props: 'initial?: { name: string }; onSave: (values: object) => void',
      args: 'initial, onSave',
      options: "defaultValues: { name: '', code: '' }",
      setup: "useEffect(() => { reset({ name: '', code: 'new' }); }, [reset]);",
      fields: field(
        'name',
        "rules={{ required: 'Name is required.' }}",
        "<input value={field.value} onChange={(event) => { field.onChange(event.target.value); setValue('code', event.target.value.toLowerCase()); }} />",
      ),
    }),
  );
  expect(cases[0]).toMatchObject({
    values: { name: 'Sample' },
    expected: { submitted: [{ name: 'Sample', code: 'sample' }], errors: [] },
  });
  expect(plan?.parameters.map(({ name }) => name)).toEqual(['fields', 'props']);
});

it('starts from a preset when the test cannot use a required control', async () => {
  const { cases } = await inspect(
    form({
      imports: "import { Upload } from 'upload-kit';",
      props: 'initial?: { name: string; file: string }; onSave: (values: object) => void',
      args: 'initial, onSave',
      options: "defaultValues: { name: initial?.name ?? '', file: initial?.file ?? '' }",
      fields:
        field('name', "rules={{ required: 'Name is required.' }}") +
        field('file', "rules={{ required: 'Choose a file.' }}", '<Upload {...field} />'),
    }),
  );
  expect(cases[0]).toMatchObject({
    kind: 'base',
    props: { initial: { name: 'Sample name', file: 'Sample file' } },
    expected: { submitted: [{ file: 'Sample file' }], errors: [] },
  });
  expect(cases.find(({ kind }) => kind === 'empty')).toMatchObject({
    props: {},
    expected: { submitted: false, errors: ['Name is required.', 'Choose a file.'] },
  });
});

it('rejects a changed form draft', async () => {
  const { target } = await inspect(form());
  const subject: TestTarget = { ...target, id: crypto.randomUUID(), via: [target.source] };
  const cases = [
    { id: 'R1', input: '[{"name":"Sample"},{}]', expected: '{"submitted":true,"errors":[]}' },
  ];
  const names = { suite: 'Editor', cases: [{ id: 'R1', title: 'case' }] };
  const { code, lines } = buildVitestDraft(subject, cases, names);
  expect(code.split('\n')[(lines[0]?.line ?? 0) - 1]).toContain('expect(await run(');
  expect(() => verifyVitestDraft(code, subject, cases, names)).not.toThrow();
  for (const [from, to] of [
    ['toEqual(expected)', 'toBeDefined()'],
    ['"submitted":true', '"submitted":false'],
    ["Promise.reject(new TypeError('Requests are blocked in this test.'))", 'fetch()'],
  ] as const) {
    const changed = code.replace(from, to);
    expect(changed, from).not.toBe(code);
    expect(() => verifyVitestDraft(changed, subject, cases, names)).toThrow();
  }
});
