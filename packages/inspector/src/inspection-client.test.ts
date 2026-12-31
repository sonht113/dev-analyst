import { expect, it, vi } from 'vitest';
import { inspectorItemSchema, inspectorUpdateSchema, type InspectorUpdate } from '@devanalyst/core';
import {
  analysisNotice,
  createInspectionClient,
  FOLLOWUP_LIMIT,
  isInspectorUpdate,
  normalizeQuestion,
} from './inspection-client.js';
import { glossaryTranslation } from './glossary.js';
import type { ElementMetadata } from './metadata.js';

const source = { file: 'src/App.tsx', start: { line: 1, column: 1 }, end: { line: 1, column: 20 } };
const metadata: ElementMetadata = {
  tag: 'button',
  namespace: null,
  attributes: {},
  text: '保存',
  japaneseText: ['保存'],
  accessibleLabel: '保存',
  labelSource: 'visible text',
  childCount: 0,
  context: 'document',
  truncated: false,
  redacted: false,
  observedAt: new Date().toISOString(),
  sourceStatus: 'VERIFIED',
  source,
  cache: 'none',
  mapping: {
    status: 'VERIFIED',
    source,
    component: null,
    elementId: 'a'.repeat(64),
    revision: 'b'.repeat(64),
    runtimeId: 'node-1',
    strategy: 'compile-time-ref-v1',
    observedAt: new Date().toISOString(),
    cache: 'none',
  },
};
function fixture() {
  const language: { current: 'vi' | 'en' } = { current: 'vi' };
  const send = vi.fn<
      (
        type:
          | 'inspector.request'
          | 'inspector.explain'
          | 'inspector.translate'
          | 'inspector.ask'
          | 'inspector.cancel',
        payload: unknown,
      ) => boolean
    >(() => true),
    changed = vi.fn();
  const rememberSelection = vi.fn();
  const client = createInspectionClient({
    rememberSelection,
    send,
    changed,
    route: () => ({ pathname: '/orders' }),
    pageId: () => crypto.randomUUID(),
    language: () => language.current,
  });
  client.inspect(metadata, true);
  const snapshot = client.getSnapshot();
  if (!snapshot) throw new Error('Missing selection');
  const update: InspectorUpdate = {
    requestId: snapshot.requestId,
    elementId: snapshot.elementId,
    revision: snapshot.revision,
    lane: 'translation',
    state: 'READY',
    cache: 'fresh',
    completion: 'complete',
    error: null,
    reset: true,
    limited: false,
    observedAt: new Date().toISOString(),
    items: [
      {
        id: crypto.randomUUID(),
        group: 'translation',
        title: 'Tiếng Việt',
        description: 'Lưu',
        confidence: 'INFERRED',
        evidence: { source, code: '<button>保存</button>' },
        trace: [],
        analyzedAt: new Date().toISOString(),
        cacheStatus: 'fresh',
      },
    ],
  };
  return { client, send, changed, update, language, rememberSelection };
}
it('only reuses a ready purpose for the exact selection and never requests inference on lookup', () => {
  const { client, send, update } = fixture();
  expect(
    client.accept({
      ...update,
      lane: 'ai',
      items: update.items.map((item) => ({ ...item, group: 'purpose' })),
    }),
  ).toBe(true);
  client.cancel();
  const calls = send.mock.calls.length;
  expect(client.cachedPurpose(metadata)?.description).toBe('Lưu');
  expect(client.cachedPurpose({ ...metadata, text: '別' })).toBeUndefined();
  expect(client.cachedPurpose({ ...metadata, redacted: true })).toBeUndefined();
  if (metadata.mapping.status !== 'VERIFIED') throw Error('Missing test mapping');
  expect(
    client.cachedPurpose({
      ...metadata,
      mapping: { ...metadata.mapping, revision: 'c'.repeat(64) },
    }),
  ).toBeUndefined();
  client.invalidate();
  expect(client.cachedPurpose(metadata)).toBeUndefined();
  expect(send).toHaveBeenCalledTimes(calls);
});
it('keeps edit grants out of snapshots and expires them with the selection', () => {
  const { client, update } = fixture();
  const editKey = crypto.randomUUID();
  expect(client.accept({ ...update, editKey })).toBe(false);
  expect(client.accept({ ...update, lane: 'analysis', editKey })).toBe(true);
  expect(client.editGrant(update.requestId)).toBe(editKey);
  expect(client.editGrant(crypto.randomUUID())).toBeUndefined();
  expect(JSON.stringify(client.getSnapshot())).not.toContain(editKey);
  client.invalidate();
  expect(client.editGrant(update.requestId)).toBeUndefined();
});
it('accepts every public inspector group at the browser transport boundary', () => {
  const { client, update } = fixture();
  const item = update.items[0];
  if (!item) throw new Error('Missing item');
  for (const group of inspectorItemSchema.shape.group.options) {
    const message = { ...update, lane: 'analysis' as const, items: [{ ...item, group }] };
    expect(inspectorUpdateSchema.safeParse(message).success).toBe(true);
    expect(isInspectorUpdate(message)).toBe(true);
    expect(client.accept(message)).toBe(true);
  }
  client.stop();
});
it('sends only a source identity and digest and excludes private controls', async () => {
  const { client, send } = fixture();
  await vi.waitFor(() =>
    expect(send).toHaveBeenCalledWith(
      'inspector.request',
      expect.objectContaining({
        textDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
        mode: 'expanded',
      }),
    ),
  );
  expect(JSON.stringify(send.mock.calls)).not.toContain('保存');
  send.mockClear();
  client.inspect({ ...metadata, redacted: true, text: 'PRIVATE_VALUE' }, true);
  await Promise.resolve();
  expect(send.mock.calls.every((call) => call[0] !== 'inspector.request')).toBe(true);
  expect(client.getSnapshot()).toBeNull();
  client.stop();
});
it('rejects malformed confidence and late messages after invalidation or a new selection', () => {
  const { client, update } = fixture();
  expect(inspectorUpdateSchema.safeParse(update).success).toBe(true);
  expect(isInspectorUpdate(update)).toBe(true);
  expect(isInspectorUpdate({ ...update, items: [{ ...update.items[0], evidence: null }] })).toBe(
    false,
  );
  expect(
    isInspectorUpdate({ ...update, items: [{ ...update.items[0], cacheStatus: 'stale' }] }),
  ).toBe(false);
  expect(client.accept(update)).toBe(true);
  client.invalidate();
  expect(client.getSnapshot()?.translation).toMatchObject({
    state: 'STALE',
    items: [{ confidence: 'UNKNOWN', cacheStatus: 'stale' }],
  });
  client.accept(update);
  expect(client.getSnapshot()?.translation.state).toBe('STALE');
  client.inspect({ ...metadata, text: '削除' }, true);
  client.accept(update);
  expect(client.getSnapshot()?.translation.items).toEqual([]);
  client.stop();
});
it('preserves bounded partial chunks and marks reused session results stale until checked', () => {
  const { client, update } = fixture();
  client.accept(update);
  const first = update.items[0];
  if (!first) throw new Error('Missing item');
  client.accept({
    ...update,
    reset: false,
    items: [{ ...first, id: crypto.randomUUID(), description: 'second' }],
  });
  expect(client.getSnapshot()?.translation.items).toHaveLength(2);
  client.cancel();
  client.inspect(metadata, true);
  expect(client.getSnapshot()?.translation).toMatchObject({ cache: 'stale', state: 'STALE' });
  expect(
    client.getSnapshot()?.translation.items.every((item) => item.confidence === 'UNKNOWN'),
  ).toBe(true);
  client.stop();
});
it('uses only exact local glossary candidates', () => {
  expect(glossaryTranslation(' 保存 ')).toBe('Lưu');
  expect(glossaryTranslation(' 保存 ', 'en')).toBe('Save');
  expect(glossaryTranslation('注文を保存すると何が起こる')).toBeNull();
  expect(glossaryTranslation('toString')).toBeNull();
});

