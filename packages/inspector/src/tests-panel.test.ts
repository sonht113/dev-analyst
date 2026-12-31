// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TestDraft, TestPlan, TestReport, TestTarget } from '@devanalyst/core';
import type { ComponentSnapshot } from './component-client.js';
import type { InspectionSnapshot } from './inspection-client.js';
import type { ElementMetadata } from './metadata.js';
import { createTestsPanel } from './tests-panel.js';

const source = {
  file: 'src/fee.ts',
  start: { line: 2, column: 17 },
  end: { line: 4, column: 2 },
};
const element = { file: 'src/Cart.tsx', start: { line: 5, column: 7 }, end: null };
const revision = 'a'.repeat(64);
const plan: TestPlan = {
  parameters: [{ name: 'total', shape: { kind: 'number' } }],
  returns: ['number'],
  rules: [{ source, text: 'total > 100' }],
  cases: [
    { kind: 'base', rule: 0, input: '[100]', expected: 20 },
    { kind: 'branch', rule: 0, input: '[101]', expected: 0 },
  ],
  omitted: 0,
  partial: false,
};
const port = 45678;
type Request = NonNullable<Parameters<typeof createTestsPanel>[1]>;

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

function setup(component = false) {
  let graph = 'c'.repeat(64);
  const target = (): TestTarget => ({
    id: crypto.randomUUID(),
    name: 'fee',
    source,
    revision,
    via: [source],
    kind: component ? 'component' : 'unit',
    ...(component ? { renderButton: true as const } : {}),
    reason: 'standalone',
    manifests: [{ file: 'package.json', runners: ['vitest'] }],
    tests: [],
  });
  /** The analysis that the server knows. Requests for an earlier one get no answer. */
  let current = { snapshot: '', inspection: '', id: '' };
  const jobs: { action: string; snapshot: string }[] = [];
  let drop: (() => void) | undefined;
  /** How many lists the server refuses, for example because it is busy. */
  let refused = 0;
  const request = vi.fn<Request>(async (snapshot, inspection, id, job) => {
    await Promise.resolve();
    if (job) jobs.push({ action: job.intent.action, snapshot });
    if (drop && job) {
      drop();
      return;
    }
    if (snapshot !== current.snapshot || inspection !== current.inspection) return;
    const report: TestReport = {
      snapshot,
      inspection,
      observedAt: '2026-12-29T00:00:00Z',
      revision,
      targets: [],
      candidates: [],
      context: [],
      limited: false,
      generation: true,
      runs: true,
      graph,
    };
    if (!id) {
      if (refused > 0) {
        refused--;
        return;
      }
      const item = target();
      current.id = item.id;
      return { ...report, targets: [item] };
    }
    if (id !== current.id) return;
    if (!job) return { ...report, review: { target: id, plan } };
    const base = { target: id, file: 'src/fee.test.ts', grant: crypto.randomUUID() };
    const destination = { provider: 'claude' as const, model: 'haiku' };
    const draft: TestDraft =
      job.intent.action === 'preview' && !job.intent.local
        ? { ...base, stage: 'preview', destination, payload: '{"cases":2}', bytes: 11 }
        : {
            ...base,
            stage: 'ready',
            destination: null,
            actions: { port, write: true, run: true },
            code: "it('R1', () => {});\n",
            lines: ['R1', 'R2'].map((row) => ({ id: row, line: 1 })),
          };
    return { ...report, draft };
  });
  const body = document.createElement('div');
  const selected = document.createElement('button');
  document.body.replaceChildren(body, selected);
  const panel = createTestsPanel(body, request, undefined);
  panel.section.hidden = false;
  const lane: InspectionSnapshot['analysis'] = {
    state: 'READY',
    cache: 'miss',
    destination: undefined,
    completion: 'complete',
    error: null,
    limited: false,
    items: [],
  };
  type Change = {
    analysis?: Partial<InspectionSnapshot['analysis']>;
    missing?: boolean;
    redacted?: boolean;
    element?: Element;
    language?: 'en' | 'vi';
  };
  function update(change: Change = {}) {
    const metadata = {
      redacted: change.redacted ?? false,
      source: element,
      mapping: { status: 'VERIFIED', elementId: 'e'.repeat(64), revision, source: element },
    } as unknown as ElementMetadata;
    const inspection: InspectionSnapshot = {
      requestId: current.inspection,
      elementId: 'e'.repeat(64),
      revision,
      version: 1,
      translation: lane,
      analysis: { ...lane, ...change.analysis },
      ai: lane,
      followups: [],
    };
    const snapshot: ComponentSnapshot = {
      requestId: current.snapshot,
      component: { name: 'Cart', file: element.file, start: element.start },
      state: 'READY',
      error: null,
      completion: 'complete',
      limited: false,
      candidates: 1,
      items: [],
      version: 1,
    };
    panel.update(
      change.language ?? 'en',
      change.element ?? selected,
      metadata,
      change.missing ? null : snapshot,
      inspection,
    );
  }
  function analyse() {
    current = { snapshot: crypto.randomUUID(), inspection: crypto.randomUUID(), id: '' };
  }
  const unit = () => body.querySelector<HTMLElement>('.test-unit');
  const main = () => {
    const node = unit()?.querySelector<HTMLButtonElement>('.test-primary');
    if (!node) throw Error('No function on screen');
    return node;
  };
  const field = () => {
    const node = unit()?.querySelector<HTMLInputElement>('[data-case=R1] input');
    if (!node) throw Error('No case on screen');
    return node;
  };
  return {
    body,
    panel,
    jobs,
    request,
    update,
    unit,
    main,
    field,
    /** Another file changed: the facts are gone until a new analysis of the element is ready. */
    lose: () => update({ missing: true, analysis: { state: 'STALE', cache: 'stale' } }),
    again(change: { graph?: string; language?: 'en' | 'vi' } = {}) {
      graph = change.graph ?? graph;
      analyse();
      update(change.language ? { language: change.language } : {});
    },
    /** The same element is inspected again without a new description of its component. */
    select() {
      update({ analysis: { state: 'QUEUED' } });
      current = { ...current, inspection: crypto.randomUUID(), id: '' };
      update();
    },
    dropJobs(action: (() => void) | undefined) {
      drop = action;
    },
    refuseLists(count: number) {
      refused = count;
    },
    async openUnit() {
      analyse();
      update();
      await vi.waitFor(() => expect(body.querySelector('.test-pick')).not.toBeNull());
      body.querySelector<HTMLButtonElement>('.test-pick')?.click();
      await vi.waitFor(() => expect(unit()).not.toBeNull());
      const input = field();
      input.value = '25';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    async approval() {
      main().click();
      await vi.waitFor(() => expect(unit()?.querySelector('dialog')).not.toBeNull());
    },
    /** What the approval page of the bridge would send. */
    send(data: object) {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'http://127.0.0.1:' + port,
          source: unit()?.querySelector('iframe')?.contentWindow ?? null,
          data: { type: 'devanalyst.test', status: 'Saved', ...data },
        }),
      );
    },
  };
}
const settled = () => new Promise((done) => setTimeout(done, 0));
const passing = {
  passed: ['R1', 'R2'],
  failed: [],
  skipped: [],
  branches: 'unavailable',
  observedAt: 1000,
};

