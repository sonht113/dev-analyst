import type {
  AiDestination,
  AiStatus,
  ModelSettings,
  ModelTask,
  ProviderName,
  TaskChoices,
  TaskModelMenu,
} from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';

export interface ModelMenu {
  providers: readonly TaskModelMenu[];
  defaults?: ModelSettings['providers'];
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

type Task = keyof NonNullable<ModelSettings['providers']>;
export const providerName = (name: ProviderName) => (name === 'claude' ? 'Claude Code' : 'Codex');
export function describeDestination(value?: AiDestination) {
  return value ? providerName(value.provider) + ' · ' + value.model : '';
}
export function validDestination(value: unknown): value is AiDestination | undefined {
  return (
    value === undefined ||
    (!!value &&
      typeof value === 'object' &&
      'provider' in value &&
      (value.provider === 'claude' || value.provider === 'codex') &&
      'model' in value &&
      typeof value.model === 'string' &&
      /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value.model))
  );
}
export function taskRoute(
  menu: ModelMenu | undefined,
  ai: Pick<AiStatus, 'routing' | 'models'> | undefined,
  task: Task,
  language: DisplayLanguage = 'en',
) {
  const route = ai?.routing;
  const automatic = task !== 'coding' && route?.selection === 'auto';
  const first =
    ai?.models?.providers?.[task] ??
    (route?.selection === 'auto' ? undefined : route?.active) ??
    menu?.providers[0]?.provider ??
    'claude';
  const order: ProviderName[] = [first];
  if (automatic) order.push(first === 'claude' ? 'codex' : 'claude');
  const current = order.find((name) => !route?.cooling?.includes(name)) ?? first;
  const text = order
    .map((provider) => {
      const model = menu?.providers.find((item) => item.provider === provider)?.choices[task][
        ai?.models?.[provider]?.[task] ?? 0
      ];
      const name = model ? describeDestination({ provider, model }) : providerName(provider);
      return automatic && route?.cooling?.includes(provider)
        ? name + ' (' + strings[language].paused + ')'
        : name;
    })
    .join(' → ');
  return { first, current, text, automatic };
}
export function chooseTask(settings: ModelSettings, task: Task, value: string): ModelSettings {
  const providers = { ...settings.providers };
  if (value === 'claude' || value === 'codex') providers[task] = value;
  else delete providers[task];
  return { ...settings, providers };
}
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
    if (key === 'providers') {
      if (
        !choices ||
        typeof choices !== 'object' ||
        Array.isArray(choices) ||
        Object.entries(choices).some(
          ([task, name]) =>
            !tasks.some((t) => t === task && t !== 'qa') ||
            !menu.providers.some((item) => item.provider === name),
        )
      )
        return false;
      continue;
    }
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
    providers: 'Nhà cung cấp theo tác vụ',
    inherit: 'Theo mặc định',
    auto: 'Tự chuyển khi được phép, trừ sửa mã.',
    quota: 'Hết hạn mức',
    paused: 'tạm dừng',
    rate: 'Giới hạn tốc độ',
    offline: 'Không khả dụng',
    check: 'Kiểm tra AI',
    switched: 'Đã tự chuyển',
    translate: 'Dịch văn bản',
    background: 'Phân tích nền',
    explain: 'Phân tích chuyên sâu',
    chat: 'Chat',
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
    providers: 'Providers by task',
    inherit: 'Use default',
    auto: 'Automatic fallback when allowed, except for edits.',
    quota: 'Quota exhausted',
    paused: 'paused',
    rate: 'Rate limited',
    offline: 'Unavailable',
    check: 'AI check',
    switched: 'Switched automatically',
    translate: 'Translation',
    background: 'Background analysis',
    explain: 'Deep analysis',
    chat: 'Chat',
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
    providers: 'タスク別プロバイダー',
    inherit: '既定を使用',
    auto: '許可された場合は自動切替。ソース編集は対象外です。',
    quota: '利用枠を消費',
    paused: '一時停止',
    rate: 'レート制限',
    offline: '利用不可',
    check: 'AI 確認',
    switched: '自動切替',
    translate: '翻訳',
    background: 'バックグラウンド分析',
    explain: '詳細分析',
    chat: 'チャット',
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