it('asks again in the chosen language and keeps finished answers about the same element', async () => {
  const { client, send, update, language } = fixture();
  const requests = () =>
    send.mock.calls.flatMap(([type, payload]) =>
      type === 'inspector.request' ? [payload as { language: string }] : [],
    );
  await vi.waitFor(() => expect(requests()).toHaveLength(1));
  client.accept(update);
  expect(client.ask('いつ無効になりますか')).toBe('SENT');
  const turn = client.getSnapshot()?.followups[0];
  client.accept({ ...update, lane: 'followup', questionId: turn?.id, items: [] });
  language.current = 'en';
  client.inspect(metadata, true);
  // A Vietnamese text must not be shown under the English heading.
  expect(client.getSnapshot()?.translation.items).toEqual([]);
  expect(client.getSnapshot()?.followups.map((item) => item.id)).toEqual([turn?.id]);
  await vi.waitFor(() => expect(requests().map((item) => item.language)).toEqual(['vi', 'en']));
  client.inspect({ ...metadata, text: '削除' }, true);
  expect(client.getSnapshot()?.followups).toEqual([]);
  client.stop();
});

it('names the test target of a question and nothing else about it', () => {
  const { client, send } = fixture();
  send.mockClear();
  const target = crypto.randomUUID();
  expect(client.ask('Why does R1 fail?', target)).toBe('SENT');
  const turn = client.getSnapshot()?.followups[0];
  expect(send).toHaveBeenCalledExactlyOnceWith('inspector.ask', {
    requestId: client.getSnapshot()?.requestId,
    questionId: turn?.id,
    elementId: client.getSnapshot()?.elementId,
    revision: client.getSnapshot()?.revision,
    route: { pathname: '/orders' },
    question: 'Why does R1 fail?',
    target,
  });
});

