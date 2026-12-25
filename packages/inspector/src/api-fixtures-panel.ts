import type { ComponentControl, MockEndpoint } from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import {
  bodyless,
  fixtureIssues,
  fixtureJson,
  maxEndpoints,
  maxReplies,
  type FixtureIssue,
  type LocalSetup,
} from './api-fixtures.js';

const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const statuses = [200, 201, 204, 400, 401, 403, 404, 409, 422, 429, 500, 503];
type Reply = { outcome: string; body: string; delay: string };
type Row = {
  method: MockEndpoint['method'];
  path: string;
  body: string;
  replies: Reply[];
  enabled: string;
  disabled: string;
};
export type FixtureChange = Pick<LocalSetup, 'endpoints' | 'attempts' | 'callbacks' | 'retry'>;

/** Endpoints found in the source of the selected control. They only prefill the form. */
export function suggestedEndpoints(controls: readonly ComponentControl[]) {
  const found = new Map<string, Pick<Row, 'method' | 'path'>>();
  for (const control of controls)
    for (const effect of control.action?.effects ?? []) {
      if (effect.type !== 'api' || found.size >= maxEndpoints) continue;
      const [name, path = '', ...rest] = effect.text.split(' ');
      const method = methods.find((item) => item === name);
      if (method && !rest.length && /^\/[\w./:-]{1,180}$/.test(path) && !path.startsWith('//'))
        found.set(effect.text, { method, path });
    }
  return [...found.values()];
}

