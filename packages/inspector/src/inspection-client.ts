import { validDestination } from './model-settings.js';
import type {
  InspectorItem,
  InspectorUpdate,
  RoutePayload,
  TranslationLanguage,
} from '@devanalyst/core';
import {
  resolveTranslation,
  type ComponentTarget,
  type TranslationEntry,
  type TranslationSnapshot,
} from './component-client.js';
import type { ElementMetadata } from './metadata.js';
export interface PreparedTranslation {
  readonly destination?: InspectorUpdate['destination'];
  readonly text: string;
  readonly origin: 'glossary' | 'ai';
  readonly partial: boolean;
  readonly fromSelection?: boolean;
}
export interface InspectionLane {
  readonly destination?: InspectorUpdate['destination'];
  readonly state: InspectorUpdate['state'];
  readonly cache: InspectorUpdate['cache'];
  readonly completion: InspectorUpdate['completion'];
  readonly error: string | null;
  readonly limited: boolean;
  readonly items: readonly InspectorItem[];
}
export interface FollowUpTurn {
  readonly id: string;
  /** Developer-typed question, kept only in this tab's memory for the current selection. */
  readonly question: string;
  readonly askedAt: string;
  readonly lane: InspectionLane;
}
export type ReviewEdit = (requestId: string) => { origin: string; key: string } | false;
export interface InspectionSnapshot {
  readonly canEdit?: boolean;
  readonly requestId: string;
  readonly elementId: string;
  readonly revision: string;
  readonly version: number;
  readonly translation: InspectionLane;
  readonly analysis: InspectionLane;
  readonly ai: InspectionLane;
  readonly followups: readonly FollowUpTurn[];
}
/** Mirrors the bridge contract in @devanalyst/core without importing runtime schemas. */
export const FOLLOWUP_QUESTION_MAX_LENGTH = 500;
export const FOLLOWUP_LIMIT = 8;
export type AskResult =
  | 'SENT'
  | 'NO_SELECTION'
  | 'EXPAND_TO_ASK'
  | 'INVALID_QUESTION'
  | 'FOLLOWUP_BUSY'
  | 'FOLLOWUP_LIMIT'
  | 'BRIDGE_DISCONNECTED';
