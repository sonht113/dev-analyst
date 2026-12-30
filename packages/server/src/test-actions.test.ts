import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildVitestDraft, createWorkspaceAccess, planVitestMerge } from '@devanalyst/analyzer';
import { bridgeOptionsSchema } from '@devanalyst/core';
import { expect, it, vi } from 'vitest';
import { startLocalBridge } from './bridge.js';
import type * as sourceEdit from './source-edit.js';
import { createTestActions } from './test-actions.js';
import { verdict, type ReadyDraft } from './test-runner.js';

const disk = vi.hoisted((): { stall: (() => void) | undefined } => ({ stall: undefined }));
vi.mock('./source-edit.js', async (load) => {
  const actual = await load<typeof sourceEdit>();
  const commitEdit: typeof actual.commitEdit = async (...args) => {
    await actual.commitEdit(...args);
    disk.stall?.();
  };
  return { ...actual, commitEdit };
});

function ready(): ReadyDraft {
  return {
    stage: 'ready',
    target: randomUUID(),
    grant: randomUUID(),
    destination: { provider: 'claude', model: 'sonnet' },
    file: 'orders.test.ts',
    code: '// </pre><script>throw 1</script>',
    lines: [{ id: 'R1', line: 3 }],
  };
}

/** Send the forms that the page and the approval frame submit. */
function poster(port: number, parent: string) {
  const origin = 'http://127.0.0.1:' + port;
  return (review: boolean, key: string, user = true, extra = {}, from = review ? parent : origin) =>
    new Promise<string>((done, reject) => {
      const data = new URLSearchParams({ key, language: 'en', ...extra }).toString();
      const req = request(
        origin + '/__devanalyst/test-' + (review ? 'review' : 'decision'),
        {
          method: 'POST',
          headers: {
            Origin: from,
            'Sec-Fetch-Dest': 'iframe',
            ...(user ? { 'Sec-Fetch-User': '?1' } : {}),
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(data),
          },
        },
        (res) => {
          let html = '';
          res.setEncoding('utf8');
          res.on('data', (value: string) => {
            html += value;
          });
          res.once('error', reject);
          res.once('end', () => done(html || String(res.statusCode)));
        },
      );
      req.once('error', reject);
      req.end(data);
    });
}

it('saves and runs with one approval, then updates and runs the changed case the same way', async () => {
  // Vitest resolves from the workspace, so the isolated project stays inside it.
  const root = await mkdtemp(resolve('tests/fixtures/.test-approval-'));
  const source = {
    include: ['*.ts'],
    exclude: [],
    writeTests: true,
    runTests: true,
    mergeTests: true,
  };
  const parent = 'http://localhost:5173';
  let port = 0;
  const actions = createTestActions(root, createWorkspaceAccess(root, source), source, () => port);
  const bridge = await startLocalBridge({
    testActions: actions,
    settings: bridgeOptionsSchema.parse({ port: 0 }),
    origins: () => [parent],
    onEvent: () => undefined,
    onError: (e) => {
      throw e;
    },
  });
  port = bridge.port;
  const post = poster(port, parent);
  const file = join(root, 'fee.test.ts');
  const target = {
    id: randomUUID(),
    name: 'fee',
    kind: 'unit' as const,
    reason: 'standalone' as const,
    revision: '1'.repeat(64),
    via: [],
    manifests: [],
    tests: [],
    source: { file: 'fee.ts', start: { line: 1, column: 17 }, end: null },
  };
  /** Approve through the same page as a user: one form, one click. */
  async function approve(expected: string, button: string) {
    const cases = [{ id: 'R1', input: '[50]', expected }];
    const names = { suite: 'fee', cases: [{ id: 'R1', title: 'fee(50) → ' + expected }] };
    const draft: ReadyDraft = {
      stage: 'ready',
      target: target.id,
      grant: randomUUID(),
      destination: null,
      ...buildVitestDraft(target, cases, names),
    };
    actions.register(
      'user',
      draft,
      async () => true,
      (original) => planVitestMerge(original, draft.file, target, cases, names),
      'fee.ts',
    );
    const html = await post(true, draft.grant);
    expect(html.match(/<button disabled>[^<]+/g)).toEqual(['<button disabled>' + button]);
    expect(html).toContain('Project code runs with your local privileges');
    const key = /name="key" value="([^"]+)"/.exec(html)?.[1];
    if (!key) throw Error('Missing approval');
    return post(false, key);
  }
  try {
    await writeFile(join(root, 'package.json'), '{"type":"module"}');
    await writeFile(
      join(root, 'fee.ts'),
      'export function fee(total: number) {\n  return total >= 100 ? 0 : 20;\n}\n',
    );
    const wrong = await approve('30', 'Write file and run');
    expect(wrong).toContain('0/1 passed');
    expect(wrong).toContain('R1 · L6 FAIL');
    expect(wrong).toContain('<button disabled>Run again</button>');
    await writeFile(file, (await readFile(file, 'utf8')) + "it('by hand', () => {});\n");
    const fixed = await approve('20', 'Update file and run');
    expect(fixed).toContain('1/1 passed');
    expect(fixed).toContain('Other tests in the file 1 PASS · 0 FAIL · 0 SKIP');
    const saved = await readFile(file, 'utf8');
    expect(saved).toContain('it("R1 · fee(50) → 20"');
    expect(saved).toContain('expect(subject(50)).toBe(20);');
    expect(saved).toContain("it('by hand', () => {});");
    expect(saved).not.toContain('30');
    expect(await approve('20', 'Run Vitest')).toContain('1/1 passed');
    expect(await readFile(file, 'utf8')).toBe(saved);
  } finally {
    await bridge.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 60000);

