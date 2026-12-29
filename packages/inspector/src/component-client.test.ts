import { expect, it, vi } from 'vitest';
import { componentUpdateSchema } from '@devanalyst/core';
import {
  createComponentClient,
  isComponentUpdate,
  isScreenTranslation,
  resolveTranslation,
} from './component-client.js';
import { isRendered } from './component-view.js';

const target = (name: string) => ({
  component: { name, file: 'src/App.tsx', start: { line: 1, column: 1 } },
  revision: 'a'.repeat(64),
  ancestors: [],
  instance: null,
});
const text = {
  kind: 'text',
  id: 'b'.repeat(64),
  text: '保存',
  component: 'App',
  source: { file: 'src/App.tsx', start: { line: 1, column: 1 }, end: { line: 1, column: 3 } },
};
const update = (requestId: string, change: Record<string, unknown> = {}) => ({
  requestId,
  state: 'READY',
  error: null,
  completion: 'complete',
  limited: false,
  candidates: 1,
  reset: true,
  items: [text],
  ...change,
});
function setup(send = vi.fn<(type: string, payload: unknown) => boolean>(() => true)) {
  const client = createComponentClient({
    route: () => ({ pathname: '/', hashPath: null }),
    changed: () => undefined,
    send,
  });
  return { client, send, id: () => client.getSnapshot()?.requestId ?? '' };
}

it('limits Tests replies to the requested snapshot, inspection and revision', async () => {
  const { client, send, id } = setup();
  client.describe({ ...target('App'), explore: 'controls' });
  client.accept(update(id()));
  const inspection = crypto.randomUUID();
  const tests = {
    snapshot: id(),
    inspection,
    revision: target('App').revision,
    observedAt: new Date().toISOString(),
    targets: [],
    candidates: [],
    context: [],
    limited: false,
  };
  for (const change of [
    { inspection: crypto.randomUUID() },
    { snapshot: crypto.randomUUID() },
    { revision: 'f'.repeat(64) },
    {},
  ]) {
    const pending = client.testTargets(id(), inspection);
    const payload = send.mock.calls.at(-1)?.[1];
    if (!payload || typeof payload !== 'object') throw Error('Missing request');
    const requestId = String(Reflect.get(payload, 'requestId'));
    expect(
      client.accept(
        update(requestId, {
          items: [],
          tests: { ...tests, candidates: Array(9).fill(text.source) },
        }),
      ),
    ).toBe(false);
    client.accept(update(requestId, { items: [], tests: { ...tests, ...change } }));
    expect(await pending).toEqual(Object.keys(change).length ? undefined : tests);
  }
  expect(client.accept(update(id(), { items: [], tests }))).toBe(false);
  const pending = client.testTargets(id(), inspection);
  const payload = send.mock.calls.at(-1)?.[1];
  if (!payload || typeof payload !== 'object') throw Error('Missing request');
  const cancelled = String(Reflect.get(payload, 'requestId'));
  client.cancel();
  expect(await pending).toBeUndefined();
  expect(client.accept(update(cancelled, { items: [], tests }))).toBe(true);
  expect(client.getSnapshot()).toBeNull();
});

it('accepts only complete form templates and known reasons', () => {
  const { client, id } = setup();
  client.describe({ ...target('App'), explore: 'controls' });
  client.accept(update(id()));
  const form = {
    entry: 'default',
    callbacks: ['onSave'],
    submit: { callback: 'onSave', copies: [{ text: 'Save' }] },
    fields: [{ name: 'note', control: 'text', labels: [{ text: 'Note' }], placeholders: [] }],
    providers: {},
  };
  const accepts = (change: Record<string, unknown>) =>
    isComponentUpdate(
      update(id(), {
        items: [],
        tests: {
          snapshot: id(),
          inspection: crypto.randomUUID(),
          revision: target('App').revision,
          observedAt: new Date().toISOString(),
          candidates: [],
          context: [],
          limited: false,
          targets: [
            {
              id: crypto.randomUUID(),
              name: 'Editor',
              kind: 'component',
              reason: 'standalone',
              revision: target('App').revision,
              source: text.source,
              via: [text.source],
              manifests: [],
              tests: [],
              ...change,
            },
          ],
        },
      }),
    );
  expect(accepts({ renderForm: form })).toBe(true);
  expect(accepts({ formIssue: 'store' })).toBe(true);
  for (const change of [
    { renderForm: form, kind: 'unit' },
    { renderForm: form, renderButton: true },
    { renderForm: form, formIssue: 'props' },
    { renderForm: { ...form, submit: { copies: [] } } },
    { renderForm: { ...form, fields: Array(17).fill(form.fields[0]) } },
    { renderForm: { ...form, fields: [{ name: 'x'.repeat(65), control: 'text' }] } },
    { formIssue: 'other' },
  ])
    expect(accepts(change)).toBe(false);
});

