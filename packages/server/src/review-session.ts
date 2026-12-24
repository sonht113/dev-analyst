import { randomUUID } from 'node:crypto';
import type { EditStage } from '@devanalyst/ai';
import type { WorkspaceAccess } from '@devanalyst/analyzer';
import { DevAnalystError, inspectorQuestionSchema, type EditSelection } from '@devanalyst/core';
import { checkDraft, type SourceEdit } from './source-edit.js';
import { reviewDiff } from './review-diff.js';

export function editClock(report: (phase: EditStage) => void) {
  const durations = {
    queued: 0,
    context: 0,
    startup: 0,
    provider: 0,
    validating: 0,
    retry: 0,
    diff: 0,
  };
  let last: keyof typeof durations | undefined;
  let at = performance.now();
  function mark(next?: keyof typeof durations) {
    const now = performance.now();
    if (last) durations[last] += now - at;
    last = next;
    at = now;
  }
  return {
    stage(phase: EditStage) {
      mark(phase);
      report(phase);
    },
    render(edit: SourceEdit) {
      mark('diff');
      const parts = edit.peer
        ? [edit, edit.peer].flatMap((item) =>
            (
              item.parts ?? [
                {
                  line: item.source.start?.line ?? 1,
                  column: item.source.start?.column ?? 1,
                  before: item.before,
                  after: item.after,
                },
              ]
            ).map((p) => ({ ...p, file: item.source.file })),
          )
        : edit.parts;
      const diff = reviewDiff(edit.before, edit.after, edit.source.start?.line ?? 1, parts);
      mark();
      return { diff, timings: durations };
    },
  };
}

export type Propose = (
  key: string,
  target: string,
  instruction: string,
  signal: AbortSignal,
  coding: EditSelection,
  progress: (phase: EditStage) => void,
  draft?: string,
  diagnostics?: readonly { code: number; line: number; column: number }[],
) => Promise<{ edit: SourceEdit; remaining: () => number; localRemaining?: () => number }>;

interface Scope {
  selection: string;
  target: string;
  coding: EditSelection;
  remaining: () => number;
  localRemaining?: () => number;
}

interface Turn {
  controller: AbortController;
  candidate?: SourceEdit;
  restore?: number;
}

export interface Proposal {
  key: string;
  edit: SourceEdit;
  origin: string;
  scope: Scope | null;
  expires: number;
  version: number;
  versions: SourceEdit[];
  comparison: number;
  sequence: number;
  cancelled: number;
  turn: Turn | null;
  watching: boolean;
  closed: AbortSignal;
  dispose: () => void;
}

const stale = { state: 'stale' } as const;

