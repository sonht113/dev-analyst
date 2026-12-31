// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  TestDraft,
  TestPlan,
  TestReport,
  TestRunEvidence,
  TestTarget,
} from '@devanalyst/core';
import { createReview } from './test-review.js';
import { createSession, lastResult, unitPanel } from './unit-panel.js';

const source = {
  file: 'src/fee.ts',
  start: { line: 2, column: 17 },
  end: { line: 4, column: 2 },
};
const target: TestTarget = {
  id: crypto.randomUUID(),
  name: 'fee',
  source,
  revision: 'a'.repeat(64),
  via: [source],
  kind: 'unit',
  reason: 'standalone',
  manifests: [{ file: 'package.json', runners: ['vitest'] }],
  tests: [],
};
const plan: TestPlan = {
  parameters: [{ name: 'total', shape: { kind: 'number' } }],
  returns: ['number'],
  rules: [{ source, text: 'total > 100' }],
  cases: [
    { kind: 'base', rule: 0, input: '[100]', expected: 20 },
    { kind: 'branch', rule: 0, input: '[101]', expected: 0 },
    { kind: 'boundary', rule: 0, input: '[99]' },
  ],
  omitted: 0,
  partial: false,
};
const graph = 'c'.repeat(64);
const report: TestReport = {
  inspection: crypto.randomUUID(),
  snapshot: crypto.randomUUID(),
  observedAt: '2026-12-29T00:00:00Z',
  revision: 'b'.repeat(64),
  targets: [target],
  candidates: [],
  context: [],
  limited: false,
  generation: true,
  runs: true,
};
const port = 45678;
type Request = Parameters<typeof unitPanel>[0]['request'];
type Intent = NonNullable<Parameters<Request>[3]>['intent'];

beforeEach(() => {
  // jsdom has no modal dialogs and does not navigate forms.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

function setup(change: { plan?: Partial<TestPlan>; actions?: boolean; report?: object } = {}) {
  const review = createReview({ ...plan, ...change.plan }, 'fee', graph);
  const session = createSession(target);
  const host = document.createElement('section');
  document.body.replaceChildren(host);
  const intents: Intent[] = [];
  const ask = vi.fn();
  const reload = vi.fn();
  const controller = new AbortController();
  const request = vi.fn<Request>((_snapshot, _inspection, _target, job) => {
    if (!job) return Promise.resolve(undefined);
    intents.push(job.intent);
    const { intent } = job;
    const destination = { provider: 'claude' as const, model: 'haiku' };
    const base = { target: target.id, grant: crypto.randomUUID(), file: 'src/fee.test.ts' };
    let draft: TestDraft | undefined;
    if (intent.action === 'preview' && !intent.local)
      draft = { ...base, stage: 'preview', destination, payload: '{"cases":2}', bytes: 11 };
    else if (intent.action === 'preview' || intent.action === 'generate')
      draft = {
        ...base,
        stage: 'ready',
        ...(intent.action === 'generate' ? { grant: intent.grant } : {}),
        destination: intent.action === 'generate' ? destination : null,
        ...(change.actions === false ? {} : { actions: { port, write: true, run: true } }),
        code: "it('R1', () => {\n  expect(fee(100)).toBe(20);\n});\n",
        lines: (review.locked?.cases ?? []).map(({ id }) => ({ id, line: 2 })),
      };
    return Promise.resolve({ ...report, graph, ...(draft ? { draft } : {}) });
  });
  unitPanel({
    host,
    locale: 'en',
    target,
    review,
    session,
    report: { ...report, ...change.report },
    request,
    signal: controller.signal,
    open: undefined,
    ask,
    reload,
    settled: () => true,
    onRenew: () => undefined,
  });
  const row = (id: string) => {
    const node = host.querySelector<HTMLElement>('[data-case=' + id + ']');
    if (!node) throw Error(id);
    return node;
  };
  const type = (id: string, value: string) => {
    const field = row(id).querySelector<HTMLInputElement>('.test-row :is(input,select,textarea)');
    if (!field) throw Error(id);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const main = () => {
    const node = host.querySelector<HTMLButtonElement>('.test-actions > button');
    if (!node) throw Error();
    return node;
  };
  const status = () => host.querySelector('.test-actions [role=status]')?.textContent;
  /** What the approval page of the bridge would send. */
  const send = (data: object) => {
    const frame = host.querySelector('iframe');
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'http://127.0.0.1:' + port,
        source: frame?.contentWindow ?? null,
        data: { type: 'devanalyst.test', status: 'Saved', saved: true, ...data },
      }),
    );
  };
  const dialog = () => vi.waitFor(() => expect(host.querySelector('dialog')).not.toBeNull());
  return {
    review,
    session,
    host,
    intents,
    request,
    ask,
    reload,
    controller,
    row,
    type,
    main,
    status,
    send,
    dialog,
  };
}
const evidence = (run: Partial<TestRunEvidence> = {}): TestRunEvidence => ({
  passed: ['R1', 'R2'],
  failed: [],
  skipped: [],
  branches: 'unavailable',
  observedAt: 1000,
  ...run,
});

it('skips blank cases, explains a different answer and says what is still missing', () => {
  const { review, host, row, type, main, status } = setup();
  expect(host.querySelectorAll('[data-case]')).toHaveLength(3);
  expect(row('R1').querySelector('.test-given')?.textContent).toBe('fee(100)');
  expect(status()).toBe('Skipped without a result: 1.');
  expect(main().textContent).toBe('Create test');
  type('R1', '25');
  expect(row('R1').textContent).toContain('The code gives 20. Keep your answer');
  type('R3', 'abc');
  expect(row('R3').querySelector('.test-note')?.textContent).toContain('must be number');
  expect(main().disabled).toBe(true);
  expect(status()).toBe('Fix case R3.');
  for (const id of ['R1', 'R2', 'R3']) type(id, '');
  expect(status()).toBe('Enter the result of at least one case.');
  type('R3', '5');
  expect(main().disabled).toBe(false);
  expect(review.rows.filter((item) => item.selected).map((item) => item.id)).toEqual(['R3']);
});

