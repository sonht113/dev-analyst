import { createHash, randomUUID } from 'node:crypto';
import { lstat, open, realpath, rename, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { validSourceSyntax, type DraftCheck, type WorkspaceAccess } from '@devanalyst/analyzer';
import { DevAnalystError, type SourceReference } from '@devanalyst/core';

/** Internal distinction between exhausted selection counters and prompt size. */
export class EditLimitError extends DevAnalystError {
  constructor(readonly limit: 'local' | 'provider') {
    super('AI_BUDGET_EXCEEDED', 'Selection limit reached.');
  }
}

type Checked = Extract<DraftCheck, { state: 'checked' }>['report'];
export type CheckReport = Omit<Checked, 'issues'> & {
  issues: (Checked['issues'][number] & { hint?: { code: number; line: number; column: number } })[];
};
type Span = { start: number; end: number; replacement: string };
export class PartialEditError extends Error {}
export interface SourceEdit {
  peer?: SourceEdit;
  parts?: { start: number; line: number; column: number; before: string; after: string }[];
  report?: CheckReport;
  validateSnapshot?: () => Promise<boolean>;
  source: SourceReference;
  original: string;
  updated: string;
  before: string;
  after: string;
  signal: AbortSignal;
  references: ReadonlyMap<string, string>;
  impact?: 'caller' | 'shared';
  instructionBytes?: number;
}

function changed() {
  return new DevAnalystError('SOURCE_CHANGED', 'Select the current source again.');
}

export async function previewEdit(
  access: WorkspaceAccess,
  source: SourceReference,
  revision: string,
  span: Span & { additional?: readonly Span[] },
  signal: AbortSignal,
  references: ReadonlyMap<string, string> = new Map(),
): Promise<SourceEdit> {
  const original = await access.readSource(source.file);
  if (signal.aborted || createHash('sha256').update(original).digest('hex') !== revision)
    throw changed();
  const ordered = [span, ...(span.additional ?? [])].sort((a, b) => a.start - b.start);
  if (ordered.length > 4) throw changed();
  let cursor = 0,
    updated = '';
  const parts = ordered.map(({ start, end, replacement }) => {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < cursor ||
      end <= start ||
      end > original.length
    )
      throw changed();
    const before = original.slice(start, end);
    const after = replacement.replace(/\r?\n/g, original.includes('\r\n') ? '\r\n' : '\n');
    if (
      !after.trim() ||
      before === after ||
      after.length > 8192 ||
      /[\p{Cc}\p{Cf}\u2028\u2029]/u.test((before + after).replace(/\r?\n|\t/g, ''))
    )
      throw new DevAnalystError('AI_INVALID_OUTPUT', 'Invalid replacement.');
    updated += original.slice(cursor, start) + after;
    cursor = end;
    const prefix = original.slice(0, start);
    return {
      start,
      line: prefix.split('\n').length,
      column: start - prefix.lastIndexOf('\n'),
      before,
      after,
    };
  });
  updated += original.slice(cursor);
  const primary = parts[ordered.indexOf(span)];
  if (!primary) throw changed();
  const { before, after } = primary;
  // Keep every displayed change unambiguous, including direction and line breaks.
  if (
    !before ||
    after.length > 8192 ||
    original === updated ||
    Buffer.byteLength(updated) > 256 * 1024 ||
    /[\p{Cc}\p{Cf}\u2028\u2029]/u.test((before + after + source.file).replace(/\r?\n|\t/g, '')) ||
    !validSourceSyntax(source.file, updated)
  )
    throw new DevAnalystError('AI_INVALID_OUTPUT', 'The replacement is invalid or identical.');
  return {
    source,
    original,
    updated,
    before,
    after,
    signal,
    references,
    ...(parts.length > 1 ? { parts } : {}),
  };
}

async function checkReferences(access: WorkspaceAccess, edit: SourceEdit) {
  if (edit.validateSnapshot && !(await edit.validateSnapshot())) throw changed();
  for (const [reference, revision] of edit.references) {
    const text = await access.readSource(reference);
    if (createHash('sha256').update(text).digest('hex') !== revision) throw changed();
  }
}

export async function checkDraft(access: WorkspaceAccess, edit: SourceEdit) {
  if (edit.peer) await checkDraft(access, edit.peer);
  await checkReferences(access, edit);
  if ((await access.readSource(edit.source.file)) !== edit.original || edit.signal.aborted)
    throw changed();
}

// A Windows watcher can briefly hold a handle without delete sharing after a save.
const renameDelays = [20, 40, 80, 160, 320, 400];
function retryableRename(error: unknown): boolean {
  return (
    process.platform === 'win32' &&
    error instanceof Error &&
    'code' in error &&
    (error.code === 'EPERM' || error.code === 'EBUSY' || error.code === 'EACCES')
  );
}

