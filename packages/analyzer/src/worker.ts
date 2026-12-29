import { Worker } from 'node:worker_threads';
import {
  DevAnalystError,
  type ReviewedCases,
  type ScreenAnalysisResult,
  type SourceReference,
  type StaticAnalysisResult,
} from '@devanalyst/core';
import type { DraftCheck, DraftInput } from './draft-check.js';
import type { TargetAnalysis } from './test-targets.js';
import type { EditLookup, EditRanges } from './edit-ranges.js';
import type { AnalysisRequest } from './index.js';
import {
  analyzerOptionsSchema,
  analysisSourcesSchema,
  type ResolvedAnalyzerOptions,
  type StaticAnalyzerOptions,
} from './analysis-options.js';
import { screenLimits } from './component-flow.js';

/** Idle workers kept warm. Loading TypeScript costs ~200 ms of CPU per new worker, often more than the analysis itself. */
const maxIdleWorkers = 1;
/** An idle worker is released after this long, so an inactive dev server does not hold its memory. */
const idleTimeoutMs = 30_000;
/** Workers are replaced after this many jobs to bound heap growth across analyses. */
const maxJobsPerWorker = 64;

interface PooledWorker {
  readonly worker: Worker;
  /** Settles once the worker has loaded its modules, or has failed to. */
  readonly loaded: Promise<void>;
  jobs: number;
  idleTimer?: NodeJS.Timeout;
}
interface WorkerReply {
  readonly loaded?: unknown;
  readonly id?: unknown;
  readonly result?: unknown;
}
export interface ScreenAnalyzer {
  (sources: readonly SourceReference[], signal?: AbortSignal): Promise<ScreenAnalysisResult>;
}

/**
 * Bounded analysis workers reused across jobs. A worker runs one job at a time.
 * Cancellation and timeouts still terminate the worker, because CPU-bound AST work cannot be interrupted.
 */
