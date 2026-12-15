import { describe, expect, it } from 'vitest';
import type { ElementMetadata } from './metadata.js';
import { createRuntimeTextClient, selectedText } from './runtime-text.js';

const element = (change: Partial<ElementMetadata> = {}): ElementMetadata =>
  ({ redacted: false, japaneseText: ['注文一覧', '残り 3 件'], ...change }) as ElementMetadata;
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
  it('joins the visible Japanese fragments within the limit and never reads redacted elements', () => {
    expect(selectedText(element())).toBe('注文一覧 残り 3 件');
    expect(selectedText(element({ redacted: true }))).toBeNull();
    expect(selectedText(element({ japaneseText: [] }))).toBeNull();
    // A fragment that does not fit is left out rather than cut.
    expect(selectedText(element({ japaneseText: ['注'.repeat(300), '短い'] }))).toBe('短い');
  });
});
describe('runtime text client', () => {
  it('sends nothing until the server allowed it, and one text at a time', () => {
    const { client, sent } = setup();
    client.select(element());
    expect(sent).toEqual([]);
    client.setEnabled(true);
    client.select(element());
    client.select(element({ japaneseText: ['別のテキスト'] }));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.payload).toMatchObject({ language: 'vi', text: '注文一覧 残り 3 件' });
    expect(Object.keys(sent[0]?.payload ?? {}).sort()).toEqual(['language', 'requestId', 'text']);
  });
  it('shows the answer to its own request and ignores any other', () => {
    const { client, sent } = setup();
    client.setEnabled(true);
    client.select(element());
    const requestId = String(sent[0]?.payload['requestId']);
    const answer = { requestId, language: 'vi', state: 'READY', error: null, translation: '本' };
    expect(client.accept({ ...answer, requestId: 'other', translation: 'ignored' })).toBe(true);
    expect(client.get(element())?.state).toBe('TRANSLATING');
    expect(client.accept(answer)).toBe(true);
    expect(client.get(element())).toMatchObject({ state: 'READY', translation: '本' });
    // Selecting it again does not ask again.
    client.select(element());
    expect(sent).toHaveLength(1);
  });
  it('rejects a malformed answer and forgets everything when turned off', () => {
    const { client, sent } = setup();
    client.setEnabled(true);
    client.select(element());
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
    client.select(element());
    expect(sent).toHaveLength(1);
  });
  it('does not mark a text as pending when the bridge refused the frame', () => {
    const { client, sent, close } = setup();
    client.setEnabled(true);
    close();
    client.select(element());
    expect(sent).toEqual([]);
    expect(client.get(element())).toBeNull();
  });
});
