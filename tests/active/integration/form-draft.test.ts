import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import ts from 'typescript';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  draftFor,
  expectedOf,
  faults,
  note,
  prepareForms,
  refund,
  removeForms,
  root,
} from '../helpers/form-runs.js';

beforeAll(prepareForms);
afterAll(removeForms);

it('uses native controls, Controller rules and a named export', async () => {
  const { plan, target } = await draftFor(note);
  expect(target.renderForm).toMatchObject({
    entry: 'named',
    submit: { callback: 'onSave', copies: [{ prop: 'submitText', text: 'Save note' }] },
  });
  const values = { note: 'Sample', kind: 'Internal' };
  expect(expectedOf(plan)).toEqual([
    ['base', values, { submitted: ['internal: Sample', false], errors: [] }],
    ['empty', {}, { submitted: false, errors: ['Write a note.'] }],
    [
      'boundary',
      { ...values, note: '12' },
      { submitted: false, errors: ['Start with a capital letter.'] },
    ],
    ['branch', { ...values, urgent: true }, { submitted: ['internal: Sample', true], errors: [] }],
  ]);
  expect(
    await faults(note, [
      ["required: 'Write a note.', ", ''],
      ['values.note.trim(), values.urgent', 'values.note.trim(), !values.urgent'],
      ['/^[A-Z]/', '/./'],
      ['onSave(values.kind', 'onSave(title + values.kind'],
    ]),
  ).toEqual([['R2'], ['R1', 'R4'], ['R3'], ['R1', 'R4']]);
}, 120000);

it('generates strictly typed form tests', async () => {
  const files = [];
  for (const file of [refund, note]) {
    const { draft } = await draftFor(file);
    const path = join(root, draft.file.replace('.component.test.ts', '.types.ts'));
    await writeFile(path, draft.code);
    files.push(path);
  }
  const program = ts.createProgram(files, {
    strict: true,
    noEmit: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2024.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    types: [],
  });
  const drafts = new Set(files.map((file) => file.replaceAll('\\', '/')));
  expect(
    ts
      .getPreEmitDiagnostics(program)
      .filter((item) => item.file && drafts.has(item.file.fileName))
      .map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n')),
  ).toEqual([]);
}, 60000);
