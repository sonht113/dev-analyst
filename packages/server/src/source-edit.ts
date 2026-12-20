import { createHash, randomUUID } from 'node:crypto';
import { lstat, open, realpath, rename, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { validSourceSyntax, type WorkspaceAccess } from '@devanalyst/analyzer';
import { DevAnalystError, type SourceReference } from '@devanalyst/core';

export interface SourceEdit {
  source: SourceReference;
  original: string;
  updated: string;
  before: string;
  after: string;
  signal: AbortSignal;
  references: ReadonlyMap<string, string>;
}

function changed() {
  return new DevAnalystError('SOURCE_CHANGED', 'Select the current source again.');
}

export async function previewEdit(
  access: WorkspaceAccess,
  source: SourceReference,
  revision: string,
  span: { start: number; end: number; replacement: string },
  signal: AbortSignal,
  references: ReadonlyMap<string, string> = new Map(),
): Promise<SourceEdit> {
  const original = await access.readSource(source.file);
  if (signal.aborted || createHash('sha256').update(original).digest('hex') !== revision)
    throw changed();
  const before = original.slice(span.start, span.end);
  const after = span.replacement.replace(/\r?\n/g, original.includes('\r\n') ? '\r\n' : '\n');
  const updated = original.slice(0, span.start) + after + original.slice(span.end);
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
  return { source, original, updated, before, after, signal, references };
}

async function checkReferences(access: WorkspaceAccess, edit: SourceEdit) {
  for (const [reference, revision] of edit.references) {
    const text = await access.readSource(reference);
    if (createHash('sha256').update(text).digest('hex') !== revision) throw changed();
  }
}

export async function checkDraft(access: WorkspaceAccess, edit: SourceEdit) {
  await checkReferences(access, edit);
  if ((await access.readSource(edit.source.file)) !== edit.original || edit.signal.aborted)
    throw changed();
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
  const file = edit.source.file;
  const path = resolve(await realpath(root), file);
  if (writing.has(path)) throw changed();
  writing.add(path);
  try {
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
      try {
        await handle.writeFile(replacement, 'utf8');
        await handle.chmod(initial.mode & 0o777);
        await handle.sync();
        if (!undo) {
          await checkReferences(access, edit);
        }
        const written = await handle.stat();
        await check();
        const staged = await lstat(temporary);
        if (
          staged.dev !== written.dev ||
          staged.ino !== written.ino ||
          staged.ctimeMs !== written.ctimeMs ||
          staged.nlink !== 1
        )
          throw changed();
      } finally {
        await handle.close();
      }
      if (shutdown.aborted || (!undo && edit.signal.aborted)) throw changed();
      await rename(temporary, path);
      committed = true;
    } finally {
      if (!committed) await unlink(temporary);
    }
  } finally {
    writing.delete(path);
  }
}
