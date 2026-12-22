import { stat } from 'node:fs/promises';
import type { WorkspaceAccess } from './workspace.js';

// Metadata is a hint to wait for native HMR. Only the guarded transform and
// its content hash can establish a source binding.
export async function fileStamp(id: string) {
  try {
    const { dev, ino, size, mtimeNs, ctimeNs } = await stat(id, { bigint: true });
    return [dev, ino, size, mtimeNs, ctimeNs].join(':');
  } catch {
    // The compiler will handle deleted or unreadable files.
    return null;
  }
}

interface Tracked {
  id: string;
  stamp: string;
}

/** A new document can miss the update broadcast while loading cached JS. */
export function createNavigationSync(access: Promise<WorkspaceAccess>) {
  const files = new Map<string, Tracked>();
  let pending: Promise<void> | undefined;
  let changed: (() => void) | undefined;
  let stopped = false;
  let probing = false;

  function release(file: string) {
    if (files.delete(file)) changed?.();
  }

  async function probe(stale: Map<string, Tracked>, signal: AbortSignal) {
    const workspace = await access;
    const entries = [...files];
    for (let i = 0; i < entries.length && !signal.aborted; i += 8) {
      await Promise.all(
        entries.slice(i, i + 8).map(async ([file, entry]) => {
          if ((await workspace.sourcePath(entry.id)) !== file || signal.aborted) return;
          const stamp = await fileStamp(entry.id);
          if (stamp && stamp !== entry.stamp && files.get(file) === entry) stale.set(file, entry);
        }),
      );
    }
  }

  function beforeDocument() {
    if (pending) return pending;
    // Even a stalled filesystem must not queue additional probes.
    if (probing || !files.size || stopped) return;
    const stale = new Map<string, Tracked>();
    const controller = new AbortController();
    probing = true;
    pending = new Promise<void>((resolve, reject) => {
      const finish = () => {
        controller.abort();
        clearTimeout(timer);
        changed = undefined;
        resolve();
      };
      const timer = setTimeout(() => {
        // A removed module or a stopped compiler must not delay every reload.
        for (const [file, entry] of stale) if (files.get(file) === entry) files.delete(file);
        finish();
      }, 300);
      changed = () => {
        if (!stopped) {
          if (probing) return;
          for (const [file, entry] of stale) if (files.get(file) === entry) return;
        }
        finish();
      };
      void probe(stale, controller.signal).then(
        () => {
          probing = false;
          changed?.();
        },
        (error: unknown) => {
          probing = false;
          clearTimeout(timer);
          changed = undefined;
          reject(error);
        },
      );
    }).finally(() => {
      pending = undefined;
    });
    return pending;
  }

  return {
    track(file: string, id: string, stamp: string | null) {
      release(file);
      if (!stamp || stopped) return;
      if (files.size >= 64) {
        const oldest = files.keys().next().value;
        if (oldest) release(oldest);
      }
      files.set(file, { id, stamp });
    },
    release,
    beforeDocument,
    stop() {
      stopped = true;
      files.clear();
      changed?.();
    },
  };
}