it('sends explicit follow-up questions only for the current expanded selection', () => {
  const { client, send, update } = fixture();
  send.mockClear();
  expect(client.ask('   ')).toBe('INVALID_QUESTION');
  expect(client.ask('x'.repeat(501))).toBe('INVALID_QUESTION');
  expect(client.ask('bad\u0000text')).toBe('INVALID_QUESTION');
  expect(send).not.toHaveBeenCalled();
  expect(client.ask('  Khi nào nút này bị vô hiệu hóa?  ')).toBe('SENT');
  const snapshot = client.getSnapshot();
  const turn = snapshot?.followups[0];
  if (!snapshot || !turn) throw new Error('Missing follow-up');
  expect(turn).toMatchObject({
    question: 'Khi nào nút này bị vô hiệu hóa?',
    lane: { state: 'QUEUED' },
  });
  expect(send).toHaveBeenCalledWith('inspector.ask', {
    requestId: snapshot.requestId,
    questionId: turn.id,
    elementId: snapshot.elementId,
    revision: snapshot.revision,
    route: { pathname: '/orders' },
    question: 'Khi nào nút này bị vô hiệu hóa?',
  });
  // Page text never accompanies the question.
  expect(JSON.stringify(send.mock.calls)).not.toContain('保存');
  expect(client.ask('Another question')).toBe('FOLLOWUP_BUSY');
  const item = update.items[0];
  if (!item) throw new Error('Missing item');
  const answer = {
    ...update,
    lane: 'followup' as const,
    questionId: turn.id,
    items: [{ ...item, group: 'purpose' as const, description: 'Khi busy là true.' }],
  };
  expect(inspectorUpdateSchema.safeParse(answer).success).toBe(true);
  expect(isInspectorUpdate(answer)).toBe(true);
  // A follow-up lane needs a question id, and other lanes must not carry one.
  expect(isInspectorUpdate({ ...answer, questionId: undefined })).toBe(false);
  expect(isInspectorUpdate({ ...update, questionId: turn.id })).toBe(false);
  expect(client.accept(answer)).toBe(true);
  expect(client.getSnapshot()?.followups[0]?.lane).toMatchObject({
    state: 'READY',
    items: [{ description: 'Khi busy là true.' }],
  });
  // Answers for unknown questions are ignored.
  client.accept({ ...answer, questionId: crypto.randomUUID(), items: [] });
  expect(client.getSnapshot()?.followups).toHaveLength(1);
  client.invalidate();
  expect(client.getSnapshot()?.followups[0]?.lane).toMatchObject({
    state: 'STALE',
    items: [{ confidence: 'UNKNOWN' }],
  });
  expect(client.ask('After invalidation')).toBe('NO_SELECTION');
  client.stop();
});
it('requires expanded mode, bounds follow-ups and reports a disconnected bridge', () => {
  const { client, send, update } = fixture();
  client.inspect(metadata, false);
  expect(client.ask('Compact question')).toBe('EXPAND_TO_ASK');
  client.inspect(metadata, true);
  expect(client.getSnapshot()?.followups).toEqual([]);
  for (let index = 0; index < FOLLOWUP_LIMIT; index++) {
    expect(client.ask(`Question ${index}`)).toBe('SENT');
    const turn = client.getSnapshot()?.followups[index];
    if (!turn) throw new Error('Missing follow-up');
    client.accept({
      ...update,
      requestId: client.getSnapshot()?.requestId ?? '',
      lane: 'followup',
      questionId: turn.id,
      state: 'FAILED',
      error: 'AI_TIMEOUT',
      items: [],
    });
  }
  expect(client.ask('One more')).toBe('FOLLOWUP_LIMIT');
  client.inspect({ ...metadata, text: '削除' }, true);
  send.mockReturnValue(false);
  expect(client.ask('Offline question')).toBe('BRIDGE_DISCONNECTED');
  expect(client.getSnapshot()?.followups[0]?.lane).toMatchObject({
    state: 'FAILED',
    error: 'BRIDGE_DISCONNECTED',
  });
  client.stop();
  expect(client.ask('After stop')).toBe('NO_SELECTION');
});
it('normalizes question text without accepting control characters', () => {
  expect(normalizeQuestion(' a\r\nb ')).toBe('a\nb');
  expect(normalizeQuestion('\t')).toBeNull();
  expect(normalizeQuestion('x\u007f')).toBeNull();
});

