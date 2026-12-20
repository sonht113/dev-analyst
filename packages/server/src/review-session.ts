import { randomUUID } from 'node:crypto';
import type { WorkspaceAccess } from '@devanalyst/analyzer';
import { DevAnalystError, inspectorQuestionSchema, type CodingSelection } from '@devanalyst/core';
import { checkDraft, type SourceEdit } from './source-edit.js';
import { reviewDiff } from './review-diff.js';

export type Propose = (
  key: string,
  target: string,
  instruction: string,
  signal: AbortSignal,
  coding: CodingSelection,
  progress: (phase: 'thinking' | 'validating') => void,
  draft?: string,
) => Promise<{ edit: SourceEdit; remaining: () => number }>;

interface Scope {
  selection: string;
  target: string;
  coding: CodingSelection;
  remaining: () => number;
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

  async function current(entry: Proposal) {
    try {
      await checkDraft(await access, entry.edit);
      return lookup(entry.key) === entry;
    } catch {
      entry.dispose();
      return false;
    }
  }

  async function refine(key: string, body: URLSearchParams, disconnected: AbortSignal) {
    const entry = lookup(key);
    const scope = entry?.scope;
    if (!entry || !scope) return stale;
    const action = body.get('action');
    const sequence = Number(body.get('sequence'));
    const allowed = ['action', 'key', 'sequence'];
    if (action === 'refine') allowed.push('instruction');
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
      if (!(await current(entry)) || entry.turn !== turn || disconnected.aborted) return stale;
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
        remaining: scope.remaining(),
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
    if (action !== 'refine' || entry.comparison) return stale;
    entry.sequence = sequence;
    if (entry.cancelled === sequence) return { state: 'stopped', remaining: scope.remaining() };
    const instruction = inspectorQuestionSchema.safeParse(body.get('instruction'));
    if (!instruction.success || !scope.remaining() || entry.versions.length >= 8)
      return { state: 'retry', remaining: scope.remaining() };
    const active: Turn = { controller: new AbortController() };
    entry.turn = active;
    const signal = AbortSignal.any([active.controller.signal, disconnected, entry.closed]);
    let error = '';
    try {
      const { edit } = await propose(
        scope.selection,
        scope.target,
        instruction.data,
        signal,
        scope.coding,
        () => undefined,
        entry.edit.after,
      );
      if ((await current(entry)) && !signal.aborted) {
        const diff = reviewDiff(edit.before, edit.after, edit.source.start?.line ?? 1);
        active.candidate = edit;
        return { state: 'preview', diff };
      }
    } catch (cause) {
      if (cause instanceof DevAnalystError) error = cause.code;
      if (error === 'SOURCE_CHANGED') entry.dispose();
    }
    const valid = !entry.closed.aborted && (await current(entry));
    entry.turn = null;
    if (!valid) return stale;
    return { state: signal.aborted ? 'stopped' : 'retry', error, remaining: scope.remaining() };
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