it('cancels only the active Vitest draft and ignores late or malformed preview data', async () => {
  const { client, send, id } = setup();
  client.describe({ ...target('App'), explore: 'controls' });
  client.accept(update(id()));
  const snapshot = id(),
    inspection = crypto.randomUUID(),
    subject = crypto.randomUUID();
  const failed = vi.fn();
  const preview = (controller: AbortController) =>
    client.testTargets(snapshot, inspection, subject, {
      intent: {
        action: 'preview',
        format: 'vitest',
        language: 'vi',
        graph: 'a'.repeat(64),
        cases: [{ id: 'R1', input: '[1]', expected: '0' }],
      },
      signal: controller.signal,
      failed,
    });
  function requestId() {
    const sent = send.mock.calls.at(-1)?.[1];
    if (!sent || typeof sent !== 'object') throw Error('Missing request');
    return String(Reflect.get(sent, 'requestId'));
  }
  const first = new AbortController();
  const pending = preview(first);
  const previous = requestId();
  first.abort();
  expect(await pending).toBeUndefined();
  expect(failed).toHaveBeenCalledWith('CANCELLED');
  expect(send.mock.calls.at(-1)?.[1]).toMatchObject({
    tests: {
      snapshot,
      inspection,
      target: subject,
      draft: { action: 'cancel', requestId: previous },
    },
  });
  const next = preview(new AbortController());
  const current = requestId();
  const draft = {
    stage: 'preview',
    target: subject,
    grant: crypto.randomUUID(),
    file: 'src/total.test.ts',
    destination: { provider: 'claude', model: 'sonnet' },
    payload: '注文',
    bytes: 6,
  };
  const tests = {
    snapshot,
    inspection,
    revision: target('App').revision,
    observedAt: new Date().toISOString(),
    targets: [],
    candidates: [],
    context: [],
    limited: false,
    draft,
  };
  expect(client.accept(update(previous, { items: [], tests }))).toBe(true);
  expect(
    client.accept(
      update(current, { items: [], tests: { ...tests, draft: { ...draft, bytes: 2 } } }),
    ),
  ).toBe(false);
  client.accept(update(current, { items: [], tests }));
  expect(await next).toEqual(tests);
  expect(JSON.stringify(client.getSnapshot())).not.toContain(draft.payload);
  const multiline = {
    ...draft,
    stage: 'ready',
    code: '\n'.repeat(120) + 'expect(subject(1)).toBe(1);',
  };
  for (const line of [0, 121, 122]) {
    const ready = { ...multiline, lines: [{ id: 'R1', line }] };
    expect(
      isComponentUpdate(update(current, { items: [], tests: { ...tests, draft: ready } })),
    ).toBe(line === 121);
  }
  send.mockReturnValueOnce(false);
  expect(await preview(new AbortController())).toBeUndefined();
  expect(failed).toHaveBeenLastCalledWith('BRIDGE_DISCONNECTED');
  vi.useFakeTimers();
  try {
    const timeout = preview(new AbortController());
    vi.advanceTimersByTime(125000);
    expect(await timeout).toBeUndefined();
    expect(failed).toHaveBeenLastCalledWith('AI_TIMEOUT');
  } finally {
    vi.useRealTimers();
  }
});

