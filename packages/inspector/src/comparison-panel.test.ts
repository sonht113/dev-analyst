// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import type { CaseComparison, TestPlan, TestReport, TestTarget } from '@devanalyst/core';
import { comparisonPanel } from './comparison-panel.js';
import { createReview } from './test-review.js';

const file = 'src/rules.ts';
const now = '2026-12-29T00:00:00Z';
const source = { file, start: { line: 2, column: 10 }, end: { line: 2, column: 30 } };
const target: TestTarget = {
  id: crypto.randomUUID(),
  name: 'approve',
  source,
  revision: 'a'.repeat(64),
  via: [source],
  kind: 'unit',
  reason: 'standalone',
  manifests: [],
  tests: [],
};
const plan: TestPlan = {
  parameters: [{ name: 'amount', shape: { kind: 'number' } }],
  returns: ['boolean'],
  rules: [{ source, text: 'amount > 100' }],
  cases: [{ kind: 'base', rule: 0, input: '[1]', expected: false }],
  omitted: 0,
  partial: false,
};
const report: TestReport = {
  inspection: crypto.randomUUID(),
  snapshot: crypto.randomUUID(),
  observedAt: now,
  revision: 'b'.repeat(64),
  targets: [target],
  candidates: [],
  context: [],
  limited: false,
};
const graph = 'c'.repeat(64);
const boundary: CaseComparison = {
  target: target.id,
  cases: [
    { id: 'M2', state: 'match', actual: 'false' },
    { id: 'M3', state: 'differ', actual: 'false' },
  ],
  findings: [
    {
      kind: 'boundary',
      source,
      text: 'amount > 100',
      operator: '>',
      replacement: '>=',
      operands: [{ left: 100, right: 100, outcome: false }],
      cases: ['M3'],
    },
  ],
  gaps: [],
  limited: false,
};
type Request = Parameters<typeof comparisonPanel>[4];

function setup() {
  const review = createReview(plan, 'approve', graph);
  const answer = vi.fn<Request>();
  const open = vi.fn(() => Promise.resolve());
  const controller = new AbortController();
  const state = { drafting: false };
  const panel = comparisonPanel(
    'en',
    target,
    review,
    report,
    answer,
    controller.signal,
    (error) => (error === 'ANALYSIS_BUSY' ? 'Busy' : undefined),
    () => state.drafting,
    open,
  );
  document.body.replaceChildren(panel.element);
  const example = (input: string, expected: string) => ({
    label: 'APPROVE v1',
    rule: 'Large orders need approval',
    input,
    expected,
  });
  function confirm() {
    review.applyRequirements([example('[99]', 'false'), example('[100]', 'true')]);
    review.confirm();
    panel.refresh();
  }
  const reply = (comparison: CaseComparison) => ({ ...report, targets: [], graph, comparison });
  const compare = () => panel.element.querySelector('button')?.click();
  return { review, answer, open, panel, confirm, reply, compare, state };
}

it('offers a comparison only for answers that came from a person', () => {
  const { review, panel, confirm } = setup();
  panel.refresh();
  expect(panel.element.hidden).toBe(true);
  review.confirm();
  panel.refresh();
  expect(review.locked?.cases).toHaveLength(1);
  expect(panel.element.hidden).toBe(true);
  confirm();
  expect(panel.element.hidden).toBe(false);
  expect(review.supplied()).toHaveLength(2);
});

