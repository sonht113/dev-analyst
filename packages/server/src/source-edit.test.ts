import { once, EventEmitter } from 'node:events';
import { request } from 'node:http';
import { startLocalBridge } from './bridge.js';
import { createSourceReview } from './source-review.js';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { link, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createWorkspaceAccess } from '@devanalyst/analyzer';
import { afterEach, expect, it, vi } from 'vitest';
import { DevAnalystError, bridgeOptionsSchema } from '@devanalyst/core';
import { reviewSessions } from './review-session.js';
import { commitEdit, previewEdit } from './source-edit.js';

vi.mock(import('node:fs/promises'), async (importOriginal) => {
  const fs = await importOriginal();
  return { ...fs, rename: vi.fn(fs.rename) };
});

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-edit-'));
  roots.push(root);
  const file = 'action.ts';
  const path = join(root, file);
  const original = '// uncommitted\r\nexport const count = 1;\r\n';
  await writeFile(path, original);
  const revision = createHash('sha256').update(original).digest('hex');
  const source = { file, start: { line: 2, column: 22 }, end: { line: 2, column: 23 } };
  const access = await createWorkspaceAccess(root, { include: ['*.ts'], exclude: [] });
  const selection = new AbortController();
  const start = original.indexOf('1');
  const preview = (replacement: string) =>
    previewEdit(access, source, revision, { start, end: start + 1, replacement }, selection.signal);
  const edit = await preview('2 +\n  3');
  const shutdown = new AbortController();
  const write = (undo = false) => commitEdit(root, access, edit, undo, shutdown.signal);
  return { root, access, path, original, preview, write, selection, shutdown, edit };
}