// Serialize compare-and-replace across tabs and development servers in this process.
const writing = new Set<string>();
export async function commitEdit(
  root: string,
  access: WorkspaceAccess,
  edit: SourceEdit,
  undo: boolean,
  shutdown: AbortSignal,
): Promise<void> {
  const base = await realpath(root);
  const peer = edit.peer;
  const path = resolve(base, edit.source.file);
  const second = peer && resolve(base, peer.source.file);
  const paths = second ? [path, second] : [path];
  if (peer?.peer || path === second || paths.some((p) => writing.has(p))) throw changed();
  for (const p of paths) writing.add(p);
  try {
    if (!peer || !second) return await replace(path, access, edit, undo, shutdown);
    // Lock and validate the pair before publishing anything. Recheck both at each rename.
    async function matches(other: SourceEdit, updated: boolean) {
      if (
        (await access.readSource(other.source.file)) !== (updated ? other.updated : other.original)
      )
        throw changed();
    }
    const refs = new Map(edit.references);
    refs.delete(peer.source.file);
    refs.delete(edit.source.file);
    const verify = async () => {
      for (const [file, hash] of refs)
        if (
          createHash('sha256')
            .update(await access.readSource(file))
            .digest('hex') !== hash
        )
          throw changed();
    };
    if (!undo) await checkDraft(access, edit);
    await replace(path, access, edit, undo, shutdown, () => matches(peer, undo));
    try {
      // The first rename can invalidate the current selection through HMR.
      // Once approved changes are visible, finish the pair or roll back under
      // the service lifetime, rechecking both files and all external references.
      await replace(second, access, { ...peer, signal: shutdown }, undo, shutdown, async () => {
        await matches(edit, !undo);
        if (!undo) await verify();
      });
    } catch (error) {
      // Restore only if the first file still contains exactly our own write.
      const restore = undo ? { ...edit, original: edit.updated, updated: edit.original } : edit;
      try {
        await replace(path, access, restore, true, new AbortController().signal);
      } catch {
        throw new PartialEditError();
      }
      throw error;
    }
  } finally {
    for (const p of paths) writing.delete(p);
  }
}
async function replace(
  path: string,
  access: WorkspaceAccess,
  edit: SourceEdit,
  undo: boolean,
  shutdown: AbortSignal,
  guard?: () => Promise<void>,
) {
  const file = edit.source.file;
  const expected = undo ? edit.updated : edit.original;
  const replacement = undo ? edit.original : edit.updated;
  const initial = await lstat(path);
  async function check() {
    if (
      !initial.isFile() ||
      initial.nlink !== 1 ||
      !(initial.mode & 0o200) ||
      (await access.canonicalSourcePath(path)) !== file ||
      (await realpath(path)) !== path ||
      (await access.readSource(file)) !== expected
    )
      throw changed();
    const now = await lstat(path);
    if (
      now.dev !== initial.dev ||
      now.ino !== initial.ino ||
      now.ctimeMs !== initial.ctimeMs ||
      shutdown.aborted ||
      (!undo && edit.signal.aborted)
    )
      throw changed();
  }
  await check();
  const temporary = join(dirname(path), '.devanalyst-' + randomUUID() + '.tmp');
  const handle = await open(temporary, 'wx', 0o600);
  let committed = false;
  try {
    let written: typeof initial;
    try {
      await handle.writeFile(replacement, 'utf8');
      await handle.chmod(initial.mode & 0o777);
      await handle.sync();
      written = await handle.stat();
    } finally {
      await handle.close();
    }
    for (let attempt = 0; ; attempt++) {
      // Never reuse approval checks across a wait. The user may have saved another revision.
      if (!undo) await checkReferences(access, edit);
      await guard?.();
      await check();
      const staged = await lstat(temporary);
      if (
        !staged.isFile() ||
        staged.dev !== written.dev ||
        staged.ino !== written.ino ||
        staged.ctimeMs !== written.ctimeMs ||
        staged.mtimeMs !== written.mtimeMs ||
        staged.size !== written.size ||
        staged.nlink !== 1 ||
        shutdown.aborted ||
        (!undo && edit.signal.aborted)
      )
        throw changed();
      try {
        await rename(temporary, path);
        committed = true;
        break;
      } catch (error) {
        const wait = renameDelays[attempt];
        if (wait === undefined || !retryableRename(error)) throw error;
        await delay(wait);
      }
    }
  } finally {
    if (!committed) await unlink(temporary);
  }
}
