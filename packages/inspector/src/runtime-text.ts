import { validDestination } from './model-settings.js';
import type { RuntimeTranslation, TranslationLanguage } from '@devanalyst/core';
import type { ElementMetadata } from './metadata.js';

/** Matches `runtimeTextLimit` in core, which the server enforces; a value import would pull in zod. */
const runtimeTextLimit = 200;
/** Send the full text shown in the card only when the visible Japanese fragments cover it. */
export function selectedText(metadata: ElementMetadata): string | null {
  if (metadata.redacted || metadata.truncated) return null;
  const text = metadata.text.replace(/\s+/g, ' ').trim();
  return text && text.length <= runtimeTextLimit && text === metadata.japaneseText.join(' ')
    ? text
    : null;
}

export interface RuntimeTextSnapshot {
  readonly text: string;
  readonly state: RuntimeTranslation['state'] | 'AVAILABLE' | 'BUSY';
  readonly translation: string | null;
  readonly destination?: RuntimeTranslation['destination'];
  readonly error: string | null;
}

/**
 * Translates the text of the element the user selected when the server allowed it (opt-in).
 * Nothing is sent on hover or without a selection, one text is in flight at a time, and results
 * live in this tab's memory only.
 */
export function createRuntimeTextClient(options: {
  readonly send: (type: 'runtime.text', payload: unknown) => boolean;
  readonly language: () => TranslationLanguage;
  readonly changed: () => void;
}) {
  let enabled = false,
    stopped = false;
  let pending: { readonly requestId: string; readonly key: string } | null = null;
  const answers = new Map<string, RuntimeTextSnapshot>();
  const key = (language: TranslationLanguage, text: string): string => `${language}\n${text}`;
  return {
    setEnabled(value: boolean): void {
      if (enabled === value) return;
      enabled = value;
      if (!value) {
        pending = null;
        answers.clear();
      }
      options.changed();
    },
    /** Called only by the Translate button. Failed requests can be retried by the user. */
    translate(metadata: ElementMetadata): void {
      const text = selectedText(metadata);
      if (stopped || !enabled || !text || pending) return;
      const language = options.language();
      const entry = key(language, text);
      const known = answers.get(entry);
      if (known && known.state !== 'FAILED') return;
      const requestId = crypto.randomUUID();
      const sent = options.send('runtime.text', { requestId, language, text });
      if (sent) {
        pending = { requestId, key: entry };
      }
      answers.delete(entry);
      if (answers.size >= 128) {
        const first = answers.keys().next().value;
        if (first !== undefined) answers.delete(first);
      }
      answers.set(entry, {
        text,
        state: sent ? 'TRANSLATING' : 'FAILED',
        translation: null,
        error: sent ? null : 'BRIDGE_DISCONNECTED',
      });
      options.changed();
    },
    accept(input: unknown): boolean {
      if (typeof input !== 'object' || input === null || stopped) return false;
      const value = input as Record<string, unknown>;
      const { requestId, language, state, error, translation, destination } = value;
      if (
        !validDestination(destination) ||
        typeof requestId !== 'string' ||
        (language !== 'vi' && language !== 'en') ||
        !['TRANSLATING', 'READY', 'FAILED', 'DISABLED', 'SKIPPED'].includes(String(state)) ||
        (error !== null && (typeof error !== 'string' || !/^[A-Z_]{1,64}$/.test(error))) ||
        (translation !== null && (typeof translation !== 'string' || translation.length > 600))
      )
        return false;
      // An answer for a request this tab did not make is ignored, not trusted.
      if (pending?.requestId !== requestId) return true;
      const entry = pending.key;
      const current = answers.get(entry);
      if (!current || entry !== key(language, current.text)) return false;
      if (state !== 'TRANSLATING') pending = null;
      answers.set(entry, {
        text: current.text,
        destination,
        state: state as RuntimeTranslation['state'],
        translation: translation as string | null,
        error: error as string | null,
      });
      options.changed();
      return true;
    },
    /** What is known about this element's text in the language shown now. */
    get(metadata: ElementMetadata): RuntimeTextSnapshot | null {
      if (!enabled || stopped) return null;
      const text = selectedText(metadata);
      if (!text) return null;
      const known = answers.get(key(options.language(), text));
      if (known && (known.state !== 'FAILED' || !pending)) return known;
      return { text, state: pending ? 'BUSY' : 'AVAILABLE', error: null, translation: null };
    },
    stop(): void {
      stopped = true;
      pending = null;
      answers.clear();
    },
  };
}