it('dispatches only deferred source translation for the current expanded selection', async () => {
  const { client, send, update } = fixture();
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  send.mockClear();
  client.translateSource();
  expect(send).not.toHaveBeenCalled();
  const deferred = { ...update, state: 'NOT_ANALYZED', error: 'TRANSLATION_DEFERRED', items: [] };
  client.accept(deferred);
  client.translateSource();
  expect(send).toHaveBeenCalledWith('inspector.translate', {
    requestId: update.requestId,
    route: { pathname: '/orders' },
  });
  client.accept(update);
  client.translateSource();
  client.invalidate();
  client.accept(deferred);
  client.translateSource();
  expect(send).toHaveBeenCalledTimes(1);
  client.stop();
});

it('uses only current screen translations after a safe selection, including late batches', async () => {
  const { client, update, send } = fixture();
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  const payload = send.mock.calls[0]?.[1];
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('textDigest' in payload) ||
    typeof payload.textDigest !== 'string'
  )
    throw new Error('Missing selection digest');
  const id = payload.textDigest;
  const texts = new Map<string, { id: string; text: string; origin: 'ai' }>();
  const screen = {
    language: 'vi' as const,
    state: 'READY' as const,
    error: null,
    completed: 1,
    total: 1,
    version: 1,
    texts,
  };
  const missing = { ...update, items: [], error: 'NO_STATIC_TEXT' };
  client.accept(missing);
  expect(client.preparedTranslation(screen)).toBeNull();
  texts.set(id, { id, text: 'Lưu lại', origin: 'ai' });
  expect(client.preparedTranslation(screen)?.text).toBe('Lưu lại');
  expect(client.preparedTranslation({ ...screen, language: 'en' })).toBeNull();
  client.accept({ ...missing, state: 'NOT_ANALYZED', error: 'AI_DISABLED' });
  expect(client.preparedTranslation(screen)).toMatchObject({ text: 'Lưu lại', partial: false });
  expect(client.preparedTranslation({ ...screen, language: 'en' })).toBeNull();
  client.accept({ ...missing, state: 'NOT_ANALYZED', error: 'TRANSLATION_DEFERRED' });
  expect(client.preparedTranslation(screen)).toMatchObject({ text: 'Lưu lại', partial: false });
  client.accept({ ...missing, state: 'NOT_ANALYZED', error: 'EXPAND_TO_TRANSLATE' });
  expect(client.preparedTranslation(screen)).toBeNull();
  for (const error of ['PRIVATE_CONTEXT', 'ROUTE_EXCLUDED', 'SOURCE_CHANGED']) {
    client.accept({ ...missing, error });
    expect(client.preparedTranslation(screen)).toBeNull();
  }
  client.accept(missing);
  client.invalidate();
  expect(client.preparedTranslation(screen)).toBeNull();
  client.stop();
});

