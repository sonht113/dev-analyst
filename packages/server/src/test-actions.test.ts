import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createWorkspaceAccess } from '@devanalyst/analyzer';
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
    const origin = 'http://127.0.0.1:' + port;
    const post = (
      review: boolean,
      key: string,
      user = true,
      extra = {},
      from = review ? parent : origin,
    ) =>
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
      const plan = () => ({
        kind: 'merge' as const,
        suite: 'Group',
        lines: [{ id: 'R1', line: 5, title: 'R1 · one' }],
        skipped: [],
        addition: '\n// appended',
      });
      actions.register('user', draft, async () => true, plan);
      const initial = await post(true, draft.grant);
      if (!mergeTests) {
        expect(initial).toContain('File differs');
        expect(initial).not.toContain('Merge into existing file');
      } else {
        const decisionKey = (html: string) => {
          expect(html).toContain('Merge into existing file');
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
          expect(await post(false, merged)).toContain('Merged into');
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
        expect(covered).toContain('All cases already exist');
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
    existing: { passed: 4, failed: 0, skipped: 1 },
    unmatched,
  });
  expect(verdict(report('failed', false), 1, file, draft, 9)).toMatchObject({
    failed: ['R1'],
    existing: { passed: 3, failed: 1 },
    unmatched,
  });
  expect(verdict(report('failed', false), 0, file, draft, 9)).toBe('error');
  expect(verdict(report('unknown', true), 0, file, draft, 9)).toBe('error');
  expect(verdict(report('', true, []), 0, file, draft, 9)).toBe('error');
});