it('keeps the function, its cases and the focus while the same source is analysed again', async () => {
  const { openUnit, unit, field, lose, again, main, approval, jobs } = setup();
  await openUnit();
  const input = field();
  input.focus();
  lose();
  expect(unit()?.closest('[hidden]')).toBeNull();
  again();
  await settled();
  expect(field()).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('25');
  // The next request uses the new analysis, although the screen was not built again.
  expect(main().textContent).toBe('Create test');
  await approval();
  expect(jobs).toHaveLength(1);
});

it('starts from the list when the source of the function changed or another element is selected', async () => {
  const { openUnit, unit, body, lose, again, update } = setup();
  await openUnit();
  lose();
  again({ graph: 'd'.repeat(64) });
  await vi.waitFor(() => expect(unit()).toBeNull());
  body.querySelector<HTMLButtonElement>('.test-pick')?.click();
  await vi.waitFor(() => expect(unit()).not.toBeNull());
  expect(unit()?.querySelector<HTMLInputElement>('[data-case=R1] input')?.value).toBe('20');
  update({ element: document.createElement('a') });
  expect(unit()).toBeNull();
});

it('removes the function when the element becomes private or its route is excluded', async () => {
  const { openUnit, unit, update } = setup();
  await openUnit();
  update({ redacted: true });
  expect(unit()).toBeNull();
  await openUnit();
  update({ missing: true, analysis: { state: 'FAILED', error: 'ROUTE_EXCLUDED' } });
  expect(unit()).toBeNull();
});