export function normalizeQuestion(value: string): string | null {
  const question = value.replace(/\r\n?/g, '\n').trim();
  return question.length > 0 &&
    question.length <= FOLLOWUP_QUESTION_MAX_LENGTH &&
    [...question].every((character) => {
      const code = character.charCodeAt(0);
      return code === 10 || (code >= 32 && code !== 127);
    })
    ? question
    : null;
}
const states = ['NOT_ANALYZED', 'QUEUED', 'ANALYZING', 'READY', 'STALE', 'FAILED'];
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function source(value: unknown): boolean {
  if (
    !record(value) ||
    typeof value['file'] !== 'string' ||
    value['file'].length > 1024 ||
    value['file'].startsWith('/') ||
    /[\\:\0]/.test(value['file']) ||
    value['file'].split('/').includes('..')
  )
    return false;
  const position = (p: unknown) =>
    p === null ||
    (record(p) &&
      typeof p['line'] === 'number' &&
      Number.isInteger(p['line']) &&
      p['line'] > 0 &&
      typeof p['column'] === 'number' &&
      Number.isInteger(p['column']) &&
      p['column'] > 0);
  return position(value['start']) && position(value['end']);
}
export function isInspectorUpdate(value: unknown): value is InspectorUpdate {
  if (
    !record(value) ||
    !validDestination(value['destination']) ||
    typeof value['requestId'] !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(value['requestId']) ||
    typeof value['elementId'] !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value['elementId']) ||
    typeof value['revision'] !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value['revision']) ||
    (value['editKey'] !== undefined &&
      (value['lane'] !== 'analysis' ||
        value['state'] !== 'READY' ||
        typeof value['editKey'] !== 'string' ||
        !/^[a-f0-9-]{36}$/.test(value['editKey']))) ||
    !['translation', 'analysis', 'ai', 'followup'].includes(String(value['lane'])) ||
    !(
      value['questionId'] === undefined ||
      (typeof value['questionId'] === 'string' && /^[a-f0-9-]{36}$/.test(value['questionId']))
    ) ||
    (value['lane'] === 'followup') !== (value['questionId'] !== undefined) ||
    !states.includes(String(value['state'])) ||
    !['miss', 'fresh', 'stale'].includes(String(value['cache'])) ||
    !['complete', 'partial'].includes(String(value['completion'])) ||
    typeof value['reset'] !== 'boolean' ||
    typeof value['limited'] !== 'boolean' ||
    typeof value['observedAt'] !== 'string' ||
    !Number.isFinite(Date.parse(value['observedAt'])) ||
    !(
      value['error'] === null ||
      (typeof value['error'] === 'string' && /^[A-Z_]{1,64}$/.test(value['error']))
    ) ||
    !Array.isArray(value['items']) ||
    value['items'].length > 4
  )
    return false;
  return value['items'].every((item: unknown) => {
    if (
      !record(item) ||
      typeof item['id'] !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(item['id']) ||
      ![
        'translation',
        'purpose',
        'value',
        'visibility',
        'disabled',
        'handler',
        'call',
        'api',
        'navigation',
        'state',
        'effect',
        'limitation',
      ].includes(String(item['group'])) ||
      typeof item['title'] !== 'string' ||
      item['title'].length > 160 ||
      typeof item['description'] !== 'string' ||
      item['description'].length > 2000 ||
      !['VERIFIED', 'INFERRED', 'UNKNOWN'].includes(String(item['confidence'])) ||
      !['miss', 'fresh', 'stale'].includes(String(item['cacheStatus'])) ||
      !Array.isArray(item['trace']) ||
      item['trace'].length > 8 ||
      !item['trace'].every(source) ||
      typeof item['analyzedAt'] !== 'string' ||
      !Number.isFinite(Date.parse(item['analyzedAt']))
    )
      return false;
    const evidence = item['evidence'];
    if (
      evidence !== null &&
      (!record(evidence) ||
        !source(evidence['source']) ||
        typeof evidence['code'] !== 'string' ||
        evidence['code'].length > 16384)
    )
      return false;
    return (
      item['confidence'] === 'UNKNOWN' || (evidence !== null && item['cacheStatus'] !== 'stale')
    );
  });
}
const empty = (): InspectionLane => ({
  state: 'NOT_ANALYZED',
  cache: 'miss',
  completion: 'complete',
  error: null,
  limited: false,
  items: [],
});
function stale(lane: InspectionLane): InspectionLane {
  return {
    ...lane,
    state: 'STALE',
    cache: 'stale',
    items: lane.items.map((item) => ({ ...item, confidence: 'UNKNOWN', cacheStatus: 'stale' })),
  };
}
const pending = (lane: InspectionLane) => lane.state === 'QUEUED' || lane.state === 'ANALYZING';
function merge(previous: InspectionLane, input: InspectorUpdate): InspectionLane {
  const combined = new Map((input.reset ? [] : previous.items).map((item) => [item.id, item]));
  for (const item of input.items)
    if (combined.size < 80 || combined.has(item.id)) combined.set(item.id, item);
  return input.state === 'STALE'
    ? stale(previous)
    : ['QUEUED', 'ANALYZING'].includes(input.state) &&
        input.items.length === 0 &&
        previous.items.length
      ? { ...stale(previous), state: input.state, error: input.error }
      : {
          state: input.state,
          cache: input.cache,
          destination: input.destination,
          completion: input.completion,
          error: input.error,
          limited: input.limited || combined.size >= 80,
          items: [...combined.values()],
        };
}
/** Failures that asking again can resolve. Privacy, route and mapping limits stay as reported. */
const retryable = new Set([
  'ANALYSIS_UNAVAILABLE',
  'ANALYSIS_TIMEOUT',
  'INSPECTOR_UNAVAILABLE',
  'INSPECTOR_LIMIT',
]);
export const canRetry = (error: string | null): boolean => error !== null && retryable.has(error);
export const SLOW_ANALYSIS_MS = 6000;
export const STALE_NOTICE_MS = 2000;
/**
 * What the panel says when the selected element has no usable facts. `after` is the time left
 * before the notice applies, so brief states during normal editing stay silent.
 */