export function reviewSessions(access: Promise<WorkspaceAccess>, propose: Propose) {
  const pending = new Map<string, Proposal>();
  function remember(edit: SourceEdit, origin: string, scope: Scope | null) {
    const life = new AbortController();
    const lifetime = 300000;
    const entry: Proposal = {
      edit,
      origin,
      scope,
      key: randomUUID(),
      expires: Date.now() + lifetime,
      version: 1,
      versions: [edit],
      comparison: 0,
      sequence: 0,
      cancelled: 0,
      turn: null,
      watching: false,
      closed: life.signal,
      dispose() {
        pending.delete(entry.key);
        clearTimeout(timer);
        edit.signal.removeEventListener('abort', entry.dispose);
        entry.turn?.controller.abort();
        life.abort();
      },
    };
    const timer = setTimeout(entry.dispose, lifetime);
    timer.unref();
    if (scope) edit.signal.addEventListener('abort', entry.dispose, { once: true });
    pending.set(entry.key, entry);
    return entry.key;
  }

  function lookup(key: string) {
    const entry = pending.get(key);
    if (entry && entry.expires <= Date.now()) {
      entry.dispose();
      return undefined;
    }
    return entry;
  }

  async function current(entry: Proposal, candidate?: SourceEdit) {
    try {
      await checkDraft(await access, entry.edit);
      if (candidate?.validateSnapshot && !(await candidate.validateSnapshot())) {
        entry.dispose();
        return false;
      }
      return lookup(entry.key) === entry;
    } catch {
      entry.dispose();
      return false;
    }
  }

  async function refine(
    key: string,
    body: URLSearchParams,
    disconnected: AbortSignal,
    report: (stage: EditStage) => void = () => undefined,
  ) {
    const entry = lookup(key);
    const scope = entry?.scope;
    if (!entry || !scope) return stale;
    const balances = () => ({
      remaining: scope.remaining(),
      ...(scope.localRemaining ? { localRemaining: scope.localRemaining() } : {}),
    });
    const action = body.get('action');
    const sequence = Number(body.get('sequence'));
    const allowed = ['action', 'key', 'sequence'];
    if (action === 'refine') {
      allowed.push('instruction');
      if (body.has('issues')) allowed.push('issues');
    }
    if (action === 'restore' || action === 'compare') allowed.push('version');
    if (
      !Number.isSafeInteger(sequence) ||
      sequence < 1 ||
      body.size !== allowed.length ||
      !allowed.every((name) => body.has(name))
    )
      return stale;
    const turn = entry.turn;
    // Parallel POSTs can arrive out of order when Stop is pressed immediately.
    if (action === 'stop' && !turn && sequence === entry.sequence + 1) {
      entry.cancelled = sequence;
      return { state: 'stopped' };
    }
    if (action === 'stop' && sequence === entry.sequence) {
      turn?.controller.abort();
      if (turn?.candidate) entry.turn = null;
      return { state: 'stopped' };
    }
    if (action === 'advance' && sequence === entry.sequence && turn?.candidate) {
      // The iframe has received the comparison. A cancelled delivery cannot publish a draft.
      const candidate = turn.candidate;
      if (!(await current(entry, candidate)) || entry.turn !== turn || disconnected.aborted)
        return stale;
      pending.delete(key);
      entry.edit = candidate;
      if (turn.restore !== undefined) entry.version = turn.restore;
      else {
        entry.versions.push(candidate);
        entry.version = entry.versions.length;
      }
      entry.comparison = 0;
      entry.turn = null;
      entry.key = randomUUID();
      pending.set(entry.key, entry);
      return {
        state: 'ready',
        key: entry.key,
        version: entry.version,
        ...balances(),
        instructionBytes: entry.edit.instructionBytes,
        report: entry.edit.report ?? null,
      };
    }
    if (turn || sequence !== entry.sequence + 1) return stale;
    if (action === 'compare' || action === 'restore') {
      const value = body.get('version');
      if (!value || !/^[0-8]$/.test(value)) return stale;
      const version = Number(value);
      const draft = entry.versions[version - 1];
      if (version === entry.version || (version && !draft)) return stale;
      if (action === 'restore' && (!draft || entry.comparison !== version)) return stale;
      entry.sequence = sequence;
      const active: Turn = { controller: new AbortController() };
      entry.turn = active;
      if (
        !(await current(entry)) ||
        entry.turn !== active ||
        disconnected.aborted ||
        active.controller.signal.aborted
      ) {
        entry.turn = null;
        return stale;
      }
      const start = entry.edit.source.start?.line ?? 1;
      if (action === 'restore' && draft) {
        // Restore is another preview. Only the subsequent confirmation can rotate approval.
        active.candidate = draft;
        active.restore = version;
        return { state: 'preview', diff: reviewDiff(draft.before, draft.after, start) };
      }
      entry.comparison = version;
      entry.turn = null;
      return {
        state: 'compared',
        diff: reviewDiff(draft?.after ?? entry.edit.before, entry.edit.after, start),
      };
    }
    if (action !== 'refine' || scope.coding.method || entry.comparison) return stale;
    const selected = body.get('issues');
    const diagnostics = [];
    if (selected !== null) {
      if (!/^(?:[0-9]|1[01])(?:,(?:[0-9]|1[01])){0,3}$/.test(selected)) return stale;
      const ids = selected.split(',');
      if (new Set(ids).size !== ids.length) return stale;
      for (const id of ids) {
        const hint = entry.edit.report?.issues[Number(id)]?.hint;
        if (!hint) return stale;
        diagnostics.push(hint);
      }
    }
    entry.sequence = sequence;
    if (entry.cancelled === sequence) return { state: 'stopped', ...balances() };
    const instruction = inspectorQuestionSchema.safeParse(body.get('instruction'));
    if (
      !instruction.success ||
      scope.localRemaining?.() === 0 ||
      !scope.remaining() ||
      entry.versions.length >= 8
    )
      return { state: 'retry', ...balances() };
    const active: Turn = { controller: new AbortController() };
    entry.turn = active;
    const signal = AbortSignal.any([active.controller.signal, disconnected, entry.closed]);
    let error = '';
    try {
      if (!(await current(entry))) return stale;
      signal.throwIfAborted();
      const clock = editClock(report);
      const { edit } = await propose(
        scope.selection,
        scope.target,
        instruction.data,
        signal,
        scope.coding,
        clock.stage,
        entry.edit.after,
        diagnostics.length ? diagnostics : undefined,
      );
      if ((await current(entry)) && !signal.aborted) {
        const result = clock.render(edit);
        active.candidate = edit;
        return { state: 'preview', ...result, ...balances() };
      }
    } catch (cause) {
      if (cause instanceof DevAnalystError) error = cause.code;
      if (error === 'SOURCE_CHANGED') entry.dispose();
    }
    const valid = !entry.closed.aborted && (await current(entry));
    entry.turn = null;
    if (!valid) return stale;
    return { state: signal.aborted ? 'stopped' : 'retry', error, ...balances() };
  }

  return {
    remember,
    lookup,
    refine,
    full: () => pending.size >= 32,
    stop() {
      for (const entry of pending.values()) entry.dispose();
    },
  };
}