it('finishes an approved run during a new analysis and then needs a new approval', async () => {
  const { openUnit, unit, lose, again, approval, send, main, jobs } = setup();
  await openUnit();
  await approval();
  send({ status: 'Saving and running…', running: true });
  lose();
  again();
  await settled();
  expect(unit()?.querySelector('dialog')).not.toBeNull();
  send({ saved: true, run: passing });
  expect(unit()?.querySelector('dialog')).toBeNull();
  expect(unit()?.querySelector('.test-actions [role=status]')?.textContent).toBe(
    '2/2 cases passed · fee.test.ts',
  );
  expect(main().textContent).toBe('Run again');
  await approval();
  expect(jobs).toHaveLength(2);
  // Nobody approved this one yet, and it belongs to the analysis that ends now.
  lose();
  again();
  await vi.waitFor(() => expect(unit()?.querySelector('dialog')).toBeNull());
  expect(unit()?.dataset['stage']).toBe('edit');
});

it('says why an unconfirmed approval closed until the next action', async () => {
  const { openUnit, unit, lose, again, approval, send, main, field } = setup();
  const status = () => unit()?.querySelector('.test-actions [role=status]')?.textContent;
  const closed = (button: string) =>
    `The code was analyzed again, so the review closed. Choose “${button}” to review again.`;
  await openUnit();
  await approval();
  // One save can start more than one analysis. A later one must not remove the reason.
  for (let count = 0; count < 2; count++) {
    lose();
    again();
    await vi.waitFor(() => expect(unit()?.querySelector('dialog')).toBeNull());
    await settled();
    expect(status()).toBe(closed('Create test'));
  }
  field().value = '26';
  field().dispatchEvent(new Event('input', { bubbles: true }));
  expect(status()).toBe('');

  await approval();
  expect(status()).toBe('');
  send({ saved: true, run: passing });
  lose();
  again();
  await settled();
  // Nothing was waiting for a review, so the result stays.
  expect(status()).toBe('2/2 cases passed · fee.test.ts');
  await approval();
  lose();
  again();
  await vi.waitFor(() => expect(status()).toBe(closed('Run again')));
  expect(main().disabled).toBe(false);
});

it.each(['before', 'after'])(
  'keeps the reason when the bridge refuses a confirmed approval %s the new analysis',
  async (order) => {
    const { openUnit, unit, lose, again, approval, send } = setup();
    const renew = async () => {
      lose();
      again();
      await settled();
    };
    await openUnit();
    await approval();
    // A file was saved just before the click, so the key of this approval is no longer valid.
    send({ status: 'Saving and running…', running: true });
    const refuse = () => unit()?.querySelector('iframe')?.dispatchEvent(new Event('load'));
    if (order === 'before') refuse();
    await renew();
    if (order === 'after') refuse();
    expect(unit()?.querySelector('dialog')).toBeNull();
    for (let count = 0; count < 2; count++) {
      expect(unit()?.querySelector('.test-actions [role=status]')?.textContent).toBe(
        'The code was analyzed again, so the review closed. Choose “Create test” to review again.',
      );
      await renew();
    }
  },
);