it('finishes an approved action after a new analysis, but not after a source change or a stop', async () => {
  const root = await mkdtemp(resolve('tests/fixtures/.test-approval-'));
  const source = { include: ['*.ts'], exclude: [], writeTests: true, runTests: true };
  const parent = 'http://localhost:5173';
  let port = 0;
  const actions = createTestActions(root, createWorkspaceAccess(root, source), source, () => port);
  const bridge = await startLocalBridge({
    testActions: actions,
    settings: bridgeOptionsSchema.parse({ port: 0 }),
    origins: () => [parent],
    onEvent: () => undefined,
    onError: (e) => {
      throw e;
    },
  });
  port = bridge.port;
  const post = poster(port, parent);
  const target = {
    id: randomUUID(),
    name: 'fee',
    kind: 'unit' as const,
    reason: 'standalone' as const,
    revision: '1'.repeat(64),
    via: [],
    manifests: [],
    tests: [],
    source: { file: 'fee.ts', start: { line: 1, column: 17 }, end: null },
  };
  /** Opens the approval page. `check` answers whether the reviewed source still matches. */
  async function open(check: (savedHash?: string, started?: boolean) => boolean) {
    const cases = [{ id: 'R1', input: '[50]', expected: '20' }];
    const names = { suite: 'fee', cases: [{ id: 'R1', title: 'fee(50) → 20' }] };
    const draft: ReadyDraft = {
      stage: 'ready',
      target: target.id,
      grant: randomUUID(),
      destination: null,
      ...buildVitestDraft(target, cases, names),
    };
    await rm(join(root, draft.file), { force: true });
    actions.register('user', draft, async (hash, started) => check(hash, started));
    const key = /name="key" value="([^"]+)"/.exec(await post(true, draft.grant))?.[1];
    if (!key) throw Error('Missing approval');
    return { key, file: join(root, draft.file) };
  }
  try {
    await writeFile(join(root, 'package.json'), '{"type":"module"}');
    await writeFile(
      join(root, 'fee.ts'),
      'export function fee(total: number) {\n  return 20;\n}\n',
    );
    // The selection ends right after the click: before the save, and again before the run.
    let live = true;
    const kept = await open((_hash, started) => {
      if (started) {
        live = false;
        actions.revoke('user');
      }
      return !!started || live;
    });
    const finished = await post(false, kept.key);
    expect(finished).toContain('1/1 passed');
    // Its keys are gone, so the page offers nothing that could be refused.
    expect(finished).not.toContain('name="key"');
    expect(actions.saved('user')).toBeUndefined();

    const early = await open(() => true);
    actions.revoke('user');
    expect(await post(false, early.key)).toBe('403');
    await expect(readFile(early.file)).rejects.toMatchObject({ code: 'ENOENT' });

    const changed = await open((_hash, started) => !started);
    expect(await post(false, changed.key)).toContain('Source changed');
    await expect(readFile(changed.file)).rejects.toMatchObject({ code: 'ENOENT' });

    const stopped = await open((hash) => {
      if (hash) actions.stop();
      return true;
    });
    expect(await post(false, stopped.key)).not.toContain('1/1 passed');
  } finally {
    await bridge.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 60000);

