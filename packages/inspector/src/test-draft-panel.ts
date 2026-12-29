import type {
  SourceReference,
  TestDraft,
  TestDraftIntent,
  TestReport,
  TestTarget,
} from '@devanalyst/core';
import { isRendered, validRun, type createReview } from './test-review.js';
import { coveragePanel } from './specification-panel.js';
import { comparisonPanel } from './comparison-panel.js';
import type { createComponentClient } from './component-client.js';
import { label as uiLabel, type DisplayLanguage } from './inspection-strings.js';
import type { testGuide } from './scenario-panel.js';
import { paintBlock, inlineCode } from './code-view.js';
import { words } from './qa-cases.js';
import { apiFixturesPanel, type suggestedEndpoints } from './api-fixtures-panel.js';
import type { LocalSetup } from './api-fixtures.js';

type Preview = Extract<TestDraft, { stage: 'preview' }>;

function providerName(preview?: Preview) {
  if (!preview) return 'AI';
  return preview.destination.provider === 'claude' ? 'Claude' : 'Codex';
}

function connectionMessage(error: string, locale: DisplayLanguage, provider: string) {
  const { t } = words(locale);
  switch (error) {
    case 'AI_PROVIDER_UNAVAILABLE':
      return t(
        `Chưa kết nối được với ${provider}. Kiểm tra mạng hoặc đợi một lát rồi thử lại.`,
        `Couldn’t reach ${provider}. Check your connection or wait a moment and try again.`,
        `${provider} に接続できません。ネットワークを確認するか、少し待ってから再試行してください。`,
      );
    case 'AI_TIMEOUT':
      return t(
        `${provider} chưa phản hồi kịp. Hãy thử lại sau ít phút.`,
        `${provider} took too long to respond. Try again in a few minutes.`,
        `${provider} の応答がタイムアウトしました。数分後に再試行してください。`,
      );
    case 'AI_AUTH_UNAVAILABLE':
      return t(
        `Hãy đăng nhập lại vào ${provider} trong terminal rồi thử lại.`,
        `Sign in to ${provider} again in your terminal, then retry.`,
        `ターミナルで ${provider} に再ログインしてから再試行してください。`,
      );
    case 'AI_RATE_LIMITED':
      return t(
        'Đã gửi quá nhiều yêu cầu. Đợi một lát rồi thử lại.',
        'Too many requests. Wait a moment and try again.',
        'リクエストが多すぎます。少し待ってから再試行してください。',
      );
    case 'AI_QUOTA_EXHAUSTED':
      return t(
        `Đã hết lượt sử dụng ${provider}. Thử lại khi tài khoản có thêm lượt.`,
        `The ${provider} usage limit was reached. Retry when quota is available.`,
        `${provider} の利用上限に達しました。利用枠が回復してから再試行してください。`,
      );
    case 'AI_CLI_FAILED':
      return t(
        `Không chạy được yêu cầu. Kiểm tra ${provider} trong terminal rồi thử lại.`,
        `The request failed. Check ${provider} in your terminal and try again.`,
        `リクエストに失敗しました。ターミナルで ${provider} を確認してから再試行してください。`,
      );
    case 'ANALYSIS_BUSY':
    case 'AI_QUEUE_FULL':
      return t(
        'DevAnalyst đang bận. Đợi một lát rồi thử lại.',
        'DevAnalyst is busy. Try again shortly.',
        'DevAnalyst は処理中です。少し待ってから再試行してください。',
      );
    case 'BRIDGE_DISCONNECTED':
      return uiLabel(locale, 'followupDisconnected');
  }
}