it('does not ask for another review of a file that was already saved', async () => {
  const { openUnit, unit, lose, again, approval, send } = setup();
  await openUnit();
  const status = () => unit()?.querySelector('.test-actions [role=status]')?.textContent;
  const renew = async () => {
    lose();
    again();
    await vi.waitFor(() => expect(unit()?.querySelector('dialog')).toBeNull());
    await settled();
  };
  await approval();
  send({ status: 'Saving…', running: true });
  send({ saved: true });
  await renew();
  expect(status()).toBe('');
  // This page only reports, when it opens, that the file already has the code.
  await approval();
  send({ saved: true });
  await renew();
  expect(status()).toBe(
    'The code was analyzed again, so the review closed. Choose “Run test” to review again.',
  );
});

it('says why the draft of a component closed, also after a later analysis', async () => {
  const { body, unit, update, lose, again } = setup(true);
  const press = (name: string) => {
    const button = [...body.querySelectorAll('button')].find((node) => node.textContent === name);
    if (!button || button.disabled) throw Error('Cannot press ' + name);
    button.click();
  };
  const draft = () => body.querySelector<HTMLElement>('.test-draft');
  again();
  update();
  await vi.waitFor(() => expect(body.querySelector('.test-pick')).not.toBeNull());
  body.querySelector<HTMLButtonElement>('.test-pick')?.click();
  await vi.waitFor(() => expect(draft()).not.toBeNull());
  expect(unit()).toBeNull();
  press('Confirm cases');
  press('Generate without AI');
  await vi.waitFor(() => expect(draft()?.dataset['stage']).toBe('ready'));
  press('Write file / Run Vitest');
  expect(draft()?.querySelector('dialog')).not.toBeNull();
  for (let count = 0; count < 2; count++) {
    lose();
    again();
    await vi.waitFor(() => expect(draft()?.querySelector('dialog')).toBeNull());
    await settled();
    expect(draft()?.querySelector('[role=alert]')?.textContent).toBe(
      'The code was analyzed again, so the draft closed. Create the draft again.',
    );
  }
  press('Generate without AI');
  await vi.waitFor(() => expect(draft()?.dataset['stage']).toBe('ready'));
  expect(draft()?.querySelector('[role=alert]')).toBeNull();
});

it('repeats a dropped local request once the analysis is ready, but never an AI request', async () => {
  const { openUnit, unit, main, jobs, lose, again, dropJobs } = setup();
  await openUnit();
  dropJobs(() => {
    dropJobs(undefined);
    lose();
  });
  main().click();
  await vi.waitFor(() => expect(jobs).toHaveLength(1));
  again();
  await vi.waitFor(() => expect(unit()?.querySelector('dialog')).not.toBeNull());
  expect(jobs.map(({ action }) => action)).toEqual(['preview', 'preview']);
  expect(jobs[0]?.snapshot).not.toBe(jobs[1]?.snapshot);

  unit()?.querySelector<HTMLButtonElement>('dialog > button')?.click();
  [...(unit()?.querySelectorAll('button') ?? [])]
    .find((button) => button.textContent === 'Back to cases')
    ?.click();
  unit()?.querySelector<HTMLInputElement>('.test-options input[type=checkbox]')?.click();
  main().click();
  await vi.waitFor(() => expect(unit()?.dataset['stage']).toBe('payload'));
  dropJobs(() => {
    dropJobs(undefined);
    lose();
  });
  main().click();
  await vi.waitFor(() => expect(jobs.at(-1)?.action).toBe('generate'));
  again();
  await vi.waitFor(() => expect(unit()?.dataset['stage']).toBe('edit'));
  expect(jobs.filter(({ action }) => action === 'generate')).toHaveLength(1);
});