export function apiFixturesPanel(
  locale: DisplayLanguage,
  suggestions: ReturnType<typeof suggestedEndpoints>,
  setup: () => LocalSetup,
  changed: (value: FixtureChange | undefined) => void,
) {
  const { t } = words(locale);
  const box = document.createElement('section');
  box.className = 'test-api';
  box.hidden = true;
  const text = {
    title: t('Phản hồi theo endpoint', 'Responses per endpoint', 'エンドポイント別の応答'),
    method: t('Phương thức', 'Method', 'メソッド'),
    path: t('Đường dẫn', 'Path', 'パス'),
    match: t(
      'Body phải có (JSON, tùy chọn)',
      'Body must contain (JSON, optional)',
      '必須ボディ（JSON・任意）',
    ),
    outcome: t('Phản hồi', 'Response', '応答'),
    body: t('Nội dung JSON', 'JSON body', 'JSON 本文'),
    delay: t('Độ trễ (ms)', 'Delay (ms)', '遅延 (ms)'),
    calls: t('Số lượt gọi khi nút bật', 'Calls when enabled', '有効時の呼び出し回数'),
    idle: t('Số lượt gọi khi nút tắt', 'Calls when disabled', '無効時の呼び出し回数'),
    remove: t('Xóa', 'Remove', '削除'),
    attempts: t('Số lần thao tác', 'Interactions', '操作回数'),
    callbacks: t('Số lần callback chạy', 'Callback runs', 'コールバック回数'),
    retry: t('Số lần query thử lại', 'Query retries', 'クエリの再試行回数'),
  };
  const reasons: Record<FixtureIssue['code'], string> = {
    path: t(
      'Đường dẫn bắt đầu bằng /, ví dụ /api/orders/:id?status=open',
      'Start the path with /, for example /api/orders/:id?status=open',
      'パスは / で始めてください（例 /api/orders/:id?status=open）',
    ),
    body: t(
      'Body cần là object JSON với dữ liệu giả',
      'The body must be a JSON object with synthetic data',
      'ボディは合成データの JSON オブジェクトにしてください',
    ),
    reply: t(
      'Phản hồi cần là JSON với dữ liệu giả. Mã 204 không có nội dung',
      'Responses need JSON with synthetic data. Status 204 has no body',
      '応答は合成データの JSON にしてください。204 に本文はありません',
    ),
    duplicate: t(
      'Trùng phương thức, đường dẫn và body',
      'Same method, path and body as another endpoint',
      'メソッド、パス、ボディが重複しています',
    ),
    delay: t(
      'Độ trễ từ 0 đến 1000 ms, tổng tối đa 5000 ms',
      'Delays are 0 to 1000 ms, 5000 ms in total',
      '遅延は 0〜1000 ms、合計 5000 ms までです',
    ),
    limit: t(
      'Số lượt hoặc kích thước vượt giới hạn',
      'A count or size is over the limit',
      '回数またはサイズが上限を超えています',
    ),
    transport: t(
      'Chọn Mock fetch hoặc Mock Axios',
      'Select Mock fetch or Mock Axios',
      'Mock fetch または Mock Axios を選択してください',
    ),
    callbacks: t(
      'Số lần callback không thể lớn hơn số lần thao tác',
      'Callback runs cannot exceed interactions',
      'コールバック回数は操作回数以下にしてください',
    ),
  };
  const blank = (method: Row['method'] = 'GET', path = '/api/'): Row => ({
    method,
    path,
    body: '',
    replies: [{ outcome: '200', body: '{}', delay: '0' }],
    enabled: '1',
    disabled: '0',
  });
  const rows: Row[] = suggestions.length
    ? suggestions.map((item) => blank(item.method, item.path))
    : [blank()];
  const general = { attempts: '1', callbacks: '1', retry: '0' };

  function add<K extends keyof HTMLElementTagNameMap>(
    parent: HTMLElement,
    tag: K,
    value = '',
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  }
  function button(parent: HTMLElement, value: string, click: () => void, name = value) {
    const node = add(parent, 'button', value);
    node.type = 'button';
    node.setAttribute('aria-label', name);
    node.onclick = click;
    return node;
  }
  /** The visible label also names the control, with its position for repeated fields. */
  function field<K extends 'input' | 'textarea' | 'select'>(
    parent: HTMLElement,
    tag: K,
    label: string,
    position: string,
  ) {
    const wrapper = add(parent, 'label');
    add(wrapper, 'span', label);
    const node = add(wrapper, tag);
    node.setAttribute('aria-label', label + (position ? ' ' + position : ''));
    return node;
  }
  function whole(
    parent: HTMLElement,
    label: string,
    position: string,
    max: number,
    value: string,
    store: (value: string) => void,
  ) {
    const node = field(parent, 'input', label, position);
    node.type = 'number';
    node.min = '0';
    node.max = String(max);
    node.value = value;
    node.oninput = () => {
      store(node.value);
      update();
    };
    return node;
  }
  function area(
    parent: HTMLElement,
    label: string,
    position: string,
    value: string,
    store: (value: string) => void,
  ) {
    const node = field(parent, 'textarea', label, position);
    node.rows = 2;
    node.spellcheck = false;
    node.value = value;
    node.oninput = () => {
      store(node.value);
      update();
    };
  }

  add(box, 'strong', text.title);
  add(
    box,
    'p',
    t(
      'Endpoint khớp đầu tiên trả lời, phản hồi cuối được lặp lại. Request ngoài danh sách làm test thất bại. Chỉ dùng dữ liệu giả.',
      'The first matching endpoint answers and its last response repeats. A request outside this list fails the test. Use synthetic data only.',
      '最初に一致したエンドポイントが応答し、最後の応答を繰り返します。一覧にないリクエストはテスト失敗になります。合成データのみ使用してください。',
    ),
  );
  const list = add(box, 'div');
  const tools = add(box, 'div');
  tools.className = 'test-api-row';
  const more = button(tools, '+ Endpoint', () => {
    rows.push(blank());
    render();
    list.lastElementChild?.querySelector('select')?.focus();
  });
  const totals = add(box, 'div');
  totals.className = 'test-api-row';
  for (const [key, max] of [
    ['attempts', 3],
    ['callbacks', 3],
  ] as const)
    whole(totals, text[key], '', max, general[key], (value) => {
      general[key] = value;
    }).min = '1';
  const retry = whole(totals, text.retry, '', 3, general.retry, (value) => {
    general.retry = value;
  });
  const status = add(box, 'p');
  status.setAttribute('role', 'status');

  function render() {
    list.replaceChildren();
    rows.forEach((row, index) => {
      const at = String(index + 1);
      const group = add(list, 'fieldset');
      add(group, 'legend', 'API ' + at);
      const head = add(group, 'div');
      head.className = 'test-api-row';
      const method = field(head, 'select', text.method, at);
      for (const name of methods) add(method, 'option', name);
      method.value = row.method;
      method.onchange = () => {
        row.method = methods.find((name) => name === method.value) ?? 'GET';
        update();
      };
      const path = field(head, 'input', text.path, at);
      path.value = row.path;
      path.spellcheck = false;
      path.oninput = () => {
        row.path = path.value.trim();
        update();
      };
      area(group, text.match, at, row.body, (value) => {
        row.body = value;
      });
      row.replies.forEach((reply, order) => {
        const position = at + '.' + (order + 1);
        const line = add(group, 'div');
        line.className = 'test-api-row test-api-reply';
        const outcome = field(line, 'select', text.outcome, position);
        for (const code of statuses) add(outcome, 'option', String(code));
        for (const [value, name] of [
          ['offline', t('Mất mạng', 'Network error', 'ネットワークエラー')],
          ['timeout', 'Timeout'],
        ] as const)
          add(outcome, 'option', name).value = value;
        outcome.value = reply.outcome;
        outcome.onchange = () => {
          reply.outcome = outcome.value;
          render();
          // Keep keyboard users on the control that was just redrawn.
          list
            .querySelector<HTMLElement>('[aria-label="' + text.outcome + ' ' + position + '"]')
            ?.focus();
        };
        const code = Number(reply.outcome);
        if (code && !bodyless(code))
          area(line, text.body, position, reply.body, (value) => {
            reply.body = value;
          });
        whole(line, text.delay, position, 1000, reply.delay, (value) => {
          reply.delay = value;
        });
        if (row.replies.length > 1)
          button(
            line,
            text.remove,
            () => {
              row.replies.splice(order, 1);
              render();
            },
            text.remove + ' ' + position,
          );
      });
      const counts = add(group, 'div');
      counts.className = 'test-api-row';
      whole(counts, text.calls, at, 20, row.enabled, (value) => {
        row.enabled = value;
      });
      whole(counts, text.idle, at, 20, row.disabled, (value) => {
        row.disabled = value;
      });
      const next = t('+ Phản hồi tiếp theo', '+ Next response', '+ 次の応答');
      button(
        counts,
        next,
        () => {
          row.replies.push({ outcome: '200', body: '{}', delay: '0' });
          render();
        },
        next + ' ' + at,
      ).disabled = row.replies.length >= maxReplies;
      if (rows.length > 1)
        button(counts, text.remove + ' API ' + at, () => {
          rows.splice(index, 1);
          render();
        });
    });
    more.disabled = rows.length >= maxEndpoints;
    update();
  }

  const count = (value: string, max: number) =>
    /^\d{1,4}$/.test(value) && Number(value) <= max ? Number(value) : undefined;
  function read(): { value: FixtureChange; issues: FixtureIssue[] } {
    const issues: FixtureIssue[] = [];
    const endpoints = rows.map((row, index): MockEndpoint => {
      const at = index + 1;
      const matched = row.body.trim() ? fixtureJson(row.body, true) : undefined;
      if (row.body.trim() && matched === undefined) issues.push({ code: 'body', at });
      const enabled = count(row.enabled, 20);
      const disabled = count(row.disabled, 20);
      if (enabled === undefined || disabled === undefined) issues.push({ code: 'limit', at });
      return {
        method: row.method,
        path: row.path,
        ...(matched === undefined ? {} : { body: matched }),
        replies: row.replies.map((reply) => {
          const ms = count(reply.delay, 1000);
          if (ms === undefined) issues.push({ code: 'delay', at });
          const delay = ms ? { delay: ms } : {};
          if (reply.outcome === 'offline' || reply.outcome === 'timeout')
            return { fail: reply.outcome, ...delay };
          const code = Number(reply.outcome);
          if (bodyless(code) || !reply.body.trim()) return { status: code, ...delay };
          const body = fixtureJson(reply.body);
          if (body === undefined) issues.push({ code: 'reply', at });
          return { status: code, ...(body === undefined ? {} : { body }), ...delay };
        }),
        calls: { enabled: enabled ?? 0, disabled: disabled ?? 0 },
      };
    });
    const attempts = count(general.attempts, 3);
    const callbacks = count(general.callbacks, 3);
    const retries = setup().query ? count(general.retry, 3) : 0;
    if (!attempts || !callbacks || retries === undefined) issues.push({ code: 'limit' });
    const value: FixtureChange = {
      endpoints,
      ...(attempts && attempts > 1 ? { attempts } : {}),
      ...(callbacks && callbacks > 1 ? { callbacks } : {}),
      ...(retries ? { retry: retries } : {}),
    };
    const { fetch, axios, query } = setup();
    issues.push(
      ...fixtureIssues({
        ...(fetch ? { fetch } : {}),
        ...(axios ? { axios } : {}),
        ...(query ? { query } : {}),
        ...value,
      }),
    );
    return { value, issues };
  }
  function update() {
    if (box.hidden) return;
    const wrapper = retry.parentElement;
    if (wrapper) wrapper.hidden = !setup().query;
    const { value, issues } = read();
    const messages = new Set(
      issues.map(({ code, at }) => (at ? 'API ' + at + ' · ' : '') + reasons[code]),
    );
    status.dataset['state'] = messages.size ? 'error' : 'ready';
    status.textContent = messages.size
      ? [...messages].join('\n')
      : t('Endpoint hợp lệ', 'Endpoints ready', '有効なエンドポイント') + ' · ' + rows.length;
    changed(messages.size ? undefined : value);
  }
  return {
    element: box,
    /** Shown only while the per-endpoint option is selected. */
    show(visible: boolean) {
      if (box.hidden === !visible) return;
      box.hidden = !visible;
      if (visible) render();
    },
    update,
  };
}
