import { describe, expect, it } from 'vitest';
import type { ElementMetadata } from './metadata.js';
import { createRuntimeTextClient, selectedText } from './runtime-text.js';

const element = (change: Partial<ElementMetadata> = {}): ElementMetadata =>
  ({
    redacted: false,
    text: '注文一覧 残り 3 件',
    japaneseText: ['注文一覧', '残り 3 件'],
    ...change,
  }) as ElementMetadata;
function setup(language: 'vi' | 'en' = 'vi') {
  const sent: { type: string; payload: Record<string, unknown> }[] = [];
  let open = true;
  const client = createRuntimeTextClient({
    language: () => language,
    changed: () => undefined,
    send: (type, payload) => {
      if (open) sent.push({ type, payload: payload as Record<string, unknown> });
      return open;
    },
  });
  return { client, sent, close: () => (open = false) };
}

describe('selected text', () => {
  it('requires the complete visible Japanese text within the limit and skips private text', () => {
    expect(selectedText(element())).toBe('注文一覧 残り 3 件');
    expect(selectedText(element({ redacted: true }))).toBeNull();
    expect(selectedText(element({ japaneseText: [] }))).toBeNull();
    expect(selectedText(element({ truncated: true }))).toBeNull();
    const long = '注'.repeat(201);
    expect(selectedText(element({ text: long, japaneseText: [long] }))).toBeNull();
    expect(selectedText(element({ text: '注文一覧 123', japaneseText: ['注文一覧'] }))).toBeNull();
  });
});
describe('runtime text client', () => {
  it('sends nothing until the server allowed it, and one text at a time', () => {
    const { client, sent } = setup();
    client.translate(element());
    expect(sent).toEqual([]);
    client.setEnabled(true);
    client.translate(element());
    const other = element({ text: '別のテキスト', japaneseText: ['別のテキスト'] });
    expect(client.get(other)?.state).toBe('BUSY');
    client.translate(other);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.payload).toMatchObject({ language: 'vi', text: '注文一覧 残り 3 件' });
    expect(Object.keys(sent[0]?.payload ?? {}).sort()).toEqual(['language', 'requestId', 'text']);
  });
  it('shows the answer to its own request and ignores any other', () => {
    const { client, sent } = setup();
    client.setEnabled(true);
    client.translate(element());
    const requestId = String(sent[0]?.payload['requestId']);
    const answer = { requestId, language: 'vi', state: 'READY', error: null, translation: '本' };
    expect(client.accept({ ...answer, requestId: 'other', translation: 'ignored' })).toBe(true);
    expect(client.get(element())?.state).toBe('TRANSLATING');
    expect(client.accept(answer)).toBe(true);
    expect(client.get(element())).toMatchObject({ state: 'READY', translation: '本' });
    // A successful answer is reused for the same text.
    client.translate(element());
    expect(sent).toHaveLength(1);
  });
  it('rejects a malformed answer and forgets everything when turned off', () => {
    const { client, sent } = setup();
    client.setEnabled(true);
    client.translate(element());
    const requestId = String(sent[0]?.payload['requestId']);
    expect(
      client.accept({ requestId, language: 'xx', state: 'READY', error: null, translation: null }),
    ).toBe(false);
    expect(
      client.accept({
        requestId,
        language: 'vi',
        state: 'READY',
        error: 'bad code',
        translation: null,
      }),
    ).toBe(false);
    client.setEnabled(false);
    expect(client.get(element())).toBeNull();
    client.translate(element());
    expect(sent).toHaveLength(1);
  });
  it('reports a refused frame without blocking explicit retries', () => {
    const { client, sent, close } = setup();
    client.setEnabled(true);
    close();
    client.translate(element());
    expect(sent).toEqual([]);
    expect(client.get(element())).toMatchObject({ state: 'FAILED', error: 'BRIDGE_DISCONNECTED' });
  });
  it('retries a failed translation only on request', () => {
    const { client, sent } = setup();
    client.setEnabled(true);
    client.translate(element());
    const requestId = String(sent[0]?.payload['requestId']);
    expect(
      client.accept({
        requestId,
        language: 'vi',
        state: 'FAILED',
        error: 'AI_TIMEOUT',
        translation: null,
      }),
    ).toBe(true);
    expect(client.get(element())?.state).toBe('FAILED');
    expect(sent).toHaveLength(1);
    client.translate(element());
    expect(sent).toHaveLength(2);
    expect(sent[1]?.payload['requestId']).not.toBe(requestId);
  });
});
