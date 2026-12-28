import type { SourceReference, TestReport, TestTarget } from '@devanalyst/core';
import type { ComponentSnapshot, createComponentClient } from './component-client.js';
import type { InspectionSnapshot } from './inspection-client.js';
import type { ElementMetadata } from './metadata.js';
import { label, type DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import { createReview } from './test-review.js';
import { paintBlock } from './code-view.js';
import { showScenarios, testGuide } from './scenario-panel.js';
import { draftPanel } from './test-draft-panel.js';
import { runtimeChecks } from './runtime-checks.js';
import { controlsAt } from './overview.js';
import { suggestedEndpoints } from './api-fixtures-panel.js';

function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
const locationOf = (ref: SourceReference) =>
  ref.file + (ref.start ? ':' + ref.start.line + ':' + ref.start.column : '');
const rank = (target: TestTarget) =>
  target.renderForm ? (target.possibleForm ? 2 : 0) : target.kind === 'unit' ? 1 : 3;
const identityOf = (target: TestTarget) => locationOf(target.source) + '@' + target.revision;

export function createTestsPanel(
  body: HTMLElement,
  request: ReturnType<typeof createComponentClient>['testTargets'] | undefined,
  open: ((source: SourceReference, revision?: string) => Promise<void>) | undefined,
  ask?: (question: string) => void,
) {
  const section = add(body, 'section');
  section.className = 'test-targets-panel';
  section.hidden = true;
  const status = add(section, 'p');
  const live = runtimeChecks(section);
  status.setAttribute('role', 'status');
  const list = add(section, 'div');
  let identity = '',
    selected = '',
    key = '',
    epoch = 0;
  const vitestFormats = new Set<string>();
  let result: TestReport | undefined;
  let review: ReturnType<typeof createReview> | undefined;
  let graph: string | undefined;
  let generation = 0;
  let running = false;
  let suggestions: ReturnType<typeof suggestedEndpoints> = [];
  let next: (() => Promise<void>) | undefined;
  async function schedule(load: () => Promise<void>) {
    if (running) {
      next = load;
      return;
    }
    running = true;
    try {
      await load();
    } finally {
      running = false;
      const queued = next;
      next = undefined;
      if (queued) void schedule(queued);
    }
  }
  const host = document.createElement('section');
  let draft: AbortController | undefined;
  function discard() {
    draft?.abort();
    generation++;
    next = undefined;
    review = undefined;
    host.replaceChildren();
    host.remove();
  }
  function choose(target: TestTarget, card: HTMLElement, trigger?: HTMLButtonElement) {
    const report = result;
    if (!report || !request) return;
    card.after(host);
    const disabled = report.context.some((entry) =>
      entry.code.replace(/\s/g, '').includes('disabled={!' + target.name + '}'),
    );
    draft?.abort();
    const session = new AbortController();
    draft = session;
    const send = request;
    function show(current: ReturnType<typeof createReview>, snapshot: TestReport) {
      showScenarios(
        host,
        locale,
        target,
        current,
        open,
        disabled,
        (bar, guide) =>
          draftPanel(
            host,
            bar,
            locale,
            current,
            target,
            snapshot,
            send,
            session.signal,
            guide,
            refreshTargets,
            ask,
            suggestions,
            open,
          ),
        !!snapshot.generation,
      );
      if (trigger?.matches(':focus') && !session.signal.aborted) {
        body.scrollTop += host.getBoundingClientRect().top - body.getBoundingClientRect().top - 10;
        host.querySelector('h4')?.focus({ preventScroll: true });
      }
    }
    if (review && review.target === identityOf(target) && review.revision === report.graph) {
      show(review, report);
      return;
    }
    const run = ++generation;
    host.textContent = label(locale, 'waiting');
    const fetch = request;
    const load = async () => {
      if (run !== generation) return;
      const response = await fetch(report.snapshot, report.inspection, target.id);
      if (run !== generation) return;
      if (
        !response?.review ||
        response.review.target !== target.id ||
        !response.graph ||
        response.graph !== report.graph
      ) {
        host.textContent = label(locale, 'sourceChanged');
        return;
      }
      review = createReview(response.review.plan, identityOf(target), response.graph);
      show(review, report);
    };
    void schedule(load);
  }
  let locale: DisplayLanguage = 'en';
  let loading = false;
  function reset() {
    live.reset();
    epoch++;
    discard();
    graph = undefined;
    key = identity = selected = '';
    vitestFormats.clear();
    result = undefined;
    loading = false;
    status.textContent = '';
    list.replaceChildren();
  }
  function refreshTargets() {
    if (!request || !key || !identity) return;
    discard();
    selected = '';
    body.scrollTop = 0;
    loadTargets(request);
    status.tabIndex = -1;
    status.focus({ preventScroll: true });
  }
  function render() {
    const { t } = words(locale);
    const unknown = t('Chưa xác định', 'Unknown', '未確認');
    list.replaceChildren();
    if (!result) {
      status.textContent = loading ? label(locale, 'waiting') : label(locale, 'sourceChanged');
      return;
    }
    const { targets, candidates, limited } = result;
    const available = new Set(
      targets
        .filter((target) => target.kind === 'unit' || target.kind === 'component')
        .map(identityOf),
    );
    for (const key of vitestFormats) if (!available.has(key)) vitestFormats.delete(key);
    if (!available.has(selected)) selected = '';
    const units = targets.some((target) => target.kind === 'unit');
    if (available.size) {
      const guide = testGuide(locale, units && !!result.generation);
      list.append(guide.element);
      guide.show(
        'choose',
        units
          ? t(
              'Bấm tên hàm có nhãn Unit Test để xem dữ liệu mẫu và kết quả mong đợi.',
              'Choose a Unit Test function to review sample inputs and expected results.',
              'Unit Test の関数名を選ぶと、入力例と期待値が表示されます。',
            )
          : t(
              'Chọn tên có nhãn Component Test để xem bảng điều kiện.',
              'Choose a Component Test to review its conditions.',
              'Component Test を選び、条件表を確認します。',
            ),
      );
    }
    status.textContent = candidates.length
      ? t(
          'Chưa xác định được nơi gọi. Kiểm tra các vị trí sau.',
          'Ambiguous caller. Check these locations.',
          '呼び出し元の候補を確認してください。',
        )
      : targets.length
        ? available.size
          ? ''
          : t(
              'Chưa có hàm phù hợp để kiểm thử độc lập.',
              'No eligible standalone function found.',
              '単体テストに適した関数は見つかりません。',
            )
        : t(
            'Chưa tìm thấy đích từ JSX đã chọn.',
            'No target found for this JSX.',
            '選択した JSX の対象が見つかりません。',
          );
    if (limited)
      status.textContent +=
        (status.textContent ? ' · ' : '') + label(locale, result.reason ?? 'testScope');
    for (const candidate of candidates) add(list, 'code', locationOf(candidate));
    if (result.context.length) {
      const detail = add(list, 'details');
      add(detail, 'summary', t('JSX và nơi gọi', 'JSX and call site', 'JSX と呼び出し元'));
      for (const entry of result.context) {
        add(detail, 'code', locationOf(entry.source));
        paintBlock(add(detail, 'pre'), [
          { code: entry.code, line: entry.source.start?.line ?? null },
        ]);
      }
    }
    const reasons = {
      standalone: t(
        'Hàm export đồng bộ với dữ liệu đơn giản.',
        'Synchronous named export with simple data.',
        '単純なデータを扱う同期関数です。',
      ),
      local: t(
        'Logic nội bộ. Kiểm tra qua component.',
        'Local logic. Test via the component.',
        '内部処理です。コンポーネント経由で確認します。',
      ),
      hook: t(
        'Cần môi trường chạy hook.',
        'Requires a hook environment.',
        'フックの実行環境が必要です。',
      ),
      async: t(
        'Hàm bất đồng bộ cần kiểm thử riêng.',
        'Requires asynchronous testing.',
        '非同期テストが必要です。',
      ),
      effects: t(
        'Cần kiểm tra phụ thuộc hoặc tác dụng phụ.',
        'Review dependencies or side effects.',
        '依存関係や副作用を確認してください。',
      ),
      types: t(
        'Chưa xác minh được kiểu đầu vào hoặc kết quả.',
        'Input or result type unresolved.',
        '引数または戻り値の型が未確認です。',
      ),
      unresolved: t(
        'Chưa phân giải được phụ thuộc.',
        'Unresolved dependency.',
        '依存関係が未解決です。',
      ),
      limit: label(locale, 'partialAnalysis'),
    };
    const kinds = {
      unit: 'Unit Test',
      component: 'Component Test',
      hook: 'Hook Test',
      dependency: t('Cần xem xét', 'Needs review', '要確認'),
      unknown,
    };
    const references = {
      file: t('File cạnh module', 'Adjacent file', '隣接ファイル'),
      import: t('Import hàm', 'Imported', 'インポート'),
      call: t('Có lời gọi', 'Call found', '呼び出しあり'),
    };
    const buttons = new Map<HTMLButtonElement, string>();
    const ranked = [...targets].sort((a, b) => rank(a) - rank(b));
    for (const target of ranked) {
      const card = add(list, 'article');
      card.dataset['kind'] = target.kind;
      const head = add(card, 'div');
      const key = identityOf(target);
      if (target.kind === 'unit' || target.kind === 'component') {
        const button = add(head, 'button', target.name);
        button.type = 'button';
        button.className = 'test-pick';
        buttons.set(button, key);
        button.setAttribute('aria-pressed', String(selected === key));
        button.addEventListener('click', () => {
          if (selected !== key) discard();
          selected = key;
          for (const [item, value] of buttons)
            item.setAttribute('aria-pressed', String(value === key));
          choose(target, card, button);
        });
      } else add(head, 'strong', target.name);
      add(head, 'span', kinds[target.kind]);
      add(
        card,
        'p',
        target.renderForm
          ? t(
              'Điền form, bấm gửi và kiểm tra callback bằng React + jsdom · ',
              'Fill in the form, submit it and check the callback in React + jsdom · ',
              'React + jsdom でフォームを入力・送信し、コールバックを確認します · ',
            ) + target.renderForm.submit.callback
          : target.renderControl
            ? 'React + jsdom · ' +
              target.renderControl +
              ' · ' +
              (target.renderControl === 'submit' ? 'onSubmit' : 'onChange')
            : target.renderButton
              ? t(
                  'Kiểm tra disabled và onClick bằng React + jsdom.',
                  'Check disabled and onClick in React + jsdom.',
                  'React + jsdom で disabled と onClick を確認します。',
                )
              : target.async
                ? t(
                    'Hàm async với kết quả Promise có kiểu.',
                    'Async function with a typed Promise result.',
                    '戻り値の型が指定された非同期関数です。',
                  )
                : reasons[target.reason],
      );
      if (target.possibleForm)
        add(
          card,
          'p',
          t(
            'Phần tử này còn được dùng ở nơi khác. Chỉ chọn nếu đây là form đang mở.',
            'This element is also used elsewhere. Choose it only if this form is open.',
            'この要素は他の場所でも使われています。このフォームが開いている場合のみ選択してください。',
          ),
        );
      if (target.notes?.includes('load'))
        add(
          card,
          'p',
          t(
            'Khi chạy test, import file này sẽ chạy thêm mã khởi tạo hoặc thư viện.',
            'Importing this file in a test also runs setup code or packages.',
            'テストでこのファイルを読み込むと、初期化コードやライブラリも実行されます。',
          ),
        );
      if (target.notes?.includes('timezone'))
        add(
          card,
          'p',
          t(
            'Kết quả có thể đổi theo múi giờ của máy chạy test.',
            'The result can change with the time zone of the test machine.',
            '結果はテストを実行する環境のタイムゾーンによって変わることがあります。',
          ),
        );
      const ref = locationOf(target.source);
      if (open) {
        const jump = add(card, 'button', ref);
        jump.type = 'button';
        jump.title = label(locale, 'openSource');
        jump.addEventListener('click', () => void open(target.source));
      } else add(card, 'code', ref);
      const detail = add(card, 'details');
      add(
        detail,
        'summary',
        t('Nguồn và test liên quan', 'Source and related tests', 'ソースと関連テスト'),
      );
      add(detail, 'code', [...target.via, target.source].map(locationOf).join(' → '));
      if (target.preview) paintBlock(add(detail, 'pre'), [{ code: target.preview, line: null }]);
      const local = target.manifests.find((m) => m.file !== 'package.json');
      const frameworks = new Set([
        ...target.tests.flatMap((f) => f.runners),
        ...(local?.runners.length ? local.runners : target.manifests.flatMap((f) => f.runners)),
      ]);
      add(
        detail,
        'strong',
        t('Công cụ', 'Framework', 'フレームワーク') +
          ' · ' +
          ([...frameworks].join(', ') || unknown),
      );
      if (target.kind === 'unit' && (frameworks.size !== 1 || !frameworks.has('vitest'))) {
        const option = add(detail, 'label');
        const checkbox = add(option, 'input');
        checkbox.type = 'checkbox';
        option.append(t(' Xem định dạng Vitest', ' Preview Vitest format', ' Vitest 形式を確認'));
        const example = add(detail, 'output');
        const display = () => {
          example.hidden = !checkbox.checked;
          example.textContent = checkbox.checked
            ? target.source.file.replace(/\.[cm]?[jt]sx?$/, '.test.ts') +
              " · import { expect, it } from 'vitest'"
            : '';
        };
        checkbox.checked = vitestFormats.has(key);
        display();
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) vitestFormats.add(key);
          else vitestFormats.delete(key);
          display();
        });
      }
      if (selected === key) choose(target, card);
      for (const m of target.manifests)
        add(detail, 'p', m.file + ' · ' + (m.runners.join(', ') || unknown));
      for (const test of target.tests)
        add(
          detail,
          'p',
          references[test.reference] + ' · ' + test.file + ' ' + test.runners.join(', '),
        );
      if (!target.tests.length)
        add(
          detail,
          'p',
          t(
            'Chưa thấy file .test hoặc .spec cạnh module trong phạm vi cho phép.',
            'No adjacent .test or .spec file found in scope.',
            '範囲内の隣接する .test または .spec は見つかりません。',
          ),
        );
      add(
        detail,
        'p',
        t(
          'Chưa xác minh việc thu thập test và độ bao phủ.',
          'Test collection and coverage are unverified.',
          'テスト収集とカバレッジは未確認です。',
        ),
      );
      add(
        detail,
        'code',
        'VERIFIED · ' +
          t('Liên kết tĩnh', 'Static link', '静的参照') +
          ' · ' +
          (target.kind === 'unknown' ? 'UNKNOWN' : 'INFERRED') +
          ' · ' +
          kinds[target.kind] +
          ' · ' +
          target.revision.slice(0, 10),
      );
    }
    if (targets.length)
      add(
        list,
        'p',
        label(locale, 'noCache') + ' · ' + new Date(result.observedAt).toLocaleTimeString(locale),
      );
  }
  function update(
    language: DisplayLanguage,
    element: Element | null,
    metadata: ElementMetadata | null,
    snapshot: ComponentSnapshot | null,
    inspection: InspectionSnapshot | null,
  ) {
    const changed = locale !== language;
    locale = language;
    const mapping = metadata?.mapping;
    const analysis = inspection?.analysis;
    if (
      !request ||
      !metadata ||
      metadata.redacted ||
      mapping?.status !== 'VERIFIED' ||
      !inspection ||
      inspection.elementId !== mapping.elementId ||
      inspection.revision !== mapping.revision ||
      !snapshot ||
      snapshot.state === 'FAILED' ||
      analysis?.state === 'FAILED' ||
      analysis?.state === 'STALE' ||
      analysis?.cache === 'stale'
    ) {
      reset();
      status.textContent = label(locale, metadata?.redacted ? 'private' : 'unmapped');
      return;
    }
    if (identity !== inspection.requestId) reset();
    identity = inspection.requestId;
    if (snapshot.state !== 'READY' || analysis?.state !== 'READY') {
      status.textContent = label(locale, 'waiting');
      list.replaceChildren();
      key = '';
      epoch++;
      generation++;
      draft?.abort();
      return;
    }
    const controls = metadata.source ? controlsAt(snapshot.items, metadata.source) : [];
    suggestions = suggestedEndpoints(controls);
    if (metadata.source) live.update(element, controls, language, snapshot.requestId);
    else live.reset();
    if (key === snapshot.requestId) {
      if (changed) render();
      return;
    }
    draft?.abort();
    key = snapshot.requestId;
    loadTargets(request);
  }
  function loadTargets(fetch: NonNullable<typeof request>) {
    const run = ++epoch;
    loading = true;
    result = undefined;
    render();
    void fetch(key, identity).then((report) => {
      if (run !== epoch) return;
      loading = false;
      if (!report || graph !== report.graph) {
        selected = '';
        discard();
      }
      graph = report?.graph;
      result = report;
      render();
    });
  }
  return {
    section,
    reset,
    update,
    leave() {
      live.reset();
      draft?.abort();
      key = '';
      generation++;
      epoch++;
    },
  };
}
