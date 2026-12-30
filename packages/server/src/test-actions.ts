import { createHash, randomUUID } from 'node:crypto';
import { lstat, realpath, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import type { DevAnalystConfig } from '@devanalyst/core';
import type { MutationPlan, VitestMerge } from '@devanalyst/analyzer';
import { commitEdit } from './source-edit.js';
import { fields } from './source-review.js';
import {
  runMutants,
  runVitest,
  type MutationReport,
  type Outcome,
  type ReadyDraft,
} from './test-runner.js';
import { renderTestReview } from './test-action-ui.js';

type Action = 'write' | 'merge' | 'run' | 'mutate';
type State = 'conflict' | 'denied' | 'stale' | 'absent' | 'saved' | VitestMerge['kind'];
const digest = (code: string) => createHash('sha256').update(code).digest('hex');
interface Session {
  draft: ReadyDraft & { subject?: string };
  /** Once the user approved an action, only the source it was approved for has to match. */
  check: (savedHash?: string, started?: boolean) => Promise<boolean>;
  plan: ((original: string) => VitestMerge) | undefined;
  preview?: { original: string; change: VitestMerge };
  savedHash?: string;
  expires: number;
  controller: AbortController;
  timer: NodeJS.Timeout;
  decisions?: { key: string; action: Action; origin: string }[];
  result?: Outcome;
  mutants: ((source: string) => MutationPlan) | undefined;
  mutation?: MutationReport;
  writing?: { hash: string; until: number };
  /** The user approved an action of this session and it has not finished. */
  started?: boolean;
}

/** The file on disk is the reviewed one: just saved, or it already had every approved case. */
const runnable = (state: State | 'error' | 'busy') => state === 'saved' || state === 'duplicate';
const passed = (result: Outcome | undefined) =>
  typeof result === 'object' && !result.failed.length && !result.existing?.failed;

// No file, contents, command or arguments come from the browser.
export function createTestActions(
  root: string,
  access: Promise<WorkspaceAccess>,
  source: DevAnalystConfig['source'],
  port: () => number | undefined,
) {
  const sessions = new Map<string, Session>();
  let busy = false;
  let running: Session | undefined;
  /**
   * Withdraw the approval of a client. The browser analyses its element again whenever any source
   * file changes, so an action in progress continues. It still ends when its page closes or its
   * own source changes, and it offers no further action.
   */
  function revoke(client: string) {
    const session = sessions.get(client);
    if (session) {
      clearTimeout(session.timer);
      if (!session.started) session.controller.abort();
    }
    sessions.delete(client);
  }
  function register(
    client: string,
    draft: ReadyDraft,
    check: Session['check'],
    plan?: Session['plan'],
    subject?: string,
    mutants?: Session['mutants'],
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
      mutants: draft.runner || !subject ? undefined : mutants,
      expires: Date.now() + 300000,
      controller: new AbortController(),
      timer: setTimeout(() => revoke(client), 300000).unref(),
    });
  }
  /** The grace period for the watcher starts once the file is on disk, which can be slow. */
  async function save(session: Session, code: string, write: () => Promise<void>) {
    const own = { hash: digest(code), until: Infinity };
    session.writing = own;
    try {
      await write();
      session.savedHash = own.hash;
    } finally {
      own.until = Date.now() + 5000;
    }
  }
  async function inspect(session: Session): Promise<State> {
    const { draft, check, controller } = session;
    const policy = await access;
    const path = resolve(root, draft.file);
    if (
      !(await check(session.savedHash, session.started)) ||
      controller.signal.aborted ||
      (!session.started && session.expires <= Date.now())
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
      key &&
      [...sessions.values()].find((s) =>
        review ? s.draft.grant === key : s.decisions?.some((d) => d.key === key),
      );
    const decision = session ? session.decisions?.find((d) => d.key === key) : undefined;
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
    // Consume every frame-only capability synchronously, including on failure.
    delete session.decisions;
    const language = body.get('language');
    const { draft, controller } = session;
    const execute = !!source.runTests;
    const render = (state: State | 'error' | 'busy', action?: Action) => {
      const result = runnable(state) ? session.result : undefined;
      // A fault is only informative when every test passed on the original source.
      const actions: Action[] = action && [...sessions.values()].includes(session) ? [action] : [];
      if (actions.includes('run') && session.mutants && passed(result)) actions.push('mutate');
      const decisions = actions.map((action) => ({ key: randomUUID(), origin, action }));
      session.decisions = decisions;
      renderTestReview(response, {
        origin,
        language,
        draft,
        change: session.preview?.change,
        existing: state === 'duplicate' ? session.preview?.original : undefined,
        state,
        decisions,
        execute,
        result,
        mutation: runnable(state) ? session.mutation : undefined,
      });
    };
    if (busy) return render('busy');
    busy = true;
    const disconnected = new AbortController();
    response.once('close', () => disconnected.abort());
    const signal = AbortSignal.any([controller.signal, disconnected.signal]);
    try {
      if (!review) {
        // The user approved exactly this source and file, so both must still match from here on.
        session.started = true;
        running = session;
      }
      let state = await inspect(session);
      if (!review && decision && !signal.aborted) {
        const preview = session.preview;
        const reviewed = state;
        const prepared = {
          ...draft,
          ...(preview?.change.kind === 'merge' ? { merged: preview.change } : {}),
          ...(preview?.change.kind === 'duplicate' ? { covered: preview.change.tests } : {}),
        };
        // The approval page names both steps when saving also runs the file.
        const run = async () => {
          const reviewed = state;
          delete session.mutation;
          delete session.result;
          const originalSource = draft.subject
            ? await (await access).readSource(draft.subject)
            : undefined;
          session.result = await runVitest(
            await realpath(root),
            {
              ...prepared,
              ...(originalSource !== undefined ? { originalSource } : {}),
            },
            signal,
            async () => (await inspect(session)) === reviewed,
          );
          state = await inspect(session);
        };
        if (decision.action === 'write' && source.writeTests && state === 'absent') {
          await save(session, draft.code, () =>
            writeFile(resolve(root, draft.file), draft.code, { flag: 'wx', mode: 0o600 }),
          );
          state = await inspect(session);
          if (execute && runnable(state)) await run();
        } else if (
          decision.action === 'merge' &&
          source.mergeTests &&
          state === 'merge' &&
          preview?.change.kind === 'merge'
        ) {
          const { original, change } = preview;
          const updated = change.content;
          await save(session, updated, async () =>
            commitEdit(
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
                validateSnapshot: () => session.check(undefined, true),
              },
              false,
              signal,
            ),
          );
          state = await inspect(session);
          if (execute && runnable(state)) await run();
        } else if (decision.action === 'run' && execute && runnable(state)) {
          await run();
        } else if (
          decision.action === 'mutate' &&
          execute &&
          runnable(state) &&
          session.mutants &&
          draft.subject &&
          passed(session.result)
        ) {
          delete session.mutation;
          const plan = session.mutants(await (await access).readSource(draft.subject));
          session.mutation = await runMutants(
            await realpath(root),
            prepared,
            signal,
            async () => (await inspect(session)) === reviewed,
            plan,
          );
          state = await inspect(session);
        } else return render(runnable(state) ? 'stale' : state);
      }
      if (signal.aborted) return render('stale');
      render(
        state,
        state === 'merge' && source.mergeTests
          ? 'merge'
          : runnable(state) && execute
            ? 'run'
            : state === 'absent' && source.writeTests
              ? 'write'
              : undefined,
      );
    } catch {
      render('error');
    } finally {
      busy = false;
      running = undefined;
      delete session.started;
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
    /** The test file that this client approved and saved, so its presence is not a source change. */
    saved(client: string) {
      const session = sessions.get(client);
      return session?.savedHash ? { file: session.draft.file, hash: session.savedHash } : undefined;
    },
    handle,
    stop() {
      for (const client of sessions.keys()) revoke(client);
      running?.controller.abort();
    },
  };
}