export function analysisNotice(
  snapshot: InspectionSnapshot | null,
  elapsed: number,
): { kind: 'slow' | 'failed' | 'stale'; after: number } | null {
  const lane = snapshot?.analysis;
  if (!lane) return null;
  if (lane.state === 'FAILED') return canRetry(lane.error) ? { kind: 'failed', after: 0 } : null;
  if (lane.state === 'STALE')
    return { kind: 'stale', after: Math.max(0, STALE_NOTICE_MS - elapsed) };
  // A request that was sent and never answered looks the same as a queued one.
  const open = pending(lane) || (lane.state === 'NOT_ANALYZED' && lane.error === null);
  return open ? { kind: 'slow', after: Math.max(0, SLOW_ANALYSIS_MS - elapsed) } : null;
}
async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createInspectionClient(options: {
  send: (
    type:
      | 'inspector.request'
      | 'inspector.explain'
      | 'inspector.translate'
      | 'inspector.ask'
      | 'inspector.cancel',
    payload: unknown,
  ) => boolean;
  route: () => RoutePayload;
  pageId: () => string;
  /** Target language of translations; a change asks for the current selection again. */
  language: () => TranslationLanguage;
  rememberSelection?: (language: TranslationLanguage, entry: TranslationEntry) => void;
  changed: () => void;
}) {
  let current: InspectionSnapshot | null = null,
    signature = '',
    generation = 0,
    version = 0,
    stopped = false;
  let editKey: string | undefined;
  let accepting = false,
    expandedSelection = false;
  const cache = new Map<string, InspectionSnapshot>();
  // Only the whole-text digest goes on the wire. Fragment matches stay in this tab.
  let selectedDigests: {
    language: TranslationLanguage;
    whole: string | null;
    fragments: string[];
  } | null = null;
  function cancel(): void {
    editKey = undefined;
    selectedDigests = null;
    if (current) options.send('inspector.cancel', { requestId: current.requestId });
    generation++;
    signature = '';
    current = null;
    accepting = false;
    expandedSelection = false;
  }
  function identity(metadata: ElementMetadata, expanded: boolean, target?: ComponentTarget | null) {
    const { mapping } = metadata;
    if (metadata.redacted || mapping.status !== 'VERIFIED') return null;
    const original = (metadata.text || metadata.accessibleLabel).replace(/\s+/g, ' ').trim();
    const placement =
      expanded && target ? { ancestors: target.ancestors, instance: target.instance } : undefined;
    const selection = JSON.stringify([
      placement,
      mapping.elementId,
      mapping.revision,
      mapping.runtimeId,
      original,
      metadata.truncated,
      metadata.japaneseText,
      expanded,
    ]);
    const language = options.language();
    return { mapping, original, language, selection, placement, key: `${language}:${selection}` };
  }
  return {
    /** Local reuse only. Navigation, HMR and provider changes invalidate the same bounded cache. */
    cachedPurpose(metadata: ElementMetadata, target?: ComponentTarget | null) {
      const match = identity(metadata, true, target);
      const lane = match && cache.get(match.key)?.ai;
      if (lane?.state !== 'READY' || lane.cache === 'stale') return undefined;
      const item = lane.items.find(
        (item) =>
          item.group === 'purpose' && item.confidence !== 'UNKNOWN' && item.cacheStatus !== 'stale',
      );
      return item ? { ...item, destination: lane.destination } : undefined;
    },
    translateSource() {
      if (
        accepting &&
        expandedSelection &&
        current?.translation.error === 'TRANSLATION_DEFERRED' &&
        current.translation.state === 'NOT_ANALYZED'
      )
        options.send('inspector.translate', {
          requestId: current.requestId,
          route: options.route(),
        });
    },
    explain() {
      if (accepting && expandedSelection && current?.ai.error === 'EXPLAIN_DEFERRED')
        options.send('inspector.explain', { requestId: current.requestId, route: options.route() });
    },
    inspect(
      metadata: ElementMetadata,
      expanded: boolean,
      target?: ComponentTarget | null,
      deferExplanation = false,
    ): void {
      const match = identity(metadata, expanded, target);
      if (stopped || !match) {
        if (current) cancel();
        return;
      }
      const { mapping, original, language, selection, key } = match;
      if (signature === key) return;
      // Only the language differs: finished answers still describe this selection.
      const followups = signature.endsWith(`:${selection}`)
        ? (current?.followups ?? []).filter((turn) => !pending(turn.lane))
        : [];
      cancel();
      signature = key;
      const epoch = generation;
      const previous = cache.get(key);
      current = {
        requestId: crypto.randomUUID(),
        elementId: mapping.elementId,
        revision: mapping.revision,
        version: ++version,
        translation: previous ? stale(previous.translation) : empty(),
        analysis: previous ? stale(previous.analysis) : empty(),
        ai: previous ? stale(previous.ai) : empty(),
        followups,
      };
      const request = current;
      accepting = true;
      expandedSelection = expanded;
      options.changed();
      void (async () => {
        const parts =
          expanded && !metadata.truncated
            ? metadata.japaneseText
                .filter((text) => text !== original && text.length <= 500)
                .slice(0, 32)
            : [];
        const [textDigest, fragments] = await Promise.all([
          original.length > 0 && original.length <= 500 ? digest(original) : null,
          Promise.all(parts.map(digest)),
        ]);
        if (stopped || generation !== epoch || current !== request) return;
        if (expanded && !metadata.truncated) {
          selectedDigests = { language, whole: textDigest, fragments };
        }
        const role = metadata.attributes['role'];
        const kind =
          role === 'tab'
            ? 'tab'
            : role === 'menu' || role === 'menuitem' || metadata.tag === 'menu'
              ? 'menu'
              : metadata.tag === 'button' || role === 'button'
                ? 'button'
                : metadata.tag === 'a' || role === 'link'
                  ? 'link'
                  : metadata.tag === 'form'
                    ? 'form'
                    : 'component';
        const sent = options.send('inspector.request', {
          requestId: request.requestId,
          pageId: options.pageId(),
          ...(match.placement ? { placement: match.placement } : {}),
          element: {
            elementId: mapping.elementId,
            file: mapping.source.file,
            revision: mapping.revision,
            tag: metadata.tag.toLowerCase(),
            kind,
          },
          route: options.route(),
          textDigest,
          mode: expanded ? 'expanded' : 'compact',
          ...(expanded && deferExplanation ? { deferExplanation: true } : {}),
          language,
        });
        if (!sent && current === request) {
          current = {
            ...request,
            analysis: { ...empty(), state: 'FAILED', error: 'BRIDGE_DISCONNECTED' },
            version: ++version,
          };
          options.changed();
        }
      })().catch(() => {
        if (current === request) {
          current = {
            ...request,
            analysis: { ...empty(), state: 'FAILED', error: 'INSPECTOR_UNAVAILABLE' },
            version: ++version,
          };
          options.changed();
        }
      });
    },
    /** Drops the unfinished selection. The next `inspect` asks again with the current source. */
    retry(): void {
      if (!stopped && current && analysisNotice(current, Infinity)) cancel();
    },
    accept(input: unknown): boolean {
      if (!isInspectorUpdate(input)) return false;
      if (
        !accepting ||
        !current ||
        input.requestId !== current.requestId ||
        input.elementId !== current.elementId ||
        input.revision !== current.revision
      )
        return true;
      if (input.lane === 'followup') {
        const index = current.followups.findIndex((turn) => turn.id === input.questionId);
        const turn = current.followups[index];
        if (!turn) return true;
        const followups = [...current.followups];
        followups[index] = { ...turn, lane: merge(turn.lane, input) };
        current = { ...current, followups, version: ++version };
        options.changed();
        return true;
      }
      if (input.lane === 'analysis') {
        editKey = input.editKey;
        current = { ...current, canEdit: !!editKey };
      }
      current = { ...current, [input.lane]: merge(current[input.lane], input), version: ++version };
      // Only the static translation lane proves an exact source match.
      // Never promote fragments, runtime text, stale items or privacy placeholders.
      if (input.lane === 'translation' && selectedDigests?.whole) {
        const lane = current.translation;
        const item = lane.items[0];
        if (
          lane.state === 'READY' &&
          !lane.error &&
          lane.cache !== 'stale' &&
          lane.completion === 'complete' &&
          !lane.limited &&
          lane.items.length === 1 &&
          item?.group === 'translation' &&
          item.confidence !== 'UNKNOWN' &&
          item.cacheStatus !== 'stale' &&
          item.description.trim()
        ) {
          options.rememberSelection?.(selectedDigests.language, {
            id: selectedDigests.whole,
            text: item.description,
            origin: lane.destination ? 'ai' : 'glossary',
            destination: lane.destination,
          });
        }
      }
      if (cache.size >= 16 && !cache.has(signature)) cache.delete(cache.keys().next().value ?? '');
      cache.set(signature, current);
      options.changed();
      return true;
    },
    preparedTranslation(screen: TranslationSnapshot): PreparedTranslation | null {
      const lane = current?.translation;
      const deferred = lane?.state === 'NOT_ANALYZED' && lane.error === 'TRANSLATION_DEFERRED';
      if (
        !selectedDigests ||
        !accepting ||
        !lane ||
        screen.language !== selectedDigests.language ||
        (!['QUEUED', 'ANALYZING', 'READY', 'FAILED'].includes(lane.state) &&
          !deferred &&
          !(lane.state === 'NOT_ANALYZED' && lane.error === 'AI_DISABLED')) ||
        (lane.state === 'READY' && lane.cache === 'stale') ||
        (!deferred &&
          lane.error !== null &&
          lane.error !== 'NO_STATIC_TEXT' &&
          !lane.error.startsWith('AI_'))
      )
        return null;
      const { whole, fragments } = selectedDigests;
      const exact = whole && resolveTranslation(screen, whole);
      // Let the panel report the selected lane's actual cache and confidence.
      if (
        exact &&
        exact === screen.selected?.get(exact.id) &&
        lane.state === 'READY' &&
        lane.items[0]?.description === exact.text
      )
        return null;
      if (exact)
        return {
          ...(exact === screen.selected?.get(exact.id) ? { fromSelection: true } : {}),
          text: exact.text,
          origin: exact.origin,
          destination: exact.destination,
          partial: false,
        };
      const matches = fragments.flatMap((id) => resolveTranslation(screen, id) ?? []);
      if (!matches.length || (lane.state === 'READY' && lane.items.length)) return null;
      return {
        destination: matches.every(
          (i) =>
            i.destination?.provider === matches[0]?.destination?.provider &&
            i.destination?.model === matches[0]?.destination?.model,
        )
          ? matches[0]?.destination
          : undefined,
        text: matches.map((item) => item.text).join('\n'),
        origin: matches.some((item) => item.origin === 'ai') ? 'ai' : 'glossary',
        partial: true,
      };
    },
    providerChanged(manual: boolean): void {
      cache.clear();
      if (manual) cancel();
      options.changed();
    },
    editGrant(requestId: string) {
      return accepting && current?.requestId === requestId && expandedSelection
        ? editKey
        : undefined;
    },
    invalidate(): void {
      editKey = undefined;
      cache.clear();
      signature = '';
      generation++;
      accepting = false;
      if (current) {
        current = {
          ...current,
          canEdit: false,
          translation: stale(current.translation),
          analysis: stale(current.analysis),
          ai: stale(current.ai),
          followups: current.followups.map((turn) => ({ ...turn, lane: stale(turn.lane) })),
          version: ++version,
        };
        options.changed();
      }
    },
    /**
     * Sends a developer-typed follow-up about the current expanded selection. `target` names a
     * listed test target, so that the server can add the source of the tested code.
     */
    ask(text: string, target?: string): AskResult {
      const selection = current;
      if (stopped || !selection || !accepting) return 'NO_SELECTION';
      if (!expandedSelection) return 'EXPAND_TO_ASK';
      const question = normalizeQuestion(text);
      if (!question) return 'INVALID_QUESTION';
      if (selection.followups.some((turn) => pending(turn.lane))) return 'FOLLOWUP_BUSY';
      if (selection.followups.length >= FOLLOWUP_LIMIT) return 'FOLLOWUP_LIMIT';
      const turn: FollowUpTurn = {
        id: crypto.randomUUID(),
        question,
        askedAt: new Date().toISOString(),
        lane: { ...empty(), state: 'QUEUED' },
      };
      const sent = options.send('inspector.ask', {
        requestId: selection.requestId,
        questionId: turn.id,
        elementId: selection.elementId,
        revision: selection.revision,
        route: options.route(),
        question,
        ...(target ? { target } : {}),
      });
      current = {
        ...selection,
        followups: [
          ...selection.followups,
          sent
            ? turn
            : { ...turn, lane: { ...empty(), state: 'FAILED', error: 'BRIDGE_DISCONNECTED' } },
        ],
        version: ++version,
      };
      options.changed();
      return sent ? 'SENT' : 'BRIDGE_DISCONNECTED';
    },
    getSnapshot: (): InspectionSnapshot | null => (current ? structuredClone(current) : null),
    cancel,
    stop(): void {
      cancel();
      stopped = true;
      cache.clear();
    },
  };
}
