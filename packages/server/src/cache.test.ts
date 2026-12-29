import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PageAnalysisSnapshot } from '@devanalyst/analyzer';
import { configSchema, type PageElement, type StaticAnalysisResult } from '@devanalyst/core';
import { createViteAnalysisCache } from './cache.js';

const store = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  invalidateSource: vi.fn(),
  close: vi.fn(),
}));
vi.mock('@devanalyst/cache', async (original) => ({
  ...(await original<object>()),
  openPersistentCache: () => Promise.resolve({ ...store, initialInspection: { diagnostic: null } }),
}));

const revision = 'a'.repeat(64);
const element = (index: number): PageElement => ({
  elementId: index.toString(16).padStart(64, '0'),
  file: 'src/App.tsx',
  revision,
  tag: 'button',
  kind: 'button',
});
const page = (count: number): PageAnalysisSnapshot => ({
  requestId: 'page',
  route: { pathname: '/' },
  items: Array.from({ length: count }, (_, index) => ({
    ...element(index),
    state: 'READY',
    aiState: 'NOT_ANALYZED',
    cache: 'miss',
    error: null,
  })),
  components: [],
  files: [],
  total: count,
  completed: count,
  limited: false,
});
const result: StaticAnalysisResult = {
  requestId: 'module',
  completion: 'complete',
  findings: [],
  graph: { nodes: [], edges: [] },
  diagnostics: [],
  selectedSubjects: [],
  sourceHashes: { 'src/App.tsx': revision },
  metrics: { files: 1, bytes: 1, astNodes: 1, resolutionAttempts: 0, durationMs: 1 },
};

/** A cache that knows the analyzed module, with a page of elements waiting to be indexed. */
async function pending(count: number) {
  const cache = createViteAnalysisCache({
    workspaceRoot: '/workspace',
    config: configSchema.parse({}),
    analyzer: {},
    model: 'sonnet',
    enabledAI: false,
    report: (error) => {
      throw error;
    },
  });
  await cache.hooks.save(element(0), result, undefined, new AbortController().signal);
  store.put.mockClear();
  cache.index('browser', page(count));
  return cache;
}

beforeEach(() => {
  vi.useFakeTimers();
  // One record takes 40 ms, as on a busy disk.
  const slow = <T>(value: T) => new Promise<T>((done) => setTimeout(() => done(value), 20));
  store.get.mockImplementation(() => slow({ generation: 0, status: 'miss' }));
  store.put.mockImplementation(() => slow({ stored: true, key: revision }));
  store.close.mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function elapsed(work: Promise<void>) {
  const start = Date.now();
  let end: number | undefined;
  void work.then(() => (end = Date.now()));
  while (end === undefined) await vi.advanceTimersByTimeAsync(10);
  return end - start;
}

it('writes a small page index before it closes', async () => {
  const saving = pending(5);
  await vi.advanceTimersByTimeAsync(100);
  const cache = await saving;
  expect(await elapsed(cache.close())).toBeLessThan(1000);
  // Five elements and the page itself.
  expect(store.put).toHaveBeenCalledTimes(6);
  expect(store.close).toHaveBeenCalledOnce();
});

it.each(['waiting', 'already being written'])(
  'does not wait for a large page index that is %s',
  async (state) => {
    const saving = pending(200);
    await vi.advanceTimersByTimeAsync(100);
    const cache = await saving;
    if (state !== 'waiting') await vi.advanceTimersByTimeAsync(400);
    // All 200 elements would take 8 seconds.
    expect(await elapsed(cache.close())).toBeLessThan(1200);
    expect(store.put.mock.calls.length).toBeGreaterThan(5);
    expect(store.close).toHaveBeenCalledOnce();
    const written = store.put.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.put).toHaveBeenCalledTimes(written);
  },
);
