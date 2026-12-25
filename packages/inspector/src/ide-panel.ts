import type { SourceReference } from '@devanalyst/core';
import { setIcon, type createInspectionPanel } from './inspection-panel.js';
import { label, type DisplayLanguage, type Label } from './inspection-strings.js';
import { createBusinessFlow } from './business-flow.js';
import { createSourcePanel } from './source-panel.js';
import { createTestsPanel } from './tests-panel.js';
import { createIdeWindow } from './ide-window.js';
import { privateElement } from './metadata.js';
import { resolveControl, resolveElementSource } from './mapping-runtime.js';
import { ideStyles } from './ide-styles.js';

type Tab = 'overview' | 'business' | 'source' | 'tests' | 'chat' | 'settings';
type Icon = Parameters<typeof setIcon>[1];

export function createIdePanel(
  panel: HTMLElement,
  body: HTMLElement,
  content: ReturnType<typeof createInspectionPanel>,
  elements: {
    hint: HTMLElement;
    inspect: (element: Element) => void;
    openChat: () => void;
    header: HTMLElement;
    actions: HTMLElement;
    close: HTMLButtonElement;
    aiLine: HTMLElement;
    providerControls: HTMLElement;
    tools: HTMLElement;
    toggle: HTMLButtonElement;
  },
  render: () => void,
  notice: () => void,
  previewStep?: Parameters<typeof createBusinessFlow>[3],
  testTargets?: Parameters<typeof createTestsPanel>[1],
) {
  const { header, actions, close, aiLine, providerControls, tools, toggle } = elements;
  function make<K extends keyof HTMLElementTagNameMap>(
    parent: HTMLElement,
    tag: K,
    className: string,
  ) {
    const el = document.createElement(tag);
    el.className = className;
    parent.append(el);
    return el;
  }
  const style = make(panel, 'style', '');
  style.textContent = ideStyles;
  panel.classList.add('ide-preview');
  const top = make(panel, 'div', 'ide-top');
  const title = make(top, 'button', 'ide-title');
  title.type = 'button';
  const frame = createIdeWindow(panel, title, notice, (width) => {
    flow.resize(width);
    reader.resize(width);
  });
  const layout = make(top, 'div', 'ide-layout');
  const nav = make(panel, 'div', 'ide-tabs');
  const footer = make(panel, 'div', 'ide-footer');
  const ai = make(footer, 'button', 'ide-ai');
  const noChat = make(body, 'p', 'ide-empty');
  const settings = make(content.more, 'button', 'ide-reset');
  const control = (parent: HTMLElement, fn: () => void) => {
    const button = make(parent, 'button', '');
    button.type = 'button';
    button.addEventListener('click', fn);
    return button;
  };
  let active = false;
  let current: Tab = 'overview';
  let last: Tab = current;
  let language: DisplayLanguage = 'en';
  const t = (key: Label) => label(language, key);
  const scrollByTab = new Map<Tab, number>();
  function show(tab: Tab) {
    scrollByTab.set(current, body.scrollTop);
    if (tab !== 'settings') last = tab;
    if (current === 'source' && tab !== 'source') reader.invalidate();
    if (current === 'tests' && tab !== 'tests') tests.leave();
    current = tab;
    if (tab === 'source') content.technical.open = true;
    if (tab === 'settings') content.more.open = true;
    render();
    body.scrollTop = scrollByTab.get(current) ?? 0;
  }
  // Preserve the exact text/icon selection. Offer only mapped native controls,
  // and recheck ownership and privacy when the user follows a shortcut.
  const related = make(panel, 'div', 'ide-related');
  function relatedTarget(kind: 'button' | 'form' | 'select') {
    if (!active || !previous?.isConnected || privateElement(previous)) return null;
    if (kind === 'select') {
      const root = resolveControl(previous);
      return root && !privateElement(root) ? root : null;
    }
    const button = previous.closest('button');
    if (!button) return null;
    const target = kind === 'button' ? button : button.type === 'submit' ? button.form : null;
    if (!target || target === previous || !target.contains(button) || privateElement(target))
      return null;
    return resolveElementSource(target).status === 'VERIFIED' ? target : null;
  }
  const shortcuts = (['button', 'form', 'select'] as const).map((kind) => {
    const button = control(related, () => {
      const target = relatedTarget(kind);
      if (target) elements.inspect(target);
    });
    button.dataset['inspect'] = kind;
    return { kind, button };
  });
  const compactSettings = make(body, 'div', 'quick-settings');
  compactSettings.hidden = true;
  elements.hint.after(compactSettings);
  compactSettings.append(aiLine, providerControls, content.targetRow);
  const config = control(actions, () => {
    compactSettings.hidden = !compactSettings.hidden;
    config.setAttribute('aria-expanded', String(!compactSettings.hidden));
  });
  config.className = 'quick-config';
  const chat = control(actions, () => {
    elements.openChat();
    show('chat');
    content.followup.querySelector('textarea')?.focus({ preventScroll: true });
  });
  chat.className = 'quick-chat';
  const sourceButton = document.createElement('button');
  sourceButton.type = 'button';
  sourceButton.className = 'quick-file';
  let source: SourceReference | null = null;
  const verified = document.createElement('span');
  verified.className = 'jsx-verified';
  const fileText = document.createElement('span');
  sourceButton.addEventListener('click', () => {
    if (source) void content.openEvidence?.(source);
  });
  close.before(chat, config);
  const docks = (['left', 'float', 'right'] as const).map((key) => {
    const button = control(layout, () => {
      frame.position(key);
      render();
    });
    return { key, button };
  });
  const min = control(top, () => {
    frame.toggle('min');
    render();
  });
  const max = control(top, () => {
    frame.toggle('max');
    render();
  });
  const flow = createBusinessFlow(
    content.business,
    content.openEvidence,
    () => {
      frame.toggle('max');
      render();
    },
    previewStep,
    notice,
  );
  // Persist only the disclosure preference, never the selection or its evidence.
  const businessAiKey = 'devanalyst.business.ai.open';
  try {
    content.businessSection.open = sessionStorage.getItem(businessAiKey) === '1';
  } catch {
    notice();
  }
  content.businessSection.addEventListener('toggle', () => {
    try {
      sessionStorage.setItem(businessAiKey, content.businessSection.open ? '1' : '0');
    } catch {
      notice();
    }
  });
  const reader = createSourcePanel(content, previewStep, notice);
  const tests = createTestsPanel(body, testTargets, content.openEvidence, (question) => {
    elements.openChat();
    show('chat');
    const input = content.followup.querySelector('textarea');
    if (!input) return;
    const next = (input.value ? input.value + '\n' : '') + question;
    if (next.length <= input.maxLength) {
      input.value = next;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    input.focus({ preventScroll: true });
  });
  content.onReadFinding(reader.readFinding);
  const prefs = control(actions, () => show(current === 'settings' ? last : 'settings'));
  prefs.className = 'ide-prefs';
  actions.insertBefore(prefs, close);
  ai.type = 'button';
  ai.addEventListener('click', () => show('settings'));
  settings.type = 'button';
  settings.addEventListener('click', () => {
    frame.reset();
    render();
  });
  const tabs = (
    [
      ['overview', 'ideOverview'],
      ['business', 'ideBusiness'],
      ['source', 'ideSource'],
      ['tests', 'ideTests'],
      ['chat', 'ideChat'],
    ] as const
  ).map(([key, name]) => {
    const button = control(nav, () => show(key));
    return { key, name, button };
  });
  function icon(button: HTMLButtonElement, type: Icon, name: string, caption = false) {
    setIcon(button, type, name);
    if (caption) {
      let span = button.querySelector('span');
      if (!span) span = make(button, 'span', '');
      if (span.textContent !== name) span.textContent = name;
    }
  }
  function pressed(button: HTMLButtonElement, on: boolean) {
    button.setAttribute('aria-pressed', String(on));
  }
  function update(enabled: boolean, locale: DisplayLanguage, selected: Element | null) {
    language = locale;
    if (enabled !== active) {
      active = enabled;
      panel.classList.toggle('ide', active);
      panel.scrollTop = 0;
      if (active) {
        config.remove();
        chat.remove();
        compactSettings.hidden = true;
        panel.prepend(top, header, nav, related);
        top.append(close);
        footer.append(toggle);
        content.more.prepend(content.moreHeading, aiLine, providerControls, content.targetRow);
        content.technical.open = current === 'source';
        content.more.open = current === 'settings';
      } else {
        reader.reset();
        frame.stop();
        frame.restore();
        body.prepend(header);
        actions.append(close);
        tools.append(toggle);
        close.before(chat, config);
        compactSettings.append(aiLine, providerControls, content.targetRow);
      }
    }
    content.business.hidden = !active || current !== 'business';
    tests.section.hidden = !active || current !== 'tests';
    related.hidden = true;
    if (!active) return;
    if (toggle.parentElement !== footer) footer.append(toggle);
    if (selected !== previous && frame.state === 'min') frame.restore();
    panel.dataset['tab'] = current;
    if (selected !== previous) frame.avoid(selected);
    frame.fit();
    frame.handles(t('ideResize'));
    if (selected !== previous) {
      previous = selected;
      tests.reset();
      scrollByTab.clear();
      reader.reset();
      reader.standard();
      flow.reset();
      flow.section.open = true;
      body.scrollTop = 0;
    }
    if (current !== 'chat' && current !== 'settings') {
      for (const { kind, button } of shortcuts) {
        button.hidden = !relatedTarget(kind);
        if (button.hidden) continue;
        related.hidden = false;
        const text = t(
          kind === 'button' ? 'inspectButton' : kind === 'form' ? 'inspectForm' : 'inspectSelect',
        );
        if (button.textContent !== text) button.textContent = text;
      }
    }
    icon(title, 'move', 'DevAnalyst', true);
    title.setAttribute('aria-label', t('movePanel'));
    title.title = t('movePanel');
    for (const { key, button } of docks) {
      icon(button, key, t(key === 'left' ? 'ideLeft' : key === 'right' ? 'ideRight' : 'ideFloat'));
      pressed(button, frame.dock === key && frame.state === 'normal');
    }
    for (const { key, name, button } of tabs) {
      icon(button, key, t(name), true);
      pressed(button, key === current);
    }
    icon(
      min,
      frame.state === 'min' ? 'restore' : 'minimize',
      t(frame.state === 'min' ? 'ideRestore' : 'ideMin'),
    );
    icon(
      max,
      frame.state === 'max' ? 'restore' : 'maximize',
      t(frame.state === 'max' ? 'ideRestore' : 'ideMax'),
    );
    icon(prefs, 'settings', t('ideSettings'));
    pressed(prefs, current === 'settings');
    settings.textContent = t('ideReset');
  }
  let previous: Element | null = null;
  return {
    update,
    edit() {
      show('source');
      reader.quick();
      body.scrollTop = 0;
    },
    showSource(ref: SourceReference | null) {
      source = ref;
      if (!ref) return;
      const file = ref.file.split('/').at(-1) ?? ref.file;
      const position = ref.start
        ? ':' + ref.start.line + (active ? ':' + ref.start.column : '')
        : '';
      const full = ref.file + position;
      const link = content.openEvidence && ref.start ? sourceButton : fileText;
      if (link.parentElement !== elements.hint) elements.hint.replaceChildren(link);
      if (link.textContent !== file + position) link.textContent = file + position;
      const title = t(link === sourceButton ? 'openSource' : 'jsxOrigin') + ' · ' + full;
      if (link.title !== title) {
        link.title = title;
        if (link === sourceButton) link.setAttribute('aria-label', title);
      }
      if (active) {
        if (verified.parentElement !== elements.hint) elements.hint.append(verified);
        if (verified.textContent !== t('jsxVerified')) verified.textContent = t('jsxVerified');
        verified.title = t('jsxOrigin') + ' · ' + t('terms');
      } else if (verified.parentElement) verified.remove();
    },
    get active() {
      return active;
    },
    flow,
    tests,
    get testsTab() {
      return active && current === 'tests';
    },
    evidence: reader.render,
    escapeReader: reader.escape,
    checkReader: reader.checkSession,
    get sourceTab() {
      return active && current === 'source';
    },
    get business() {
      return active && current === 'business';
    },
    get overview() {
      return current === 'overview';
    },
    refresh() {
      const status = window.__DEVANALYST_BRIDGE__?.getSnapshot().ai;
      const name = status?.routing?.active === 'codex' ? 'Codex' : 'Claude';
      const state = status?.state ?? 'off';
      if (!active) {
        icon(config, 'settings', t('ideSettings'));
        config.title = t('ideSettings') + (aiLine.textContent ? ' · ' + aiLine.textContent : '');
        config.dataset['state'] = state;
        config.setAttribute('aria-expanded', String(!compactSettings.hidden));
        icon(chat, 'chat', t('ideChat'));
        chat.hidden = !source || state === 'off' || !source.start;
        return;
      }
      ai.dataset['state'] = state;
      ai.textContent =
        state === 'off'
          ? t('aiStatusOff')
          : (status?.routing?.switchable ? t('aiDefault') + ' · ' : '') +
            name +
            (status?.routing?.selection === 'auto' ? ' · Auto' : '');
      ai.title = aiLine.textContent || t('ideSettings');
      ai.setAttribute('aria-label', ai.textContent + ' · ' + ai.title);
      noChat.hidden = current !== 'chat' || !content.followup.hidden;
      noChat.textContent = ai.title;
      if (current === 'source') content.technical.open = true;
    },
    close() {
      tests.reset();
      compactSettings.hidden = true;
      reader.reset();
      reader.standard();
      flow.reset();
      scrollByTab.clear();
      if (active) tools.append(toggle);
      current = last = 'overview';
      frame.stop();
      frame.restore();
      previous = null;
    },
  };
}
