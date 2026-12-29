import type { AnalysisState } from '@devanalyst/core';
import { expect, it } from 'vitest';
import { ANALYSIS_WAIT_MS, waitForAnalysis } from './analysis-wait.js';

function run(at: (ms: number) => { state?: AnalysisState; result?: string }) {
  const controller = new AbortController();
  const reports: AnalysisState[] = [];
  let now = 0;
  return {
    controller,
    reports,
    elapsed: () => now,
    outcome: waitForAnalysis({
      result: () => at(now).result ?? null,
      state: () => at(now).state,
      report: (state) => reports.push(state),
      pause: async (ms) => {
        now += ms;
      },
      signal: controller.signal,
    }),
  };
}

it('delivers a result that arrives long after the usual wait', async () => {
  const slow = run((ms) =>
    ms < 1000 ? { state: 'QUEUED' } : ms < 14000 ? { state: 'ANALYZING' } : { result: 'facts' },
  );
  expect(await slow.outcome).toEqual({ result: 'facts' });
  expect(slow.elapsed()).toBe(14000);
  expect(slow.reports).toEqual(['ANALYZING']);
});

it('stops at a failure, an outdated source and the overall limit', async () => {
  const failed = run((ms) => ({ state: ms < 100 ? 'ANALYZING' : 'FAILED' }));
  expect(await failed.outcome).toEqual({ error: 'ANALYSIS_UNAVAILABLE' });
  expect(failed.elapsed()).toBe(100);
  const stale = run(() => ({ state: 'STALE' }));
  expect(await stale.outcome).toEqual({ error: 'ANALYSIS_TIMEOUT' });
  expect(stale.elapsed()).toBe(6000);
  expect(stale.reports).toEqual(['STALE']);
  const stuck = run(() => ({ state: 'ANALYZING' }));
  expect(await stuck.outcome).toEqual({ error: 'ANALYSIS_TIMEOUT' });
  expect(stuck.elapsed()).toBe(ANALYSIS_WAIT_MS);
});

it('ends as soon as another element is selected', async () => {
  const session = run(() => ({ state: 'ANALYZING' }));
  session.controller.abort();
  await session.outcome;
  expect(session.elapsed()).toBe(15);
});