it('accepts a complete comparison for the requested target only', async () => {
  const { client, send, id } = setup();
  client.describe({ ...target('App'), explore: 'controls' });
  client.accept(update(id()));
  const snapshot = id(),
    inspection = crypto.randomUUID(),
    subject = crypto.randomUUID();
  const compare = {
    graph: 'a'.repeat(64),
    cases: [{ id: 'M1', input: '[1]', expected: '0' }],
  };
  const ask = () => {
    const pending = client.testTargets(snapshot, inspection, subject, {
      intent: { action: 'compare', compare },
      signal: new AbortController().signal,
      failed: vi.fn(),
    });
    const sent = send.mock.calls.at(-1)?.[1];
    return { pending, sent, requestId: String(Reflect.get(Object(sent), 'requestId')) };
  };
  const place = { source: { file: 'src/a.ts', start: { line: 1, column: 1 }, end: null } };
  const comparison = {
    target: subject,
    cases: [{ id: 'M1', state: 'differ', actual: '1', stop: place }],
    findings: [
      {
        ...place,
        kind: 'boundary',
        operator: '>',
        replacement: '>=',
        operands: [{ left: 1, right: 1, outcome: false }],
        cases: ['M1'],
      },
      { ...place, kind: 'unused', input: 'role', cases: ['M1'] },
    ],
    gaps: [{ ...place, operator: '<', value: 3 }],
    limited: false,
  };
  const tests = {
    snapshot,
    inspection,
    revision: target('App').revision,
    observedAt: '2026-12-29T00:00:00.000Z',
    targets: [],
    candidates: [],
    context: [],
    limited: false,
    comparison,
  };
  const first = ask();
  expect(first.sent).toMatchObject({ tests: { snapshot, inspection, target: subject, compare } });
  expect(first.sent).not.toHaveProperty('tests.draft');
  const message = (change: object) =>
    update(first.requestId, {
      items: [],
      tests: { ...tests, comparison: { ...comparison, ...change } },
    });
  for (const change of [
    { cases: [{ id: 'M1', state: 'passed' }] },
    { findings: [{ ...comparison.findings[0], replacement: '===' }] },
    { findings: [{ ...comparison.findings[0], operands: [{ outcome: 'no' }] }] },
    { findings: [{ kind: 'unused', input: 'role', cases: ['M1'] }] },
    { gaps: [{ ...place, operator: '<', value: '3' }] },
    { limited: 1 },
  ])
    expect(isComponentUpdate(message(change)), JSON.stringify(change)).toBe(false);
  client.accept(message({}));
  expect(await first.pending).toEqual(tests);
  const second = ask();
  client.accept(
    update(second.requestId, {
      items: [],
      tests: { ...tests, comparison: { ...comparison, target: inspection } },
    }),
  );
  expect(await second.pending).toBeUndefined();
});

it('joins a long draft and rejects missing, repeated or inconsistent parts', async () => {
  const { client, send, id } = setup();
  client.describe({ ...target('App'), explore: 'controls' });
  client.accept(update(id()));
  const snapshot = id(),
    inspection = crypto.randomUUID(),
    subject = crypto.randomUUID();
  const codes = ['line\n'.repeat(4), 'line\n', 'expect(1)'];
  const report = (code: string, index: number, line = 6) => ({
    snapshot,
    inspection,
    revision: target('App').revision,
    observedAt: '2026-12-28T00:00:00.000Z',
    targets: [],
    candidates: [],
    context: [],
    limited: false,
    draft: {
      stage: 'ready',
      target: subject,
      grant: inspection,
      file: 'src/App.component.test.ts',
      destination: null,
      code,
      part: { index, total: codes.length },
      lines: [{ id: 'R1', line }],
    },
  });
  const receive = async (order: readonly number[], line?: number, final = order.length - 1) => {
    const pending = client.testTargets(snapshot, inspection, subject, {
      intent: {
        action: 'preview',
        format: 'vitest',
        language: 'vi',
        graph: 'a'.repeat(64),
        cases: [{ id: 'R1', input: '[1]', expected: '0' }],
        local: {},
      },
      signal: new AbortController().signal,
      failed: () => undefined,
    });
    const requestId = String(Reflect.get(Object(send.mock.calls.at(-1)?.[1]), 'requestId'));
    for (const [position, index] of order.entries())
      expect(
        client.accept(
          update(requestId, {
            state: position === final ? 'READY' : 'ANALYZING',
            tests: report(codes[index - 1] ?? '', index, line),
            items: [],
          }),
        ),
      ).toBe(true);
    return (await pending)?.draft;
  };
  const complete = await receive([1, 2, 3]);
  expect(complete).toMatchObject({ code: codes.join(''), lines: [{ id: 'R1', line: 6 }] });
  expect(complete).not.toHaveProperty('part');
  expect(await receive([1, 3])).toBeUndefined();
  expect(await receive([1, 1, 2, 3])).toBeUndefined();
  expect(await receive([1, 2], 6, 1)).toBeUndefined();
  // The position is outside the complete code.
  expect(await receive([1, 2, 3], 7)).toBeUndefined();
});