it('only shares complete, current source translations for the inspected digest', async () => {
  const { client, send, update, rememberSelection } = fixture();
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  for (const invalid of [
    { cache: 'stale' },
    { state: 'STALE' },
    { limited: true },
    { completion: 'partial' },
    { error: 'PRIVATE_CONTEXT' },
    { error: 'SOURCE_CHANGED' },
    { error: 'ROUTE_EXCLUDED' },
    { items: update.items.map((item) => ({ ...item, confidence: 'UNKNOWN' })) },
    {
      items: update.items.map((item) => ({ ...item, confidence: 'UNKNOWN', cacheStatus: 'stale' })),
    },
  ]) {
    expect(client.accept({ ...update, ...invalid })).toBe(true);
  }
  expect(rememberSelection).not.toHaveBeenCalled();
  expect(client.accept(update)).toBe(true);
  expect(rememberSelection).toHaveBeenCalledWith(
    'vi',
    expect.objectContaining({
      origin: 'glossary',
      text: 'Lưu',
      id: expect.stringMatching(/^[a-f0-9]{64}$/),
    }),
  );
  client.invalidate();
  // A well-formed late frame is consumed by the bridge without updating the selection.
  expect(client.accept(update)).toBe(true);
  expect(rememberSelection).toHaveBeenCalledTimes(1);
  client.stop();
});

it('isolates historical purposes and chat by the structural JSX placement', async () => {
  const { client, send, update } = fixture();
  const component = { file: 'src/Action.tsx', name: 'Action', start: { line: 1, column: 1 } };
  const target = {
    component,
    revision: null,
    ancestors: [{ ...component, file: 'src/Parent.tsx', name: 'Parent' }],
    instance: { index: 0, total: 2 },
  };
  client.inspect(metadata, true, target);
  const requestId = client.getSnapshot()?.requestId;
  if (!requestId) throw Error('Missing request');
  await vi.waitFor(() =>
    expect(send).toHaveBeenCalledWith(
      'inspector.request',
      expect.objectContaining({
        placement: { ancestors: target.ancestors, instance: target.instance },
      }),
    ),
  );
  expect(
    client.accept({
      ...update,
      requestId,
      lane: 'ai',
      items: update.items.map((item) => ({ ...item, group: 'purpose' })),
    }),
  ).toBe(true);
  expect(client.cachedPurpose(metadata, target)?.description).toBe('Lưu');
  const sibling = { ...target, instance: { index: 1, total: 2 } };
  expect(client.cachedPurpose(metadata, sibling)).toBeUndefined();
  client.inspect(metadata, true, sibling);
  expect(client.getSnapshot()?.requestId).not.toBe(requestId);
  expect(client.getSnapshot()?.followups).toEqual([]);
});

it('explains a slow, failed or outdated analysis and asks again for the same element', () => {
  const { client, update, send } = fixture();
  const notice = (elapsed: number) => analysisNotice(client.getSnapshot(), elapsed);
  const analysis = (change: Partial<InspectorUpdate>) =>
    client.accept({ ...update, lane: 'analysis', items: [], ...change });
  expect(notice(0)).toEqual({ kind: 'slow', after: 6000 });
  analysis({ state: 'ANALYZING' });
  expect(notice(6500)).toEqual({ kind: 'slow', after: 0 });
  analysis({ state: 'READY' });
  expect(notice(60000)).toBeNull();
  client.retry();
  expect(client.getSnapshot()?.analysis.state).toBe('READY');
  analysis({ state: 'STALE', error: 'SOURCE_CHANGED' });
  expect(notice(500)).toEqual({ kind: 'stale', after: 1500 });
  for (const error of ['PRIVATE_CONTEXT', 'ROUTE_EXCLUDED', 'SOURCE_MAPPING_UNAVAILABLE']) {
    analysis({ state: 'FAILED', error });
    expect(notice(0)).toBeNull();
  }
  analysis({ state: 'FAILED', error: 'ANALYSIS_TIMEOUT' });
  expect(notice(0)).toEqual({ kind: 'failed', after: 0 });
  // The same selection is not requested again until the user asks.
  const before = client.getSnapshot()?.requestId;
  client.inspect(metadata, true);
  expect(client.getSnapshot()?.requestId).toBe(before);
  client.retry();
  expect(send).toHaveBeenLastCalledWith('inspector.cancel', { requestId: before });
  client.inspect(metadata, true);
  const retried = client.getSnapshot();
  expect(retried?.requestId).not.toBe(before);
  // A late answer to the abandoned request must not appear in the new one.
  analysis({ state: 'READY' });
  expect(client.getSnapshot()?.analysis).toEqual(retried?.analysis);
});