it('asks again for a refused list and shows no cases that it cannot compare', async () => {
  const { openUnit, unit, body, field, lose, again, refuseLists } = setup();
  await openUnit();
  lose();
  refuseLists(2);
  again({ graph: 'd'.repeat(64) });
  await vi.waitFor(() => expect(unit()).toBeNull(), { timeout: 3000 });
  await vi.waitFor(() => expect(body.querySelector('.test-pick')).not.toBeNull());
  body.querySelector<HTMLButtonElement>('.test-pick')?.click();
  await vi.waitFor(() => expect(unit()).not.toBeNull());
  field().value = '30';
  field().dispatchEvent(new Event('input', { bubbles: true }));

  // The server never answers for this analysis. The cases come back with the next list.
  lose();
  refuseLists(4);
  again();
  await vi.waitFor(() => expect(unit()).toBeNull(), { timeout: 3000 });
  expect(body.querySelector('.test-targets-panel > [role=status]')?.textContent).toMatch(
    /changed/i,
  );
  again();
  await vi.waitFor(() => expect(body.querySelector('.test-pick')).not.toBeNull());
  body.querySelector<HTMLButtonElement>('.test-pick')?.click();
  await vi.waitFor(() => expect(unit()).not.toBeNull());
  expect(field().value).toBe('30');
});

it('keeps an approved run when the new analysis has no list', async () => {
  const { openUnit, unit, main, approval, send, lose, again, refuseLists } = setup();
  await openUnit();
  await approval();
  send({ status: 'Saving and running…', running: true });
  lose();
  refuseLists(4);
  again();
  // Longer than all repeated requests for the list.
  await new Promise((done) => setTimeout(done, 1800));
  expect(unit()?.querySelector('dialog')).not.toBeNull();
  send({ saved: true, run: passing });
  expect(main().textContent).toBe('Run again');
});

it('needs a new approval when only the inspection is new', async () => {
  const { openUnit, main, jobs, approval, send, select } = setup();
  await openUnit();
  await approval();
  send({ saved: true, run: passing });
  // The component facts stay, but the approval belongs to the earlier inspection.
  select();
  await settled();
  expect(main().textContent).toBe('Run again');
  await approval();
  await settled();
  expect(jobs).toHaveLength(2);
});

it('hides the function until its reopened tab is ready, so that no typing is lost', async () => {
  const { openUnit, panel, unit, field, lose, again } = setup();
  await openUnit();
  const before = field();
  panel.leave();
  lose();
  expect(before.closest('[hidden]')).not.toBeNull();
  again();
  expect(before.closest('[hidden]')).not.toBeNull();
  await vi.waitFor(() => expect(unit()?.closest('[hidden]')).toBeNull());
  expect(field()).not.toBe(before);
  expect(field().value).toBe('25');
  const input = field();
  input.focus();
  lose();
  again();
  await settled();
  expect(document.activeElement).toBe(input);
});

it('names a lost connection on the next action and continues after it returns', async () => {
  const { openUnit, unit, main, update, again, approval, field } = setup();
  await openUnit();
  update({ missing: true, analysis: { state: 'FAILED', error: 'BRIDGE_DISCONNECTED' } });
  const status = () => unit()?.querySelector('.test-actions [role=status]')?.textContent;
  main().click();
  await vi.waitFor(() => expect(status()).toMatch(/connect/i));
  again();
  await vi.waitFor(() => expect(status()).toBe(''));
  expect(field().value).toBe('25');
  await approval();
});

it('builds the function again in a new language with the same cases', async () => {
  const { openUnit, main, field, lose, again } = setup();
  await openUnit();
  lose();
  again({ language: 'vi' });
  await vi.waitFor(() => expect(main().textContent).toBe('Tạo test'));
  expect(field().value).toBe('25');
});
