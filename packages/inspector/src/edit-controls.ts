import type {
  PageElement,
  EditOption,
  CodingMenu,
  CodingSelection,
  ProviderName,
  ModelSettings,
  EditPreview,
  EditContext,
} from '@devanalyst/core';
import { providerName } from './model-settings.js';
import { label, type DisplayLanguage } from './inspection-strings.js';
import { paintCopyableBlock } from './code-view.js';

export interface EditLocation {
  parent?: PageElement;
  instance?: { index: number; total: number };
}
export interface EditControlsOptions {
  menu: CodingMenu;
  preview: (
    requestId: string,
    target: string,
    context: EditContext,
    location?: EditLocation,
  ) => Promise<EditPreview | null>;
}

const strings = {
  en: {
    provider: 'Provider',
    model: 'Model',
    effort: 'Effort',
    context: 'Context',
    selection: 'Selection',
    component: 'Component',
    related: 'Related code',
    preview: 'View context',
    files: 'files',
    loading: 'Loading source…',
    missing: 'Context unavailable. Choose another scope or select the element again.',
    fallback: 'No additional source is available. Switched to Selection.',
    restricted:
      'Source policy blocks this range. Select a smaller element without sensitive fields.',
    limited: 'Some ranges were omitted due to permissions or size limits.',
    required: 'Include at least one reference or choose Selection.',
    target: 'Edit target',
  },
  vi: {
    provider: 'Nhà cung cấp',
    model: 'Model',
    effort: 'Effort',
    context: 'Ngữ cảnh',
    selection: 'Đoạn đang chọn',
    component: 'Component',
    related: 'Mã liên quan',
    preview: 'Xem ngữ cảnh',
    files: 'file',
    loading: 'Đang đọc mã nguồn…',
    missing: 'Không có ngữ cảnh phù hợp. Chọn phạm vi khác hoặc chọn lại phần tử.',
    fallback: 'Không có mã tham khảo phù hợp. Đã chuyển về Đoạn đang chọn.',
    restricted:
      'Quy tắc bảo vệ mã nguồn chặn đoạn này. Hãy chọn phần tử nhỏ hơn, không chứa trường nhạy cảm.',
    limited: 'Đã bỏ qua một số đoạn do quyền truy cập hoặc giới hạn kích thước.',
    required: 'Chọn ít nhất một đoạn tham khảo hoặc chuyển sang Đoạn đang chọn.',
    target: 'Đoạn cần sửa',
  },
  ja: {
    provider: 'プロバイダー',
    model: 'モデル',
    effort: '推論レベル',
    context: 'コンテキスト',
    selection: '選択範囲',
    component: 'コンポーネント',
    related: '関連コード',
    preview: 'コンテキストを確認',
    files: 'ファイル',
    loading: '読み込み中…',
    missing: '対象を選び直すか、範囲を変更してください。',
    fallback: '追加の参照コードがないため、選択範囲に切り替えました。',
    restricted:
      'ソース保護のため、この範囲は編集できません。機密項目を含まない小さな要素を選択してください。',
    limited: '権限またはサイズの制限により、一部を省略しました。',
    required: '参照するコードを選ぶか、選択範囲に変更してください。',
    target: '編集対象',
  },
};