it('edits the full input in the details and clears the answer that belonged to the old input', () => {
  const { review, row, main } = setup();
  const toggle = row('R1').querySelector<HTMLButtonElement>('.test-side button');
  toggle?.click();
  expect(toggle?.getAttribute('aria-expanded')).toBe('true');
  const area = row('R1').querySelector<HTMLTextAreaElement>('.test-more textarea');
  if (!area) throw Error();
  area.value = '["text"]';
  area.dispatchEvent(new Event('input', { bubbles: true }));
  expect(row('R1').textContent).toContain('This input is not valid');
  area.value = '[7]';
  area.dispatchEvent(new Event('input', { bubbles: true }));
  expect(row('R1').querySelector('.test-given')?.textContent).toBe('fee(7)');
  expect(row('R1').querySelector('input')?.value).toBe('');
  expect(review.rows[0]).toMatchObject({ expected: '', selected: false });
  expect(main().disabled).toBe(false);
});

it('approves once, marks each case with its result and clears the marks after an edit', async () => {
  const { review, session, host, intents, ask, row, type, main, status, send, dialog } = setup();
  type('R1', '25');
  main().click();
  await dialog();
  expect(intents[0]).toMatchObject({ action: 'preview', local: {}, format: 'vitest', graph });
  // Only a complete result of exactly these cases counts.
  send({ run: evidence({ passed: ['R1'] }) });
  expect(host.querySelector('dialog')).not.toBeNull();
  send({ run: evidence({ passed: ['R2'], failed: ['R1'] }), others: 1 });
  expect(host.querySelector('dialog')).toBeNull();
  expect(status()).toBe('1/2 cases passed · fee.test.ts · Other failing tests in this file: 1');
  expect(row('R1').querySelector('[data-result=failed]')?.textContent).toBe('✗ Fail');
  expect(row('R2').querySelector('[data-result=passed]')?.textContent).toBe('✓ Pass');
  expect(row('R3').querySelector('[data-result]')).toBeNull();
  expect(lastResult(session, review)).toEqual({ passed: 1, total: 2 });
  const question = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'Ask AI why it fails',
  );
  question?.click();
  expect(ask).toHaveBeenCalledWith(expect.stringContaining('R1 [100] → 25'), target);

  // The recent approval opens again without a new draft. The same run does not close it.
  main().click();
  expect(intents).toHaveLength(1);
  send({ run: evidence({ passed: ['R2'], failed: ['R1'] }), faults: 'Missed 4' });
  expect(host.querySelector('dialog')).not.toBeNull();
  expect(status()).toContain('Missed 4');

  type('R1', '20');
  expect(host.querySelector('dialog')).toBeNull();
  expect(host.querySelector('[data-result]')).toBeNull();
  expect(lastResult(session, review)).toBeUndefined();
  expect(main().textContent).toBe('Run test');
});

it('ends an approval that the bridge refused instead of waiting for its result', async () => {
  const { host, main, status, send, dialog } = setup();
  main().click();
  await dialog();
  const frame = host.querySelector('iframe');
  frame?.dispatchEvent(new Event('load'));
  expect(host.querySelector('dialog')).not.toBeNull();
  send({ status: 'Saving and running…', saved: false, running: true });
  expect(status()).toBe('Saving and running…');
  frame?.dispatchEvent(new Event('load'));
  expect(host.querySelector('dialog')).toBeNull();
  expect(status()).toContain('Review unavailable');
});

it('shows code that can be copied when nothing may be written', async () => {
  const { host, main, status } = setup({ actions: false });
  main().click();
  await vi.waitFor(() => expect(host.querySelector('pre')).not.toBeNull());
  expect(host.querySelector('dialog')).toBeNull();
  expect(main().hidden).toBe(true);
  expect(status()).toContain('source.writeTests');
  const back = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Back to cases');
  back?.click();
  expect(main().hidden).toBe(false);
  expect(host.querySelector('.test-draft pre')).toBeNull();
});

it('shows the data before AI names the cases and sends it only after approval', async () => {
  const { host, intents, main, dialog } = setup();
  const naming = host.querySelector<HTMLInputElement>('.test-options input[type=checkbox]');
  naming?.click();
  main().click();
  await vi.waitFor(() => expect(host.dataset['stage']).toBe('payload'));
  expect(host.querySelector('.test-draft pre')?.textContent).toBe('{"cases":2}');
  expect(intents).toHaveLength(1);
  expect(intents[0]).not.toHaveProperty('local');
  expect(main().textContent).toBe('Send to AI and create test');
  main().click();
  await dialog();
  expect(intents[1]).toMatchObject({ action: 'generate' });
});

it('offers a reload when the source changed and stops with its signal', async () => {
  const { host, request, reload, controller, main, status } = setup();
  request.mockResolvedValueOnce(undefined);
  main().click();
  await vi.waitFor(() => expect(status()).toContain('Reload to continue'));
  [...host.querySelectorAll('button')].find((b) => b.textContent === 'Reload')?.click();
  expect(reload).toHaveBeenCalledOnce();
  main().click();
  controller.abort();
  await Promise.resolve();
  expect(host.querySelector('dialog')).toBeNull();
});