it.each([false, true])(
  'requires isolated one-use approval and rechecks the exact original with merge permission %s',
  async (mergeTests) => {
    const root = await mkdtemp(join(tmpdir(), 'devanalyst-test-actions-'));
    const source = {
      include: ['*.ts'],
      exclude: ['secret*'],
      writeTests: true,
      runTests: false,
      mergeTests,
    };
    const access = createWorkspaceAccess(root, source);
    const parent = 'http://localhost:5173';
    let port = 0;
    const actions = createTestActions(root, access, source, () => port);
    const bridge = await startLocalBridge({
      testActions: actions,
      settings: bridgeOptionsSchema.parse({ port: 0 }),
      origins: () => [parent],
      onEvent: () => undefined,
      onError: (e) => {
        throw e;
      },
    });
    port = bridge.port;
    const post = poster(port, parent);
    try {
      const draft = ready(),
        file = join(root, draft.file);
      let current = true;
      actions.register('user', draft, async () => current);
      const review = async () => {
        const html = await post(true, draft.grant);
        expect(html).toContain('&lt;script&gt;');
        expect(html).not.toContain(draft.code);
        const key = /name="key" value="([^"]+)"/.exec(html)?.[1];
        if (!key) throw Error('Missing approval');
        return key;
      };
      expect(await post(false, draft.grant)).toBe('403');
      const first = await review();
      expect(await post(false, first, true, {}, parent)).toBe('404');
      expect(await post(false, first, false)).toBe('403');
      expect(await post(false, first, true, { file: 'other.ts' })).toBe('403');
      current = false;
      expect(await post(false, first)).toContain('Source changed');
      await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
      current = true;
      const decision = await review();
      expect(await post(false, first)).toBe('403');
      const result = await post(false, decision);
      expect(result).toContain('Saved file matches');
      expect(result).not.toContain('Run Vitest');
      expect(await readFile(file, 'utf8')).toBe(draft.code);
      expect(await post(false, decision)).toBe('403');
      await writeFile(file, 'manual');
      expect(await post(true, draft.grant)).toContain('Source changed');
      expect(await readFile(file, 'utf8')).toBe('manual');
      const plan = (original: string) => ({
        kind: 'merge' as const,
        suite: 'Group',
        lines: [{ id: 'R1', line: 5, title: 'R1 · one' }],
        skipped: [],
        updates: [{ id: 'R2', line: 2, before: '</pre>old', after: 'new' }],
        tests: [{ id: 'R2', line: 2 }],
        content: original + '\n// appended',
        addition: '\n// appended',
      });
      actions.register('user', draft, async () => true, plan);
      const initial = await post(true, draft.grant);
      if (!mergeTests) {
        expect(initial).toContain('File differs');
        expect(initial).not.toContain('Update file');
      } else {
        const decisionKey = (html: string) => {
          expect(html).toContain('<button disabled>Update file</button>');
          expect(html).toContain('Updated R2 · Added R1');
          expect(html).toContain('- &lt;/pre&gt;old');
          expect(html).toContain('+ new');
          const value = /name="key" value="([^"]+)"/.exec(html)?.[1];
          if (!value) throw Error('Missing merge approval');
          return value;
        };
        const key = decisionKey(initial);
        await writeFile(file, 'manual change');
        expect(await post(false, key)).toContain('Source changed');
        expect(await readFile(file, 'utf8')).toBe('manual change');
        actions.register('user', draft, async () => true, plan);
        const merged = decisionKey(await post(true, draft.grant));
        // The disk can stall for longer than the watcher's grace period.
        const hash = createHash('sha256').update('manual change\n// appended').digest('hex');
        const started = Date.now();
        const clock = vi.spyOn(Date, 'now');
        const owners: (string | undefined)[] = [];
        disk.stall = () => {
          clock.mockReturnValue(started + 8000);
          owners.push(actions.writer(draft.file, hash));
        };
        try {
          expect(await post(false, merged)).toContain('Test file updated');
          owners.push(actions.writer(draft.file, hash));
          expect(owners).toEqual(['user', 'user']);
          expect(actions.writer(draft.file, 'another revision')).toBeUndefined();
          clock.mockReturnValue(started + 13001);
          expect(actions.writer(draft.file, hash)).toBeUndefined();
        } finally {
          disk.stall = undefined;
          clock.mockRestore();
        }
        expect(await post(false, merged)).toBe('403');
        expect(await readFile(file, 'utf8')).toBe('manual change\n// appended');
        // The review shows the existing file, which is what a run would execute.
        actions.register(
          'user',
          draft,
          async () => true,
          () => ({
            kind: 'duplicate',
            tests: [{ id: 'R1', line: 1, path: ['one'] }],
          }),
        );
        const covered = await post(true, draft.grant);
        expect(covered).toContain('already has these cases');
        expect(covered).toContain('appended');
        expect(covered).not.toContain('&lt;script&gt;');
        expect(covered).not.toContain('Run Vitest');
      }
      actions.register('user', { ...draft, file: 'secret.test.ts' }, async () => true);
      expect(await post(true, draft.grant)).toContain('outside allowed');
      actions.revoke('user');
      expect(await post(true, draft.grant)).toBe('403');
    } finally {
      await bridge.close();
      await rm(root, { recursive: true, force: true });
    }
  },
);
it('accepts only the approved file, case IDs, statuses and matching Vitest exit code', () => {
  const draft = ready(),
    file = resolve(draft.file);
  function report(status: string, id = 'R1', name = file) {
    return JSON.stringify({
      success: status === 'passed',
      testResults: [
        {
          name,
          assertionResults: [{ title: id + ' · revenue', status, failureMessages: ['private'] }],
        },
      ],
    });
  }
  expect(verdict(report('passed'), 0, file, draft, 123)).toEqual({ failed: [], duration: 123 });
  expect(verdict(report('failed'), 1, file, draft, 123)).toEqual({ failed: ['R1'], duration: 123 });
  for (const invalid of [
    report('passed', 'R2'),
    report('passed', 'R1', 'wrong.test.ts'),
    report('pending'),
    report('failed'),
    '{}',
  ]) {
    expect(verdict(invalid, 0, file, draft, 123)).toBe('error');
  }
});

