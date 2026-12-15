import type { RuntimeTranslation, TranslationLanguage } from '@sonht113/core';
import type { ElementMetadata } from './metadata.js';

/** Matches `runtimeTextLimit` in core, which the server enforces; a value import would pull in zod. */
const runtimeTextLimit = 200;
/**
 * The visible Japanese text of a selected element, as it is shown: the fragments in order while
 * they fit. Private elements and text of form controls never reach here: metadata is already
 * redacted for them.
 */
export function selectedText(metadata: ElementMetadata): string | null {
  if (metadata.redacted) return null;
  const parts: string[] = [];
  let length = 0;
  for (const part of metadata.japaneseText) {
    if (length + part.length + 1 > runtimeTextLimit) continue;
    parts.push(part);
    length += part.length + 1;
  }
  return parts.length ? parts.join(' ') : null;
}

export interface RuntimeTextSnapshot {
  readonly text: string;
  readonly state: RuntimeTranslation['state'];
  readonly translation: string | null;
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
  let pending: { readonly requestId: string; readonly text: string } | null = null;
  const answers = new Map<string, RuntimeTextSnapshot>();
  const key = (language: TranslationLanguage, text: string): string => `${language}\n${text}`;
  const remembered = new Map<string, string>();
  return {
    setEnabled(value: boolean): void {
      if (enabled === value) return;
      enabled = value;
      if (!value) {
        pending = null;
        answers.clear();
        remembered.clear();
      }
      options.changed();
    },
    /** Called for an explicit selection. A text is requested once per language until it fails. */
    select(metadata: ElementMetadata): void {
      const text = selectedText(metadata);
      if (stopped || !enabled || !text || pending) return;
      const language = options.language();
      const known = answers.get(key(language, text));
      // A failed text is not asked again by selecting it again; the answer is shown as it was.
      if (known) return;
      const requestId = crypto.randomUUID();
      if (!options.send('runtime.text', { requestId, language, text })) return;
      pending = { requestId, text };
      remembered.set(requestId, key(language, text));
      answers.set(key(language, text), {
        text,
        state: 'TRANSLATING',
        translation: null,
        error: null,
      });
      options.changed();
    },
    accept(input: unknown): boolean {
      if (typeof input !== 'object' || input === null || stopped) return false;
      const value = input as Record<string, unknown>;
      const { requestId, language, state, error, translation } = value;
      if (
        typeof requestId !== 'string' ||
        (language !== 'vi' && language !== 'en') ||
        !['TRANSLATING', 'READY', 'FAILED', 'DISABLED', 'SKIPPED'].includes(String(state)) ||
        (error !== null && (typeof error !== 'string' || !/^[A-Z_]{1,64}$/.test(error))) ||
        (translation !== null && (typeof translation !== 'string' || translation.length > 600))
      )
        return false;
      // An answer for a request this tab did not make is ignored, not trusted.
      const entry = remembered.get(requestId);
      if (!entry || pending?.requestId !== requestId) return true;
      const text = pending.text;
      if (state !== 'TRANSLATING') {
        pending = null;
        remembered.delete(requestId);
      }
      answers.set(entry, {
        text,
        state: state as RuntimeTranslation['state'],
        translation: translation as string | null,
        error: error as string | null,
      });
      options.changed();
      return true;
    },
    /** What is known about this element's text in the language shown now. */
    get(metadata: ElementMetadata): RuntimeTextSnapshot | null {
      const text = selectedText(metadata);
      return text ? (answers.get(key(options.language(), text)) ?? null) : null;
    },
    stop(): void {
      stopped = true;
      pending = null;
      answers.clear();
      remembered.clear();
    },
  };
}