it('only resolves the current diagram selection and drops late or oversized snippets', async () => {
  const { client, send, id } = setup();
  client.describe({ ...target('App'), explore: 'controls' });
  client.accept(update(id()));
  const step = { snapshot: id(), item: 0, group: 'action' as const, index: 0 };
  const first = client.previewStep(step);
  const previous = send.mock.calls.at(-1)?.[1];
  const last = client.previewStep({ ...step, group: 'effect' });
  const request = send.mock.calls.at(-1)?.[1];
  if (!previous || typeof previous !== 'object' || !request || typeof request !== 'object')
    throw Error('Missing requests');
  const snippets = [{ source: text.source, code: 'send()' }];
  client.accept(update(String(Reflect.get(previous, 'requestId')), { items: [], snippets }));
  expect(await first).toEqual([]);
  const current = String(Reflect.get(request, 'requestId'));
  expect(
    client.accept(update(current, { snippets: [{ source: text.source, code: 'x'.repeat(4097) }] })),
  ).toBe(false);
  client.accept(update(current, { items: [], snippets }));
  expect(await last).toEqual(snippets);
  const canceled = client.previewStep(step);
  client.cancel();
  expect(await canceled).toEqual([]);
});

it('assembles expanded code only for matching, uninterrupted blocks', async () => {
  const { client, send, id } = setup();
  client.describe({ ...target('App'), explore: 'controls' });
  client.accept(update(id()));
  for (const sameFile of [true, false]) {
    const result = client.previewStep({
      snapshot: id(),
      item: 0,
      group: 'action',
      index: 0,
      expand: 1,
    });
    const request = send.mock.calls.at(-1)?.[1];
    if (!request || typeof request !== 'object') throw Error('Missing request');
    const current = String(Reflect.get(request, 'requestId'));
    client.accept(
      update(current, {
        items: [],
        state: 'ANALYZING',
        snippets: [{ source: text.source, code: 'send(' }],
      }),
    );
    const source = sameFile ? text.source : { ...text.source, file: 'src/Other.tsx' };
    client.accept(update(current, { items: [], reset: false, snippets: [{ source, code: ')' }] }));
    expect(await result).toEqual(sameFile ? [{ source, code: 'send()' }] : []);
  }
});