export function draftPanel(
  parent: HTMLElement,
  bar: HTMLElement,
  locale: DisplayLanguage,
  review: ReturnType<typeof createReview>,
  target: TestTarget,
  report: TestReport,
  request: ReturnType<typeof createComponentClient>['testTargets'],
  signal: AbortSignal,
  guide: ReturnType<typeof testGuide>,
  refreshTargets: () => void,
  ask?: (question: string) => void,
  suggestions: ReturnType<typeof suggestedEndpoints> = [],
  open?: (source: SourceReference, revision?: string) => Promise<void>,
) {
  let runner: 'vitest' | 'jest' = 'vitest';
  const t = (vi: string, en: string, ja: string) =>
    words(locale)
      .t(vi, en, ja)
      .replaceAll('Vitest', runner === 'jest' ? 'Jest' : 'Vitest');
  const box = document.createElement('section');
  box.className = 'test-draft';
  box.tabIndex = -1;
  box.setAttribute('aria-label', t('Bản nháp Vitest', 'Vitest draft', 'Vitest 下書き'));
  const coverage = coveragePanel(locale, target, review, open);
  const comparison = comparisonPanel(
    locale,
    target,
    review,
    report,
    request,
    signal,
    (error) => connectionMessage(error, locale, 'DevAnalyst'),
    () => !!work,
    open,
  );
  parent.append(coverage.element, comparison.element, box);
  let work: AbortController | undefined;
  let last = review.locked;
  const reload = t('Tải lại danh sách hàm', 'Refresh targets', '対象を再取得');
  let closeReview: (() => void) | undefined;
  function stop() {
    coverage.update();
    comparison.ran();
    closeReview?.();
    work?.abort();
    work = undefined;
    box.removeAttribute('data-local');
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
    const approved = review.locked;
    if (!approved) return;
    coverage.update();
    comparison.ran();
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
        signal.aborted ||
        !approved ||
        approved !== review.locked ||
        !data ||
        typeof data !== 'object' ||
        !('type' in data) ||
        data.type !== 'devanalyst.test' ||
        !('status' in data) ||
        typeof data.status !== 'string' ||
        data.status.length > 640
      )
        return;
      window.clearTimeout(timeout);
      status.textContent = data.status;
      box.querySelector('.test-diagnose')?.remove();
      const duplicate = 'duplicate' in data && data.duplicate === true;
      const run =
        (duplicate || ('saved' in data && data.saved === true)) &&
        'run' in data &&
        validRun(data.run, approved.cases)
          ? data.run
          : undefined;
      coverage.update(run, !run && duplicate);
      comparison.ran(run);
      const ids = run?.failed ?? [];
      const rows = review.locked?.cases.filter((row) => ids.includes(row.id));
      if (ask && rows?.length && rows.length === ids.length) {
        const intro = t(
          'Phân tích các ca lỗi và đề xuất sửa mã. Giữ nguyên kỳ vọng. Nêu rõ nếu thiếu bằng chứng.',
          'Diagnose the failed cases and propose a source fix. Preserve expectations. Identify missing evidence.',
          '失敗の原因と修正案を示し、期待値は変更しないでください。根拠不足を明記してください。',
        );
        const details = rows
          .map(
            (r) =>
              r.id +
              ' ' +
              (r.expected.length < 200
                ? (r.input.length + r.expected.length < 320 ? r.input : '…') + ' → ' + r.expected
                : ''),
          )
          .join('\n');
        const question =
          intro +
          '\n' +
          target.name +
          '\n' +
          (intro.length + target.name.length + details.length + 2 <= 500
            ? details
            : rows.map((r) => r.id).join(', '));
        const diagnose = action(
          t(
            'Xem câu hỏi phân tích lỗi với AI',
            'Review failure question for AI',
            'AI への失敗分析の質問を確認',
          ),
          () => ask(question),
        );
        diagnose.className = 'test-diagnose';
        status.after(diagnose);
      }
      if ('saved' in data && data.saved === true && !box.querySelector('.test-refresh')) {
        guide.show(
          'ready',
          t(
            'Đã lưu file. Để thêm ca mới, tải lại danh sách hàm rồi chọn lại hàm cần kiểm thử.',
            'File saved. To add more cases, refresh the list and select the function again.',
            '保存しました。ケースを追加するには、一覧を更新して関数を選び直します。',
          ),
        );
        action(reload, refreshTargets).className = 'test-refresh';
      }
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
  const label = isRendered(target)
    ? t(
        'Sinh Component Test với AI',
        'Generate component tests with AI',
        'AI でコンポーネントテストを生成',
      )
    : t('Sinh Unit Test với AI', 'Generate unit tests with AI', 'AI で単体テストを生成');
  /** Names for form cases come from the approved result, so they need no provider. */
  const provider = !!report.generation && !target.renderForm;
  const environment: LocalSetup = {};
  // An unfinished endpoint table must not fall back to the shared response.
  let blocked = false;
  // A form test uses the providers of the application and blocks every request.
  if (isRendered(target) && !target.renderForm) {
    const options = add('details', '', parent);
    add(
      'summary',
      t('Môi trường Vitest cục bộ', 'Local Vitest setup', 'ローカル Vitest 設定'),
      options,
    );
    add(
      'p',
      t(
        'Cần cài thư viện đã chọn và jsdom. Dùng một phản hồi giả cho mọi request hoặc khai báo theo từng endpoint. Chỉ dùng dữ liệu thử.',
        'Install selected libraries and jsdom. Use one response for all mocked requests, or define each endpoint. Use isolated fixtures only.',
        '選択したライブラリと jsdom が必要です。全リクエストに同じ応答を使うか、エンドポイントごとに定義します。テスト専用です。',
      ),
      options,
    );
    const profile = add('select', '', options);
    const responseLabel = t('Phản hồi API giả', 'Mock API response', 'モック API 応答');
    profile.setAttribute('aria-label', responseLabel);
    profile.disabled = true;
    const profiles = [
      ['', '200 · {}'],
      ['list', '200 · items'],
      ['unauthorized', '401 · Unauthorized'],
      ['invalid', '422 · Invalid input'],
      ['serverError', '500 · Server error'],
      ['offline', t('Mất mạng', 'Network error', 'ネットワークエラー')],
    ] as const;
    for (const [value, name] of profiles) add('option', name, profile).value = value;
    const perEndpoint = add(
      'option',
      t('Theo từng endpoint…', 'Per endpoint…', 'エンドポイント別…'),
      profile,
    );
    perEndpoint.value = 'endpoints';
    const fixtures = apiFixturesPanel(
      locale,
      suggestions,
      () => environment,
      (value) => {
        clearFixtures();
        blocked = !value;
        Object.assign(environment, value);
        start();
      },
    );
    function clearFixtures() {
      blocked = false;
      delete environment.endpoints;
      delete environment.attempts;
      delete environment.callbacks;
      delete environment.retry;
    }
    const applyProfile = () => {
      clearFixtures();
      const custom = profile.value === 'endpoints' && !profile.disabled;
      const value = profiles.find(([key]) => key === profile.value)?.[0];
      if (value && !profile.disabled) environment.response = value;
      else delete environment.response;
      fixtures.show(custom);
      if (custom) fixtures.update();
      else start();
    };
    profile.onchange = applyProfile;
    for (const [key, name] of [
      ['redux', 'Redux Toolkit'],
      ['query', 'TanStack Query'],
      ['router', 'MemoryRouter'],
      ['fetch', 'Mock fetch'],
      ['axios', 'Mock Axios'],
    ] as const) {
      const option = add('label', '', options);
      const check = add('input', '', option);
      check.type = 'checkbox';
      option.append(' ' + name + ' ');
      check.onchange = () => {
        if (check.checked) environment[key] = true;
        else delete environment[key];
        profile.disabled = !environment.fetch && !environment.axios;
        if (profile.disabled) profile.value = '';
        applyProfile();
      };
    }
    const profileLabel = add('label', responseLabel + ' ', options);
    profileLabel.append(profile);
    options.append(fixtures.element);
    box.before(options);
  }
  function preview(approved?: Preview, local = false) {
    if (!review.locked || work || blocked || (!local && !provider)) return;
    void run(
      {
        action: 'preview',
        ...(local ? { local: { ...environment } } : {}),
        format: runner,
        graph: review.locked.revision,
        language: locale,
        cases: review.locked.cases.map((c) => ({ ...c })),
      },
      approved,
    );
  }
  if (target.kind === 'unit') {
    const select = add('select', '', bar);
    select.setAttribute('aria-label', t('Trình chạy test', 'Test runner', 'テストランナー'));
    for (const name of ['Vitest', 'Jest']) add('option', name, select).value = name.toLowerCase();
    select.onchange = () => {
      runner = select.value === 'jest' ? 'jest' : 'vitest';
      guide.runner(runner === 'jest' ? 'Jest' : 'Vitest');
      box.setAttribute('aria-label', t('Bản nháp Vitest', 'Vitest draft', 'Vitest 下書き'));
      start();
    };
  }
  const entry = action(
    label,
    () => {
      if (box.dataset['stage'] !== 'idle' && !box.hasAttribute('data-local')) return reveal(box);
      preview();
    },
    bar,
  );
  entry.hidden = !!target.renderForm;
  const offlineLabel = t('Tạo test không dùng AI', 'Generate without AI', 'AI なしで生成');
  const offline = action(offlineLabel, () => preview(undefined, true), bar);
  const hint = t(
    'Xem trước trên máy trước khi gửi AI',
    'Preview locally before sending to AI',
    '送信前にローカルで確認',
  );
  function start(message = '', focus = false) {
    stop();
    box.dataset['stage'] = 'idle';
    offline.textContent = offlineLabel;
    offline.disabled = !review.locked || blocked;
    const allowProvider = provider && !Object.keys(environment).length;
    offline.className = allowProvider ? '' : 'test-primary';
    entry.className = allowProvider ? 'test-primary' : '';
    entry.title = hint;
    entry.textContent = label;
    entry.disabled = !review.locked || !allowProvider;
    if (signal.aborted) return;
    if (message) add('p', message).setAttribute('role', 'alert');
    if (!review.locked) {
      parent.prepend(guide.element);
      guide.show(
        'review',
        t(
          'Chọn ca, kiểm tra kết quả mong đợi rồi bấm “Xác nhận bộ ca”. Chỉ dùng dữ liệu giả.',
          'Select cases, check expected results, then choose “Confirm cases”. Use synthetic data only.',
          'ケースを選び、期待値を確認して「ケースを確定」を押します。合成データのみ使用してください。',
        ),
      );
    } else {
      box.prepend(guide.element);
      guide.show(
        allowProvider ? 'preview' : 'review',
        allowProvider
          ? t(
              'Bấm “' + label + '” để xem trước trên máy. Bạn sẽ duyệt dữ liệu trước khi gửi.',
              'Choose “' + label + '” to preview the data locally before sending.',
              '「' + label + '」で送信前にデータを確認できます。',
            )
          : t(
              'Bấm “Tạo test không dùng AI” để xem mã trên máy.',
              'Choose “Generate without AI” to build a local draft.',
              '「AI なしで生成」でローカルの下書きを作成します。',
            ),
      );
    }
    if (!report.generation && !target.renderForm) {
      add(
        'p',
        t(
          'Bật ai.enabled và ai.generateTests để AI đặt tên ca kiểm thử.',
          'Enable ai.enabled and ai.generateTests for AI-assisted case names.',
          'AI による命名には ai.enabled と ai.generateTests を有効にしてください。',
        ),
      );
    }
    if (focus) reveal(entry.disabled ? box : entry);
  }
  function steps(stage: 'preview' | 'generating' | 'ready', hint: string) {
    box.replaceChildren(guide.element);
    box.dataset['stage'] = stage;
    guide.show(stage === 'generating' ? 'preview' : stage, hint);
  }
  const cancel = t('Hủy', 'Cancel', 'キャンセル');
  function showRetry(message: string, approved: Preview | undefined, focused: boolean) {
    steps(
      'preview',
      t(
        'Bộ ca đã xác nhận vẫn được giữ trong tab này.',
        'Your confirmed cases are still here.',
        '確定済みのケースはこのタブに保持されています。',
      ),
    );
    entry.disabled = false;
    offline.disabled = false;
    entry.textContent = t('Xem lỗi', 'View error', 'エラーを表示');
    const alert = add('div');
    alert.className = 'test-retry';
    alert.setAttribute('role', 'alert');
    add('strong', message, alert);
    if (approved) {
      const destination = providerName(approved) + ' · ' + approved.destination.model;
      add(
        'p',
        t(
          `“Thử lại” sẽ gửi lại dữ liệu đã duyệt cho ${destination} để tạo bản nháp Vitest.`,
          `Retry sends the approved data to ${destination} again to generate the Vitest draft.`,
          `「再試行」で承認済みデータを ${destination} に再送し、Vitest 下書きを生成します。`,
        ),
        alert,
      );
    }
    const retry = action(uiLabel(locale, 'retry'), () => {
      if (retry.isConnected) preview(approved);
    });
    retry.className = 'test-primary';
    if (approved) action(t('Xem lại dữ liệu', 'Review data', '送信内容を確認'), () => preview());
    if (focused) reveal(retry);
  }
  async function run(intent: Exclude<TestDraftIntent, { action: 'cancel' }>, approved?: Preview) {
    if (signal.aborted || !review.locked || work) return;
    comparison.cancel();
    coverage.update();
    const controller = new AbortController();
    work = controller;
    entry.disabled = true;
    offline.disabled = true;
    const generating = intent.action === 'generate';
    entry.removeAttribute('title');
    entry.className = '';
    entry.textContent = generating
      ? t('Đang sinh mã…', 'Generating…', '生成中…')
      : t('Đang kiểm tra…', 'Checking…', '確認中…');
    steps(
      generating ? 'generating' : 'preview',
      generating
        ? t(
            'AI đặt tên các ca. DevAnalyst tạo mã từ các giá trị đã duyệt.',
            'AI names the cases. DevAnalyst builds assertions from your approved values.',
            'AI がケース名を付け、承認済みの値から DevAnalyst がコードを生成します。',
          )
        : hint,
    );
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
      (draft.runner ?? 'vitest') !== runner ||
      draft.target !== target.id ||
      (intent.action === 'generate'
        ? draft.stage !== 'ready' || draft.grant !== intent.grant
        : intent.local
          ? draft.stage !== 'ready' || draft.destination !== null
          : draft.stage !== 'preview')
    ) {
      if (error === 'SOURCE_CHANGED') {
        start(
          t(
            'Nguồn hoặc phiên duyệt đã thay đổi. Tải lại danh sách để chọn lại hàm. Các chỉnh sửa ca hiện tại sẽ bị xóa.',
            'Source or review changed. Refresh to select the function again. This discards current case edits.',
            'ソースまたは確認状態が変わりました。一覧を更新して関数を選び直してください。ケースの編集は破棄されます。',
          ),
          focused,
        );
        action(reload, refreshTargets);
        return;
      }
      const message = connectionMessage(error, locale, providerName(approved));
      if (message) return showRetry(message, generating ? approved : undefined, focused);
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
    // Retry is explicit consent for the same request. The previous grant was consumed.
    if (
      draft.stage === 'preview' &&
      approved &&
      draft.payload === approved.payload &&
      draft.file === approved.file &&
      draft.destination.provider === approved.destination.provider &&
      draft.destination.model === approved.destination.model
    ) {
      void run({ action: 'generate', grant: draft.grant }, draft);
      return;
    }
    box.toggleAttribute('data-local', !draft.destination);
    if (!draft.destination) {
      guide.local();
      guide.runner(runner === 'jest' ? 'Jest' : 'Vitest');
    }
    steps(
      draft.stage,
      draft.stage === 'preview'
        ? t(
            'Kiểm tra dữ liệu bên dưới rồi bấm “Gửi AI và tạo bản nháp Vitest”. Ghi chú PM ở lại trình duyệt.',
            'Review the payload, then send it to generate a Vitest draft. PM notes stay in the browser.',
            '内容を確認し、AI に送信して Vitest 下書きを作成します。メモは送信されません。',
          )
        : t(
            'Bấm mã ca để xem dòng kiểm tra. Đối chiếu mã trước khi lưu hoặc sao chép.',
            'Choose a case ID to find its assertion. Check the code before saving or copying.',
            'ケース ID で検証行に移動します。保存やコピーの前にコードを確認してください。',
          ),
    );
    entry.disabled = false;
    offline.disabled = false;
    if (!draft.destination) {
      offline.textContent = t('Tạo lại trên máy', 'Regenerate locally', 'ローカルで再生成');
      entry.textContent = label;
      entry.disabled = !provider || !!Object.keys(environment).length;
    } else
      entry.textContent =
        draft.stage === 'preview'
          ? t('Xem dữ liệu', 'View data', '送信内容を表示')
          : t('Xem bản nháp', 'View draft', '下書きを表示');
    const header = add('div');
    header.className = 'test-draft-head';
    add(
      'strong',
      target.name +
        ' · ' +
        (draft.destination
          ? draft.destination.provider + ' · ' + draft.destination.model
          : offlineLabel),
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
      add('span', draft.bytes + ' bytes', header);
      const payload = add('pre');
      inlineCode(payload, draft.payload);
      payload.tabIndex = 0;
      action(
        t(
          'Gửi AI và tạo bản nháp Vitest',
          'Send to AI and generate Vitest draft',
          'AI に送信して Vitest 下書きを作成',
        ),
        () => void run({ action: 'generate', grant: draft.grant }, draft),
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
      if (permissions.run && (existing ? permissions.merge : permissions.write)) {
        guide.show(
          'ready',
          t(
            'Bấm mã ca để xem dòng kiểm tra. Chọn “' +
              title +
              '”, duyệt phần ghi file rồi bấm “Chạy Vitest”.',
            'Select a case ID to locate its assertion. Choose “' +
              title +
              '”, review the changes, then run Vitest.',
            'ケース ID で検証行を表示します。「' +
              title +
              '」で変更を確認し、保存してから Vitest を実行します。',
          ),
        );
      }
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
    const code = add('pre');
    code.tabIndex = 0;
    code.setAttribute('aria-label', t('Bản nháp Vitest', 'Vitest draft', 'Vitest 下書き'));
    paintBlock(code, [{ code: draft.code, line: 1, verbatim: true }]);
    function selectCode(first: Node, last: Node) {
      code.focus({ preventScroll: true });
      const range = document.createRange();
      range.setStartBefore(first);
      range.setEndAfter(last);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    code.onkeydown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        selectCode(code, code);
      }
    };
    const links = add('div');
    links.className = 'test-lines';
    for (const { id, line } of draft.lines) {
      const row = code.children.item(line - 1);
      if (!(row instanceof HTMLElement)) continue;
      row.dataset['assertion'] = id;
      action(
        id + ' · L' + line,
        () => {
          let last = row;
          while (
            !last.textContent?.trimEnd().endsWith(';') &&
            last.nextElementSibling instanceof HTMLElement
          )
            last = last.nextElementSibling;
          selectCode(row, last);
          const body = parent.closest<HTMLElement>('#panel-body');
          if (body && code.getBoundingClientRect().top < bar.getBoundingClientRect().bottom)
            body.scrollTop +=
              code.getBoundingClientRect().top - bar.getBoundingClientRect().bottom - 4;
          code.scrollTop += row.getBoundingClientRect().top - code.getBoundingClientRect().top - 28;
        },
        links,
      );
    }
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
            selectCode(code, code);
            copy.textContent = t('Dùng Ctrl/Cmd+C', 'Use Ctrl/Cmd+C', 'Ctrl/Cmd+C でコピー');
          });
      },
      header,
    );
    if (!permissions) copy.className = 'test-primary';
    action(t('Tạo lại', 'Start over', '再作成'), () => start('', true));
    if (focused) reveal(box);
  }
  start();
  return () => {
    comparison.refresh();
    if (last !== review.locked) {
      last = review.locked;
      start('', !!last);
    } else if (!last) coverage.update();
  };
}