it('separates the approved answer, the source result and the test run', async () => {
  const { review, answer, open, panel, confirm, reply, compare } = setup();
  confirm();
  answer.mockResolvedValue(reply(boundary));
  compare();
  await vi.waitFor(() => expect(panel.element.querySelector('table')).not.toBeNull());
  expect(answer.mock.calls[0]?.[3]?.intent).toEqual({
    action: 'compare',
    compare: { graph, cases: review.supplied() },
  });
  const cells = () =>
    [...panel.element.querySelectorAll('tr')].map((row) =>
      [...row.children].map((cell) => cell.textContent),
    );
  expect(cells()).toEqual([
    ['Case', 'Approved', 'From source', 'Test run'],
    ['APPROVE v1 · M2', 'false', 'falseMatch', 'Not run'],
    ['APPROVE v1 · M3', 'true', 'falseDiffer', 'Not run'],
  ]);
  const text = panel.element.textContent;
  expect(text).toContain('INFERRED');
  expect(text).toContain('With >= instead of >, these match: M3.');
  expect(review.rows.map((row) => row.expected)).toEqual(['false', 'true']);
  panel.element.querySelector<HTMLButtonElement>('[data-finding=boundary] button')?.click();
  expect(open).toHaveBeenCalledWith(source, target.revision);

  const run = { skipped: [], branches: 'unavailable' as const, observedAt: 1 };
  panel.ran({ ...run, passed: ['M2'], failed: ['M3'] });
  expect(cells().map((row) => row[3])).toEqual(['Test run', 'PASS', 'FAIL']);
  expect(panel.element.textContent).not.toContain('Rely on the test run');
  panel.ran({ ...run, passed: ['M2', 'M3'], failed: [] });
  expect(panel.element.textContent).toContain('Rely on the test run');
});

it('asks for an example at a limit that no case reaches', async () => {
  const { answer, panel, confirm, reply, compare } = setup();
  confirm();
  answer.mockResolvedValue(
    reply({
      ...boundary,
      cases: boundary.cases.map(({ id }) => ({ id, state: 'match', actual: 'true' })),
      findings: [],
      gaps: [{ source, text: 'amount > 100', operator: '>', value: 100 }],
    }),
  );
  compare();
  await vi.waitFor(() => expect(panel.element.querySelector('[data-gap="100"]')).not.toBeNull());
  expect(panel.element.textContent).toContain('No case at these limits');
  expect(panel.element.textContent).not.toContain('Your answers are unchanged');
});

it('does not interrupt a draft that is still being prepared', async () => {
  const { answer, panel, confirm, reply, compare, state } = setup();
  confirm();
  state.drafting = true;
  compare();
  expect(answer).not.toHaveBeenCalled();
  expect(panel.element.querySelector('[role=alert]')?.textContent).toBe('Busy');
  state.drafting = false;
  answer.mockResolvedValue(reply(boundary));
  compare();
  await vi.waitFor(() => expect(panel.element.querySelector('table')).not.toBeNull());
});

it('reports failures, keeps the action available and drops an outdated answer', async () => {
  const { review, answer, panel, confirm, reply, compare } = setup();
  confirm();
  answer.mockImplementationOnce((_snapshot, _inspection, _target, job) => {
    job?.failed('ANALYSIS_BUSY');
    return Promise.resolve(undefined);
  });
  compare();
  await vi.waitFor(() =>
    expect(panel.element.querySelector('[role=alert]')?.textContent).toBe('Busy'),
  );
  // A result for other cases must not be shown.
  answer.mockResolvedValueOnce(reply({ ...boundary, cases: boundary.cases.slice(1) }));
  compare();
  await vi.waitFor(() =>
    expect(panel.element.querySelector('[role=alert]')?.textContent).toContain('Source changed'),
  );
  let finish: (value: TestReport) => void = () => undefined;
  answer.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  compare();
  compare();
  expect(answer).toHaveBeenCalledTimes(3);
  const [first] = review.rows;
  if (first) review.edit(first, { expected: 'true' });
  panel.refresh();
  expect(answer.mock.calls[2]?.[3]?.signal.aborted).toBe(true);
  finish(reply(boundary));
  await Promise.resolve();
  expect(panel.element.querySelector('table')).toBeNull();
  // The edited answers are approved by choosing the button again.
  expect(panel.element.hidden).toBe(false);
  expect(review.locked).toBeUndefined();
  answer.mockResolvedValueOnce(reply(boundary));
  compare();
  await vi.waitFor(() => expect(panel.element.querySelector('table')).not.toBeNull());
  expect(review.locked).toBeDefined();
  const last = answer.mock.calls[3]?.[3]?.intent;
  expect(last?.action === 'compare' && last.compare.cases.map((item) => item.expected)).toEqual([
    'true',
    'true',
  ]);
});
