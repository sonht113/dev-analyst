import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { componentUpdateSchema, type ComponentUpdate, type TestDraft } from '@devanalyst/core';
import { draftMessages } from './draft-parts.js';

const draft = (code: string): Extract<TestDraft, { stage: 'ready' }> => ({
  stage: 'ready',
  target: randomUUID(),
  grant: randomUUID(),
  destination: null,
  file: 'src/Editor.component.test.ts',
  code,
  lines: [{ id: 'R1', line: 900 }],
});
const update: ComponentUpdate = {
  requestId: randomUUID(),
  state: 'READY',
  error: null,
  completion: 'complete',
  limited: false,
  candidates: 0,
  reset: true,
  items: [],
  tests: {
    snapshot: randomUUID(),
    inspection: randomUUID(),
    revision: 'a'.repeat(64),
    observedAt: new Date().toISOString(),
    targets: [],
    candidates: [],
    context: [],
    limited: false,
  },
};

it('keeps every message below the limit and the code unchanged', () => {
  // Quotes and control characters grow in JSON. Japanese text and emoji need several bytes.
  const code = '"保存"\t😀\n'.repeat(3500);
  const original = draft(code);
  const messages = draftMessages(update, original, 16384);
  expect(messages.length).toBeGreaterThan(2);
  for (const [index, message] of messages.entries()) {
    expect(() => componentUpdateSchema.parse(message)).not.toThrow();
    expect(Buffer.byteLength(JSON.stringify(message))).toBeLessThanOrEqual(16384 - 256);
    expect(message.state).toBe(index + 1 === messages.length ? 'READY' : 'ANALYZING');
    expect(message.tests?.draft).toMatchObject({
      part: { index: index + 1, total: messages.length },
    });
  }
  expect(
    messages.map(({ tests }) => (tests?.draft?.stage === 'ready' ? tests.draft.code : '')).join(''),
  ).toBe(code);
  // The approval page keeps using the same object.
  expect(original.code).toBe(code);
});

it('reports a limit that is too low instead of sending countless messages', () => {
  expect(draftMessages(update, draft('x'.repeat(30000)), 1100)).toEqual([]);
});