it('rejects invalid syntax, unchanged responses and invisible control characters', async () => {
  const f = await fixture();
  for (const replacement of [')', '1', '2 /*\u202e*/'])
    await expect(f.preview(replacement)).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT' });
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
});
it('rejects overlaps and invalid secondary changes without touching the file', async () => {
  const f = await fixture();
  const revision = createHash('sha256').update(f.original).digest('hex');
  const start = f.original.indexOf('1');
  for (const other of [
    { start, end: start + 1, replacement: '5' },
    { start: start - 1, end: start + 1, replacement: '6' },
    { start: 0, end: 2, replacement: '<' },
  ]) {
    await expect(
      previewEdit(
        f.access,
        f.edit.source,
        revision,
        { start, end: start + 1, replacement: '4', additional: [other] },
        f.selection.signal,
      ),
    ).rejects.toBeDefined();
  }
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
});
it('serializes competing approvals and rejects undo over a later save', async () => {
  const f = await fixture();
  const results = await Promise.allSettled([f.write(), f.write()]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(await readFile(f.path, 'utf8')).toBe(f.original.replace('1', '2 +\r\n  3'));
  await writeFile(f.path, '// developer save');
  await expect(f.write(true)).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe('// developer save');
});
it('checks both revisions and rolls back a failed second rename without clobbering later saves', async () => {
  const f = await fixture();
  const other = join(f.root, 'other.ts');
  await writeFile(other, f.original);
  f.edit.peer = { ...f.edit, source: { ...f.edit.source, file: 'other.ts' } };
  const move = vi.mocked(rename);
  move
    .mockImplementationOnce(async (from, to) => {
      const fs = await vi.importActual<{ rename: typeof rename }>('node:fs/promises');
      await fs.rename(from, to);
    })
    .mockRejectedValueOnce(new Error('second write failed'));
  await expect(f.write()).rejects.toThrow('second write failed');
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
  expect(await readFile(other, 'utf8')).toBe(f.original);
  await f.write();
  expect(await readFile(f.path, 'utf8')).toBe(f.edit.updated);
  expect(await readFile(other, 'utf8')).toBe(f.edit.updated);
  await writeFile(other, '// newer');
  await expect(f.write(true)).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe(f.edit.updated);
  expect(await readFile(other, 'utf8')).toBe('// newer');
});

it('finishes an approved pair when the first rename invalidates the selection', async () => {
  const f = await fixture();
  const other = join(f.root, 'other.ts');
  await writeFile(other, f.original);
  f.edit.peer = { ...f.edit, source: { ...f.edit.source, file: 'other.ts' } };
  const fs = await vi.importActual<{ rename: typeof rename }>('node:fs/promises');
  vi.mocked(rename).mockImplementationOnce(async (from, to) => {
    await fs.rename(from, to);
    f.selection.abort();
  });
  await f.write();
  expect(await readFile(f.path, 'utf8')).toBe(f.edit.updated);
  expect(await readFile(other, 'utf8')).toBe(f.edit.updated);
  await f.write(true);
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
  expect(await readFile(other, 'utf8')).toBe(f.original);
});
function locked() {
  return Object.assign(new Error('Temporary file lock'), { code: 'EPERM' });
}

it('retries a transient undo lock only on Windows', async () => {
  const f = await fixture();
  await f.write();
  vi.mocked(rename).mockClear().mockRejectedValueOnce(locked());
  if (process.platform === 'win32') {
    await f.write(true);
    expect(rename).toHaveBeenCalledTimes(2);
    expect(await readFile(f.path, 'utf8')).toBe(f.original);
  } else {
    await expect(f.write(true)).rejects.toMatchObject({ code: 'EPERM' });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(await readFile(f.path, 'utf8')).toBe(f.edit.updated);
  }
  expect(await readdir(f.root)).toEqual(['action.ts']);
});

it
  .runIf(process.platform === 'win32')
  .each(['save', 'selection', 'shutdown', 'reference', 'staged'])(
  'revalidates the edit after a Windows lock (%s)',
  async (cause) => {
    const f = await fixture();
    const undo = cause === 'save';
    if (undo) await f.write();
    if (cause === 'reference') {
      await writeFile(join(f.root, 'other.ts'), 'old');
      f.edit.references = new Map([['other.ts', createHash('sha256').update('old').digest('hex')]]);
    }
    vi.mocked(rename)
      .mockClear()
      .mockImplementationOnce(async (staged) => {
        if (cause === 'save') await writeFile(f.path, '// developer save');
        if (cause === 'reference') await writeFile(join(f.root, 'other.ts'), 'new');
        if (cause === 'selection') f.selection.abort();
        if (cause === 'shutdown') f.shutdown.abort();
        if (cause === 'staged') await writeFile(staged, 'changed');
        throw locked();
      });
    await expect(f.write(undo)).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(await readFile(f.path, 'utf8')).toBe(undo ? '// developer save' : f.original);
    expect((await readdir(f.root)).some((file) => file.endsWith('.tmp'))).toBe(false);
  },
);

it.each(['EPERM', 'ENOSPC'])('bounds Windows lock retries and propagates %s', async (code) => {
  const f = await fixture();
  const failure = Object.assign(new Error(), { code });
  const replace = vi.mocked(rename).mockClear().mockRejectedValue(failure);
  try {
    await expect(f.write()).rejects.toBe(failure);
    expect(replace).toHaveBeenCalledTimes(process.platform === 'win32' && code === 'EPERM' ? 7 : 1);
    expect(await readFile(f.path, 'utf8')).toBe(f.original);
    expect(await readdir(f.root)).toEqual(['action.ts']);
  } finally {
    replace.mockReset();
  }
});

it('refuses a stale proposal or an invalidated selection', async () => {
  const f = await fixture();
  await writeFile(f.path, '// concurrent save');
  await expect(f.write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe('// concurrent save');
  await writeFile(f.path, f.original);
  f.selection.abort();
  await expect(f.write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
});
it('rejects hard-linked targets before replacement', async () => {
  const f = await fixture();
  await link(f.path, join(f.root, 'other.ts'));
  await expect(f.write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
});

it('checks related source hashes at approval even before a watcher event arrives', async () => {
  const f = await fixture();
  f.edit.references = new Map([['other.ts', createHash('sha256').update('old').digest('hex')]]);
  await writeFile(join(f.root, 'other.ts'), 'new');
  await expect(f.write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  expect(await readFile(f.path, 'utf8')).toBe(f.original);
});

async function draftSession(local = false) {
  const f = await fixture();
  let remaining = 7;
  let release: (() => void) | undefined;
  const drafts: string[] = [];
  const sessions = reviewSessions(
    Promise.resolve(f.access),
    async (_key, _target, instruction, _signal, _coding, _progress, draft) => {
      remaining--;
      drafts.push(draft ?? '');
      if (instruction === 'wait')
        await new Promise<void>((done) => {
          release = done;
        });
      if (instruction === 'quota') throw new DevAnalystError('AI_QUOTA_EXHAUSTED', 'Unavailable');
      return { edit: await f.preview(String(10 - remaining)), remaining: () => remaining };
    },
  );
  const token = sessions.remember(f.edit, 'http://localhost', {
    selection: 'selection',
    target: 'element',
    remaining: () => remaining,
    coding: local
      ? { method: 'local', context: 'selection', include: [] }
      : {
          provider: 'claude',
          model: 'sonnet',
          context: 'selection',
          effort: 'medium',
          include: [],
        },
  });
  const request = (key: string, action: string, sequence: number, instruction?: string) =>
    sessions.refine(
      key,
      new URLSearchParams({
        key,
        action,
        sequence: String(sequence),
        ...(instruction ? { instruction } : {}),
      }),
      new AbortController().signal,
    );
  return { ...f, token, sessions, request, drafts, release: () => release?.() };
}

it('rejects a forged refinement on a local value without contacting a provider', async () => {
  const { sessions, request, token, drafts } = await draftSession(true);
  try {
    expect(await request(token, 'refine', 1, 'send to AI')).toEqual({ state: 'stale' });
    expect(drafts).toEqual([]);
  } finally {
    sessions.stop();
  }
});
it('accepts only current, selected diagnostic indices and rejects extra payloads', async () => {
  const { sessions, token, request, drafts } = await draftSession();
  try {
    for (const issues of ['0', '-1', '0,0', '0,1,2,3,4', 'TS1234', 'fake']) {
      const params = new URLSearchParams({
        key: token,
        action: 'refine',
        sequence: '1',
        instruction: 'fix',
        issues,
      });
      expect(await sessions.refine(token, params, new AbortController().signal)).toEqual({
        state: 'stale',
      });
    }
    expect(drafts).toEqual([]);
    expect(await request(token, 'refine', 1, 'normal')).toMatchObject({ state: 'preview' });
  } finally {
    sessions.stop();
  }
});
it('invalidates a draft if its checked dependencies change before delivery or approval', async () => {
  const { sessions, token, request, edit, write, path, original } = await draftSession();
  try {
    expect(await request(token, 'refine', 1, 'again')).toMatchObject({ state: 'preview' });
    const candidate = sessions.lookup(token)?.turn?.candidate;
    if (!candidate) throw new Error('Missing draft');
    candidate.validateSnapshot = async () => false;
    expect(await request(token, 'advance', 1)).toEqual({ state: 'stale' });
    expect(sessions.lookup(token)).toBeUndefined();
    edit.validateSnapshot = async () => false;
    await expect(write()).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
    expect(await readFile(path, 'utf8')).toBe(original);
  } finally {
    sessions.stop();
  }
});

it('rotates approval once per delivered version without extending the original deadline', async () => {
  const { sessions, token, request, drafts, edit, original, path } = await draftSession();
  const expires = sessions.lookup(token)?.expires;
  expect(await request(token, 'refine', 1, 'again')).toMatchObject({ state: 'preview' });
  const result = await request(token, 'advance', 1);
  if (!('key' in result) || !result.key) throw new Error('No new key');
  expect(result).toMatchObject({ version: 2, remaining: 6 });
  expect(sessions.lookup(token)).toBeUndefined();
  expect(await request(token, 'advance', 1)).toEqual({ state: 'stale' });
  const next = sessions.lookup(result.key);
  expect(next?.expires).toBe(expires);
  expect(next?.edit.original).toBe(original);
  expect(next?.edit.before).toBe(edit.before);
  expect(await request(result.key, 'refine', 2, 'again')).toMatchObject({ state: 'preview' });
  expect(drafts).toEqual([edit.after, '4']);
  expect(await readFile(path, 'utf8')).toBe(original);
  vi.useFakeTimers();
  try {
    vi.setSystemTime(Date.now() + 300001);
    expect(await request(result.key, 'advance', 2)).toEqual({ state: 'stale' });
    expect(sessions.lookup(result.key)).toBeUndefined();
  } finally {
    vi.useRealTimers();
    sessions.stop();
  }
});

it('compares and restores a checked draft without consuming a request or renewing its lifetime', async () => {
  const { sessions, token, request, drafts, edit, original, path } = await draftSession();
  const expires = sessions.lookup(token)?.expires;
  await request(token, 'refine', 1, 'again');
  const second = await request(token, 'advance', 1);
  if (!('key' in second) || !second.key) throw new Error('Missing v2');
  const select = (key: string, action: string, version: string, sequence: number) =>
    sessions.refine(
      key,
      new URLSearchParams({ key, action, version, sequence: String(sequence) }),
      new AbortController().signal,
    );
  expect(await select(second.key, 'restore', '1', 2)).toEqual({ state: 'stale' });
  expect(await select(second.key, 'compare', '9', 2)).toEqual({ state: 'stale' });
  expect(await select(second.key, 'compare', '1', 2)).toMatchObject({
    state: 'compared',
    diff: { added: 1, removed: 2 },
  });
  expect(await request(second.key, 'refine', 3, 'wrong baseline')).toEqual({ state: 'stale' });
  expect(await select(second.key, 'restore', '1', 3)).toMatchObject({ state: 'preview' });
  expect(sessions.lookup(second.key)?.version).toBe(2);
  const restored = await request(second.key, 'advance', 3);
  if (!('key' in restored) || !restored.key) throw new Error('Missing restored key');
  expect(restored).toMatchObject({ version: 1, remaining: 6 });
  expect(sessions.lookup(second.key)).toBeUndefined();
  const current = sessions.lookup(restored.key);
  expect(current?.edit).toBe(edit);
  expect(current?.expires).toBe(expires);
  expect(await readFile(path, 'utf8')).toBe(original);
  await request(restored.key, 'refine', 4, 'branch');
  const third = await request(restored.key, 'advance', 4);
  expect(third).toMatchObject({ version: 3, remaining: 5 });
  expect(drafts).toEqual([edit.after, edit.after]);
  if (!('key' in third) || !third.key) throw new Error('Missing v3');
  expect(await select(third.key, 'compare', '2', 5)).toMatchObject({ state: 'compared' });
  expect(await select(third.key, 'restore', '2', 6)).toMatchObject({ state: 'preview' });
  await writeFile(path, original + '// saved');
  expect(await request(third.key, 'advance', 6)).toEqual({ state: 'stale' });
  expect(sessions.lookup(third.key)).toBeUndefined();
  sessions.stop();
});

it('blocks duplicate, stopped and late responses and keeps the previous draft on retryable errors', async () => {
  const { sessions, token, request, release, edit, selection } = await draftSession();
  const job = request(token, 'refine', 1, 'wait');
  expect(await request(token, 'refine', 2, 'again')).toEqual({ state: 'stale' });
  await request(token, 'stop', 1);
  release();
  expect(await job).toMatchObject({ state: 'stopped' });
  expect(await request(token, 'advance', 1)).toEqual({ state: 'stale' });
  expect(await request(token, 'refine', 2, 'quota')).toMatchObject({
    state: 'retry',
    error: 'AI_QUOTA_EXHAUSTED',
  });
  expect(sessions.lookup(token)?.edit).toBe(edit);
  const late = request(token, 'refine', 3, 'wait');
  selection.abort();
  release();
  expect(await late).toEqual({ state: 'stale' });
  expect(sessions.lookup(token)).toBeUndefined();
});

it('charges retries against the same selection budget and rejects instructions over 500 characters', async () => {
  const { sessions, token, request, drafts } = await draftSession();
  expect(await request(token, 'refine', 1, 'x'.repeat(501))).toMatchObject({
    state: 'retry',
    remaining: 7,
  });
  for (let sequence = 2; sequence <= 8; sequence++)
    expect(await request(token, 'refine', sequence, 'quota')).toMatchObject({
      state: 'retry',
      remaining: 8 - sequence,
    });
  expect(await request(token, 'refine', 9, 'again')).toMatchObject({
    state: 'retry',
    remaining: 0,
  });
  expect(drafts).toHaveLength(7);
  sessions.stop();
});

it.each(['action.ts', 'related.ts'])(
  'revokes the key if %s changes before version advancement',
  async (file) => {
    const { sessions, token, request, root, edit } = await draftSession();
    await writeFile(join(root, 'related.ts'), 'original');
    edit.references = new Map([
      ['related.ts', createHash('sha256').update('original').digest('hex')],
    ]);
    expect(await request(token, 'refine', 1, 'again')).toMatchObject({ state: 'preview' });
    await writeFile(join(root, file), 'changed');
    expect(await request(token, 'advance', 1)).toEqual({ state: 'stale' });
    expect(sessions.lookup(token)).toBeUndefined();
  },
);

it('discards out-of-order and already delivered turns on Stop, retaining the old approval', async () => {
  const { sessions, token, request, drafts, edit } = await draftSession();
  await request(token, 'stop', 1);
  expect(await request(token, 'refine', 1, 'again')).toEqual({ state: 'stopped', remaining: 7 });
  expect(drafts).toHaveLength(0);
  await request(token, 'refine', 2, 'again');
  await request(token, 'stop', 2);
  expect(await request(token, 'advance', 2)).toEqual({ state: 'stale' });
  expect(sessions.lookup(token)?.edit).toBe(edit);
  sessions.stop();
});

it('refuses supplied code, paths and coding overrides and drops disconnected deliveries', async () => {
  const { sessions, token, drafts, release, request } = await draftSession();
  const controller = new AbortController();
  const body = new URLSearchParams({
    key: token,
    action: 'refine',
    sequence: '1',
    instruction: 'wait',
  });
  for (const name of ['replacement', 'file', 'target', 'model', 'provider', 'include', 'context']) {
    body.set(name, 'override');
    expect(await sessions.refine(token, body, controller.signal)).toEqual({ state: 'stale' });
    body.delete(name);
  }
  expect(drafts).toHaveLength(0);
  const job = sessions.refine(token, body, controller.signal);
  controller.abort();
  release();
  expect(await job).toMatchObject({ state: 'stopped' });
  expect(await request(token, 'advance', 1)).toEqual({ state: 'stale' });
  sessions.stop();
});

it('revokes the pending decision on a real review frame disconnect', async () => {
  const f = await fixture();
  const parent = 'http://127.0.0.1:5173';
  const review = createSourceReview(f.root, Promise.resolve(f.access), async () => ({
    edit: f.edit,
    remaining: () => 7,
  }));
  const events = new EventEmitter();
  const listening = once(events, 'watch');
  const closed = once(events, 'closed');
  const bridge = await startLocalBridge({
    settings: bridgeOptionsSchema.parse({ port: 0 }),
    origins: () => [parent],
    onEvent: () => undefined,
    onError: (error) => {
      throw error;
    },
    review: {
      ...review,
      async handle(req, res, initial, origins) {
        await review.handle(req, res, initial, origins);
        if (req.url === '/__devanalyst/refine') {
          res.once('close', () => events.emit('closed'));
          events.emit('watch');
        }
      },
    },
  });
  const origin = 'http://127.0.0.1:' + bridge.port;
  const post = (endpoint: string, fields: Record<string, string>, signal?: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      const body = new URLSearchParams(fields).toString();
      const req = request(
        origin + '/__devanalyst/' + endpoint,
        {
          method: 'POST',
          signal,
          headers: {
            Origin: endpoint === 'review' ? parent : origin,
            'Sec-Fetch-Dest': endpoint === 'refine' ? 'empty' : 'iframe',
            'Sec-Fetch-User': '?1',
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(body),
          },
        },
        (response) => {
          let text = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => {
            text += chunk;
          });
          response.once('end', () => resolve(text));
          response.once('error', reject);
        },
      );
      req.once('error', reject);
      req.end(body);
    });
  try {
    const html = await post('review', {
      key: 'selected',
      target: 'element',
      instruction: 'Change',
      provider: 'claude',
      model: 'sonnet',
      effort: 'medium',
      context: 'selection',
    });
    const key = html.match(/name="key" value="([^"]+)"/)?.[1];
    if (!key) throw new Error('Missing decision key');
    const frame = new AbortController();
    const watch = post('refine', { key, action: 'watch' }, frame.signal);
    await listening;
    frame.abort();
    await expect(watch).rejects.toMatchObject({ name: 'AbortError' });
    await closed;
    expect(await post('decision', { parent, key, action: 'apply' })).toContain('session expired');
    expect(await readFile(f.path, 'utf8')).toBe(f.original);
  } finally {
    await bridge.close();
  }
});