export function createEditControls(
  parent: HTMLElement,
  submit: HTMLButtonElement,
  options: EditControlsOptions,
  location: () => EditLocation,
  menuChanged: (targets: EditOption[], count: number | undefined, available: boolean) => void,
) {
  const { menu } = options;
  const key = 'devanalyst.coding.v1.' + menu.project;
  const row = document.createElement('div');
  row.className = 'coding-options';
  parent.append(row);
  function field() {
    const label = document.createElement('label'),
      title = document.createElement('span'),
      select = document.createElement('select');
    label.append(title, select);
    row.append(label);
    return { title, select };
  }
  const provider = field(),
    model = field(),
    effort = field(),
    context = field();
  const details = document.createElement('details'),
    summary = document.createElement('summary'),
    list = document.createElement('div'),
    status = document.createElement('p');
  details.className = 'coding-preview';
  details.append(summary, list);
  status.setAttribute('role', 'status');
  parent.append(details, status);
  const contexts: EditContext[] = ['selection', 'component', 'related'];
  const providers = [...new Set(menu.models.map((entry) => entry.provider))];
  for (const name of providers)
    provider.select.add(new Option(name === 'claude' ? 'Claude Code' : 'Codex', name));
  let language: DisplayLanguage = 'en';
  const copy = () => strings[language];
  function currentModel() {
    return menu.models.find(
      (entry) => entry.provider === provider.select.value && entry.model === model.select.value,
    );
  }
  function scope() {
    return contexts.find((value) => value === context.select.value) ?? 'selection';
  }
  function setEfforts(preferred: unknown) {
    const values = currentModel()?.efforts ?? [];
    effort.select.replaceChildren(
      ...values.map((value) => new Option(value[0]?.toUpperCase() + value.slice(1), value)),
    );
    effort.select.value =
      values.find((value) => value === preferred) ??
      values.find((value) => value === menu.effort) ??
      'medium';
  }
  let defaultProvider: ProviderName | undefined;
  let selectedModels: ModelSettings | undefined;
  function setModels(preferred: unknown) {
    const models = menu.models.filter((entry) => entry.provider === provider.select.value);
    model.select.replaceChildren(...models.map((entry) => new Option(entry.model, entry.model)));
    const name = models[0]?.provider;
    if (name) model.select.selectedIndex = selectedModels?.[name]?.coding ?? 0;
    if (typeof preferred === 'string' && models.some((entry) => entry.model === preferred))
      model.select.value = preferred;
  }
  function restore(): Record<string, unknown> {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
        return Object.fromEntries(Object.entries(parsed));
    } catch {
      /* Storage may be blocked by the host browser. */
    }
    return {};
  }
  const saved = restore();
  provider.select.value =
    providers.find((name) => name === saved['provider']) ?? providers[0] ?? '';
  setModels(saved['model']);
  setEfforts(saved['effort']);
  function localize(preferred: unknown) {
    const t = copy();
    provider.title.textContent = t.provider;
    model.title.textContent = t.model;
    effort.title.textContent = t.effort;
    context.title.textContent = t.context;
    for (const { title, select } of [provider, model, effort, context])
      select.setAttribute('aria-label', title.textContent ?? '');
    context.select.replaceChildren(...contexts.map((name) => new Option(t[name], name)));
    context.select.value = contexts.find((name) => name === preferred) ?? 'selection';
  }
  localize(saved['context']);
  let requestId = '',
    target = '',
    generation = 0;
  let preview: EditPreview | null = null;
  let fellBack = false;
  const include = new Set<number>();
  function refresh() {
    const t = copy();
    const files = new Set(
      preview?.snippets
        .filter((item) => !item.index || include.has(item.index))
        .map((item) => item.source.file),
    );
    const chosen = currentModel();
    const name = chosen ? providerName(chosen.provider) : '';
    submit.textContent =
      label(language, 'reviewEdit') +
      (providers.length > 1 ? (language === 'vi' ? ' với ' : ' · ') + name : '');
    summary.textContent =
      t.preview +
      (files.size
        ? ' · ' + files.size + ' ' + (language === 'en' && files.size === 1 ? 'file' : t.files)
        : '') +
      (chosen ? ' · ' + name + ' · ' + chosen.model : '') +
      (providers.length > 1
        ? ' · ' +
          (language === 'vi'
            ? 'Không tự chuyển'
            : language === 'ja'
              ? '自動切替なし'
              : 'No automatic fallback')
        : '');
    submit.disabled = !preview?.snippets.length || (scope() !== 'selection' && !include.size);
    if (preview?.error === 'restricted') status.textContent = t.restricted;
    else if (!preview?.snippets.length) status.textContent = t.missing;
    else if (fellBack) status.textContent = t.fallback;
    else if (submit.disabled) status.textContent = t.required;
    else status.textContent = preview.limited ? t.limited : '';
    status.hidden = !status.textContent;
  }
  details.addEventListener('toggle', () => {
    if (details.open && preview && !list.hasChildNodes()) render();
  });
  function render() {
    list.replaceChildren();
    // Avoid building syntax spans for a collapsed context preview.
    if (!details.open) {
      refresh();
      return;
    }
    for (const snippet of preview?.snippets ?? []) {
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.disabled = snippet.index === 0;
      check.checked = check.disabled || include.has(snippet.index);
      check.addEventListener('change', () => {
        if (check.checked) include.add(snippet.index);
        else include.delete(snippet.index);
        refresh();
      });
      label.append(
        check,
        (check.disabled ? copy().target + ' · ' : '') +
          snippet.source.file +
          ':' +
          snippet.source.start?.line,
      );
      const code = document.createElement('pre');
      code.tabIndex = 0;
      list.append(label, code);
      paintCopyableBlock(
        code,
        [{ code: snippet.code, line: snippet.source.start?.line ?? null, verbatim: true }],
        language,
      );
    }
    refresh();
  }
  function reset() {
    generation++;
    requestId = '';
    preview = null;
    include.clear();
    list.replaceChildren();
    submit.disabled = true;
  }
  async function load() {
    const epoch = ++generation;
    fellBack = false;
    submit.disabled = true;
    preview = null;
    include.clear();
    list.replaceChildren();
    status.hidden = true;
    summary.textContent = copy().loading;
    const owner = location();
    const result = await options.preview(requestId, target, scope(), owner);
    if (epoch !== generation) return;
    preview = result;
    // Only a valid target can stand alone. Unchecking references is a separate user choice.
    if (
      scope() !== 'selection' &&
      result?.error === null &&
      result.snippets.length === 1 &&
      result.snippets[0]?.index === 0
    ) {
      context.select.value = 'selection';
      fellBack = true;
      savePreferences();
    }
    menuChanged(result?.targets ?? [], owner.instance?.total, !!result?.snippets.length);
    for (const snippet of result?.snippets ?? []) if (snippet.index) include.add(snippet.index);
    render();
  }
  function savePreferences() {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          provider: provider.select.value,
          model: model.select.value,
          effort: effort.select.value,
          context: scope(),
        }),
      );
    } catch {
      /* Keep the current choices in memory when storage is unavailable. */
    }
  }
  row.addEventListener('change', (event) => {
    if (event.target === provider.select) setModels(null);
    if (event.target === provider.select || event.target === model.select)
      setEfforts(effort.select.value);
    if (event.target === context.select) {
      details.open = true;
      void load();
    }
    if (preview && event.target !== context.select) refresh();
    savePreferences();
  });
  return {
    reset,
    updateModels(next: ModelSettings | undefined, preferred: ProviderName) {
      const changed = preferred !== defaultProvider;
      if (!changed && next?.revision === selectedModels?.revision) return;
      // A saved choice is local to the composer. Shared task settings take priority.
      const useSaved =
        defaultProvider === undefined &&
        !next?.providers?.coding &&
        !next?.revision &&
        saved['provider'] === provider.select.value;
      if (changed && !useSaved && providers.includes(preferred)) provider.select.value = preferred;
      defaultProvider = preferred;
      const name = currentModel()?.provider;
      const previous = selectedModels;
      selectedModels = next;
      if (useSaved) return;
      if (changed || (name && (previous?.[name]?.coding ?? 0) !== (next?.[name]?.coding ?? 0))) {
        setModels(null);
        setEfforts(effort.select.value);
        if (preview) refresh();
      }
    },
    update(id: string, nextTarget: string, nextLanguage: DisplayLanguage) {
      if (language !== nextLanguage) {
        language = nextLanguage;
        localize(scope());
        if (preview) render();
      }
      if (requestId === id && target === nextTarget) return;
      requestId = id;
      target = nextTarget;
      details.open = nextTarget.startsWith('scope-') || scope() !== 'selection';
      void load();
    },
    selection(): CodingSelection | null {
      const entry = currentModel();
      const value = entry?.efforts.find((item) => item === effort.select.value);
      if (!entry || !value || submit.disabled) return null;
      return {
        provider: entry.provider,
        model: entry.model,
        effort: value,
        context: scope(),
        include: [...include],
      };
    },
  };
}
