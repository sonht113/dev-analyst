import { createHash, randomUUID } from 'node:crypto';
import { lstat, realpath, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import type { DevAnalystConfig } from '@devanalyst/core';
import type { VitestMerge } from '@devanalyst/analyzer';
import { commitEdit } from './source-edit.js';
import { fields } from './source-review.js';
import { runVitest, type ReadyDraft, type Outcome } from './test-runner.js';
import { renderTestReview } from './test-action-ui.js';

type Action = 'write' | 'merge' | 'run';
type State = 'conflict' | 'denied' | 'stale' | 'absent' | 'saved' | VitestMerge['kind'];
const digest = (code: string) => createHash('sha256').update(code).digest('hex');
interface Session {
  draft: ReadyDraft & { subject?: string };
  check: (savedHash?: string) => Promise<boolean>;
  plan: ((original: string) => VitestMerge) | undefined;
  preview?: { original: string; change: VitestMerge };
  savedHash?: string;
  expires: number;
  controller: AbortController;
  timer: NodeJS.Timeout;
  decision?: { key: string; action: Action; origin: string };
  result?: Outcome;
  writing?: { hash: string; until: number };
}

// No file, contents, command or arguments come from the browser.
export function createTestActions(
  root: string,
  access: Promise<WorkspaceAccess>,
  source: DevAnalystConfig['source'],
  port: () => number | undefined,
) {
  const sessions = new Map<string, Session>();
  let busy = false;
  function revoke(client: string) {
    const session = sessions.get(client);
    if (session) {
      clearTimeout(session.timer);
      session.controller.abort();
    }
    sessions.delete(client);
  }
  function register(
    client: string,
    draft: ReadyDraft,
    check: Session['check'],
    plan?: Session['plan'],
    subject?: string,
  ) {
    revoke(client);
    const bound = port();
    if (!bound || (!source.writeTests && !source.runTests && !source.mergeTests)) return;
    if (draft.runner || draft.file.endsWith('.component.test.ts')) plan = undefined;
    if (!plan && !source.writeTests && !source.runTests) return;
    draft.actions = {
      port: bound,
      write: !!source.writeTests,
      run: !!source.runTests,
      ...(source.mergeTests && plan ? { merge: true } : {}),
    };
    sessions.set(client, {
      draft: subject ? { ...draft, subject } : draft,
      check,
      plan,
      expires: Date.now() + 300000,
      controller: new AbortController(),
      timer: setTimeout(() => revoke(client), 300000).unref(),
    });
  }
  async function inspect(session: Session): Promise<State> {
    const { draft, check, controller } = session;
    const policy = await access;
    const path = resolve(root, draft.file);
    if (
      !(await check(session.savedHash)) ||
      controller.signal.aborted ||
      session.expires <= Date.now()
    )
      return 'stale';
    if (
      !/\.(test|spec)\.tsx?$/.test(draft.file) ||
      (await policy.sourcePath(path, true)) !== draft.file ||
      (await realpath(dirname(path))) !== dirname(resolve(await realpath(root), draft.file))
    )
      return 'denied';
    const stats = await lstat(path).catch((error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
      throw error;
    });
    if (!stats)
      return session.preview || session.savedHash || !draft.file.endsWith('.test.ts')
        ? 'stale'
        : 'absent';
    if (
      !stats.isFile() ||
      stats.nlink !== 1 ||
      (await policy.canonicalSourcePath(path)) !== draft.file
    )
      return 'conflict';
    const original = await policy.readSource(draft.file);
    if (session.savedHash) return digest(original) === session.savedHash ? 'saved' : 'stale';
    if (session.preview)
      return original === session.preview.original ? session.preview.change.kind : 'stale';
    if (original === draft.code) return 'saved';
    if (!source.mergeTests || !session.plan) return 'conflict';
    if (!(stats.mode & 0o200) || stats.size !== Buffer.byteLength(original)) return 'denied';
    const change = session.plan(original);
    session.preview = { original, change };
    return change.kind;
  }
  async function handle(
    request: IncomingMessage,
    response: ServerResponse,
    review: boolean,
    origins: readonly string[],
  ) {
    const body = await fields(request);
    const key = body?.get('key');
    const session =
      key && [...sessions.values()].find((s) => (review ? s.draft.grant : s.decision?.key) === key);
    const decision = session && session.decision;
    const origin = review ? request.headers.origin : decision && decision.origin;
    if (
      !session ||
      !origin ||
      !origins.includes(origin) ||
      body?.size !== 2 ||
      !body.has('language') ||
      (!review && (!decision || request.headers['sec-fetch-user'] !== '?1'))
    ) {
      response.writeHead(403).end();
      return;
    }
    // Consume the frame-only capability synchronously, including on failure.
    delete session.decision;
    const language = body.get('language');
    const { draft, controller } = session;
    const render = (state: State | 'error' | 'busy', action?: Action) => {
      const token = randomUUID();
      if (action) session.decision = { key: token, origin, action };
      renderTestReview(response, {
        origin,
        language,
        draft,
        change: session.preview?.change,
        state,
        action,
        token,
        result: state === 'saved' ? session.result : undefined,
      });
    };
    if (busy) return render('busy');
    busy = true;
    const disconnected = new AbortController();
    response.once('close', () => disconnected.abort());
    const signal = AbortSignal.any([controller.signal, disconnected.signal]);
    try {
      let state = await inspect(session);
      if (!review && decision && !signal.aborted) {
        const preview = session.preview;
        if (decision.action === 'write' && source.writeTests && state === 'absent') {
          session.writing = {
            hash: digest(draft.code),
            until: Date.now() + 5000,
          };
          await writeFile(resolve(root, draft.file), draft.code, { flag: 'wx', mode: 0o600 });
          session.savedHash = session.writing.hash;
          state = await inspect(session);
        } else if (
          decision.action === 'merge' &&
          source.mergeTests &&
          state === 'merge' &&
          preview?.change.kind === 'merge'
        ) {
          const { original, change } = preview;
          const updated = original + change.addition;
          session.writing = { hash: digest(updated), until: Date.now() + 5000 };
          await commitEdit(
            root,
            await access,
            {
              source: { file: draft.file, start: null, end: null },
              original,
              updated,
              before: '',
              after: change.addition,
              references: new Map(),
              signal,
              validateSnapshot: session.check,
            },
            false,
            signal,
          );
          session.savedHash = session.writing.hash;
          state = await inspect(session);
        } else if (decision.action === 'run' && source.runTests && state === 'saved') {
          session.result = await runVitest(
            await realpath(root),
            preview?.change.kind === 'merge' ? { ...draft, merged: preview.change } : draft,
            signal,
            async () => (await inspect(session)) === 'saved',
          );
          state = await inspect(session);
        } else return render(state === 'saved' ? 'stale' : state);
      }
      if (signal.aborted) return render('stale');
      render(
        state,
        state === 'merge' && source.mergeTests
          ? 'merge'
          : state === 'saved' && source.runTests
            ? 'run'
            : state === 'absent' && source.writeTests
              ? 'write'
              : undefined,
      );
    } catch {
      render('error');
    } finally {
      busy = false;
    }
  }
  return {
    register,
    revoke,
    // Preserve only this client's selection during the watcher's echo of the exact new file.
    writer(file: string, hash: string | undefined) {
      for (const [client, s] of sessions) {
        if (
          s.writing &&
          s.draft.file === file &&
          s.writing.hash === hash &&
          s.writing.until > Date.now()
        )
          return client;
      }
      return undefined;
    },
    handle,
    stop() {
      for (const client of sessions.keys()) revoke(client);
    },
  };
}
