import { describe, expect, it } from 'vitest';
import { clientEventSchema, PROTOCOL_VERSION, serverEventSchema } from './events.js';

const envelope = {
  version: PROTOCOL_VERSION,
  id: 'e29c1083-16a7-4c3c-b3e9-4ab81b5477e5',
  timestamp: '2026-11-12T04:00:00.000Z',
};

describe('event contracts', () => {
  it('allows only structural editor requests with valid positions/revisions and no commands', () => {
    const payload = {
      requestId: envelope.id,
      source: { file: 'src/App.tsx', start: { line: 1, column: 1 }, end: null },
      revision: 'a'.repeat(64),
    };
    const event = { ...envelope, type: 'editor.open', payload };
    expect(clientEventSchema.safeParse(event).success).toBe(true);
    for (const invalid of [
      { ...payload, command: 'shell-command' },
      { ...payload, revision: 'not-a-hash' },
      { ...payload, source: { ...payload.source, file: '../secret.ts' } },
      { ...payload, source: { ...payload.source, start: { line: 0, column: 1 } } },
    ])
      expect(clientEventSchema.safeParse({ ...event, payload: invalid }).success).toBe(false);
  });

  it('validates a route event', () => {
    const event = { ...envelope, type: 'route.changed', payload: { pathname: '/settings' } };
    expect(clientEventSchema.parse(event)).toEqual(event);
  });

  it.each(['/settings?token=secret', '/settings#secret', 'https://example.com', '/x\n'])(
    'rejects unsafe route metadata: %s',
    (pathname) => {
      expect(
        clientEventSchema.safeParse({ ...envelope, type: 'route.changed', payload: { pathname } })
          .success,
      ).toBe(false);
    },
  );

  it('rejects unsupported versions, unknown event kinds, and extra runtime payloads', () => {
    for (const event of [
      { ...envelope, version: 2, type: 'route.changed', payload: { pathname: '/' } },
      { ...envelope, type: 'shell.execute', payload: { command: 'anything' } },
      { ...envelope, type: 'route.changed', payload: { pathname: '/', password: 'secret' } },
    ])
      expect(clientEventSchema.safeParse(event).success).toBe(false);
  });

  it('accepts progress within its known total and rejects overstated progress', () => {
    const progress = {
      ...envelope,
      type: 'analysis.progress',
      payload: { requestId: envelope.id, completed: 1, total: 2 },
    };
    expect(serverEventSchema.safeParse(progress).success).toBe(true);
    expect(
      serverEventSchema.safeParse({ ...progress, payload: { ...progress.payload, completed: 3 } })
        .success,
    ).toBe(false);
  });

  it('supports structured recoverable errors without exposing internal stacks', () => {
    const event = {
      ...envelope,
      type: 'bridge.error',
      payload: {
        requestId: null,
        error: {
          code: 'AI_DISABLED',
          message: 'Enable AI and choose permitted paths.',
          recoverable: true,
        },
      },
    };
    expect(serverEventSchema.safeParse(event).success).toBe(true);
    expect(
      serverEventSchema.safeParse({
        ...event,
        payload: { ...event.payload, error: { ...event.payload.error, stack: 'private' } },
      }).success,
    ).toBe(false);
  });

  it('accepts only a selection id and route for on-demand source translation', () => {
    const payload = { requestId: envelope.id, route: { pathname: '/orders' } };
    const event = { ...envelope, type: 'inspector.translate', payload };
    expect(clientEventSchema.parse(event)).toEqual(event);
    for (const invalid of [
      { ...payload, text: 'private' },
      { ...payload, file: 'src/App.tsx' },
      { ...payload, requestId: 'old' },
      { ...payload, route: { pathname: '/orders?filter=1' } },
    ])
      expect(clientEventSchema.safeParse({ ...event, payload: invalid }).success).toBe(false);
  });

  it('accepts bounded follow-up questions and rejects extra runtime payloads', () => {
    const payload = {
      requestId: envelope.id,
      questionId: '4f1b2c3d-1111-4a2b-8c3d-123456789abc',
      elementId: 'a'.repeat(64),
      revision: 'b'.repeat(64),
      route: { pathname: '/orders' },
      question: 'Khi nào nút này bị vô hiệu hóa?',
    };
    const event = { ...envelope, type: 'inspector.ask', payload };
    expect(clientEventSchema.safeParse(event).success).toBe(true);
    // A test target is named by its id. The page cannot supply a file, a range or code.
    const tested = { ...payload, target: '4f1b2c3d-2222-4a2b-8c3d-123456789abc' };
    expect(clientEventSchema.safeParse({ ...event, payload: tested }).success).toBe(true);
    for (const invalid of [
      { ...payload, question: '' },
      { ...payload, question: 'x'.repeat(501) },
      { ...payload, question: 'bad\u0000text' },
      { ...payload, route: { pathname: '/orders?token=secret' } },
      { ...payload, elementId: 'not-a-hash' },
      { ...payload, domText: 'PRIVATE' },
      { ...payload, target: 'src/price.ts' },
      { ...payload, target: { file: 'src/price.ts', start: { line: 1, column: 1 } } },
      { ...tested, code: 'PRIVATE' },
    ])
      expect(clientEventSchema.safeParse({ ...event, payload: invalid }).success).toBe(false);
  });

  it('requires follow-up updates to use the follow-up lane shape', () => {
    const update = {
      requestId: envelope.id,
      elementId: 'a'.repeat(64),
      revision: 'b'.repeat(64),
      lane: 'followup',
      questionId: '4f1b2c3d-1111-4a2b-8c3d-123456789abc',
      state: 'ANALYZING',
      cache: 'miss',
      completion: 'complete',
      error: null,
      reset: true,
      limited: false,
      items: [],
      observedAt: envelope.timestamp,
    };
    expect(
      serverEventSchema.safeParse({ ...envelope, type: 'inspector.update', payload: update })
        .success,
    ).toBe(true);
    expect(
      serverEventSchema.safeParse({
        ...envelope,
        type: 'inspector.update',
        payload: { ...update, questionId: 'not-a-uuid' },
      }).success,
    ).toBe(false);
    for (const payload of [
      { ...update, questionId: undefined },
      { ...update, lane: 'ai' },
    ])
      expect(
        serverEventSchema.safeParse({ ...envelope, type: 'inspector.update', payload }).success,
      ).toBe(false);
  });
});

it('accepts only ordinal navigation and rejects free-form targets or invalid combinations', () => {
  const step = { snapshot: envelope.id, group: 'definition', item: 0, index: 511 };
  const parse = (change: Record<string, unknown>) =>
    clientEventSchema.safeParse({
      ...envelope,
      type: 'component.request',
      payload: {
        requestId: envelope.id,
        component: { name: 'App', file: 'src/App.tsx', start: { line: 1, column: 1 } },
        route: { pathname: '/', hashPath: null },
        revision: null,
        instance: null,
        ancestors: [],
        explore: 'controls',
        step: { ...step, ...change },
      },
    }).success;
  expect(parse({})).toBe(true);
  for (const invalid of [
    { index: 512 },
    { index: -1 },
    { expand: 1 },
    { via: 0 },
    { group: 'effect' },
    { file: 'src/App.tsx' },
    { symbol: 'run' },
    { offset: 2 },
  ])
    expect(parse(invalid)).toBe(false);
});