export function routeMessage(
  language: DisplayLanguage,
  notice: NonNullable<AiStatus['routing']>['notice'],
) {
  if (!notice) return '';
  const t = strings[language];
  const reason =
    notice.reason === 'AI_QUOTA_EXHAUSTED'
      ? t.quota
      : notice.reason === 'AI_RATE_LIMITED'
        ? t.rate
        : t.offline;
  return [
    t.switched,
    notice.task === 'qa' ? 'AI' : t[notice.task],
    providerName(notice.from) + ' → ' + providerName(notice.to),
    reason,
  ].join(' · ');
}
export function providerChoices(
  select: HTMLSelectElement,
  language: DisplayLanguage,
  menu: ModelMenu,
  value?: ProviderName,
) {
  if (select.lang !== language) {
    select.lang = language;
    select.replaceChildren(
      new Option(strings[language].inherit, ''),
      ...menu.providers.map(({ provider }) => new Option(providerName(provider), provider)),
    );
  }
  select.value = value ?? '';
}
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
  const visibleTasks = tasks
    .filter((task) => task !== 'qa')
    .filter((task) =>
      task === 'background' ? menu.background : task === 'coding' ? menu.coding : true,
    );
  const providerGroup = add(root, 'section');
  providerGroup.hidden = menu.providers.length < 2;
  const groupTitle = add(providerGroup, 'strong');
  const preferences = visibleTasks.map((task) => {
    const label = add(providerGroup, 'label');
    const caption = add(label, 'span');
    const select = add(label, 'select');
    select.dataset['providerTask'] = task;
    const description = add(providerGroup, 'small');
    select.onchange = () => {
      draft = chooseTask(draft, task, select.value);
      status.textContent = '';
      paint();
    };
    return { task, select, caption, description };
  });
  const hintAuto = add(providerGroup, 'p');
  const header = add(root, 'div');
  header.className = 'model-header';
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
  const project: ModelSettings = {
    revision: 0,
    ...(menu.defaults ? { providers: menu.defaults } : {}),
  };
  let current = project;
  let draft = { ...project };
  let routing: AiStatus['routing'];
  let pending = false,
    connected = false;
  let timer: number | undefined;
  let t: (typeof strings)[DisplayLanguage] = strings.en;
  let language: DisplayLanguage | undefined;
  function different(a: ModelSettings, b: ModelSettings) {
    return (
      visibleTasks.some((task) => a.providers?.[task] !== b.providers?.[task]) ||
      menu.providers.some(({ provider }) =>
        tasks.some((task) => (a[provider]?.[task] ?? 0) !== (b[provider]?.[task] ?? 0)),
      )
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
    const fields = visibleTasks.map((task) => {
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
    groupTitle.textContent = t.providers;
    hintAuto.textContent = routing?.selection === 'auto' ? t.auto : '';
    for (const { task, select, caption, description } of preferences) {
      caption.textContent = t[task];
      select.disabled = pending;
      select.setAttribute('aria-label', t.providers + ' · ' + t[task]);
      providerChoices(select, language ?? 'en', menu, draft.providers?.[task]);
      const route = taskRoute(menu, { routing, models: draft }, task, language);
      description.textContent = route.text;
    }
    title.textContent = t.title;
    root.setAttribute('aria-label', t.title);
    hint.textContent = t.hint;
    reset.textContent = t.reset;
    apply.textContent = t.save;
    apply.disabled = !connected || pending || !different(current, draft);
    reset.disabled = pending || !different(draft, project);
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
    draft = { ...project, revision: current.revision };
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
    nextRouting?: AiStatus['routing'],
  ) => {
    const next = settings ?? project;
    if (
      language === locale &&
      connected === online &&
      current.revision === next.revision &&
      routing?.revision === nextRouting?.revision &&
      routing?.cooling?.join() === nextRouting?.cooling?.join()
    )
      return;
    routing = nextRouting;
    t = strings[locale];
    language = locale;
    connected = online;
    selected ??= routing?.active ?? menu.providers[0]?.provider;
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