export function createWorkerAnalyzer(input: StaticAnalyzerOptions) {
  const options = analyzerOptionsSchema.parse(input);
  const idle: PooledWorker[] = [];
  let nextId = 0;
  let spawned = 0;
  let closed = false;

  function spawn(): PooledWorker {
    const worker = new Worker(new URL('./analysis-worker.js', import.meta.url), {
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 256, stackSizeMb: 8 },
    });
    const loaded = new Promise<void>((resolve) => {
      const settle = () => {
        worker.off('message', onMessage);
        resolve();
      };
      const onMessage = (value: WorkerReply) => {
        if (value?.loaded === true) settle();
      };
      worker.on('message', onMessage);
      worker.once('error', settle);
      worker.once('exit', settle);
    });
    const pooled: PooledWorker = { worker, loaded, jobs: 0 };
    spawned++;
    // An idle worker that crashes or exits leaves the pool.
    worker.on('error', () => undefined);
    worker.once('exit', () => discard(pooled));
    return pooled;
  }
  function discard(pooled: PooledWorker): void {
    clearTimeout(pooled.idleTimer);
    const index = idle.indexOf(pooled);
    if (index >= 0) idle.splice(index, 1);
  }
  /**
   * Stopping a worker while Node is still loading its modules can abort the whole host process
   * (observed on Node 24.15 as SIGABRT in `cjsPreparseModuleExports`), so loading finishes first.
   */
  async function terminate({ worker, loaded }: PooledWorker): Promise<void> {
    await loaded;
    await worker.terminate();
  }
  function acquire(): PooledWorker {
    const pooled = idle.pop() ?? spawn();
    clearTimeout(pooled.idleTimer);
    pooled.worker.ref();
    return pooled;
  }
  function park(pooled: PooledWorker): void {
    // Idle workers never keep the host process alive.
    pooled.worker.unref();
    pooled.idleTimer = setTimeout(() => {
      discard(pooled);
      void terminate(pooled);
    }, idleTimeoutMs);
    pooled.idleTimer.unref();
    idle.push(pooled);
  }
  function release(pooled: PooledWorker): void {
    if (closed || pooled.jobs >= maxJobsPerWorker || idle.length >= maxIdleWorkers) {
      void terminate(pooled);
      return;
    }
    park(pooled);
  }

  // Trusted child executes only this package's entry point, never application modules, so its
  // answer has the type its entry point declares.
  function run<T>(
    message: {
      readonly options: ResolvedAnalyzerOptions;
      readonly screen?: true;
      readonly tests?: true;
      readonly scenarios?: boolean;
      readonly cases?: ReviewedCases;
      readonly edits?: EditLookup;
      readonly draft?: DraftInput;
    },
    input: readonly SourceReference[],
    signal: AbortSignal | undefined,
  ): Promise<T> {
    const sources = analysisSourcesSchema.parse(input);
    return new Promise((resolve, reject) => {
      if (signal?.aborted || closed) {
        reject(new DevAnalystError('CANCELLED', 'Page analysis cancelled.'));
        return;
      }
      const pooled = acquire();
      const { worker } = pooled;
      const id = ++nextId;
      pooled.jobs++;
      let settled = false;
      const cleanup = () => {
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        worker.off('message', onMessage);
        worker.off('error', onFailure);
        worker.off('exit', onFailure);
      };
      const fail = (code: 'CANCELLED' | 'INTERNAL_ERROR' = 'INTERNAL_ERROR') => {
        if (settled) return;
        cleanup();
        discard(pooled);
        // Keep the scheduler slot until termination has released worker resources.
        void terminate(pooled).then(
          () =>
            reject(
              new DevAnalystError(
                code,
                'Page analysis stopped; retry after checking source and resource limits.',
              ),
            ),
          () => reject(new DevAnalystError('INTERNAL_ERROR', 'Analysis worker cleanup failed.')),
        );
      };
      const cancel = () => fail('CANCELLED');
      const onFailure = () => fail();
      const onMessage = (value: WorkerReply) => {
        if (settled || value?.id !== id) return;
        if (!value.result) {
          fail();
          return;
        }
        cleanup();
        release(pooled);
        resolve(value.result as T);
      };
      const timer = setTimeout(onFailure, message.options.limits.timeoutMs + 5000);
      signal?.addEventListener('abort', cancel, { once: true });
      worker.on('message', onMessage);
      worker.once('error', onFailure);
      worker.once('exit', onFailure);
      worker.postMessage({ id, ...message, sources });
    });
  }
  return {
    async analyzeDetailed(request: AnalysisRequest): Promise<StaticAnalysisResult> {
      const result = await run<StaticAnalysisResult>({ options }, request.sources, request.signal);
      return { ...result, requestId: request.requestId };
    },
    /** Describes every component reachable from a screen's files; see `analyzeScreen`. */
    analyzeScreen: ((sources, signal) =>
      run<ScreenAnalysisResult>(
        { options: { ...options, limits: screenLimits }, screen: true },
        sources,
        signal,
      )) satisfies ScreenAnalyzer as ScreenAnalyzer,
    testTargets: (
      sources: readonly SourceReference[],
      signal?: AbortSignal,
      scenarios = false,
      cases?: ReviewedCases,
    ) =>
      run<TargetAnalysis>(
        {
          options: { ...options, limits: screenLimits },
          tests: true,
          scenarios,
          ...(cases ? { cases } : {}),
        },
        sources,
        signal,
      ),
    checkDraft: (source: SourceReference, draft: DraftInput, signal?: AbortSignal) =>
      run<DraftCheck>({ options, draft }, [source], signal),
    editRanges: (sources: readonly SourceReference[], edits: EditLookup, signal?: AbortSignal) =>
      run<EditRanges>({ options, edits }, sources, signal),
    /** Load the first page and screen workers once, without reading project sources. */
    warmup(): void {
      if (closed || spawned) return;
      park(spawn());
      park(spawn());
    },
    /** Pool counters for diagnostics and tests. */
    stats(): { readonly spawned: number; readonly idle: number } {
      return { spawned, idle: idle.length };
    },
    /** Terminates idle workers. Running jobs finish or are cancelled by their callers. */
    async close(): Promise<void> {
      closed = true;
      const workers = idle.splice(0);
      for (const pooled of workers) clearTimeout(pooled.idleTimer);
      await Promise.all(workers.map(terminate));
    },
  };
}
