import { resolve } from 'node:path';
import { createWorkspaceAccess } from './workspace.js';
import { isSafeCacheContent } from '@devanalyst/cache';
import { DevAnalystError, type DevAnalystConfig, type TranslationLanguage } from '@devanalyst/core';
import { glossaryTranslation } from '@devanalyst/inspector/glossary';

export type Lookup = (text: string, language: TranslationLanguage) => string | null;

/** The explicit file grants access only to that file, independently of application source. */
export async function loadGlossary(root: string, config: DevAnalystConfig): Promise<Lookup> {
  const settings = config.translation;
  if (!settings) return glossaryTranslation;
  const file = settings.glossary.replace(/^\.\//, '');
  const entries = new Map<string, Partial<Record<TranslationLanguage, string>>>();
  try {
    const access = await createWorkspaceAccess(resolve(root, config.workspaceRoot), {
      include: [file],
      exclude: config.source.exclude,
    });
    const data: unknown = JSON.parse(await access.readSource(file));
    if (!record(data) || Object.keys(data).length > 2000) throw new Error();
    for (const [key, value] of Object.entries(data)) {
      const term = key.replace(/\s+/g, ' ').trim();
      if (!term || term.length > 500 || entries.has(term) || !isSafeCacheContent(term))
        throw new Error();
      const translations = typeof value === 'string' ? { vi: value } : value;
      if (!record(translations) || !Object.keys(translations).length) throw new Error();
      const entry: Partial<Record<TranslationLanguage, string>> = {};
      for (const [language, text] of Object.entries(translations)) {
        if (
          (language !== 'vi' && language !== 'en') ||
          typeof text !== 'string' ||
          !text.trim() ||
          text.length > 600 ||
          !isSafeCacheContent(text)
        )
          throw new Error();
        entry[language] = text.trim();
      }
      entries.set(term, entry);
    }
  } catch {
    throw new DevAnalystError(
      'INVALID_CONFIG',
      'Check translation.glossary. Use an allowed workspace JSON file with up to 2000 terms and vi/en translations, then restart.',
    );
  }
  return (text, language) => {
    const local = entries.get(text.replace(/\s+/g, ' ').trim())?.[language];
    const builtin = glossaryTranslation(text, language);
    return settings.preferGlossary ? (local ?? builtin) : (builtin ?? local ?? null);
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
