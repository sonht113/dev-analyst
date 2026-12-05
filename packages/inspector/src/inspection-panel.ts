import type { InspectorItem, SourceReference } from '@sonht113/core';
import type { ElementMetadata } from './metadata.js';
import {
  FOLLOWUP_LIMIT,
  FOLLOWUP_QUESTION_MAX_LENGTH,
  type AskResult,
  type InspectionSnapshot,
  type InspectionLane,
} from './inspection-client.js';
import { glossaryTranslation } from './glossary.js';
import { label, type DisplayLanguage, type Label } from './inspection-strings.js';
interface FlowSection {
  readonly key: 'visibility' | 'value' | 'interaction';
  readonly empty: Label;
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
      empty: 'noVisibility',
      items: unique.filter((item) => item.group === 'visibility'),
    },
    { key: 'value', empty: 'noValue', items: unique.filter((item) => item.group === 'value') },
    {
      key: 'interaction',
      empty: 'noInteraction',
      items: ['handler', 'disabled', 'navigation', 'api', 'state', 'effect'].flatMap((group) =>
        unique.filter((item) => item.group === group),
      ),
    },
  ];
}

function flowText(item: InspectorItem, language: DisplayLanguage): string {
  const branches: Record<string, Label> = {
    truthy: 'truthy',
    falsy: 'falsy',
    nullish: 'nullish',
    'non-nullish': 'nonNullish',
    iteration: 'iteration',
  };
  const colon = item.title.indexOf(': ');
  const branch = branches[item.title.slice(0, colon)];
  const title =
    item.group === 'visibility' && branch
      ? `${label(language, branch)}: ${item.title.slice(colon + 2)}`
      : item.title;
  const guards = item.description.split('\nGuards: ')[1];
  return `${title}${guards ? `\n${label(language, 'guards')}: ${guards}` : ''}`;
}

