import { renderOverview, type OverviewContext } from './overview.js';
import {
  taskRoute,
  chooseTask,
  providerName,
  describeDestination,
  providerChoices,
  type ModelControls,
} from './model-settings.js';
import type {
  EditOption,
  AiStatus,
  ComponentReference,
  InspectorItem,
  SourceReference,
  TranslationLanguage,
} from '@devanalyst/core';
import type { ElementMetadata } from './metadata.js';
import type { ComponentBoundary } from './mapping-runtime.js';
import type { RuntimeTextSnapshot } from './runtime-text.js';
import {
  FOLLOWUP_LIMIT,
  FOLLOWUP_QUESTION_MAX_LENGTH,
  type AskResult,
  type ReviewEdit,
  normalizeQuestion,
  type InspectionSnapshot,
  type PreparedTranslation,
  type InspectionLane,
} from './inspection-client.js';
import { editCopy, suggestEdit } from './edit-intent.js';
import { createEditReview } from './edit-review.js';
import {
  createEditControls,
  type EditLocation,
  type EditControlsOptions,
} from './edit-controls.js';
import { paintCopyableBlock } from './code-view.js';
import { glossaryTranslation } from './glossary.js';
import {
  label,
  confidenceText,
  findingTitle,
  sourceDescription,
  cacheText,
  editorMessage,
  mappingReason,
  type DisplayLanguage,
  type Label,
} from './inspection-strings.js';
export function businessLoading(
  analysis: Pick<InspectionLane, 'state' | 'error'>,
  ai: Pick<InspectionLane, 'state' | 'error'>,
): 'preparingBusiness' | 'analyzingBusiness' | null {
  if (ai.error || analysis.state === 'FAILED' || analysis.state === 'STALE') return null;
  if (ai.state === 'ANALYZING' || ai.state === 'QUEUED') return 'analyzingBusiness';
  if (ai.state === 'NOT_ANALYZED' && !analysis.error) return 'preparingBusiness';
  if (ai.state === 'STALE' && (analysis.state === 'QUEUED' || analysis.state === 'ANALYZING'))
    return 'preparingBusiness';
  return null;
}

function businessState(snapshot: InspectionSnapshot | null, pending: boolean, count: number) {
  if (pending) return 'loading';
  if (!snapshot) return 'unavailable';
  const { analysis, ai } = snapshot;
  if (ai.error === 'AI_DISABLED') return 'aiStatusOff';
  if (analysis.state === 'STALE' || ai.state === 'STALE' || ai.cache === 'stale') return 'stale';
  if (!count || analysis.state === 'FAILED' || ai.state !== 'READY') return 'unavailable';
  return ai.limited || ai.completion === 'partial' ? 'partial' : 'ready';
}

interface FlowSection {
  readonly key: 'visibility' | 'value' | 'interaction';
  readonly items: readonly InspectorItem[];
}

function flowSections(items: readonly InspectorItem[]): FlowSection[] {
  const unique = [
    ...new Map(
      items.map((item) => [`${item.group}:${item.title}:${item.description}`, item]),
    ).values(),
  ];
  return [
    {
      key: 'visibility',
      items: unique.filter((item) => item.group === 'visibility'),
    },
    { key: 'value', items: unique.filter((item) => item.group === 'value') },
    {
      key: 'interaction',
      items: ['handler', 'disabled', 'navigation', 'api', 'state', 'effect'].flatMap((group) =>
        unique.filter((item) => item.group === group),
      ),
    },
  ];
}

function flowText(item: InspectorItem, language: DisplayLanguage): string {
  const title = findingTitle(language, item);
  const guards = item.description.split('\nGuards: ')[1];
  return `${title}${guards ? `\n${label(language, 'guards')}: ${guards}` : ''}`;
}

/** Component-level facts shown while hovering, in reading order. */
const FACT_GROUPS = [
  ['api', 'requests'],
  ['navigation', 'navigation'],
  ['handler', 'events'],
] as const;
const FACT_LIMIT = 3;
const clip = (value: string, length: number): string => {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > length ? line.slice(0, length - 1) + '…' : line;
};
/** Shortens a source expression for a one-line fact; the full text stays in the details view. */
export function factText(item: Pick<InspectorItem, 'group' | 'title'>): string {
  const title =
    item.group === 'navigation'
      ? item.title.replace(/^\S+: /, '').replace(/^UNKNOWN \((.*)\)$/s, '$1')
      : item.group === 'api'
        ? item.title.replace(/^UNKNOWN method /, '')
        : item.title.replace(/^(\w+: )(?:async\s*)?(?:\([^()]*\)|\w+)\s*=>\s*(?:void\s+)?/, '$1');
  return clip(title, 48);
}
const ICONS = {
  tests: 'M9 3h6M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 14h8',
  find: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  definitions: 'M4 5h13M4 10h10M4 15h5M13 20l7-7M14 13h6v6',
  editor: 'M14 3h7v7 M21 3L10 14 M10 5H4v15h15v-6',
  focusCode: 'M9 3H3v6M15 3h6v6M3 15v6h6M21 15v6h-6',
  file: 'M6 3h8l5 5v13H6zM14 3v6h5M9 13h7M9 17h5',
  move: 'M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1',
  pin: 'M9 3h6l-1 7 3 3v2H7v-2l3-3zM12 15v6',
  source: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  details: 'M4 6h16M4 12h16M4 18h10',
  compact: 'M4 9h16M4 15h10',
  left: 'M3 4h18v16H3zM10 4v16M6.5 8v8',
  right: 'M3 4h18v16H3zM14 4v16M17.5 8v8',
  float: 'M8 8h13v12H8zM4 16H3V4h13v1',
  minimize: 'M5 17h14',
  maximize: 'M4 4h16v16H4z',
  restore: 'M4 8h12v12H4zM8 4h12v12',
  settings: 'M3 7h5m4 0h9M3 17h9m4 0h5M8 4h4v6H8zM12 14h4v6h-4z',
  business: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
  overview: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v5H3zM14 15h7v5h-7z',
  chat: 'M4 4h16v13H9l-5 4zM8 9h8M8 13h5',
  close: 'M6 6l12 12M18 6L6 18',
} as const;
/** Icon button content; the accessible name and tooltip come from the localized label. */
export function setIcon(button: HTMLButtonElement, icon: keyof typeof ICONS, name: string): void {
  if (button.dataset['icon'] !== icon) {
    button.dataset['icon'] = icon;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
      path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', ICONS[icon]);
    svg.append(path);
    button.replaceChildren(svg);
  }
  button.title = name;
  button.setAttribute('aria-label', name);
}

