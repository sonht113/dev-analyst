import type { TestDraftIntent, TestReport, TestTarget } from '@devanalyst/core';
import type { createReview } from './test-review.js';
import type { createComponentClient } from './component-client.js';
import type { DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';

export function draftPanel(
  parent: HTMLElement,
  bar: HTMLElement,
  locale: DisplayLanguage,
  review: ReturnType<typeof createReview>,
  target: TestTarget,
  report: TestReport,
  request: ReturnType<typeof createComponentClient>['testTargets'],
  signal: AbortSignal,
) {
  const { t } = words(locale);
  const box = document.createElement('section');
  box.className = 'test-draft';
  box.tabIndex = -1;
  box.setAttribute('aria-label', t('Bản nháp Vitest', 'Vitest draft', 'Vitest 下書き'));
  parent.append(box);
  let work: AbortController | undefined;
  let last = review.locked;
  let closeReview: (() => void) | undefined;
  function stop() {
    closeReview?.();
    work?.abort();
    work = undefined;
    box.replaceChildren();
  }
  signal.addEventListener('abort', stop, { once: true });
  function add<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = '',
    container: HTMLElement = box,
  ) {
    const node = document.createElement(tag);
    node.textContent = text;
    container.append(node);
    return node;
  }
  function action(title: string, click: () => void, container = box) {
    const b = add('button', title, container);
    b.type = 'button';
    b.onclick = click;
    return b;
  }

  function openReview(port: number, key: string, title: string, status: HTMLElement) {
    if (closeReview || signal.aborted) return;
    const origin = new URL('http://127.0.0.1:' + port).origin;
    const dialog = add('dialog');
    dialog.className = 'edit-dialog test-dialog';
    dialog.setAttribute('aria-label', title);
    const close = action(t('Đóng', 'Close', '閉じる'), dispose, dialog);
    const frame = document.createElement('iframe');
    frame.name = 'devanalyst-' + crypto.randomUUID();
    frame.title = title;
    dialog.append(frame);
    const form = document.createElement('form');
    form.method = 'post';
    form.action = origin + '/__devanalyst/test-review';
    form.target = frame.name;
    for (const [name, value] of Object.entries({ key, language: locale })) {
      const field = add('input', '', form);
      field.type = 'hidden';
      field.name = name;
      field.value = value;
    }
    function dispose() {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
      dialog.close();
      dialog.remove();
      closeReview = undefined;
    }
    function failed() {
      dispose();
      status.textContent = t(
        'Không thể mở xác nhận. Kiểm tra kết nối hoặc tạo lại bản nháp.',
        'Review unavailable. Check the connection or regenerate the draft.',
        '接続を確認するか下書きを再生成してください。',
      );
    }
    function receive(event: MessageEvent<unknown>) {
      const data = event.data;
      if (
        event.origin !== origin ||
        event.source !== frame.contentWindow ||
        !data ||
        typeof data !== 'object' ||
        !('type' in data) ||
        data.type !== 'devanalyst.test' ||
        !('status' in data) ||
        typeof data.status !== 'string' ||
        data.status.length > 300
      )
        return;
      window.clearTimeout(timeout);
      status.textContent = data.status;
    }
    const timeout = window.setTimeout(failed, 10000);
    closeReview = dispose;
    dialog.oncancel = dispose;
    window.addEventListener('message', receive);
    document.body.append(form);
    try {
      dialog.showModal();
      close.focus();
      form.submit();
    } catch {
      failed();
    } finally {
      form.remove();
    }
  }
  // Scroll just the inspector. A sticky toolbar may already cover the start of the draft.
  function reveal(focus: HTMLElement) {
    const body = parent.closest<HTMLElement>('#panel-body');
    if (!body || !body.clientHeight || signal.aborted) return;
    const anchor =
      box.dataset['stage'] === 'idle'
        ? (parent.querySelector(':scope > [role=status]') ?? box)
        : box;
    body.scrollTop +=
      anchor.getBoundingClientRect().top - body.getBoundingClientRect().top - bar.offsetHeight - 12;
    focus.focus({ preventScroll: true });
  }
  const label = t('Sinh Unit Test với AI', 'Generate unit tests with AI', 'AI で単体テストを生成');
  const entry = action(
    label,
    () => {
      if (!review.locked || work || !report.generation) return;
      if (box.dataset['stage'] !== 'idle') return reveal(box);
      void run({
        action: 'preview',
        format: 'vitest',
        graph: review.locked.revision,
        language: locale,
        cases: review.locked.cases.map((c) => ({ ...c })),
      });
    },
    bar,
  );
  const hint = t(
    'Xem trước trên máy trước khi gửi AI',
    'Preview locally before sending to AI',
    '送信前にローカルで確認',
  );
  function start(message = '', focus = false) {
    stop();
    box.dataset['stage'] = 'idle';
    entry.className = 'test-primary';
    entry.title = hint;
    entry.textContent = label;
    entry.disabled = !review.locked || !report.generation;
    if (signal.aborted) return;
    if (message) add('p', message).setAttribute('role', 'alert');
    if (!report.generation) {
      add(
        'p',
        t(
          'Bật ai.enabled và ai.generateTests để tạo bản nháp Vitest.',
          'Enable ai.enabled and ai.generateTests to create a Vitest draft.',
          'Vitest 下書きには ai.enabled と ai.generateTests を有効にしてください。',
        ),
      );
    } else {
      add(
        'p',
        review.locked
          ? t(
              'Xem trước trên máy. Chỉ gửi dữ liệu khi bạn duyệt ở bước tiếp theo.',
              'Preview locally. Data is sent only after approval in the next step.',
              'ローカルで確認し、次のステップで承認した場合のみ送信します。',
            )
          : t(
              'Xác nhận bộ ca để xem trước dữ liệu gửi AI và tạo bản nháp Vitest.',
              'Confirm cases to preview the data for a Vitest draft.',
              'ケースを確定すると Vitest の送信内容を確認できます。',
            ),
      );
    }
    if (focus) reveal(entry.disabled ? box : entry);
  }
  function steps(stage: 'preview' | 'generating' | 'ready') {
    box.replaceChildren();
    box.dataset['stage'] = stage;
    const list = add('ol');
    const current = stage === 'preview' ? 0 : stage === 'generating' ? 1 : 2;
    const labels = [
      t('Xem trước', 'Preview', '確認'),
      t('Sinh mã', 'Generate', '生成'),
      t('Kết quả', 'Result', '結果'),
    ];
    labels.forEach((text, i) => {
      const item = add('li', text, list);
      if (i === current) item.setAttribute('aria-current', 'step');
      item.dataset['marker'] = i < current ? '✓' : String(i + 1);
    });
  }
  const cancel = t('Hủy', 'Cancel', 'キャンセル');
  async function run(intent: Exclude<TestDraftIntent, { action: 'cancel' }>) {
    if (signal.aborted || !review.locked || work) return;
    const controller = new AbortController();
    work = controller;
    entry.disabled = true;
    const generating = intent.action === 'generate';
    entry.removeAttribute('title');
    entry.className = '';
    entry.textContent = generating
      ? t('Đang sinh mã…', 'Generating…', '生成中…')
      : t('Đang kiểm tra…', 'Checking…', '確認中…');
    steps(generating ? 'generating' : 'preview');
    add(
      'strong',
      generating
        ? t('Đang tạo bản nháp Vitest…', 'Generating Vitest draft…', 'Vitest 下書きを作成中…')
        : t('Đang kiểm tra bộ ca…', 'Checking cases…', 'ケースを確認中…'),
    ).setAttribute('role', 'status');
    let clock: number | undefined;
    if (generating) {
      const timer = add('time');
      timer.setAttribute('role', 'timer');
      const since = performance.now();
      function tick() {
        const seconds = Math.floor((performance.now() - since) / 1000);
        timer.textContent = t(
          'Đã chờ ' + seconds + ' giây',
          'Waiting ' + seconds + 's',
          seconds + ' 秒経過',
        );
      }
      tick();
      clock = window.setInterval(tick, 1000);
    }
    action(cancel, () => start(t('Đã hủy.', 'Cancelled.', 'キャンセルしました。'), true));
    reveal(box);
    let error = 'SOURCE_CHANGED';
    const response = await request(report.snapshot, report.inspection, target.id, {
      intent,
      signal: controller.signal,
      failed: (code) => {
        error = code;
      },
    }).finally(() => window.clearInterval(clock));
    if (controller.signal.aborted || signal.aborted || work !== controller || !review.locked)
      return;
    work = undefined;
    const focused = box.matches(':focus-within');
    const draft = response?.draft;
    if (
      !draft ||
      response.graph !== review.revision ||
      draft.target !== target.id ||
      (intent.action === 'generate'
        ? draft.stage !== 'ready' || draft.grant !== intent.grant
        : draft.stage !== 'preview')
    ) {
      const limit = ['AI_BUDGET_EXCEEDED', 'ANALYSIS_LIMIT'].includes(error);
      return start(
        error +
          ' · ' +
          (limit
            ? t(
                'Giảm số ca hoặc kích thước dữ liệu rồi thử lại.',
                'Reduce the number or size of cases and retry.',
                'ケース数やサイズを減らしてください。',
              )
            : t(
                'Kiểm tra quyền, nguồn và provider rồi xem trước lại.',
                'Check permissions, source and provider before previewing again.',
                '権限、ソースとプロバイダーを確認してください。',
              )),
        focused,
      );
    }
    steps(draft.stage);
    entry.disabled = false;
    entry.textContent =
      draft.stage === 'preview'
        ? t('Xem dữ liệu', 'View data', '送信内容を表示')
        : t('Xem bản nháp', 'View draft', '下書きを表示');
    const header = add('div');
    header.className = 'test-draft-head';
    add(
      'strong',
      target.name + ' · ' + draft.destination.provider + ' · ' + draft.destination.model,
      header,
    );
    add('code', target.source.file + ' → ' + draft.file);
    const existing = target.tests.some((test) => test.file === draft.file);
    if (existing && draft.stage === 'ready' && draft.actions?.merge) {
      add(
        'p',
        t(
          'Xem trước các ca mới và kiểm tra trùng trước khi ghép.',
          'Review new cases and duplicates before merging.',
          '追加前に新規と重複ケースを確認します。',
        ),
      );
    } else if (target.tests.length)
      add(
        'p',
        t(
          'Đã có file test cạnh module. Khi ghép, hãy kiểm tra import và tên trùng.',
          'Adjacent tests exist. Check imports and duplicate names before merging.',
          '既存テストがあります。統合時はインポートと名前の重複を確認してください。',
        ),
      );
    if (draft.stage === 'preview') {
      add(
        'p',
        draft.bytes +
          ' bytes · ' +
          t(
            'Kiểm tra dữ liệu sẽ gửi AI. Ghi chú PM ở lại trình duyệt.',
            'Review what will be sent to AI. PM notes stay in the browser.',
            'AI に送る内容を確認してください。メモは送信されません。',
          ),
      );
      const payload = add('pre', draft.payload);
      payload.tabIndex = 0;
      action(
        t(
          'Gửi AI và tạo bản nháp Vitest',
          'Send to AI and generate Vitest draft',
          'AI に送信して Vitest 下書きを作成',
        ),
        () => void run({ action: 'generate', grant: draft.grant }),
      ).className = 'test-primary';
      action(cancel, () => start('', true));
      if (focused) reveal(box);
      return;
    }
    const ids = review.locked.cases;
    if (
      !ids.length ||
      draft.lines.length !== ids.length ||
      draft.lines.some((l, i) => l.id !== ids[i]?.id)
    )
      return start('AI_INVALID_OUTPUT', focused);
    const status = add(
      'p',
      t(
        'Cú pháp và import đã kiểm tra · Chưa kiểm tra đủ kiểu · Chưa chạy',
        'Syntax and target import checked · Types not fully checked · Not run',
        '構文と対象インポートを確認済み · 型確認は一部のみ · 未実行',
      ),
    );
    status.setAttribute('role', 'status');
    const permissions = draft.actions;
    if (permissions) {
      const title =
        existing && permissions.merge
          ? t('Xem trước và ghép test', 'Review and merge tests', 'テストの追加を確認')
          : permissions.write && permissions.run
            ? t('Ghi file / Chạy Vitest', 'Write file / Run Vitest', '保存 / Vitest を実行')
            : permissions.write || (permissions.merge && !permissions.run)
              ? t('Ghi file', 'Write file', '保存')
              : t('Chạy Vitest', 'Run Vitest', 'Vitest を実行');
      action(title, () => openReview(permissions.port, draft.grant, title, status)).className =
        'test-primary';
    } else {
      add(
        'p',
        t(
          'Bật source.writeTests để tạo file, source.mergeTests để ghép và source.runTests để chạy.',
          'Enable source.writeTests to create, source.mergeTests to merge and source.runTests to run.',
          '新規作成は source.writeTests、追加は source.mergeTests、実行は source.runTests を有効にしてください。',
        ),
      );
    }
    const code = add('textarea');
    code.readOnly = true;
    code.rows = 10;
    code.spellcheck = false;
    code.wrap = 'off';
    code.value = draft.code;
    code.setAttribute('aria-label', t('Bản nháp Vitest', 'Vitest draft', 'Vitest 下書き'));
    for (const line of draft.lines)
      action(line.id + ' · L' + line.line, () => {
        const parts = code.value.split('\n');
        const from = parts.slice(0, line.line - 1).join('\n').length + 1;
        code.focus();
        code.setSelectionRange(from, from + (parts[line.line - 1]?.length ?? 0));
        code.scrollTop = (line.line - 2) * parseFloat(getComputedStyle(code).lineHeight);
      });
    const copy = action(
      t('Sao chép mã', 'Copy code', 'コードをコピー'),
      () => {
        if (signal.aborted || !review.locked || !code.isConnected) return;
        void Promise.resolve()
          .then(() => navigator.clipboard.writeText(draft.code))
          .then(() => {
            copy.textContent = t('Đã sao chép', 'Copied', 'コピー済み');
          })
          .catch(() => {
            code.focus();
            code.select();
            copy.textContent = t('Dùng Ctrl/Cmd+C', 'Use Ctrl/Cmd+C', 'Ctrl/Cmd+C でコピー');
          });
      },
      header,
    );
    copy.className = 'test-primary';
    action(t('Tạo lại', 'Start over', '再作成'), () => start('', true));
    if (focused) reveal(box);
  }
  start();
  return () => {
    if (last !== review.locked) {
      last = review.locked;
      start('', !!last);
    }
  };
}
