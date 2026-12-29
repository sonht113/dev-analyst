import type { AnalysisState } from '@devanalyst/core';

/** A worker that is still busy may exceed this, up to `ANALYSIS_WAIT_MS`. */
const idleMs = 6000;
export const ANALYSIS_WAIT_MS = 30000;

/**
 * Waits for the analysis of a selected element. A queued or running job keeps the wait open, so a
 * slow result still reaches the selection that asked for it. Other states end after `idleMs`.
 */
export async function waitForAnalysis<T>(options: {
  readonly result: () => T | null;
  readonly state: () => AnalysisState | undefined;
  readonly report: (state: AnalysisState) => void;
  readonly pause: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly signal: AbortSignal;
}): Promise<{ result: T } | { error: 'ANALYSIS_UNAVAILABLE' | 'ANALYSIS_TIMEOUT' }> {
  const { signal } = options;
  // A priority event may have queued a short hash recheck just before
  // selection. Split the first 50 ms while retaining the same wait budget.
  const initialDelays = [15, 15, 20];
  let idle = 0,
    reported: AnalysisState = 'QUEUED';
  for (let waited = 0; waited < ANALYSIS_WAIT_MS && idle < idleMs && !signal.aborted;) {
    const state = options.state() ?? 'QUEUED';
    if (state === 'FAILED') return { error: 'ANALYSIS_UNAVAILABLE' };
    if (state !== reported && (waited >= 50 || state === 'STALE')) {
      reported = state;
      options.report(state);
    }
    const delay = initialDelays.shift() ?? 50;
    await options.pause(delay, signal);
    waited += delay;
    if (state !== 'QUEUED' && state !== 'ANALYZING') idle += delay;
    const result = options.result();
    if (result !== null) return { result };
  }
  return { error: 'ANALYSIS_TIMEOUT' };
}