it('reports an existing test only when its suite and title identify one result', () => {
  const file = resolve('orders.test.ts');
  const covered = [
    { id: 'R1', line: 3, path: ['orders', 'empty'] },
    { id: 'R2', line: 4, path: ['orders', 'twice'] },
    { id: 'R3', line: 5 },
    { id: 'R4', line: 6, path: ['orders', 'off'] },
  ];
  const report = (first: string, success: boolean, rows?: unknown[]) =>
    JSON.stringify({
      success,
      testResults: [
        {
          name: file,
          assertionResults: rows ?? [
            { ancestorTitles: ['orders'], title: 'empty', status: first },
            { ancestorTitles: ['other'], title: 'empty', status: 'passed' },
            { ancestorTitles: ['orders'], title: 'twice', status: 'passed' },
            { ancestorTitles: ['orders'], title: 'twice', status: 'passed' },
            { ancestorTitles: ['orders'], title: 'off', status: 'skipped' },
          ],
        },
      ],
    });
  const draft = { ...ready(), covered };
  const unmatched = ['R2', 'R3', 'R4'];
  expect(verdict(report('passed', true), 0, file, draft, 9)).toEqual({
    failed: [],
    duration: 9,
    existing: { passed: 3, failed: 0, skipped: 1 },
    unmatched,
  });
  expect(verdict(report('failed', false), 1, file, draft, 9)).toMatchObject({
    failed: ['R1'],
    existing: { passed: 3, failed: 0 },
    unmatched,
  });
  expect(verdict(report('failed', false), 0, file, draft, 9)).toBe('error');
  expect(verdict(report('unknown', true), 0, file, draft, 9)).toBe('error');
  expect(verdict(report('', true, []), 0, file, draft, 9)).toBe('error');
});

it('matches updated, kept and new cases of one file and counts the other tests apart', () => {
  const file = resolve('orders.test.ts');
  const merged = {
    kind: 'merge' as const,
    content: '',
    addition: '// new',
    suite: 'New',
    updates: [{ id: 'R1', line: 3, before: 'a', after: 'b' }],
    tests: [
      { id: 'R1', line: 3, path: ['orders', 'R1 · one'] },
      { id: 'R2', line: 4, path: ['orders', 'two'] },
    ],
    skipped: ['R2'],
    lines: [{ id: 'R3', line: 9, title: 'R3 · three' }],
  };
  const report = (updated: string, manual: string) =>
    JSON.stringify({
      success: updated === 'passed' && manual === 'passed',
      testResults: [
        {
          name: file,
          assertionResults: [
            { ancestorTitles: ['orders'], title: 'R1 · one', status: updated },
            { ancestorTitles: ['orders'], title: 'two', status: 'passed' },
            { ancestorTitles: ['orders'], title: 'by hand', status: manual },
            { ancestorTitles: ['New'], title: 'R3 · three', status: 'passed' },
          ],
        },
      ],
    });
  const draft = { ...ready(), merged };
  expect(verdict(report('passed', 'passed'), 0, file, draft, 9)).toEqual({
    failed: [],
    duration: 9,
    existing: { passed: 1, failed: 0, skipped: 0 },
    unmatched: [],
  });
  expect(verdict(report('failed', 'failed'), 1, file, draft, 9)).toMatchObject({
    failed: ['R1'],
    existing: { passed: 0, failed: 1, skipped: 0 },
  });
  // Without new cases the file has no suite of its own.
  const only = { ...draft, merged: { ...merged, addition: '', suite: '', lines: [] } };
  expect(verdict(report('passed', 'passed'), 0, file, only, 9)).toMatchObject({
    failed: [],
    existing: { passed: 2, failed: 0, skipped: 0 },
  });
});
