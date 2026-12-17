import { setIcon, type createInspectionPanel } from './inspection-panel.js';
import { label, type DisplayLanguage, type Label } from './inspection-strings.js';
import { createIdeWindow } from './ide-window.js';
import { ideStyles } from './ide-styles.js';

type Tab = 'overview' | 'source' | 'qa' | 'chat' | 'settings';
type Icon = Parameters<typeof setIcon>[1];

export function createIdePanel(
  panel: HTMLElement,
  body: HTMLElement,
  content: ReturnType<typeof createInspectionPanel>,
  elements: {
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
  const frame = createIdeWindow(panel, title, notice);
  const role = make(top, 'div', 'ide-role');
  role.setAttribute('role', 'group');
  const layout = make(top, 'div', 'ide-layout');
  const nav = make(panel, 'div', 'ide-tabs');
  const footer = make(panel, 'div', 'ide-footer');
  const ai = make(footer, 'button', 'ide-ai');
  const noCases = make(body, 'p', 'ide-empty');
  const noChat = make(body, 'p', 'ide-empty');
  const settings = make(content.more, 'button', 'ide-reset');
  const control = (parent: HTMLElement, fn: () => void) => {
    const button = make(parent, 'button', '');
    button.type = 'button';
    button.addEventListener('click', fn);
    return button;
  };
  let active = false;
  let current: Tab = frame.tester ? 'qa' : 'overview';
  let last: Tab = current;
  let language: DisplayLanguage = 'en';
  const t = (key: Label) => label(language, key);
  function show(tab: Tab) {
    if (tab !== 'settings' && (tab === 'qa') !== frame.tester) return;
    if (tab !== 'settings') last = tab;
    current = tab;
    body.scrollTop = 0;
    if (tab === 'source') content.technical.open = true;
    if (tab === 'settings') content.more.open = true;
    render();
  }
  const developer = control(role, () => {
    frame.setTester(false);
    show('overview');
  });
  developer.textContent = 'Developer';
  const tester = control(role, () => {
    frame.setTester(true);
    show('qa');
  });
  tester.textContent = 'Tester';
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
      ['source', 'ideSource'],
      ['qa', 'ideQA'],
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
        panel.prepend(top, header, nav);
        top.append(close);
        footer.append(toggle);
        content.more.prepend(content.moreHeading, aiLine, providerControls, content.targetRow);
        content.technical.open = current === 'source';
        content.more.open = current === 'settings';
      } else {
        frame.stop();
        frame.restore();
        body.prepend(header);
        actions.append(close);
        tools.append(toggle);
        content.component.before(aiLine, providerControls, content.targetRow);
      }
    }
    if (!active) return;
    if (toggle.parentElement !== footer) footer.append(toggle);
    if (selected !== previous && frame.state === 'min') frame.restore();
    panel.dataset['tab'] = current;
    panel.dataset['mode'] = frame.tester ? 'tester' : 'developer';
    frame.fit();
    frame.handles(t('ideResize'));
    if (selected !== previous) {
      previous = selected;
      body.scrollTop = 0;
    }
    icon(title, 'move', 'DevAnalyst', true);
    title.setAttribute('aria-label', t('movePanel'));
    title.title = t('movePanel');
    role.setAttribute('aria-label', t('ideRole'));
    pressed(tester, frame.tester);
    pressed(developer, !frame.tester);
    for (const { key, button } of docks) {
      icon(button, key, t(key === 'left' ? 'ideLeft' : key === 'right' ? 'ideRight' : 'ideFloat'));
      pressed(button, frame.dock === key && frame.state === 'normal');
    }
    for (const { key, name, button } of tabs) {
      button.hidden = (key === 'qa') !== frame.tester;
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
    get active() {
      return active;
    },
    get overview() {
      return current === 'overview';
    },
    get tester() {
      return active && frame.tester;
    },
    get qa() {
      return active && frame.tester && current === 'qa' ? ('tester' as const) : undefined;
    },
    refresh() {
      if (!active) return;
      const status = window.__DEVANALYST_BRIDGE__?.getSnapshot().ai;
      const name = status?.routing?.active === 'codex' ? 'Codex' : 'Claude';
      const state = status?.state ?? 'off';
      ai.dataset['state'] = state;
      ai.textContent =
        state === 'off'
          ? t('aiStatusOff')
          : name + (status?.routing?.selection === 'auto' ? ' · Auto' : '');
      ai.title = aiLine.textContent || t('ideSettings');
      ai.setAttribute('aria-label', ai.textContent + ' · ' + ai.title);
      noCases.hidden = current !== 'qa' || !content.component.hidden;
      noCases.textContent = t('ideNoQA');
      noChat.hidden = current !== 'chat' || !content.followup.hidden;
      noChat.textContent = ai.title;
      if (current === 'source') content.technical.open = true;
    },
    close() {
      if (active) tools.append(toggle);
      current = last = frame.tester ? 'qa' : 'overview';
      frame.stop();
      frame.restore();
      previous = null;
    },
  };
}