export function createInspectionPanel(
  parent: HTMLElement,
  originalNode: HTMLElement,
  actions: HTMLElement,
  options: {
    openSource?: (source: SourceReference, revision?: string) => Promise<string>;
    language: DisplayLanguage;
    theme: 'system' | 'light' | 'dark';
    ide?: boolean;
    mode: () => void;
    preferences: (language: DisplayLanguage, theme: 'system' | 'light' | 'dark') => void;
    translation: TranslationLanguage;
    /** The developer chose another target language for Japanese texts. */
    translate: (language: TranslationLanguage) => void;
    translateSource?: () => void;
    translateRuntime?: (metadata: ElementMetadata) => void;
    copy: (text: string) => void;
    /** Explicit, user-initiated follow-up; never called by hover or rendering. */
    explain?: () => void;
    ask?: (question: string, target?: string) => AskResult;
    surface: HTMLElement;
    reviewEdit?: ReviewEdit;
    models?: ModelControls;
    coding?: EditControlsOptions;
    editLocation?: () => EditLocation;
  },
) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, container: Node = parent) => {
    const node = document.createElement(tag);
    container.appendChild(node);
    return node;
  };
  let language = options.language,
    theme = options.theme,
    target = options.translation,
    metadata: ElementMetadata | null = null,
    snapshot: InspectionSnapshot | null = null,
    prepared: PreparedTranslation | null = null,
    runtime: RuntimeTextSnapshot | null = null,
    boundary: ComponentBoundary | null = null,
    expanded = false,
    /** Declaration of the component described by the component view, when it is shown. */
    described: ComponentReference | null = null,
    compactSource: SourceReference | null = null,
    selectedElement = '',
    stamp = '';
  const editorNotice = make('div');
  editorNotice.setAttribute('role', 'status');
  let editorFeedback: string | null = null;
  let editorRequest = 0;
  function updateEditorNotice() {
    editorNotice.textContent =
      editorFeedback === null
        ? ''
        : editorFeedback === ''
          ? label(language, 'openingEditor')
          : editorMessage(language, editorFeedback);
  }
  const openOrigin = make('button', actions);
  openOrigin.type = 'button';
  openOrigin.hidden = !options.openSource;
  const open = async (reference: SourceReference, revision?: string): Promise<void> => {
    const request = ++editorRequest;
    editorFeedback = '';
    updateEditorNotice();
    try {
      const result = await options.openSource?.(
        reference,
        revision ??
          (metadata?.mapping.status === 'VERIFIED' &&
          metadata.mapping.source?.file === reference.file
            ? metadata.mapping.revision
            : undefined),
      );
      if (request === editorRequest) editorFeedback = result ?? label('en', 'editorUnavailable');
    } catch {
      if (request === editorRequest) editorFeedback = label('en', 'editorFailed');
    }
    updateEditorNotice();
  };
  /** A component reached through the trail opens at its declaration. */
  function origin(): SourceReference | null {
    if (!expanded && compactSource) return compactSource;
    if (!expanded && described)
      return { file: described.file, start: described.start, end: described.start };
    if (!expanded && boundary) return boundary.component.source;
    return metadata?.mapping.status === 'VERIFIED' ? metadata.mapping.source : null;
  }
  openOrigin.addEventListener('click', () => {
    const reference = origin();
    if (reference) void open(reference);
  });
  const mode = make('button', actions);
  mode.type = 'button';
  mode.addEventListener('click', options.mode);
  // Outside the component view, which is redrawn while results arrive and would close an open list.
  const targetRow = make('label');
  targetRow.className = 'translation-target';
  const targetLabel = make('span', targetRow),
    targetSelect = make('select', targetRow);
  for (const [value, text] of [
    ['vi', 'Tiếng Việt'],
    ['en', 'English'],
  ] as const) {
    const option = make('option', targetSelect);
    option.value = value;
    option.textContent = text;
  }
  targetSelect.value = target;
  targetSelect.addEventListener('change', () => {
    const value = targetSelect.value;
    if (value === 'vi' || value === 'en') {
      target = value;
      prepared = null;
      runtime = null;
      snapshot = null;
      options.translate(target);
      refresh();
    }
  });
  const translationTitle = (): string =>
    label(language, target === 'en' ? 'translationEn' : 'translationVi');
  // Hover answers "what is this component"; everything else waits for an explicit selection.
  const component = make('div');
  component.hidden = true;
  // Fallback for elements without a mapped component.
  const card = make('div');
  card.className = 'component-card';
  const cardTranslation = make('p', card);
  cardTranslation.className = 'card-translation';
  cardTranslation.dataset['testid'] = 'card-translation';
  const cardFacts = make('dl', card);
  cardFacts.dataset['testid'] = 'component-facts';
  const cardState = make('p', card);
  cardState.className = 'source-notice';
  cardState.dataset['testid'] = 'component-state';
  /** Keeps facts steady while the pointer moves between elements of one component revision. */
  let facts: { readonly key: string; readonly items: readonly InspectorItem[] } | null = null;
  const details = make('div');
  details.className = 'inspection-details';
  const more = document.createElement('details');
  more.className = 'more-options';
  const moreHeading = make('summary', more);
  const controls = make('div', more);
  controls.className = 'inspection-controls';
  const languageSelect = make('select', controls);
  for (const [value, text] of [
    ['en', 'English'],
    ['vi', 'Tiếng Việt'],
    ['ja', '日本語'],
  ]) {
    const option = make('option', languageSelect);
    option.value = value ?? '';
    option.textContent = text ?? '';
  }
  languageSelect.value = language;
  const themeSelect = make('select', controls);
  for (const value of ['system', 'light', 'dark']) {
    const option = make('option', themeSelect);
    option.value = value;
  }
  themeSelect.value = theme;
  languageSelect.addEventListener('change', () => {
    const value = languageSelect.value;
    if (value === 'en' || value === 'vi' || value === 'ja') {
      language = value;
      options.preferences(language, theme);
      refresh();
    }
  });
  themeSelect.addEventListener('change', () => {
    const value = themeSelect.value;
    if (value === 'system' || value === 'light' || value === 'dark') {
      theme = value;
      options.preferences(language, theme);
      refresh();
    }
  });
  const originalSection = make('section', details);
  originalSection.className = 'translation-card';
  const originalHeading = make('h3', originalSection);
  originalSection.append(originalNode);
  originalNode.setAttribute('lang', 'ja');
  const translationSection = make('section', details);
  translationSection.className = 'translation-card translated-text';
  const translationHeading = make('h3', translationSection),
    translation = make('p', translationSection);
  translation.dataset['testid'] = 'translation-text';
  const translationStatus = make('p', translationSection);
  translationStatus.className = 'cache-chip';
  translationStatus.dataset['testid'] = 'translation-status';
  translationStatus.setAttribute('aria-live', 'polite');
  const translateSource = make('button', translationSection);
  translateSource.type = 'button';
  translateSource.className = 'translate-source';
  translateSource.hidden = true;
  translateSource.addEventListener('click', (event) => {
    if (event.isTrusted && !translateSource.hidden) options.translateSource?.();
  });
  const translateRuntime = make('button', translationSection);
  translateRuntime.type = 'button';
  translateRuntime.className = 'translate-runtime';
  translateRuntime.hidden = true;
  translateRuntime.addEventListener('click', () => {
    if (metadata && !translateRuntime.hidden && !translateRuntime.disabled)
      options.translateRuntime?.(metadata);
  });
  const fullText = make('details', details);
  fullText.hidden = true;
  fullText.className = 'overview-text';
  const textHeading = make('summary', fullText);
  const overview = make('section', details);
  overview.className = 'selection-overview';
  overview.hidden = true;
  let context: OverviewContext | null = null;
  const copyRow = make('div', more);
  copyRow.className = 'inspection-copy';
  const buttons = new Map<Label, HTMLButtonElement>();
  for (const key of ['copyOriginal', 'copyTranslation', 'copyAnalysis'] as const) {
    const button = make('button', copyRow);
    button.type = 'button';
    button.addEventListener('click', () =>
      options.copy(
        key === 'copyOriginal'
          ? (originalNode.textContent ?? '')
          : key === 'copyTranslation'
            ? translatedText()
            : analysisText(),
      ),
    );
    buttons.set(key, button);
  }
  // Keep diagnostics accessible without repeating routine cache updates on every tab.
  const info = options.ide ? make('details', details) : null;
  if (info) {
    info.className = 'technical-info';
    info.addEventListener('toggle', () => {
      if (!info.open || info.hidden) return;
      // Reveal the expanded content inside the inspector without scrolling the host.
      const bounds = info.getBoundingClientRect();
      const viewport = parent.getBoundingClientRect();
      parent.scrollTop += Math.max(
        0,
        Math.min(bounds.top - viewport.top, bounds.bottom - viewport.bottom + 8),
      );
    });
  }
  const infoTitle = info && make('summary', info);
  const sourceLocation = info && make('code', info);
  const sourceTime = info && make('p', info);
  const translationInfo = info && make('p', info);
  const warning = info && make('p', details);
  if (warning) {
    warning.className = 'analysis-warning';
    warning.setAttribute('role', 'status');
  }
  const analysisStatus = make('p', info ?? details);
  analysisStatus.className = 'cache-chip';
  analysisStatus.dataset['testid'] = 'analysis-status';
  const deep = make('div', details);
  deep.className = 'analysis-content';
  const flowHeading = make('h3', deep);
  const flow = make('div', deep);
  flow.className = 'flow-summary';
  const explanation = make('p', deep);
  explanation.className = 'source-notice';
  const observed = make('p', deep);
  observed.className = 'source-notice';
  // Plain containers: no extra landmark or <form> is added to the host's accessibility tree.
  const flowDetails = options.ide ? make('details', deep) : null;
  const flowTitle = flowDetails ? make('summary', flowDetails) : null;
  if (flowDetails) {
    flowDetails.className = 'overview-evidence';
    flowDetails.append(flow, explanation);
  }
  const followup = make('div', deep);
  followup.className = 'followup';
  followup.hidden = !options.ask;
  const followupHeading = make('h3', followup);
  const followupLog = make('ol', followup);
  followupLog.className = 'followup-log';
  followupLog.setAttribute('aria-live', 'polite');
  let ai: AiStatus | undefined;
  const route = (task: 'translate' | 'explain' | 'chat' | 'coding') =>
    taskRoute(options.models?.menu, ai, task, language);
  const chatControl = make('label', followup);
  chatControl.className = 'chat-provider';
  const chatLabel = make('span', chatControl);
  const chatProvider = make('select', chatControl);
  let pendingProvider: { revision: number; value: string; timer: number } | undefined;
  function clearProviderTimer() {
    clearTimeout(pendingProvider?.timer);
    pendingProvider = undefined;
  }
  chatProvider.dataset['quickProvider'] = 'chat';
  chatControl.hidden = true;
  chatProvider.onchange = () => {
    const next = chooseTask(ai?.models ?? { revision: 0 }, 'chat', chatProvider.value);
    const value = chatProvider.value;
    chatProvider.value = ai?.models?.providers?.chat ?? '';
    if (!options.models?.apply(next))
      return set(followupStatus, label(language, 'followupDisconnected'));
    pendingProvider = {
      revision: next.revision,
      value,
      timer: window.setTimeout(() => {
        clearProviderTimer();
        followupMessage = 'failedProvider';
        renderFollowups();
      }, 3500),
    };
    followupMessage = 'savingProvider';
    renderFollowups();
  };
  const followupForm = make('div', followup);
  followupForm.className = 'followup-form';
  const followupInput = make('textarea', followupForm);
  followupInput.rows = 2;
  followupInput.maxLength = FOLLOWUP_QUESTION_MAX_LENGTH;
  followupInput.autocomplete = 'off';
  followupInput.spellcheck = true;
  const followupSend = make('button', followupForm);
  followupSend.type = 'button';
  const followupNotice = make('p', followup);
  followupNotice.className = 'source-notice';
  const followupStatus = make('p', followup);
  followupStatus.className = 'source-notice';
  followupStatus.setAttribute('role', 'status');
  let followupMessage: Label | null = null;
  /** The test target of a prepared question. Its source is sent until the question is cleared. */
  let tested: { readonly id: string; readonly name: string } | null = null;
  const askMessages: Partial<Record<AskResult, Label>> = {
    NO_SELECTION: 'followupNoSelection',
    EXPAND_TO_ASK: 'followupExpand',
    INVALID_QUESTION: 'followupInvalid',
    FOLLOWUP_BUSY: 'followupBusy',
    FOLLOWUP_LIMIT: 'followupLimit',
    BRIDGE_DISCONNECTED: 'followupDisconnected',
  };
  function submitFollowup(): void {
    if (!options.ask || followupSend.disabled) return;
    const result = options.ask(followupInput.value, tested?.id);
    followupMessage = askMessages[result] ?? null;
    if (result === 'SENT') {
      followupInput.value = '';
      tested = null;
    }
    refresh();
    followupInput.focus({ preventScroll: true });
  }
  followupSend.addEventListener('click', submitFollowup);
  followupInput.addEventListener('input', () => {
    if (!tested || followupInput.value.trim()) return;
    tested = null;
    renderFollowups();
  });
  followupInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submitFollowup();
    }
  });
  const business = make('section', deep);
  business.className = 'business-pane';
  business.hidden = true;
  const businessAi = make('div', business);
  if (options.ide) businessAi.className = 'finding-sections';
  const businessSection = make('details', businessAi);
  businessSection.className = 'business-section';
  const businessSummary = make('summary', businessSection);
  businessSummary.addEventListener('click', (event) => {
    // Restoring an open disclosure from storage must never dispatch AI.
    if (event.isTrusted && !businessSection.open && snapshot?.ai.error === 'EXPLAIN_DEFERRED')
      options.explain?.();
  });
  const businessHeading = make('h3', businessSummary);
  const businessStatus = make('span', businessSummary);
  businessStatus.className = 'business-status';
  businessStatus.setAttribute('role', 'status');
  const businessProvider = make('p', businessSection);
  businessProvider.className = 'section-note business-provider';
  const businessMessage = make('div', businessSection);
  businessMessage.className = 'business-message ai-message section-note';
  businessMessage.setAttribute('role', 'status');
  const businessResults = make('div', businessSection);
  businessResults.className = 'business-results';
  const technical = make('details', deep);
  technical.className = 'technical-details';
  const technicalHeading = make('summary', technical);
  const editElement = make('button', technical);
  editElement.type = 'button';
  const composer = make('div', technical);
  composer.className = 'edit-source';
  composer.id = 'devanalyst-edit-source';
  editElement.setAttribute('aria-controls', composer.id);
  /** The IDE has one edit button. Null means it edits the selected element. */
  let position: { id: string; source: SourceReference } | null = null;
  const editHeader = make('div', composer);
  editHeader.className = 'edit-header';
  const location = make('strong', editHeader);
  const editClose = make('button', editHeader);
  editClose.type = 'button';
  editClose.className = 'edit-close';
  editClose.textContent = '×';
  const picker = make('label', composer);
  picker.className = 'edit-picker';
  const pickerTitle = make('span', picker);
  const scopeSelect = make('select', picker);
  const impact = make('p', composer);
  impact.className = 'edit-impact';
  impact.setAttribute('role', 'status');
  let targets: EditOption[] = [];
  let renderCount: number | undefined;
  let focusEdit = false;
  const localOnly = !!options.coding && !options.coding.menu.models.length;
  const methodLabel = make('label', composer);
  methodLabel.className = 'edit-method';
  const methodTitle = make('span', methodLabel);
  const method = make('select', methodLabel);
  const editRow = make('div', composer);
  editRow.className = 'followup-form';
  const instruction = make('textarea', editRow);
  instruction.rows = 2;
  instruction.maxLength = FOLLOWUP_QUESTION_MAX_LENGTH;
  instruction.autocomplete = 'off';
  const literal = make('input', editRow);
  literal.className = 'literal-value';
  literal.maxLength = 500;
  literal.autocomplete = 'off';
  literal.spellcheck = false;
  const hint = make('p', composer);
  const suggestion = make('button', composer);
  suggestion.className = 'edit-suggestion';
  suggestion.type = 'button';
  let callers: SourceReference[] = [];
  let observedAt = '';
  const review = make('button', editRow);
  review.type = 'button';
  const coding = options.coding
    ? createEditControls(
        composer,
        review,
        instruction,
        options.coding,
        options.editLocation ?? (() => ({})),
        (menu, count, available, sites, time) => {
          if (time) observedAt = time;
          impact.hidden = !available && !localOnly;
          if (sites) callers = sites;
          if (menu.length && !targets.length) targets = menu;
          renderCount = count;
          renderPicker();
        },
      )
    : null;
  const notice = make('p', composer);
  notice.setAttribute('role', 'status');
  const reviewPopup = createEditReview(options.surface, composer, instruction, notice);
  // Only mapped ranges in the current selection can own drafts. Never persist instructions.
  const drafts = new Map<string, string>();
  let editTarget: string | null = options.ide ? null : 'element';
  let draftRange = '';
  function smartContext() {
    const t = editCopy[language];
    const active = !!instruction.value.trim() && !instruction.hidden && !picker.hidden;
    const next = active ? suggestEdit(instruction.value, targets, renderCount) : null;
    const option = next && [...scopeSelect.options].find((item) => item.value === next.id);
    hint.hidden = !active || !!next;
    set(hint, t.choose);
    suggestion.hidden = !option || (next?.id === editTarget && next.context === 'selection');
    if (next && option)
      set(
        suggestion,
        t.use + ' · ' + option.text + (next.context === 'related' ? ' + ' + t.related : ''),
      );
  }
  instruction.addEventListener('input', smartContext);
  suggestion.addEventListener('click', () => {
    const text = instruction.value;
    const next = suggestEdit(text, targets, renderCount);
    if (!next) return;
    if (next.id !== editTarget) {
      scopeSelect.value = next.id;
      scopeSelect.dispatchEvent(new Event('change'));
      if (!instruction.value) instruction.value = text;
    }
    coding?.suggest(next.context);
    instruction.dispatchEvent(new Event('input'));
    instruction.focus();
  });
  function editMode() {
    const local = method.value === 'local' || localOnly;
    instruction.hidden = local;
    literal.hidden = !local;
    literal.placeholder = editCopy[language].value;
    literal.setAttribute('aria-label', literal.placeholder);
    literal.disabled = localOnly && editTarget === 'element';
    set(notice, local ? editCopy[language].local : label(language, 'editNotice'));
    smartContext();
  }
  method.addEventListener('change', () => {
    const value = method.value;
    coding?.setMethod(value === 'local' || value === 'attribute' ? value : undefined);
    editMode();
    (literal.hidden ? instruction : literal).focus();
  });
  function renderPicker() {
    const choice = targets.find((item) => item.id === editTarget);
    const top = editTarget === 'element' || !!choice;
    const copy = editCopy[language];
    const previous = method.value;
    method.replaceChildren();
    if (!localOnly && !choice?.localOnly)
      method.add(new Option(label(language, 'editSource'), 'ai'));
    if (choice?.literal && options.coding?.menu.local) method.add(new Option(copy.local, 'local'));
    if (choice?.literal === 'attribute' && !localOnly && !choice.localOnly)
      method.add(new Option('Structured Edit · ' + copy.attribute, 'attribute'));
    if ([...method.options].some((item) => item.value === previous)) method.value = previous;
    methodLabel.hidden = method.options.length < 2;
    set(methodTitle, copy.method);
    picker.hidden = !top || !targets.length;
    set(pickerTitle, label(language, 'editWhere'));
    scopeSelect.setAttribute('aria-label', label(language, 'editWhere'));
    const t = (key: Parameters<typeof label>[1]) => label(language, key);
    const count = renderCount ? t('editCount').replace('{count}', String(renderCount)) + ' ' : '';
    const singleSite = choice?.kind === 'prop' || choice?.kind === 'usage';
    const warning = singleSite
      ? t('editCallerImpact')
      : !top || choice?.kind === 'handler'
        ? t('editLogicImpact')
        : count + t('editSharedImpact');
    impact.dataset['shared'] = String(!singleSite);
    const sites =
      !singleSite && top && callers.length
        ? ' · VERIFIED · ' +
          copy.calls +
          ' · ' +
          new Date(observedAt).toLocaleTimeString(language) +
          ' · cache miss · ' +
          callers
            .map((source) => source.file + ':' + source.start?.line + ':' + source.start?.column)
            .join(', ')
        : '';
    set(
      impact,
      (choice?.inferred ? label(language, 'inferred') + ' · ' : '') +
        (choice?.repeated ? 'UNKNOWN · ' + copy.loop + ' ' : '') +
        warning +
        sites,
    );
    if (picker.hidden) {
      editMode();
      return;
    }
    const captions = {
      attribute: copy.attribute,
      prop: t('editProp'),
      text: t('editText'),
      usage: t('editCall'),
      component: t('editComponent'),
      handler: t('editHandler'),
    };
    const selected = editTarget;
    const entries = [
      new Option(localOnly ? copy.pick : t('editJsx'), 'element'),
      ...targets.map(
        (item) =>
          new Option(
            [captions[item.kind], item.name].filter(Boolean).join(' · ') +
              ' — ' +
              (item.source.file.split('/').at(-1) ?? '') +
              ':' +
              item.source.start?.line +
              ':' +
              item.source.start?.column,
            item.id,
          ),
      ),
    ];
    scopeSelect.replaceChildren(...entries);
    scopeSelect.value = selected ?? 'element';
    editMode();
  }
  scopeSelect.addEventListener('change', () => {
    const choice = targets.find((item) => item.id === scopeSelect.value);
    if (choice) editAt(editElement, choice.id, choice.source);
    else if (scopeSelect.value === 'element' && metadata?.mapping.status === 'VERIFIED')
      editAt(editElement, 'element', metadata.mapping.source);
  });
  function resetEdits(keepOpen = false) {
    targets = [];
    callers = [];
    renderCount = undefined;
    scopeSelect.replaceChildren();
    reviewPopup.cancel();
    drafts.clear();
    draftRange = '';
    instruction.value = '';
    literal.value = '';
    method.replaceChildren();
    // The IDE keeps its height for code. The editor opens from its button or Quick Edit.
    editTarget = options.ide && !keepOpen && !focusEdit ? null : 'element';
    coding?.reset();
  }
  function updateCoding() {
    if (technical.open && snapshot?.canEdit && editTarget !== null)
      coding?.update(
        snapshot.requestId,
        editTarget,
        language,
        localOnly || targets.some((item) => item.id === editTarget && item.localOnly),
      );
  }
  technical.addEventListener('toggle', updateCoding);
  function leaveTarget() {
    reviewPopup.cancel();
    method.replaceChildren();
    literal.value = '';
    if (draftRange && instruction.value) drafts.set(draftRange, instruction.value);
    else drafts.delete(draftRange);
    draftRange = '';
    instruction.value = '';
    const trigger = composer.previousElementSibling;
    trigger?.setAttribute('aria-expanded', 'false');
    return trigger;
  }
  function closeEdit() {
    const trigger = leaveTarget();
    coding?.reset();
    editTarget = null;
    composer.hidden = true;
    editElement.hidden = false;
    editTrigger();
    if (trigger instanceof HTMLButtonElement) trigger.focus();
  }
  editClose.addEventListener('click', closeEdit);
  composer.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.repeat) return;
    event.preventDefault();
    closeEdit();
  });
  function editAt(button: HTMLButtonElement, id: string, source: SourceReference) {
    if (editTarget !== id || !draftRange) {
      leaveTarget();
      draftRange = JSON.stringify([source.file, source.start, source.end]);
      instruction.value = drafts.get(draftRange) ?? '';
    }
    editTarget = id;
    composer.hidden = false;
    updateCoding();
    if (button.nextElementSibling !== composer) button.after(composer);
    button.setAttribute('aria-expanded', 'true');
    if (options.ide) editTrigger();
    else editElement.hidden = button === editElement;
    renderPicker();
    if (focusEdit) {
      focusEdit = false;
      if (localOnly) scopeSelect.focus();
      else instruction.focus();
    }
    set(
      location,
      (localOnly ? editCopy[language].local : label(language, 'editWhere')) +
        ' · ' +
        source.file +
        ':' +
        source.start?.line +
        ':' +
        source.start?.column,
    );
  }
  function editTrigger() {
    if (!options.ide) return;
    const open = position
      ? editTarget === position.id
      : editTarget === 'element' || targets.some((item) => item.id === editTarget);
    const editable = coding && options.reviewEdit && snapshot?.canEdit;
    editElement.hidden = !editable || metadata?.mapping.status !== 'VERIFIED' || open;
    editElement.setAttribute('aria-expanded', String(open));
    set(
      editElement,
      localOnly
        ? editCopy[language].local
        : label(language, 'editSource') +
            ' · ' +
            (position
              ? (position.source.file.split('/').at(-1) ?? '') + ':' + position.source.start?.line
              : 'JSX'),
    );
  }
  editElement.addEventListener('click', () => {
    if (metadata?.mapping.status === 'VERIFIED') {
      if (position) editAt(editElement, position.id, position.source);
      else editAt(editElement, 'element', metadata.mapping.source);
      instruction.focus();
    }
  });
  function submitEdit() {
    if (editTarget === null) return;
    const local = !literal.hidden;
    const text = local ? literal.value : normalizeQuestion(instruction.value);
    if (!text) {
      set(notice, label(language, 'followupInvalid'));
      (local ? literal : instruction).focus();
      return;
    }
    const selection = coding?.selection();
    if (!selection) return;
    const grant = snapshot?.canEdit && options.reviewEdit?.(snapshot.requestId);
    if (local !== (selection.method === 'local')) return;
    set(
      notice,
      local && grant
        ? editCopy[language].local
        : label(language, grant ? 'editNotice' : 'followupNoSelection'),
    );
    if (grant) reviewPopup.start(grant, editTarget, text, language, selection);
  }
  review.addEventListener('click', submitEdit);
  literal.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      submitEdit();
    }
  });
  instruction.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submitEdit();
    }
  });
  // The IDE keeps the raw findings with the other diagnostics, for reports about the analysis.
  const raw = info && make('section', info);
  if (raw) raw.className = 'raw-facts';
  const rawHeading = raw && make('h4', raw);
  const filters = make('div', raw ?? technical);
  filters.className = 'inspection-filters';
  const search = make('input', filters);
  search.type = 'search';
  search.maxLength = 128;
  const confidence = make('select', filters);
  for (const value of ['all', 'VERIFIED', 'INFERRED', 'UNKNOWN']) {
    const option = make('option', confidence);
    option.value = value;
  }
  const cards = make('div', raw ?? technical);
  cards.className = 'finding-sections';
  const empty = make('p', deep);
  empty.className = 'empty-evidence';
  details.append(more);
  search.addEventListener('input', renderItems);
  confidence.addEventListener('change', renderItems);
  const metadataDetails = make('details', raw ?? technical);
  metadataDetails.className = 'advanced-metadata';
  const metadataSummary = make('summary', metadataDetails),
    metadataText = make('pre', metadataDetails);
  function set(node: HTMLElement, value: string): void {
    if (node.textContent !== value) node.textContent = value;
  }
  function translationBlocked(): boolean {
    const lane = snapshot?.translation;
    return (
      !metadata ||
      metadata.redacted ||
      lane?.state === 'STALE' ||
      lane?.cache === 'stale' ||
      lane?.error === 'SOURCE_CHANGED' ||
      lane?.error === 'PRIVATE_CONTEXT' ||
      lane?.error === 'ROUTE_EXCLUDED'
    );
  }
  function sourceTranslation(): string {
    if (translationBlocked()) return '';
    if (prepared) return prepared.text;
    const lane = snapshot?.translation;
    if (lane?.state === 'READY') {
      const text = lane.items
        .filter(
          (item) =>
            item.group === 'translation' &&
            item.cacheStatus !== 'stale' &&
            item.confidence !== 'UNKNOWN',
        )
        .map((item) => item.description)
        .join('\n');
      if (text) return text;
    }
    return glossaryTranslation(originalNode.textContent ?? '', target) ?? '';
  }
  function translatedText(): string {
    return (
      sourceTranslation() ||
      (!translationBlocked() && runtime?.state === 'READY' ? (runtime.translation ?? '') : '')
    );
  }
  function translationNote(translated: string): string {
    if (translationBlocked()) return status(snapshot?.translation);
    if (prepared) {
      const origin = label(language, prepared.origin === 'ai' ? 'originAi' : 'originGlossary');
      const parts = [label(language, 'inferred'), origin];
      if (!prepared.fromSelection) parts.push(label(language, 'screenCache'));
      if (prepared.destination) parts.push(describeDestination(prepared.destination));
      if (prepared.partial) parts.push(label(language, 'partial'));
      return parts.join(' · ');
    }
    const lane = snapshot?.translation;
    if (!translated && (!lane || ['NOT_ANALYZED', 'ANALYZING', 'QUEUED'].includes(lane.state)))
      return status(lane);
    if (translated && !lane?.items.length)
      return `${label(language, 'unknown')} · ${label(language, 'originGlossary')}`;
    return [
      confidenceText(language, lane?.items[0]?.confidence ?? 'UNKNOWN'),
      status(lane),
      describeDestination(lane?.destination),
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function analysisText(): string {
    return JSON.stringify(
      {
        source: metadata?.mapping.source ?? null,
        component: metadata?.mapping.component?.name ?? null,
        execution: 'not-evaluated',
        analysis: snapshot?.analysis ?? null,
        ai: snapshot?.ai ?? null,
      },
      null,
      2,
    );
  }
  function explainLabel() {
    return language === 'vi'
      ? 'Giải thích với AI'
      : language === 'ja'
        ? 'AI で説明'
        : 'Explain with AI';
  }
  function status(lane: InspectionLane | undefined): string {
    if (lane?.error === 'EXPLAIN_DEFERRED') return explainLabel();
    if (lane?.error === 'TRANSLATION_DEFERRED') return route('translate').text;
    if (lane?.error === 'ROUTE_EXCLUDED') return label(language, 'routeExcluded');
    if (!lane) return label(language, 'waiting');
    if (lane.error === 'NO_STATIC_TEXT') return label(language, 'noStaticText');
    if (lane.error === 'PRIVATE_CONTEXT') return label(language, 'private');
    if (lane.error === 'AI_DISABLED') return label(language, 'aiDisabled');
    if (lane.state === 'STALE') return label(language, 'stale');
    if (['QUEUED', 'ANALYZING'].includes(lane.state))
      return (
        (lane.cache === 'stale' ? label(language, 'stale') + ' · ' : '') +
        label(language, 'loading')
      );
    if (lane.state === 'FAILED')
      return `${label(language, 'unavailable')} · ${lane.error ?? label(language, 'unknown')}`;
    if (lane.state === 'NOT_ANALYZED')
      return lane.error === 'EXPAND_TO_TRANSLATE'
        ? label(language, 'noTranslation')
        : label(language, 'waiting');
    return `${cacheText(language, lane.cache)}${lane.completion === 'partial' ? ' · ' + label(language, 'partial') : ''}${lane.limited ? ' · ' + label(language, 'more') : ''}`;
  }
  /** Colors an excerpt when it is first shown; most of the collected evidence is never opened. */
  const unpainted = new WeakMap<Element, () => void>();
  function reveal(pre: HTMLElement): void {
    unpainted.get(pre)?.();
    unpainted.delete(pre);
    pre.hidden = false;
  }
  let readFinding: ((ref: SourceReference, code: string, detail: string) => boolean) | undefined;
  function evidence(
    container: HTMLElement,
    reference: SourceReference,
    code: string,
    id: string,
    detail = '',
  ): void {
    const link = make('a', container);
    link.href = '#devanalyst-evidence-' + id;
    link.className = 'source-link';
    link.dataset['evidenceId'] = id;
    const position = reference.start
      ? `${reference.start.line}:${reference.start.column}`
      : label(language, 'unknown');
    link.textContent = `${reference.file}:${position}`;
    link.title = label(language, 'evidence');
    const inReader = options.ide && id.startsWith('ast-');
    if (!inReader) link.setAttribute('aria-expanded', 'false');
    const pre = make('pre', container);
    pre.id = 'devanalyst-evidence-' + id;
    pre.className = 'source-code';
    pre.tabIndex = 0;
    pre.hidden = true;
    pre.textContent = code || label(language, 'none');
    if (code)
      unpainted.set(pre, () =>
        paintCopyableBlock(pre, [{ code, line: reference.start?.line ?? null }], language),
      );
    link.setAttribute('aria-controls', inReader ? 'src-code' : pre.id);
    link.addEventListener('click', (event) => {
      event.preventDefault();
      if (inReader && readFinding?.(reference, code, detail)) return;
      if (pre.hidden) reveal(pre);
      else pre.hidden = true;
      link.setAttribute('aria-expanded', String(!pre.hidden));
    });
    if (options.openSource && reference.start && !inReader) {
      const editor = make('button', container);
      editor.type = 'button';
      editor.textContent = label(language, 'openEditor');
      editor.addEventListener('click', () => {
        void open(reference);
      });
    }
  }
  function editButton(container: HTMLElement, id: string, source: SourceReference) {
    if (localOnly || !snapshot?.canEdit || !options.reviewEdit || !source.start || !source.end)
      return;
    const button = make('button', container);
    button.type = 'button';

    button.textContent = label(language, 'editSource');
    button.setAttribute('aria-controls', composer.id);
    button.setAttribute('aria-expanded', String(editTarget === id));
    button.addEventListener('click', () => {
      if (editTarget === id) return closeEdit();
      editAt(button, id, source);
      instruction.focus();
    });
    if (editTarget === id) editAt(button, id, source);
  }
  function followupState(): Label | null {
    if (!snapshot || metadata?.mapping.status !== 'VERIFIED') return 'followupNoSelection';
    if (snapshot.ai.error === 'AI_DISABLED') return 'aiDisabled';
    if (snapshot.followups.some((turn) => ['QUEUED', 'ANALYZING'].includes(turn.lane.state)))
      return 'followupBusy';
    if (snapshot.followups.length >= FOLLOWUP_LIMIT) return 'followupLimit';
    return null;
  }
  function followupError(lane: InspectionLane): string {
    if (lane.error === 'AI_CONTEXT_REJECTED' || lane.error === 'AI_BUDGET_EXCEEDED')
      return label(language, 'followupRejected');
    if (lane.error === 'FOLLOWUP_BUSY') return label(language, 'followupBusy');
    if (lane.error === 'FOLLOWUP_LIMIT') return label(language, 'followupLimit');
    if (lane.error === 'BRIDGE_DISCONNECTED') return label(language, 'followupDisconnected');
    if (lane.error === 'NO_ACTIVE_SELECTION') return label(language, 'followupNoSelection');
    return status(lane);
  }
  function renderFollowups(): void {
    set(followupHeading, label(language, 'followup'));
    followupInput.placeholder = label(language, 'followupPlaceholder');
    followupInput.setAttribute('aria-label', label(language, 'followupLabel'));
    const chat = route('chat');
    const multiple = ai?.routing?.switchable;
    chatControl.hidden = !multiple;
    if (multiple && options.models) {
      set(chatLabel, label(language, 'chatProvider'));
      providerChoices(chatProvider, language, options.models.menu, ai?.models?.providers?.chat);
      chatProvider.disabled = !!pendingProvider || followupState() === 'followupBusy';
    }
    set(
      followupSend,
      [
        label(language, 'followupSend'),
        multiple ? (chat.automatic ? label(language, 'aiAuto') : providerName(chat.current)) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    );
    const name = tested?.name;
    set(
      followupNotice,
      label(language, 'followupNotice').replace('Claude Code', chat.text) +
        // A function name can contain `$`, which has a meaning in a replacement string.
        (name ? ' ' + label(language, 'followupTested').replace('{name}', () => name) : ''),
    );
    const blocked = followupState();
    followupInput.disabled = blocked === 'followupNoSelection' || blocked === 'aiDisabled';
    followupSend.disabled = !!pendingProvider || blocked !== null;
    followupSend.setAttribute('aria-busy', String(blocked === 'followupBusy'));
    set(
      followupStatus,
      blocked && blocked !== 'followupBusy'
        ? label(language, blocked)
        : followupMessage
          ? label(language, followupMessage)
          : '',
    );
    const turns = snapshot?.followups ?? [];
    followupLog.hidden = turns.length === 0;
    const rendered = followupLog.dataset['stamp'];
    const stampValue = JSON.stringify([
      language,
      turns.map((turn) => [turn.id, turn.lane.state, turn.lane.error, turn.lane.items.length]),
    ]);
    if (rendered === stampValue) return;
    const previousTurn = followupLog.lastElementChild?.getAttribute('data-followup-id');
    followupLog.dataset['stamp'] = stampValue;
    followupLog.replaceChildren();
    for (const turn of turns) {
      const entry = make('li', followupLog);
      entry.className = 'followup-turn';
      entry.dataset['followupId'] = turn.id;
      entry.dataset['state'] = turn.lane.state;
      const question = make('p', entry);
      question.className = 'followup-question';
      question.textContent = `${label(language, 'followupYou')}: ${turn.question}`;
      if (turn.lane.state === 'QUEUED' || turn.lane.state === 'ANALYZING') {
        const waiting = make('div', entry);
        waiting.className = 'ai-message pending placeholder';
        waiting.setAttribute('role', 'status');
        waiting.textContent = label(language, 'followupLoading');
        if (turn.id !== previousTurn && followup.offsetHeight)
          entry.scrollIntoView({ block: 'nearest' });
        continue;
      }
      if (turn.lane.state !== 'READY' || !turn.lane.items.length) {
        const error = make('p', entry);
        error.className = 'empty-evidence';
        error.textContent = followupError(turn.lane);
        continue;
      }
      if (turn.lane.destination)
        make('small', entry).textContent = describeDestination(turn.lane.destination);
      for (const item of turn.lane.items) {
        const answer = make('div', entry);
        answer.className = 'followup-answer';
        answer.lang = 'vi';
        const badge = make('span', answer);
        badge.className = 'confidence ' + item.confidence.toLowerCase();
        badge.textContent = confidenceText(language, item.confidence);
        const body = make('p', answer);
        body.textContent = item.description;
        if (item.evidence) {
          const cited = make('div', answer);
          cited.className = 'followup-source';
          evidence(cited, item.evidence.source, item.evidence.code, item.id);
        }
      }
    }
  }
  function renderBusinessExplanation(items: readonly InspectorItem[]): void {
    const pending = snapshot && businessLoading(snapshot.analysis, snapshot.ai);
    set(businessHeading, label(language, 'businessExplanation'));
    const provider =
      describeDestination(snapshot?.ai.destination) ||
      (pending && options.models ? route('explain').text : '');
    set(businessProvider, provider);
    businessProvider.hidden = !provider;
    const state = businessState(snapshot, !!pending, items.length);
    businessStatus.dataset['state'] = state;
    set(businessStatus, label(language, state === 'loading' ? 'businessPending' : state));
    businessStatus.title = provider;
    if (items.length) businessSection.dataset['origin'] = 'ai';
    else delete businessSection.dataset['origin'];
    businessMessage.hidden = !pending && items.length > 0;
    businessMessage.classList.toggle('pending', !!pending);
    businessMessage.classList.toggle('placeholder', !!pending && !items.length);
    const failedSource =
      snapshot?.analysis.state === 'FAILED' || snapshot?.analysis.state === 'STALE';
    set(
      businessMessage,
      pending
        ? label(language, pending)
        : !snapshot || snapshot.ai.error === 'NO_SOURCE_EVIDENCE'
          ? label(language, 'noSource')
          : status(failedSource ? snapshot.analysis : snapshot.ai),
    );
    businessResults.setAttribute('aria-busy', String(!!pending));
    businessResults.replaceChildren();
    if (items.length) renderFindings(businessResults, items, 'ai');
  }
  function renderFindingSection(origin: 'ai' | 'ast', items: readonly InspectorItem[]): void {
    if (origin === 'ai' && options.ide) return renderBusinessExplanation(items);
    if (!items.length) return;
    if (options.ide) return renderRawFindings(items);
    const container = make('section', cards);
    container.dataset['origin'] = origin;
    make('h3', container).textContent = label(
      language,
      origin === 'ai' ? 'businessExplanation' : 'technicalAnalysis',
    );
    if (origin === 'ai') return renderFindings(container, items, origin);
    const groups: InspectorItem['group'][] = [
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
    ];
    for (const group of groups) {
      const groupItems = items.filter((item) => item.group === group);
      if (!groupItems.length) continue;
      const section = make('section', container);
      section.className = 'finding-group';
      section.dataset['group'] = group;
      make('h4', section).textContent = label(language, group);
      renderFindings(section, groupItems, origin);
    }
  }
  function matches(item: InspectorItem) {
    return (
      (confidence.value === 'all' || item.confidence === confidence.value) &&
      (!['handler', 'call'].includes(item.group) ||
        !search.value ||
        `${item.title} ${item.description} ${item.evidence?.source.file ?? ''} ${item.trace.map((source) => source.file).join(' ')}`
          .toLocaleLowerCase()
          .includes(search.value.toLocaleLowerCase()))
    );
  }
  function findingStamp(item: InspectorItem) {
    return `${cacheText(language, item.cacheStatus)} · ${new Date(item.analyzedAt).toLocaleTimeString(language)}`;
  }
  /** One line per finding. Cache state and time are written once unless a finding differs. */
  function renderRawFindings(items: readonly InspectorItem[]) {
    const shared = items[0] ? findingStamp(items[0]) : '';
    const time = make('p', cards);
    time.className = 'finding-time';
    time.textContent = `${shared} · ${label(language, 'terms')}`;
    const selected = items.filter(matches);
    if (!selected.length) {
      const missing = make('p', cards);
      missing.className = 'empty-evidence';
      missing.textContent = label(language, 'noMatches');
      return;
    }
    const list = make('ul', cards);
    list.className = 'raw-findings';
    list.dataset['origin'] = 'ast';
    for (const item of selected) {
      const row = make('li', list);
      row.dataset['group'] = item.group;
      const badge = make('span', row);
      badge.className = 'confidence ' + item.confidence.toLowerCase();
      badge.textContent = confidenceText(language, item.confidence);
      const title = findingTitle(language, item);
      const name = make('code', row);
      name.textContent = title;
      const kind = label(language, item.group);
      const detail = [
        kind,
        confidenceText(language, item.confidence),
        title,
        sourceDescription(language, item),
      ].join(' · ');
      row.title = detail;
      if (item.evidence)
        evidence(row, item.evidence.source, item.evidence.code, 'ast-' + item.id, detail);
      const stamp = findingStamp(item);
      if (stamp !== shared) make('small', row).textContent = stamp;
      if (item.trace.length > 1)
        make('small', row).textContent = item.trace
          .map((source) => source.file + (source.start ? ':' + source.start.line : ''))
          .join(' → ');
    }
  }
  function renderFindings(
    section: HTMLElement,
    items: readonly InspectorItem[],
    origin: 'ai' | 'ast',
  ): void {
    const selected = items.filter((item) => (origin === 'ai' && options.ide) || matches(item));
    if (!selected.length) {
      const missing = make('p', section);
      missing.className = 'empty-evidence';
      missing.textContent = label(language, 'noMatches');
      return;
    }
    for (const item of selected) {
      const article = make('article', section);
      article.className = 'finding';
      if (origin === 'ast') make('strong', article).textContent = findingTitle(language, item);
      const badge = make('span', article);
      badge.className = 'confidence ' + item.confidence.toLowerCase();
      badge.textContent = confidenceText(language, item.confidence);
      const body = make('p', article);
      if (origin === 'ai') body.lang = 'vi';
      body.textContent = origin === 'ast' ? sourceDescription(language, item) : item.description;
      if (item.evidence)
        evidence(article, item.evidence.source, item.evidence.code, origin + '-' + item.id);
      if (origin === 'ast' && item.evidence) editButton(article, item.id, item.evidence.source);
      if (item.trace.length) {
        const path = make('ol', article);
        path.className = 'call-trace';
        for (const [sourceIndex, source] of item.trace.entries()) {
          const li = make('li', path);
          evidence(
            li,
            source,
            item.evidence?.source.file === source.file &&
              item.evidence.source.start?.line === source.start?.line &&
              item.evidence.source.start?.column === source.start?.column &&
              item.evidence.source.end?.line === source.end?.line &&
              item.evidence.source.end?.column === source.end?.column
              ? item.evidence.code
              : '',
            origin + '-' + item.id + '-' + sourceIndex,
          );
          if (origin === 'ast') editButton(li, item.id + '-' + sourceIndex, source);
        }
      }
      const time = make('small', article);
      time.className = 'finding-time';
      time.textContent = `${findingStamp(item)} · ${label(language, 'terms')}`;
    }
  }
  function renderItems(): void {
    const opened = new Set(
      [...deep.querySelectorAll<HTMLAnchorElement>('a[aria-expanded="true"]')].map(
        (node) => node.dataset['evidenceId'],
      ),
    );
    const focused =
      parent.getRootNode() instanceof ShadowRoot
        ? (parent.getRootNode() as ShadowRoot).activeElement
        : null;
    const focusedId =
      focused instanceof HTMLElement && deep.contains(focused)
        ? focused.dataset['evidenceId']
        : undefined;
    const focusedFlow = focused instanceof HTMLElement ? focused.dataset['flowFocus'] : undefined;
    const canEdit = coding && options.reviewEdit && snapshot?.canEdit;
    const scopeChoice = targets.find((item) => item.id === editTarget);
    const top = editTarget === 'element' || !!scopeChoice;
    composer.hidden = !canEdit || metadata?.mapping.status !== 'VERIFIED' || editTarget === null;
    editElement.hidden = !canEdit || metadata?.mapping.status !== 'VERIFIED' || top;
    if (canEdit && metadata?.mapping.status === 'VERIFIED') {
      editClose.title = label(language, 'closeEdit');
      editClose.setAttribute('aria-label', editClose.title);
      editElement.setAttribute('aria-expanded', String(top));
      set(
        editElement,
        localOnly ? editCopy[language].local : label(language, 'editSource') + ' · JSX',
      );
      instruction.placeholder = label(language, 'editPlaceholder');
      instruction.setAttribute('aria-label', instruction.placeholder);
      if (!coding) set(review, label(language, 'reviewEdit'));
      if (editTarget === 'element') editAt(editElement, editTarget, metadata.mapping.source);
      else if (scopeChoice) editAt(editElement, scopeChoice.id, scopeChoice.source);
      editTrigger();
    }
    cards.replaceChildren();
    const aiItems = snapshot?.ai.items ?? [];
    const analysisItems = snapshot?.analysis.items ?? [];
    const openedFlow = new Set(
      [...flow.querySelectorAll<HTMLDetailsElement>('details[open]')].map(
        (node) => node.dataset['flowId'],
      ),
    );
    flow.replaceChildren();
    const sections = flowSections(analysisItems);
    for (const section of sections) {
      if (!section.items.length) continue;
      const container = make('section', flow);
      container.dataset['flow'] = section.key;
      const heading = make('h4', container);
      heading.textContent = label(language, section.key);
      for (const item of section.items.slice(0, section.key === 'interaction' ? 6 : 3)) {
        const entry = make('div', container);
        entry.className = 'flow-step';
        const body = make('p', entry);
        body.textContent = `${section.key === 'interaction' ? label(language, item.group) + ': ' : ''}${flowText(item, language)}`;
        const badge = make('span', entry);
        badge.className = 'confidence ' + item.confidence.toLowerCase();
        badge.textContent = confidenceText(language, item.confidence);
        if (item.group === 'value' && item.description) {
          const binding = make('p', entry);
          binding.className = 'value-binding';
          binding.textContent = `${label(language, 'binding')}: ${item.description}`;
        }
        // A single disclosure holds provenance, timestamp and cache state without repeating it in the flow.
        const provenance = make('details', entry);
        provenance.dataset['flowId'] = item.id;
        provenance.open = openedFlow.has(item.id);
        const summary = make('summary', provenance);
        summary.dataset['flowFocus'] = item.id;
        summary.textContent = label(language, 'evidence');
        if (item.evidence)
          evidence(provenance, item.evidence.source, item.evidence.code, 'flow-' + item.id);
        const time = make('small', provenance);
        time.textContent = `${cacheText(language, item.cacheStatus)} · ${new Date(item.analyzedAt).toLocaleTimeString(language)}`;
      }
      if (section.items.length > (section.key === 'interaction' ? 6 : 3)) {
        const more = make('p', container);
        more.textContent = label(language, 'flowMore');
      }
    }
    // Missing evidence stays explicit, but as one line instead of one empty section each.
    const absent = sections.filter((section) => !section.items.length);
    if (absent.length && snapshot?.analysis.state === 'READY') {
      const message = make('p', flow);
      message.className = 'empty-evidence';
      message.dataset['testid'] = 'flow-absent';
      message.textContent = `${label(language, 'unknown')} · ${label(language, 'notFound')}: ${absent.map((section) => label(language, section.key)).join(', ')}.${absent.some((section) => section.key === 'visibility') ? ' ' + label(language, 'visibilityCaveat') : ''}`;
    }
    const aiSummary = aiItems.find((item) => item.group === 'purpose');
    if (aiSummary && !options.ide) {
      const ai = make('p', flow);
      ai.className = 'flow-explanation';
      ai.lang = 'vi';
      ai.textContent = `${confidenceText(language, aiSummary.confidence)} · ${aiSummary.description.slice(0, 600)}${aiSummary.description.length > 600 ? '… ' + label(language, 'flowMore') : ''}`;
    }
    renderFindingSection('ai', aiItems);
    if (snapshot?.ai.error === 'EXPLAIN_DEFERRED' && options.explain) {
      const trigger = make('button', options.ide ? businessResults : flow);
      trigger.type = 'button';
      trigger.className = 'request-explanation';
      trigger.textContent = explainLabel();
      trigger.addEventListener('click', options.explain);
      if (options.ide) {
        businessMessage.hidden = true;
        businessStatus.textContent = trigger.textContent;
      }
    }
    renderFindingSection('ast', analysisItems);
    for (const link of deep.querySelectorAll<HTMLAnchorElement>('a[data-evidence-id]'))
      if (opened.has(link.dataset['evidenceId'] ?? '')) {
        link.setAttribute('aria-expanded', 'true');
        const code = link.nextElementSibling;
        if (code instanceof HTMLElement) reveal(code);
      }
    if (focused === instruction && instruction.isConnected)
      instruction.focus({ preventScroll: true });
    if (focusedId)
      deep
        .querySelector<HTMLAnchorElement>(`a[data-evidence-id="${CSS.escape(focusedId)}"]`)
        ?.focus({ preventScroll: true });
    if (focusedFlow)
      flow
        .querySelector<HTMLElement>(`summary[data-flow-focus="${CSS.escape(focusedFlow)}"]`)
        ?.focus({ preventScroll: true });
    empty.hidden =
      aiItems.length > 0 || analysisItems.length > 0 || metadata?.mapping.status === 'VERIFIED';
    empty.textContent = label(language, 'noSource');
  }
  function renderCard(): void {
    const translated = translatedText(),
      original = originalNode.textContent ?? '';
    cardTranslation.hidden = !translated || !!metadata?.redacted;
    if (!cardTranslation.hidden) {
      const confidence = snapshot?.translation.items[0]?.confidence ?? 'UNKNOWN';
      set(cardTranslation, `${clip(original, 60)} → ${clip(translated, 80)}`);
      cardTranslation.title = `${translationTitle()} · ${confidenceText(language, confidence)}`;
    }
    const lane = expanded ? undefined : snapshot?.analysis,
      key = boundary ? `${boundary.component.id}:${snapshot?.revision ?? ''}` : '';
    if (lane?.state === 'READY') facts = { key, items: lane.items };
    else if (lane && ['STALE', 'FAILED'].includes(lane.state)) facts = null;
    else if (snapshot && facts?.key !== key) facts = null;
    cardFacts.replaceChildren();
    for (const [group, name] of FACT_GROUPS) {
      const items = (facts?.items ?? []).filter(
        (item, index, all) =>
          item.group === group &&
          all.findIndex((other) => other.group === group && factText(other) === factText(item)) ===
            index,
      );
      if (!items.length) continue;
      const term = make('dt', cardFacts),
        value = make('dd', cardFacts);
      term.textContent = label(language, name);
      value.dataset['fact'] = group;
      for (const [index, item] of items.slice(0, FACT_LIMIT).entries()) {
        if (index) value.append(', ');
        const entry = make('span', value);
        entry.textContent = factText(item);
        entry.title = `${item.title} · ${confidenceText(language, item.confidence)}`;
        // VERIFIED is the norm here; only weaker evidence needs a visible mark.
        if (item.confidence !== 'VERIFIED') {
          const badge = make('span', value);
          badge.className = 'confidence ' + item.confidence.toLowerCase();
          badge.textContent = confidenceText(language, item.confidence);
        }
      }
      if (items.length > FACT_LIMIT) value.append(', …');
    }
    cardFacts.hidden = !cardFacts.childElementCount;
    set(
      cardState,
      !cardFacts.hidden || !boundary
        ? ''
        : facts
          ? label(language, 'noFacts')
          : !lane || lane.state === 'NOT_ANALYZED'
            ? label(language, 'notAnalyzed')
            : status(lane),
    );
    cardState.hidden = !cardState.textContent;
  }
  function refresh(): void {
    card.hidden = expanded || described !== null;
    details.hidden = !expanded;
    renderCard();
    set(targetLabel, label(language, 'translateTo'));
    targetSelect.setAttribute('aria-label', label(language, 'translateTo'));
    set(moreHeading, label(language, 'moreOptions'));
    set(flowHeading, label(language, 'flow'));
    if (flowTitle) set(flowTitle, label(language, 'flow') + ' · ' + label(language, 'evidence'));
    renderOverview(
      overview,
      context,
      metadata,
      snapshot,
      language,
      options.openSource ? open : undefined,
    );
    if (flowDetails) flowDetails.hidden = !snapshot || !snapshot.analysis.items.length;
    const hideTranslation =
      !!context && (metadata?.redacted || (!metadata?.text && !metadata?.accessibleLabel));
    originalSection.hidden = translationSection.hidden = !!hideTranslation;
    const foldText =
      !!context &&
      !hideTranslation &&
      (context.kind === 'table' || context.kind === 'component') &&
      (metadata?.text.length ?? 0) > 80;
    fullText.hidden = !foldText;
    set(textHeading, label(language, 'original') + ' · ' + translationTitle());
    if (foldText && originalSection.parentElement !== fullText)
      fullText.append(originalSection, translationSection);
    if (!foldText && originalSection.parentElement === fullText)
      fullText.before(originalSection, translationSection);
    analysisStatus.hidden = !!info && !snapshot;
    if (info && infoTitle && sourceLocation && sourceTime) {
      const mapping = metadata?.mapping;
      info.hidden = !mapping;
      set(infoTitle, label(language, 'technicalInfo'));
      const ref = mapping?.source;
      const position = ref?.start ? ':' + ref.start.line + ':' + ref.start.column : '';
      set(
        sourceLocation,
        ref
          ? ref.file + position
          : mapping?.status === 'UNKNOWN'
            ? mappingReason(language, mapping.reason)
            : '',
      );
      set(
        sourceTime,
        mapping
          ? [
              label(language, 'jsxOrigin'),
              confidenceText(language, mapping.status),
              new Date(mapping.observedAt).toLocaleTimeString(language),
              ...(mapping.status === 'UNKNOWN' ? [label(language, 'noCache')] : []),
            ].join(' · ')
          : '',
      );
    }
    if (rawHeading) set(rawHeading, label(language, 'rawFindings'));
    set(technicalHeading, label(language, 'technical'));
    setIcon(openOrigin, 'source', label(language, 'openSource'));
    editorNotice.setAttribute('aria-label', label(language, 'editorNavigation'));
    updateEditorNotice();
    openOrigin.disabled = !origin()?.start;
    parent.lang = language;
    setIcon(
      mode,
      expanded ? 'compact' : 'details',
      label(language, expanded ? 'compact' : 'expanded'),
    );
    mode.setAttribute('aria-expanded', String(expanded));
    languageSelect.setAttribute('aria-label', label(language, 'language'));
    themeSelect.setAttribute('aria-label', label(language, 'theme'));
    for (const option of themeSelect.options)
      option.textContent = label(
        language,
        option.value === 'dark' ? 'dark' : option.value === 'light' ? 'light' : 'system',
      );
    for (const option of confidence.options)
      option.textContent =
        option.value === 'all' ? label(language, 'all') : confidenceText(language, option.value);
    confidence.setAttribute('aria-label', label(language, 'all'));
    search.placeholder = label(language, 'filter');
    search.setAttribute('aria-label', label(language, 'filter'));
    set(originalHeading, label(language, 'original'));
    set(translationHeading, translationTitle());
    translation.lang = target;
    const source = sourceTranslation();
    const translated = translatedText();
    const state = source || translationBlocked() ? undefined : runtime?.state;
    const lane = snapshot?.translation;
    translateSource.hidden =
      !expanded ||
      !options.translateSource ||
      translationBlocked() ||
      lane?.state !== 'NOT_ANALYZED' ||
      lane.error !== 'TRANSLATION_DEFERRED' ||
      (!!translated && !prepared?.partial);
    set(
      translateSource,
      language === 'vi' ? 'Dịch với AI' : language === 'ja' ? 'AI で翻訳' : 'Translate with AI',
    );
    const canRequest =
      expanded &&
      !!options.translateRuntime &&
      (lane?.state === 'READY' || lane?.state === 'FAILED') &&
      (state === 'AVAILABLE' || state === 'BUSY' || state === 'FAILED');
    translateRuntime.hidden = !canRequest;
    translateRuntime.disabled = state === 'BUSY';
    set(translateRuntime, label(language, state === 'FAILED' ? 'retry' : 'translateRuntime'));
    set(
      translation,
      translated || label(language, metadata?.redacted ? 'private' : 'noTranslation'),
    );
    set(
      translationStatus,
      state === 'READY' && translated
        ? [
            label(language, 'inferred'),
            label(language, 'runtimeText'),
            describeDestination(runtime?.destination),
          ]
            .filter(Boolean)
            .join(' · ')
        : state === 'TRANSLATING'
          ? label(language, 'runtimeTranslating')
          : state === 'BUSY'
            ? label(language, 'runtimeBusy')
            : state === 'FAILED' || state === 'SKIPPED'
              ? `${label(language, 'runtimeFailed')}${runtime?.error ? ` (${runtime.error})` : ''}`
              : canRequest
                ? label(language, 'runtimeConsent') + ' · ' + route('translate').text
                : translationNote(translated),
    );
    for (const [key, button] of buttons) {
      set(button, label(language, key));
      button.disabled =
        key === 'copyOriginal'
          ? !(metadata?.text || metadata?.accessibleLabel) || !!metadata?.redacted
          : key === 'copyTranslation'
            ? !translated
            : !snapshot?.analysis.items.length && !snapshot?.ai.items.length;
    }
    const disabled = !state && !translated && lane?.error === 'AI_DISABLED';
    translationStatus.hidden = !translationInfo && disabled;
    if (disabled && translationInfo) set(translationStatus, label(language, 'aiStatusOff'));
    set(
      analysisStatus,
      (info
        ? 'AST · ' +
          status(snapshot?.analysis) +
          '\n' +
          label(language, 'ai') +
          ' · ' +
          status(snapshot?.ai)
        : `${status(snapshot?.analysis)} · ${label(language, 'ai')}: ${status(snapshot?.ai)}`) +
        (snapshot?.ai.destination ? ' · ' + describeDestination(snapshot.ai.destination) : ''),
    );
    if (translationInfo && warning) {
      // Keep translation progress, stale evidence, failures and limits visible.
      const note = translationStatus.textContent ?? '';
      const routine =
        translated &&
        !prepared?.partial &&
        (prepared ||
          state === 'READY' ||
          (lane?.state === 'READY' &&
            lane.cache !== 'stale' &&
            lane.completion !== 'partial' &&
            !lane.limited &&
            lane.items.length));
      translationInfo.hidden = !routine;
      if (routine) {
        set(translationInfo, label(language, 'sectionTranslation') + ' · ' + note);
        const cached =
          prepared?.origin === 'ai' && !prepared.fromSelection
            ? label(language, 'screenCache')
            : !prepared && state !== 'READY' && lane?.cache === 'fresh'
              ? cacheText(language, 'fresh')
              : '';
        const confidence =
          prepared || state === 'READY' ? 'INFERRED' : (lane?.items[0]?.confidence ?? 'UNKNOWN');
        const origin =
          state === 'READY'
            ? label(language, 'runtimeText')
            : prepared?.origin === 'glossary' || (!prepared && !lane?.destination)
              ? label(language, 'originGlossary')
              : label(language, 'originAi');
        set(
          translationStatus,
          [confidenceText(language, confidence), origin, cached].filter(Boolean).join(' · '),
        );
      } else set(translationInfo, '');
      const warnings: string[] = [];
      if (snapshot) {
        for (const [title, entry] of [
          ['AST', snapshot.analysis],
          [label(language, 'ai'), snapshot.ai],
        ] as const) {
          if (
            (entry === snapshot.analysis &&
              (entry.state === 'ANALYZING' || entry.state === 'QUEUED')) ||
            entry.state === 'FAILED' ||
            entry.state === 'STALE' ||
            entry.cache === 'stale' ||
            entry.limited ||
            entry.completion === 'partial' ||
            entry.error === 'ROUTE_EXCLUDED' ||
            entry.error === 'PRIVATE_CONTEXT'
          ) {
            const message = status(entry);
            if (!warnings.some((w) => w.endsWith(message))) warnings.push(title + ' · ' + message);
          }
        }
      }
      set(warning, warnings.join(' · '));
      warning.hidden = !warnings.length;
    }
    set(explanation, label(language, 'sourceOnly'));
    set(observed, label(language, 'observedDisabled'));
    observed.hidden =
      !metadata ||
      !!context?.state ||
      (!('disabled' in metadata.attributes) && metadata.attributes['aria-disabled'] !== 'true');
    set(metadataSummary, label(language, 'metadata'));
    set(metadataText, metadata ? JSON.stringify(metadata, null, 2) : '');
    followup.hidden = !options.ask || snapshot?.ai.error === 'AI_DISABLED';
    if (!expanded) return;
    renderItems();
    renderFollowups();
  }
  return {
    reviewPopup,
    openEdit() {
      coding?.compact();
      technical.open = true;
      focusEdit = true;
      editTarget ??= 'element';
      if (metadata?.mapping.status === 'VERIFIED' && snapshot?.canEdit)
        editAt(editElement, 'element', metadata.mapping.source);
      else technical.focus();
    },
    resetEdits() {
      focusEdit = false;
      resetEdits();
    },
    update(
      next: ElementMetadata | null,
      nextSnapshot: InspectionSnapshot | null,
      isExpanded: boolean,
      interactive: boolean,
      nextBoundary: ComponentBoundary | null,
      nextDescribed: ComponentReference | null = null,
      nextPrepared: PreparedTranslation | null = null,
      nextRuntime: RuntimeTextSnapshot | null = null,
      nextSource: SourceReference | null = null,
      nextContext: OverviewContext | null = null,
    ): void {
      context = nextContext;
      prepared = nextPrepared;
      metadata = next;
      described = nextDescribed;
      compactSource = nextSource;
      boundary = nextBoundary;
      const element = next?.mapping.status === 'VERIFIED' ? next.mapping.elementId : '';
      const sameElement = element === selectedElement;
      if (!sameElement) {
        editorFeedback = null;
        editorRequest++;
        if (info) info.open = false;
        fullText.open = false;
        if (flowDetails) flowDetails.open = false;
        focusEdit = false;
        technical.open = false;
        search.value = '';
        confidence.value = 'all';
        followupInput.value = '';
        followupMessage = null;
        tested = null;
        selectedElement = element;
      }
      if (snapshot?.requestId !== nextSnapshot?.requestId || !nextSnapshot?.canEdit) {
        // A new revision of the same element must not close an editor in use.
        resetEdits(sameElement && editTarget !== null);
      }
      snapshot = nextSnapshot;
      runtime =
        metadata?.mapping.status === 'VERIFIED' &&
        !metadata.redacted &&
        snapshot?.translation.error !== 'ROUTE_EXCLUDED' &&
        snapshot?.translation.error !== 'PRIVATE_CONTEXT'
          ? nextRuntime
          : null;
      expanded = isExpanded;
      const key = [
        selectedElement,
        context?.kind,
        context?.state,
        context?.facts?.version,
        metadata?.redacted,
        prepared?.text,
        prepared?.origin,
        prepared?.fromSelection,
        ai?.routing?.revision,
        ai?.models?.revision,
        ai?.routing?.active,
        ai?.routing?.cooling?.join(),
        describeDestination(prepared?.destination),
        prepared?.partial,
        runtime?.state,
        runtime?.translation,
        runtime?.error,
        snapshot?.requestId,
        metadata?.mapping.status,
        metadata?.mapping.status === 'UNKNOWN' ? metadata.mapping.reason : '',
        metadata?.mapping.status === 'VERIFIED' ? metadata.mapping.revision : '',
        metadata?.text,
        metadata && 'disabled' in metadata.attributes,
        metadata?.attributes['aria-disabled'],
        snapshot?.version,
        boundary?.component.id,
        boundary?.component.source.start?.line,
        compactSource?.start?.line,
        compactSource?.start?.column,
        described?.file,
        described?.start.line,
        expanded,
        interactive,
        language,
        target,
        theme,
      ].join('|');
      actions.inert = !interactive;
      details.inert = !interactive;
      targetRow.inert = !interactive;
      if (key === stamp) return;
      stamp = key;
      refresh();
    },
    /** Secondary controls; hidden behind one disclosure in the details view. */
    more,
    moreHeading,
    clearProviderTimer,
    updateAI(next: AiStatus | undefined) {
      if (pendingProvider && (!next || pendingProvider.revision !== (next.models?.revision ?? 0))) {
        followupMessage =
          (next?.models?.providers?.chat ?? '') === pendingProvider.value ? null : 'failedProvider';
        clearProviderTimer();
      }
      ai = next;
      if (next) coding?.updateModels(next.models, route('coding').first);
    },
    business,
    businessSection,
    openEvidence: options.openSource ? open : undefined,
    technical,
    editElement,
    editPosition(next: typeof position) {
      // Local edits choose their target in the form.
      position = localOnly ? null : next;
      editTrigger();
    },
    onReadFinding(read: NonNullable<typeof readFinding>) {
      readFinding = read;
    },
    targetRow,
    followup,
    /** Adds a question for the developer to review and send. */
    prepareQuestion(question: string, target: typeof tested) {
      const next = (followupInput.value ? followupInput.value + '\n' : '') + question;
      if (next.length <= followupInput.maxLength) {
        followupInput.value = next;
        tested = target;
        renderFollowups();
      }
      followupInput.focus({ preventScroll: true });
    },
    component,
    placeComponent(showOverview: boolean): void {
      if (showOverview && component.parentElement !== details) overview.after(component);
      if (!showOverview && component.parentElement === details) card.before(component);
    },
    getLanguage: () => language,
  };
}