it('asks once per component, joins frames, and reuses a prepared description', () => {
  const { client, send, id } = setup();
  client.describe(target('App'));
  client.describe(target('App'));
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(send.mock.calls[0]?.[1])).not.toContain('保存');
  expect(client.accept(update(id(), { state: 'ANALYZING' }))).toBe(true);
  expect(client.accept(update(id(), { reset: false }))).toBe(true);
  expect(client.getSnapshot()).toMatchObject({ state: 'READY' });
  expect(client.getSnapshot()?.items).toHaveLength(2);
  client.describe(target('Row'));
  client.describe(target('App'));
  expect(send).toHaveBeenCalledTimes(2);
  expect(client.getSnapshot()?.items).toHaveLength(2);
  client.invalidate();
  client.describe(target('App'));
  expect(send).toHaveBeenCalledTimes(3);
});
it('refreshes API scope on reopen and rejects invalid paths in tool frames', () => {
  const { client, id, send } = setup();
  const normal = target('App');
  const explore = { ...normal, explore: 'impact' } as const;
  client.describe(normal);
  client.accept(update(id()));
  client.describe(explore);
  const scope = {
    kind: 'scope',
    observedAt: new Date().toISOString(),
    files: ['src/App.tsx'],
    reused: true,
  };
  expect(client.accept(update(id(), { items: [{ ...scope, files: ['../private.ts'] }] }))).toBe(
    false,
  );
  expect(client.accept(update(id(), { items: [scope] }))).toBe(true);
  client.describe(normal);
  expect(client.getSnapshot()?.items).toEqual([text]);
  client.describe(explore);
  expect(send).toHaveBeenCalledTimes(3);
  expect(client.getSnapshot()?.items).toEqual([]);
  client.stop();
});
it('ignores results of an abandoned component', () => {
  const { client, id } = setup();
  client.describe(target('App'));
  const old = id();
  client.describe(target('Row'));
  expect(client.accept(update(old))).toBe(true);
  expect(client.getSnapshot()).toMatchObject({ state: 'ANALYZING', items: [] });
});
it('retries a lost reply once, ignores late frames and cancels deadlines on navigation', () => {
  vi.useFakeTimers();
  try {
    const { client, send, id } = setup();
    client.describe(target('Cart'));
    const first = id();
    client.accept(update(first, { state: 'ANALYZING', items: [] }));
    vi.advanceTimersByTime(15000);
    expect(id()).not.toBe(first);
    client.accept(update(first));
    expect(client.getSnapshot()?.state).toBe('ANALYZING');
    vi.advanceTimersByTime(30000);
    client.accept(update(id()));
    client.describe(target('Cart'));
    expect(send).toHaveBeenCalledTimes(2);
    expect(client.getSnapshot()).toMatchObject({ state: 'FAILED', error: 'ANALYSIS_TIMEOUT' });
    client.cancel();
    client.describe(target('Cart'));
    client.accept(update(id()));
    expect(client.getSnapshot()?.state).toBe('READY');
    client.describe(target('Orders'));
    const abandoned = id();
    client.invalidate();
    client.accept(update(abandoned));
    vi.advanceTimersByTime(30000);
    expect(client.getSnapshot()).toBeNull();
    expect(send).toHaveBeenCalledTimes(4);
  } finally {
    vi.useRealTimers();
  }
});
it('retries a refused send at a bounded rate', () => {
  vi.useFakeTimers();
  try {
    const { client, send } = setup(vi.fn(() => false));
    for (let index = 0; index < 20; index++) client.describe(target('App'));
    expect(send).toHaveBeenCalledTimes(1);
    expect(client.getSnapshot()).toMatchObject({ state: 'FAILED', error: 'BRIDGE_DISCONNECTED' });
    vi.advanceTimersByTime(1000);
    client.describe(target('App'));
    expect(send).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
it('keeps translations by text digest and rejects malformed frames', () => {
  const { client } = setup();
  const frame = {
    language: 'vi',
    state: 'TRANSLATING',
    error: null,
    completed: 1,
    total: 2,
    items: [{ id: text.id, text: 'Lưu', origin: 'ai' }],
  };
  expect(client.acceptTranslation(frame)).toBe(true);
  client.invalidate();
  expect(client.getTranslations().texts.get(text.id)?.text).toBe('Lưu');
  for (const bad of [
    { ...frame, state: 'DONE' },
    { ...frame, language: 'fr' },
    { ...frame, items: [{ id: 'x', text: 'Lưu', origin: 'ai' }] },
    { ...frame, items: Array.from({ length: 33 }, () => frame.items[0]) },
  ])
    expect(isScreenTranslation(bad)).toBe(false);
  const id = '74b5936d-a472-430c-95ae-c0275d7e9ead';
  expect(isComponentUpdate(update(id))).toBe(true);
  for (const bad of [
    update('x'),
    update(id, { items: [{ ...text, kind: 'script' }] }),
    update(id, { items: [{ ...text, source: { ...text.source, file: '../secret' } }] }),
    update(id, { error: 'raw message' }),
  ])
    expect(isComponentUpdate(bad)).toBe(false);
});
it('resolves glossary, screen and selected labels by digest without retaining selections across resets', () => {
  const { client } = setup();
  const id = text.id;
  const label = () => resolveTranslation(client.getTranslations(), id, text.text)?.text;
  expect(label()).toBe('Lưu');
  client.rememberSelection('vi', { id, text: 'Selected', origin: 'ai' });
  expect(label()).toBe('Selected');
  expect(client.getTranslations().completed).toBe(0);
  client.invalidate();
  expect(label()).toBe('Lưu');
  client.rememberSelection('vi', { id, text: 'Selected', origin: 'ai' });
  client.acceptTranslation({
    language: 'vi',
    state: 'READY',
    error: null,
    completed: 1,
    total: 1,
    items: [{ id, text: 'Screen', origin: 'ai' }],
  });
  expect(label()).toBe('Screen');
  client.rememberSelection('vi', { id, text: 'Project term', origin: 'glossary' });
  expect(label()).toBe('Project term');
  client.setLanguage('en');
  client.rememberSelection('vi', { id, text: 'Late', origin: 'ai' });
  expect(label()).toBe('Save');
  client.setLanguage('vi');
  expect(label()).toBe('Screen');
  client.rememberSelection('vi', { id, text: 'Previous', origin: 'ai' });
  client.resetTranslations();
  expect(label()).toBe('Lưu');
  client.stop();
});

it('keeps languages apart and ignores the progress of a language that is no longer shown', () => {
  const { client } = setup();
  const frame = (language: string, value: string, completed: number) => ({
    language,
    state: 'READY',
    error: null,
    completed,
    total: 5,
    items: [{ id: text.id, text: value, origin: 'ai' }],
  });
  client.acceptTranslation(frame('vi', 'Lưu', 1));
  const before = client.getTranslations().version;
  client.setLanguage('en');
  expect(client.getTranslations()).toMatchObject({ language: 'en', state: 'WAITING', total: 0 });
  expect(client.getTranslations().version).toBeGreaterThan(before);
  expect(client.getTranslations().texts.size).toBe(0);
  // Already on its way when the language changed.
  expect(client.acceptTranslation(frame('vi', 'Lưu lại', 2))).toBe(true);
  expect(client.getTranslations()).toMatchObject({ state: 'WAITING', completed: 0 });
  client.acceptTranslation(frame('en', 'Save', 3));
  expect(client.getTranslations()).toMatchObject({ state: 'READY', completed: 3 });
  expect(client.getTranslations().texts.get(text.id)?.text).toBe('Save');
  client.setLanguage('vi');
  expect(client.getTranslations().texts.get(text.id)?.text).toBe('Lưu lại');
});
it.each([
  ['数量: {count} 点', '数量:3点', true],
  ['数量: {count} 点', '数量:3', false],
  ['保存', '変更を保存', true],
  ['{name}', 'anything', false],
])('matches rendered text %s in %s', (source, rendered, expected) => {
  expect(isRendered(source, rendered)).toBe(expected);
});

it('shows a file only after the ordered, bounded, digest-matched final part', async () => {
  const { client, send, id } = setup();
  client.describe({ ...target('App'), explore: 'controls' });
  client.accept(update(id()));
  function request() {
    const data = send.mock.calls.at(-1)?.[1];
    if (!data || typeof data !== 'object') throw Error('missing request');
    return String(Reflect.get(data, 'requestId'));
  }
  const source = text.source;
  const revision = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  for (const scenario of ['ok', 'hash', 'revision', 'order', 'grant', 'size', 'count', 'cancel']) {
    const signal = new AbortController();
    const result = client.previewStep(
      {
        snapshot: id(),
        item: 0,
        group: 'opening',
        index: 0,
        file: { inspection: crypto.randomUUID() },
      },
      signal.signal,
    );
    const fileGrant = { id: crypto.randomUUID(), revision };
    client.accept(update(request(), { items: [], fileGrant }));
    const transfer = request();
    const meta = { ...fileGrant, part: 1, total: 2, bytes: 3 };
    client.accept(
      update(transfer, {
        items: [],
        state: 'ANALYZING',
        filePart: meta,
        snippets: [{ source, code: 'a' }],
      }),
    );
    if (scenario === 'cancel') signal.abort();
    client.accept(
      update(transfer, {
        items: [],
        reset: false,
        filePart: {
          id: scenario === 'grant' ? crypto.randomUUID() : meta.id,
          revision: scenario === 'revision' ? 'a'.repeat(64) : meta.revision,
          part: scenario === 'order' ? 1 : 2,
          total: scenario === 'count' ? 3 : 2,
          bytes: scenario === 'size' ? 2 : 3,
        },
        snippets: [{ source, code: scenario === 'hash' ? 'bx' : 'bc' }],
      }),
    );
    expect(await result, scenario).toEqual(scenario === 'ok' ? [{ source, code: 'abc' }] : []);
  }
  expect(JSON.stringify(client.getSnapshot())).not.toContain('"abc"');
});

it('abandons a file with no final frame and ignores it if it arrives during the next preview', async () => {
  vi.useFakeTimers();
  try {
    const { client, send, id } = setup();
    client.describe({ ...target('App'), explore: 'controls' });
    client.accept(update(id()));
    function requestId() {
      const request = send.mock.calls.at(-1)?.[1];
      if (!request || typeof request !== 'object') throw Error('Missing request');
      return String(Reflect.get(request, 'requestId'));
    }
    const step = { snapshot: id(), item: 0, index: 0 };
    const pending = client.previewStep({
      ...step,
      group: 'opening',
      file: { inspection: crypto.randomUUID() },
    });
    const fileGrant = {
      id: crypto.randomUUID(),
      revision: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    };
    client.accept(update(requestId(), { items: [], fileGrant }));
    const transfer = requestId();
    const part = { ...fileGrant, total: 2, bytes: 3 };
    client.accept(
      update(transfer, {
        state: 'ANALYZING',
        items: [],
        filePart: { ...part, part: 1 },
        snippets: [{ source: text.source, code: 'a' }],
      }),
    );
    await vi.advanceTimersByTimeAsync(10001);
    expect(await pending).toEqual([]);
    expect(send.mock.calls.at(-1)?.[1]).toMatchObject({
      step: { file: { grant: fileGrant.id, cancel: true } },
    });
    const next = client.previewStep({ ...step, group: 'action' });
    client.accept(
      update(transfer, {
        reset: false,
        items: [],
        filePart: { ...part, part: 2 },
        snippets: [{ source: text.source, code: 'bc' }],
      }),
    );
    const snippets = [{ source: text.source, code: 'save()' }];
    client.accept(update(requestId(), { items: [], snippets }));
    expect(await next).toEqual(snippets);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it('evicts least recently used snapshots when the screen item budget is exhausted', () => {
  const { client, id, send } = setup();
  function load(name: string) {
    client.describe(target(name));
    for (let i = 0; i < 16; i++)
      client.accept(
        update(id(), {
          state: i === 15 ? 'READY' : 'ANALYZING',
          reset: i === 0,
          items: Array.from({ length: 32 }, () => text),
        }),
      );
  }
  load('First');
  load('Second');
  client.describe(target('First'));
  expect(send).toHaveBeenCalledTimes(2);
  load('Third');
  client.describe(target('First'));
  expect(send).toHaveBeenCalledTimes(3);
  client.describe(target('Second'));
  expect(send).toHaveBeenCalledTimes(4);
  client.stop();
});
it('accepts request evidence exactly when the shared contract accepts it', () => {
  const id = '74b5936d-a472-430c-95ae-c0275d7e9ead';
  const source = text.source;
  const note = { kind: 'environment', source };
  const message = (change: Record<string, unknown>) =>
    update(id, {
      items: [
        {
          kind: 'action',
          event: 'onClick',
          target: 'button',
          label: null,
          handler: 'save',
          when: null,
          limited: false,
          source,
          effects: [
            {
              type: 'api',
              text: 'GET /api/orders',
              owner: null,
              when: null,
              moment: 'start',
              response: null,
              payload: null,
              goesTo: null,
              affects: [],
              source,
              ...change,
            },
          ],
        },
      ],
    });
  for (const [change, valid] of [
    [{}, true],
    [{ status: 'INFERRED', notes: [note], batch: 0, times: 2 }, true],
    [{ status: 'UNKNOWN', notes: Array.from({ length: 4 }, () => note), batch: 11 }, true],
    [{ status: 'SENT' }, false],
    [{ status: null }, false],
    [{ notes: [{ ...note, kind: 'toString' }] }, false],
    [{ notes: [{ kind: 'environment' }] }, false],
    [{ notes: [{ ...note, source: { ...source, file: '../secret' } }] }, false],
    [{ notes: Array.from({ length: 5 }, () => note) }, false],
    [{ batch: 12 }, false],
    [{ batch: 0.5 }, false],
    [{ batch: '0' }, false],
    [{ times: 1 }, false],
    [{ times: 25 }, false],
  ] as const) {
    const value = message(change);
    expect(componentUpdateSchema.safeParse(value).success, JSON.stringify(change)).toBe(valid);
    expect(isComponentUpdate(value), JSON.stringify(change)).toBe(valid);
  }
});