export function createInspectionPanel(
  parent: HTMLElement,
  originalNode: HTMLElement,
  options: {
    openSource?: (source: SourceReference, revision?: string) => Promise<string>;
    language: DisplayLanguage;
    theme: 'system' | 'light' | 'dark';
    mode: () => void;
    preferences: (language: DisplayLanguage, theme: 'system' | 'light' | 'dark') => void;
    copy: (text: string) => void;
    /** Explicit, user-initiated follow-up; never called by hover or rendering. */
    ask?: (question: string) => AskResult;
  },
) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, container: Node = parent) => {
    const node = document.createElement(tag);
    container.appendChild(node);
    return node;
  };
  let language = options.language,
    theme = options.theme,
    metadata: ElementMetadata | null = null,
    snapshot: InspectionSnapshot | null = null,
    expanded = false,
    selectedElement = '',
    stamp = '';
  const editorNotice = make('div');
  editorNotice.setAttribute('role', 'status');
  editorNotice.setAttribute('aria-label', 'Editor navigation');
  const openOrigin = make('button');
  openOrigin.type = 'button';
  openOrigin.textContent = 'Open source in editor';
  openOrigin.hidden = !options.openSource;
  const open = async (reference: SourceReference): Promise<void> => {
    editorNotice.textContent = 'Opening editor…';
    try {
      editorNotice.textContent =
        (await options.openSource?.(
          reference,
          metadata?.mapping.status === 'VERIFIED' &&
            metadata.mapping.source?.file === reference.file
            ? metadata.mapping.revision
            : undefined,
        )) ?? 'Editor navigation unavailable.';
    } catch {
      editorNotice.textContent = 'Editor navigation failed. Reconnect and retry.';
    }
  };
  openOrigin.addEventListener('click', () => {
    if (metadata?.mapping.status === 'VERIFIED' && metadata.mapping.source)
      void open(metadata.mapping.source);
  });
  const controls = make('div');
  controls.className = 'inspection-controls';
  const mode = make('button', controls);
  mode.type = 'button';
  mode.addEventListener('click', options.mode);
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
  const originalSection = make('section');
  originalSection.className = 'translation-card';
  const originalHeading = make('h3', originalSection);
  originalSection.append(originalNode);
  originalNode.setAttribute('lang', 'ja');
  const translationSection = make('section');
  translationSection.className = 'translation-card vietnamese';
  const translationHeading = make('h3', translationSection),
    translation = make('p', translationSection);
  translation.setAttribute('lang', 'vi');
  translation.dataset['testid'] = 'translation-text';
  const translationStatus = make('p', translationSection);
  translationStatus.className = 'cache-chip';
  translationStatus.dataset['testid'] = 'translation-status';
  const copyRow = make('div');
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
  const analysisStatus = make('p');
  analysisStatus.className = 'cache-chip';
  analysisStatus.dataset['testid'] = 'analysis-status';
  const deep = make('div');
  deep.className = 'analysis-content';
  const flowHeading = make('h3', deep);
  const flow = make('div', deep);
  flow.className = 'flow-summary';
  const explanation = make('p', deep);
  explanation.className = 'source-notice';
  const observed = make('p', deep);
  observed.className = 'source-notice';
  // Plain containers: no extra landmark or <form> is added to the host's accessibility tree.
  const followup = make('div', deep);
  followup.className = 'followup';
  followup.hidden = !options.ask;
  const followupHeading = make('h3', followup);
  const followupLog = make('ol', followup);
  followupLog.className = 'followup-log';
  followupLog.setAttribute('aria-live', 'polite');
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
    const result = options.ask(followupInput.value);
    followupMessage = askMessages[result] ?? null;
    if (result === 'SENT') followupInput.value = '';
    refresh();
    followupInput.focus({ preventScroll: true });
  }
  followupSend.addEventListener('click', submitFollowup);
  followupInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submitFollowup();
    }
  });
  const technical = make('details', deep);
  technical.className = 'technical-details';
  const technicalHeading = make('summary', technical);
  const filters = make('div', technical);
  filters.className = 'inspection-filters';
  const search = make('input', filters);
  search.type = 'search';
  search.maxLength = 128;
  const confidence = make('select', filters);
  for (const value of ['all', 'VERIFIED', 'INFERRED', 'UNKNOWN']) {
    const option = make('option', confidence);
    option.value = value;
  }
  const cards = make('div', technical);
  cards.className = 'finding-sections';
  const empty = make('p', deep);
  empty.className = 'empty-evidence';
  search.addEventListener('input', renderItems);
  confidence.addEventListener('change', renderItems);
  const metadataDetails = make('details', technical);
  metadataDetails.className = 'advanced-metadata';
  const metadataSummary = make('summary', metadataDetails),
    metadataText = make('pre', metadataDetails);
  function set(node: HTMLElement, value: string): void {
    if (node.textContent !== value) node.textContent = value;
  }
  function translatedText(): string {
    return snapshot?.translation.state === 'READY'
      ? snapshot.translation.items
          .filter((item) => item.group === 'translation')
          .map((item) => item.description)
          .join('\n')
      : snapshot?.translation.state === 'STALE' && snapshot.translation.items.length
        ? snapshot.translation.items.map((item) => item.description).join('\n')
        : (glossaryTranslation(originalNode.textContent ?? '') ?? '');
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
  function status(lane: InspectionLane | undefined): string {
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
      return `${label(language, 'unavailable')} · ${lane.error ?? 'UNKNOWN'}`;
    if (lane.state === 'NOT_ANALYZED')
      return lane.error === 'EXPAND_TO_TRANSLATE'
        ? label(language, 'noTranslation')
        : label(language, 'waiting');
    return `${label(language, lane.cache === 'fresh' ? 'fresh' : lane.cache === 'stale' ? 'stale' : 'miss')}${lane.completion === 'partial' ? ' · ' + label(language, 'partial') : ''}${lane.limited ? ' · ' + label(language, 'more') : ''}`;
  }
  function evidence(
    container: HTMLElement,
    reference: SourceReference,
    code: string,
    id: string,
  ): void {
    const link = make('a', container);
    link.href = '#devanalyst-evidence-' + id;
    link.className = 'source-link';
    link.dataset['evidenceId'] = id;
    const position = reference.start
      ? `${reference.start.line}:${reference.start.column}`
      : 'UNKNOWN';
    link.textContent = `${reference.file}:${position}`;
    link.title = label(language, 'evidence');
    link.setAttribute('aria-expanded', 'false');
    const pre = make('pre', container);
    pre.id = 'devanalyst-evidence-' + id;
    pre.className = 'source-code';
    pre.tabIndex = 0;
    pre.hidden = true;
    pre.textContent = code || label(language, 'none');
    link.setAttribute('aria-controls', pre.id);
    link.addEventListener('click', (event) => {
      event.preventDefault();
      pre.hidden = !pre.hidden;
      link.setAttribute('aria-expanded', String(!pre.hidden));
    });
    if (options.openSource && reference.start) {
      const editor = make('button', container);
      editor.type = 'button';
      editor.textContent = label(language, 'openEditor');
      editor.addEventListener('click', () => {
        void open(reference);
      });
    }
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
    set(followupSend, label(language, 'followupSend'));
    set(followupNotice, label(language, 'followupNotice'));
    const blocked = followupState();
    followupInput.disabled = blocked === 'followupNoSelection' || blocked === 'aiDisabled';
    followupSend.disabled = blocked !== null;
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
      if (turn.lane.state !== 'READY' || !turn.lane.items.length) {
        const pendingText = make('p', entry);
        pendingText.className = 'empty-evidence';
        pendingText.textContent = followupError(turn.lane);
        continue;
      }
      for (const item of turn.lane.items) {
        const answer = make('div', entry);
        answer.className = 'followup-answer';
        answer.lang = 'vi';
        const badge = make('span', answer);
        badge.className = 'confidence ' + item.confidence.toLowerCase();
        badge.textContent = item.confidence;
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
    cards.replaceChildren();
    const items = [...(snapshot?.ai.items ?? []), ...(snapshot?.analysis.items ?? [])];
    const openedFlow = new Set(
      [...flow.querySelectorAll<HTMLDetailsElement>('details[open]')].map(
        (node) => node.dataset['flowId'],
      ),
    );
    flow.replaceChildren();
    for (const section of flowSections(snapshot?.analysis.items ?? [])) {
      const container = make('section', flow);
      container.dataset['flow'] = section.key;
      const heading = make('h4', container);
      heading.textContent = label(language, section.key);
      if (!section.items.length) {
        const message = make('p', container);
        message.className = 'empty-evidence';
        message.textContent =
          snapshot?.analysis.state === 'READY'
            ? label(language, section.empty)
            : status(snapshot?.analysis);
      }
      for (const item of section.items.slice(0, section.key === 'interaction' ? 6 : 3)) {
        const entry = make('div', container);
        entry.className = 'flow-step';
        const body = make('p', entry);
        body.textContent = `${section.key === 'interaction' ? label(language, item.group) + ': ' : ''}${flowText(item, language)}`;
        const badge = make('span', entry);
        badge.className = 'confidence ' + item.confidence.toLowerCase();
        badge.textContent = item.confidence;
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
        time.textContent = `${item.cacheStatus} · ${new Date(item.analyzedAt).toLocaleTimeString(language)}`;
      }
      if (section.items.length > (section.key === 'interaction' ? 6 : 3)) {
        const more = make('p', container);
        more.textContent = label(language, 'flowMore');
      }
    }
    const aiSummary = snapshot?.ai.items.find((item) => item.group === 'purpose');
    if (aiSummary) {
      const ai = make('p', flow);
      ai.className = 'flow-explanation';
      ai.lang = 'vi';
      ai.textContent = `${aiSummary.confidence} · ${aiSummary.description.slice(0, 600)}${aiSummary.description.length > 600 ? '… ' + label(language, 'flowMore') : ''}`;
    }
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
      if (!items.some((item) => item.group === group)) continue;
      const section = make('section', cards);
      section.className = 'finding-group';
      section.dataset['group'] = group;
      const heading = make('h3', section);
      heading.textContent = label(language, group);
      const selected = items.filter(
        (item) =>
          item.group === group &&
          (confidence.value === 'all' || item.confidence === confidence.value) &&
          (!['handler', 'call'].includes(group) ||
            !search.value ||
            `${item.title} ${item.description} ${item.evidence?.source.file ?? ''} ${item.trace.map((source) => source.file).join(' ')}`
              .toLocaleLowerCase()
              .includes(search.value.toLocaleLowerCase())),
      );
      if (!selected.length) {
        const missing = make('p', section);
        missing.className = 'empty-evidence';
        missing.textContent = `UNKNOWN · ${label(language, 'none')}`;
        continue;
      }
      for (const item of selected) {
        const article = make('article', section);
        article.className = 'finding';
        const title = make('strong', article);
        title.textContent = item.title;
        const badge = make('span', article);
        badge.className = 'confidence ' + item.confidence.toLowerCase();
        badge.textContent = item.confidence;
        const body = make('p', article);
        body.textContent = item.description;
        if (item.evidence) evidence(article, item.evidence.source, item.evidence.code, item.id);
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
              item.id + '-' + sourceIndex,
            );
          }
        }
        const time = make('small', article);
        time.className = 'finding-time';
        time.textContent = `${item.cacheStatus} · ${new Date(item.analyzedAt).toLocaleTimeString(language)} · ${label(language, 'terms')}`;
      }
    }
    for (const link of deep.querySelectorAll<HTMLAnchorElement>('a[data-evidence-id]'))
      if (opened.has(link.dataset['evidenceId'] ?? '')) {
        link.setAttribute('aria-expanded', 'true');
        const code = link.nextElementSibling;
        if (code instanceof HTMLElement) code.hidden = false;
      }
    if (focusedId)
      deep
        .querySelector<HTMLAnchorElement>(`a[data-evidence-id="${CSS.escape(focusedId)}"]`)
        ?.focus({ preventScroll: true });
    if (focusedFlow)
      flow
        .querySelector<HTMLElement>(`summary[data-flow-focus="${CSS.escape(focusedFlow)}"]`)
        ?.focus({ preventScroll: true });
    empty.hidden = items.length > 0;
    empty.textContent =
      metadata?.mapping.status === 'VERIFIED'
        ? label(language, 'waiting')
        : label(language, 'noSource');
  }
  function refresh(): void {
    set(flowHeading, label(language, 'flow'));
    set(technicalHeading, label(language, 'technical'));
    set(openOrigin, label(language, 'openSource'));
    editorNotice.setAttribute('aria-label', label(language, 'editorNavigation'));
    openOrigin.disabled =
      metadata?.mapping.status !== 'VERIFIED' || !metadata.mapping.source?.start;
    parent.lang = language;
    set(mode, label(language, expanded ? 'compact' : 'expanded'));
    mode.setAttribute('aria-expanded', String(expanded));
    languageSelect.setAttribute('aria-label', label(language, 'language'));
    themeSelect.setAttribute('aria-label', label(language, 'theme'));
    for (const option of themeSelect.options)
      option.textContent = label(
        language,
        option.value === 'dark' ? 'dark' : option.value === 'light' ? 'light' : 'system',
      );
    for (const option of confidence.options)
      option.textContent = option.value === 'all' ? label(language, 'all') : option.value;
    confidence.setAttribute('aria-label', label(language, 'all'));
    search.placeholder = label(language, 'filter');
    search.setAttribute('aria-label', label(language, 'filter'));
    set(originalHeading, label(language, 'original'));
    set(translationHeading, label(language, 'translation'));
    const translated = translatedText();
    set(
      translation,
      translated || label(language, metadata?.redacted ? 'private' : 'noTranslation'),
    );
    set(
      translationStatus,
      translated && (!snapshot || !snapshot.translation.items.length)
        ? `UNKNOWN · ${label(language, 'glossary')}`
        : `${snapshot?.translation.items[0]?.confidence ?? 'UNKNOWN'} · ${status(snapshot?.translation)}`,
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
    set(
      analysisStatus,
      `${status(snapshot?.analysis)} · ${label(language, 'ai')}: ${status(snapshot?.ai)}`,
    );
    set(explanation, label(language, 'sourceOnly'));
    set(observed, label(language, 'observedDisabled'));
    observed.hidden =
      !metadata ||
      (!('disabled' in metadata.attributes) && metadata.attributes['aria-disabled'] !== 'true');
    set(metadataSummary, label(language, 'metadata'));
    set(metadataText, metadata ? JSON.stringify(metadata, null, 2) : '');
    deep.hidden = !expanded;
    controls.inert = false;
    renderItems();
    renderFollowups();
  }
  return {
    update(
      next: ElementMetadata | null,
      nextSnapshot: InspectionSnapshot | null,
      isExpanded: boolean,
      interactive: boolean,
    ): void {
      metadata = next;
      const element = next?.mapping.status === 'VERIFIED' ? next.mapping.elementId : '';
      if (element !== selectedElement) {
        technical.open = false;
        search.value = '';
        confidence.value = 'all';
        followupInput.value = '';
        followupMessage = null;
        selectedElement = element;
      }
      snapshot = nextSnapshot;
      expanded = isExpanded;
      const key = [
        selectedElement,
        snapshot?.requestId,
        metadata?.mapping.status,
        metadata?.mapping.status === 'VERIFIED' ? metadata.mapping.revision : '',
        metadata?.text,
        metadata?.attributes['disabled'],
        metadata?.attributes['aria-disabled'],
        snapshot?.version,
        expanded,
        interactive,
        language,
        theme,
      ].join('|');
      openOrigin.inert = !interactive;
      controls.inert = !interactive;
      copyRow.inert = !interactive;
      deep.inert = !interactive;
      if (key === stamp) return;
      stamp = key;
      refresh();
      controls.inert = !interactive;
    },
    getLanguage: () => language,
  };
}
