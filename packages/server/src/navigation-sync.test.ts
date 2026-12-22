import { afterEach, expect, it, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSourceMapping } from './mapping.js';
import { createNavigationSync, fileStamp } from './navigation-sync.js';
import type { WorkspaceAccess } from './workspace.js';

const id = fileURLToPath(import.meta.url);
const file = 'src/Client.tsx';

function setup(sourcePath: WorkspaceAccess['sourcePath'] = async () => file) {
  const access: WorkspaceAccess = {
    sourcePath,
    canonicalSourcePath: async () => null,
    readSource: vi.fn(async () => {
      throw Error('Unexpected source read');
    }),
  };
  const sync = createNavigationSync(Promise.resolve(access));
  return { access, sync };
}

afterEach(() => {
  vi.useRealTimers();
});

it('skips unchanged metadata and revoked paths without reading source or waiting for HMR', async () => {
  vi.useFakeTimers();
  const { sync, access } = setup();
  expect(sync.beforeDocument()).toBeUndefined();
  const stamp = await fileStamp(id);
  expect(stamp).toBeTruthy();
  sync.track(file, id, stamp);
  await sync.beforeDocument();
  sync.track(file, id, 'changed');
  access.sourcePath = async () => null;
  await sync.beforeDocument();
  expect(vi.getTimerCount()).toBe(0);
  expect(access.readSource).not.toHaveBeenCalled();
});

it('joins navigations and waits for each changed module, including one replaced during the probe', async () => {
  const second = 'src/Second.tsx';
  const { sync } = setup(async (path) => (path === id ? file : second));
  sync.track(file, id, 'old');
  sync.track(second, fileURLToPath(new URL('./mapping.ts', import.meta.url)), 'old');
  const ready = sync.beforeDocument();
  expect(ready).toBeDefined();
  expect(sync.beforeDocument()).toBe(ready);
  sync.track(file, id, await fileStamp(id));
  let resumed = false;
  void ready?.then(() => {
    resumed = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 15));
  expect(resumed).toBe(false);
  sync.release(second);
  await ready;
  expect(resumed).toBe(true);
});

it('bounds stalled filesystem checks and never stacks a second probe on timeout', async () => {
  vi.useFakeTimers();
  const sourcePath = vi.fn(() => new Promise<null>(() => {}));
  const { sync } = setup(sourcePath);
  sync.track(file, id, 'old');
  const pending = sync.beforeDocument();
  await vi.advanceTimersByTimeAsync(300);
  await pending;
  expect(sync.beforeDocument()).toBeUndefined();
  expect(sourcePath).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('stops waiting on teardown even if a probe is still outstanding', async () => {
  vi.useFakeTimers();
  const { sync } = setup(() => new Promise(() => {}));
  sync.track(file, id, 'old');
  const pending = sync.beforeDocument();
  sync.stop();
  await pending;
  expect(sync.beforeDocument()).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

it('only probes the most recent 64 authorized client modules', async () => {
  const sourcePath = vi.fn(async () => null);
  const { sync } = setup(sourcePath);
  for (let i = 0; i < 70; i++) sync.track('src/' + i + '.tsx', 'client-' + i, 'stamp');
  await sync.beforeDocument();
  expect(sourcePath).toHaveBeenCalledTimes(64);
  expect(sourcePath).toHaveBeenNthCalledWith(1, 'client-6');
});

it('holds the next navigation when a save lands while the transform reads its source', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-navigation-'));
  const path = join(root, 'Client.tsx');
  const first = 'export function App(){return <button title="old"/>}';
  await writeFile(path, first);
  const mapping = createSourceMapping(
    Promise.resolve({
      sourcePath: async () => file,
      canonicalSourcePath: async () => null,
      readSource: async () => {
        writeFileSync(path, first.replace('old', 'saved during read'));
        return first;
      },
    }),
    '/__devanalyst/mapping-runtime.js',
  );
  try {
    expect(await mapping.transform(first, path)).not.toBeNull();
    let resumed = false;
    const pending = mapping.beforeDocument()?.then(() => {
      resumed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(resumed).toBe(false);
    mapping.invalidate(file);
    await pending;
    expect(resumed).toBe(true);
  } finally {
    mapping.stop();
    await rm(root, { recursive: true, force: true });
  }
});
