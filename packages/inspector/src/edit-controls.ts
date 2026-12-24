import type {
  PageElement,
  EditOption,
  CodingMenu,
  EditSelection,
  ProviderName,
  ModelSettings,
  EditPreview,
  EditContext,
} from '@devanalyst/core';
import { editCopy } from './edit-intent.js';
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
  instruction: HTMLTextAreaElement,
  options: EditControlsOptions,
  location: () => EditLocation,
  menuChanged: (
    targets: EditOption[],
    count: number | undefined,
    available: boolean,
    callers: EditPreview['callers'],
    observedAt?: string,
  ) => void,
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
  const disclosure = document.createElement('details');
  const heading = document.createElement('summary');
  const payload = document.createElement('code');
  payload.className = 'coding-payload';
  disclosure.append(heading, payload);
  details.append(summary, list, disclosure);
  let method: EditSelection['method'];
  status.setAttribute('role', 'status');
  const estimate = document.createElement('p');
  estimate.className = 'edit-budget';
  estimate.hidden = true;
  parent.append(details, status, estimate);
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
    if (localOnly || method === 'local') return 'selection';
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
  const localOnly = !menu.models.length;
  localize(localOnly ? 'selection' : saved['context']);
  let requestId = '',
    target = '',
    generation = 0;
  let preview: EditPreview | null = null;
  let fellBack = false;
  const include = new Set<number>();
  const extra = new Set<string>();
  function selectedAttributes() {
    return method === 'attribute'
      ? (preview?.attributes?.filter((item) => extra.has(item.targetId)) ?? [])
      : [];
  }
  function budget() {
    const fragment = preview?.snippets[0]?.code;
    payload.textContent = '';
    disclosure.hidden = method === 'local' || !fragment;
    const limit =
      method === 'local'
        ? undefined
        : method === 'attribute'
          ? preview?.attributeBytes
          : preview?.promptBytes;
    estimate.hidden = !fragment || !limit;
    if (!preview || !fragment || !limit) return;
    const context = preview.snippets
      .filter((item) => include.has(item.index))
      .map((item) => item.code);
    const json = JSON.stringify({
      instruction: instruction.value.trim(),
      ...(method === 'attribute' ? { targetId: target } : {}),
      ...(extra.size
        ? {
            additional: selectedAttributes().map(({ targetId, fragment }) => ({
              targetId,
              fragment,
            })),
          }
        : {}),
      fragment,
      ...(context.length ? { context } : {}),
    });
    payload.textContent = json;
    const first = new TextEncoder().encode(json).length;
    const next = first + new TextEncoder().encode(',"draft":' + JSON.stringify(fragment)).length;
    const labels = {
      en: [
        'Estimated prompt bytes',
        'First',
        'Refine (same sizes)',
        'Reduce references or select a smaller target.',
      ],
      vi: [
        'Ước lượng byte đầu vào',
        'Lần đầu',
        'Chỉnh tiếp (cùng kích thước)',
        'Bớt tham khảo hoặc chọn vùng nhỏ hơn.',
      ],
      ja: [
        '入力バイト概算',
        '初回',
        '再編集（同じ長さ）',
        '参照を減らすか対象を小さくしてください。',
      ],
    }[language];
    estimate.textContent =
      method === 'attribute'
        ? labels[0] + ' · ' + first + '/' + limit
        : labels[0] +
          ' · ' +
          labels[1] +
          ' ' +
          first +
          '/' +
          limit +
          ' · ' +
          labels[2] +
          ' ' +
          next +
          '/' +
          limit +
          (next > limit ? ' · ' + labels[3] : '');
  }
  instruction.addEventListener('input', budget);
  function refresh() {
    budget();
    const t = copy();
    const files = new Set(
      preview?.snippets
        .filter((item) => !item.index || include.has(item.index))
        .map((item) => item.source.file),
    );
    const chosen = currentModel();
    const name = chosen ? providerName(chosen.provider) : '';
    const local = localOnly || method === 'local';
    const copyText = editCopy[language];
    heading.textContent = copyText.data;
    row.hidden = local;
    submit.textContent = local
      ? copyText.diff
      : label(language, 'reviewEdit') +
        (providers.length > 1 ? (language === 'vi' ? ' với ' : ' · ') + name : '');
    summary.textContent =
      (local ? copyText.local : t.preview + ' · ' + include.size + ' ' + copyText.references) +
      (files.size
        ? ' · ' + files.size + ' ' + (language === 'en' && files.size === 1 ? 'file' : t.files)
        : '') +
      (chosen && !local ? ' · ' + name + ' · ' + chosen.model + ' · ' + effort.select.value : '') +
      (!local && providers.length > 1
        ? ' · ' +
          (language === 'vi'
            ? 'Không tự chuyển'
            : language === 'ja'
              ? '自動切替なし'
              : 'No automatic fallback')
        : '');
    submit.disabled = !preview?.snippets.length || (scope() !== 'selection' && !include.size);
    if (localOnly && target === 'element')
      status.textContent = preview?.targets?.length ? copyText.pick : copyText.unavailable;
    else if (preview?.error === 'restricted') status.textContent = t.restricted;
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
    if (method === 'attribute' && preview?.attributes?.length) {
      const choices = document.createElement('fieldset');
      choices.className = 'additional-attributes';
      const title = document.createElement('legend');
      title.textContent = {
        en: 'Also edit selected attributes',
        vi: 'Chọn thêm thuộc tính cần sửa',
        ja: '属性を追加で選択',
      }[language];
      choices.append(title);
      for (const item of preview.attributes) {
        const label = document.createElement('label');
        const field = document.createElement('input');
        field.type = 'checkbox';
        field.checked = extra.has(item.targetId);
        field.addEventListener('change', () => {
          if (field.checked) extra.add(item.targetId);
          else extra.delete(item.targetId);
          refresh();
        });
        label.append(field, (item.file ? item.file + ' · ' : '') + item.fragment);
        choices.append(label);
      }
      list.append(choices);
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
    method = undefined;
    payload.textContent = '';
    disclosure.open = false;
    details.before(row);
    row.hidden = false;
    requestId = '';
    preview = null;
    estimate.hidden = true;
    extra.clear();
    include.clear();
    list.replaceChildren();
    submit.disabled = true;
  }
  async function load() {
    const epoch = ++generation;
    fellBack = false;
    submit.disabled = true;
    preview = null;
    estimate.hidden = true;
    extra.clear();
    include.clear();
    list.replaceChildren();
    status.hidden = true;
    payload.textContent = '';
    disclosure.hidden = true;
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
    menuChanged(
      result?.targets ?? [],
      owner.instance?.total,
      !!result?.snippets.length,
      result?.callers,
      result?.observedAt,
    );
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
    compact() {
      summary.after(row);
    },
    setMethod(next: EditSelection['method']) {
      if (method === next) return;
      method = next;
      row.hidden = method === 'local';
      details.open = true;
      void load();
    },
    suggest(next: EditContext) {
      if (context.select.value === next) return;
      context.select.value = next;
      details.open = true;
      void load();
    },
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
    update(id: string, nextTarget: string, nextLanguage: DisplayLanguage, local = false) {
      if (language !== nextLanguage) {
        language = nextLanguage;
        localize(scope());
        if (preview) render();
      }
      if (requestId === id && target === nextTarget) return;
      method = local ? 'local' : undefined;
      row.hidden = local || localOnly;
      requestId = id;
      target = nextTarget;
      details.open = nextTarget.startsWith('scope-') || scope() !== 'selection';
      void load();
    },
    selection(): EditSelection | null {
      if (method === 'local' && !submit.disabled)
        return { method: 'local', context: 'selection', include: [] };
      if (method === 'local' || localOnly) return null;
      const entry = currentModel();
      const value = entry?.efforts.find((item) => item === effort.select.value);
      if (!entry || !value || submit.disabled) return null;
      return {
        provider: entry.provider,
        model: entry.model,
        effort: value,
        context: scope(),
        ...(method ? { method } : {}),
        ...(extra.size ? { additional: selectedAttributes().map((item) => item.targetId) } : {}),
        include:
          preview?.snippets.filter((item) => include.has(item.index)).map((item) => item.index) ??
          [],
      };
    },
  };
}
