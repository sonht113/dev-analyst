import type {
  ModelSettings,
  ModelTask,
  ProviderName,
  TaskChoices,
  TaskModelMenu,
} from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';

export interface ModelMenu {
  providers: readonly TaskModelMenu[];
  background: boolean;
  coding: boolean;
}
export interface ModelControls {
  menu: ModelMenu;
  apply: (settings: ModelSettings) => boolean;
}
const tasks: readonly ModelTask[] = ['translate', 'background', 'explain', 'chat', 'qa', 'coding'];
const defaults: TaskChoices = {
  translate: 0,
  background: 0,
  explain: 0,
  chat: 0,
  qa: 0,
  coding: 0,
};

export function validModelSettings(value: unknown, menu?: ModelMenu): value is ModelSettings {
  if (
    !menu ||
    !value ||
    typeof value !== 'object' ||
    !('revision' in value) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0
  )
    return false;
  for (const [key, choices] of Object.entries(value)) {
    if (key === 'revision') continue;
    const entry = menu.providers.find((item) => item.provider === key);
    if (
      !entry ||
      !choices ||
      typeof choices !== 'object' ||
      Object.keys(choices).length !== tasks.length
    )
      return false;
    for (const task of tasks) {
      const index: unknown = Object.getOwnPropertyDescriptor(choices, task)?.value;
      if (typeof index !== 'number' || !Number.isInteger(index) || !entry.choices[task][index])
        return false;
    }
  }
  return true;
}

const strings = {
  vi: {
    title: 'Model theo tác vụ',
    translate: 'Dịch văn bản',
    background: 'Phân tích nền',
    explain: 'Phân tích chuyên sâu',
    chat: 'Chat',
    qa: 'Tạo test case',
    coding: 'Sửa mã nguồn',
    hint: 'Áp dụng cho mọi tab trên dev server này đến khi khởi động lại.',
    reset: 'Mặc định dự án',
    save: 'Áp dụng',
    saved: 'Đã áp dụng',
    failed: 'Chưa lưu được. Hãy thử lại.',
    pending: 'Đang lưu…',
    conflict: 'Tab khác đã cập nhật lựa chọn.',
  },
  en: {
    title: 'Models by task',
    translate: 'Translation',
    background: 'Background analysis',
    explain: 'Deep analysis',
    chat: 'Chat',
    qa: 'Draft test cases',
    coding: 'Source edits',
    hint: 'Applies to all tabs on this dev server until it restarts.',
    reset: 'Project defaults',
    save: 'Apply',
    saved: 'Applied',
    failed: 'Could not save. Try again.',
    pending: 'Saving…',
    conflict: 'Another tab updated the choices.',
  },
  ja: {
    title: 'タスク別モデル',
    translate: '翻訳',
    background: 'バックグラウンド分析',
    explain: '詳細分析',
    chat: 'チャット',
    qa: 'テストケース作成',
    coding: 'ソース編集',
    hint: '開発サーバーの再起動まで、すべてのタブに適用されます。',
    reset: 'プロジェクトの初期値',
    save: '適用',
    saved: '適用しました',
    failed: '保存できませんでした。再試行してください。',
    pending: '保存中…',
    conflict: '別のタブで設定が変更されました。',
  },
};

export function createModelSettings(parent: HTMLElement, controls: ModelControls) {
  const { menu } = controls;
  function add<K extends keyof HTMLElementTagNameMap>(owner: HTMLElement, tag: K) {
    const element = document.createElement(tag);
    owner.append(element);
    return element;
  }
  const root = add(parent, 'section');
  parent.querySelector('summary')?.after(root);
  root.className = 'task-models';
  const header = add(root, 'div');
  const title = add(header, 'strong');
  const tabs = add(header, 'div');
  const rows = add(root, 'div');
  const hint = add(root, 'p');
  const footer = add(root, 'div');
  const status = add(footer, 'span');
  status.setAttribute('role', 'status');
  const reset = add(footer, 'button'),
    apply = add(footer, 'button');
  reset.type = apply.type = 'button';
  let selected: ProviderName | undefined;
  let current: ModelSettings = { revision: 0 };
  let draft: ModelSettings = { revision: 0 };
  let pending = false,
    connected = false;
  let timer: number | undefined;
  let t: (typeof strings)[DisplayLanguage] = strings.en;
  let language: DisplayLanguage | undefined;
  function different(a: ModelSettings, b: ModelSettings) {
    return menu.providers.some(({ provider }) =>
      tasks.some((task) => (a[provider]?.[task] ?? 0) !== (b[provider]?.[task] ?? 0)),
    );
  }
  const panels = menu.providers.map(({ provider, choices }) => {
    const tab = add(tabs, 'button');
    tab.type = 'button';
    tab.textContent = provider === 'claude' ? 'Claude Code' : 'Codex';
    tab.dataset['provider'] = provider;
    tab.onclick = () => {
      selected = provider;
      paint();
    };
    const panel = add(rows, 'div');
    const fields = tasks
      .filter((task) =>
        task === 'background' ? menu.background : task === 'coding' ? menu.coding : true,
      )
      .map((task) => {
        const label = add(panel, 'label');
        const caption = add(label, 'span');
        const select = add(label, 'select');
        select.dataset['task'] = task;
        for (const model of choices[task]) select.add(new Option(model, model));
        select.onchange = () => {
          draft[provider] = { ...defaults, ...draft[provider], [task]: select.selectedIndex };
          status.textContent = '';
          paint();
        };
        return { task, select, caption };
      });
    return { provider, tab, panel, fields };
  });
  function paint() {
    title.textContent = t.title;
    root.setAttribute('aria-label', t.title);
    hint.textContent = t.hint;
    reset.textContent = t.reset;
    apply.textContent = t.save;
    apply.disabled = !connected || pending || !different(current, draft);
    reset.disabled = pending || !different(draft, { revision: 0 });
    for (const { provider, tab, panel, fields } of panels) {
      tab.setAttribute('aria-pressed', String(provider === selected));
      panel.hidden = provider !== selected;
      for (const { task, select, caption } of fields) {
        caption.textContent = t[task];
        select.setAttribute('aria-label', t[task]);
        select.disabled = pending;
        select.selectedIndex = draft[provider]?.[task] ?? 0;
      }
    }
  }
  reset.onclick = () => {
    draft = { revision: current.revision };
    status.textContent = '';
    paint();
  };
  function failed() {
    pending = false;
    status.textContent = t.failed;
    paint();
  }
  apply.onclick = () => {
    if (!controls.apply(draft)) return failed();
    pending = true;
    status.textContent = t.pending;
    timer = window.setTimeout(failed, 3500);
    paint();
  };
  return (
    locale: DisplayLanguage,
    settings: ModelSettings | undefined,
    online: boolean,
    active?: ProviderName,
  ) => {
    const next = settings ?? { revision: 0 };
    if (language === locale && connected === online && current.revision === next.revision) return;
    t = strings[locale];
    language = locale;
    connected = online;
    selected ??= active ?? menu.providers[0]?.provider;
    if (online && current.revision !== next.revision) {
      clearTimeout(timer);
      status.textContent =
        pending && !different(next, draft) ? t.saved : different(current, draft) ? t.conflict : '';
      current = next;
      draft = { ...next };
      pending = false;
    }
    paint();
  };
}
