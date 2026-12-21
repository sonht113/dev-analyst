import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { analyzerOptionsSchema } from './analysis-options.js';
import { checkDraftSource, type DraftInput } from './draft-check.js';

async function compare(
  before: string,
  after: string,
  revision?: string,
  ranges?: DraftInput['ranges'],
) {
  const root = await mkdtemp(join(tmpdir(), 'da-check-'));
  try {
    const file = 'App.tsx';
    await writeFile(join(root, file), before);
    await writeFile(join(root, 'user.ts'), 'export const user={name:"Synthetic"};');
    await writeFile(join(root, 'tsconfig.json'), '{"compilerOptions":{"strictNullChecks":true}}');
    const options = analyzerOptionsSchema.parse({
      workspaceRoot: root,
      source: { include: ['*.ts', '*.tsx', '*.json'] },
      tsconfig: 'tsconfig.json',
    });
    return await checkDraftSource(
      options,
      { file, start: null, end: null },
      {
        revision: revision ?? createHash('sha256').update(before).digest('hex'),
        updated: after,
        ranges,
      },
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
it('distinguishes a replaced error at identical counts and leaves a moved one alone', async () => {
  const before = 'import {user} from "./user";\nconst ok=user.oldName;\nconst existing=oldProblem;';
  const next = before.replace('oldName', 'newName').replace('const ok', '\nconst ok');
  const result = await compare(before, next);
  expect(result).toMatchObject({
    state: 'checked',
    report: { before: 2, after: 2, added: 1, removed: 1, issues: [{ code: 2339, line: 3 }] },
  });
  expect(JSON.stringify(result)).not.toContain('newName');
  expect(JSON.stringify(result)).not.toContain('Synthetic');
});
it('compares the same strict-null configuration, resolved symbols and missing dependencies', async () => {
  const before = 'import {user} from "./user"; export const name:string=user.name;';
  const after =
    'import {user} from "./missing"; export const name:string=null; export const value=absent;';
  const result = await compare(before, after);
  expect(result).toMatchObject({
    state: 'checked',
    report: { partial: true, before: 0, added: 3 },
  });
  if (result.state !== 'checked') throw new Error();
  expect(result.report.issues.map((item) => item.code)).toEqual([2307, 2322, 2304]);
  expect(result.report.unresolvedAdded).toBeGreaterThan(0);
  expect(result.report.symbolsAdded).toBeGreaterThan(0);
});
it('does not reclassify an existing JSX diagnostic when the opening tag gets wider', async () => {
  const original = 'export const view=<button id="save">Save</button>';
  expect(
    await compare(
      original,
      original.replace('<button', '<button disabled={unknownOne || unknownTwo}'),
    ),
  ).toMatchObject({ report: { added: 2, removed: 0, issues: [{ code: 2304 }, { code: 2304 }] } });
});
it('preserves errors between two edited attribute values on one line', async () => {
  const before = 'export const view=<button title="X" disabled={missing} id="Y"/>';
  const after = before.replace('X', 'Save').replace('Y', 'send');
  const ranges = ['X', 'Y'].map((value) => ({
    start: before.indexOf(value),
    end: before.indexOf(value) + 1,
    length: 4,
  }));
  expect(await compare(before, after, undefined, ranges)).toMatchObject({
    report: { added: 0, removed: 0 },
  });
});
it('fails closed on an old source hash', async () => {
  expect(await compare('export const a=1', 'export const a=2', '0'.repeat(64))).toEqual({
    state: 'stale',
  });
});
it('matches positions rather than removing identical codes anywhere in the file', async () => {
  const first = 'const one=missing;\nconst two=1;\nconst three=0;';
  const second = 'const one=0;\nconst two=missing;\nconst three=0;';
  expect(await compare(first, second)).toMatchObject({
    report: { before: 1, after: 1, added: 1, removed: 1 },
  });
});
