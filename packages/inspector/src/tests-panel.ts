import type { SourceReference, TestReport, TestTarget } from '@devanalyst/core';
import type { ComponentSnapshot, createComponentClient } from './component-client.js';
import { canRetry, type InspectionSnapshot } from './inspection-client.js';
import type { ElementMetadata } from './metadata.js';
import { label, type DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import { createReview, isRendered } from './test-review.js';
import { analysisOf, approvalRunning } from './draft-view.js';
import { paintBlock } from './code-view.js';
import { showScenarios } from './scenario-panel.js';
import { draftPanel } from './test-draft-panel.js';
import { runtimeChecks } from './runtime-checks.js';
import { controlsAt } from './overview.js';
import { suggestedEndpoints } from './api-fixtures-panel.js';
import {
  createSession,
  hasTest,
  lastResult,
  targetDetails,
  targetNotes,
  unitPanel,
} from './unit-panel.js';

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
/** Local values of a component. Their screen lists conditions, but no test can be created. */
const isCondition = (target: TestTarget) => target.kind === 'component' && !isRendered(target);
/** Targets with a screen of their own. The others only state why they need another kind of test. */
const isTestable = (target: TestTarget) => target.kind === 'unit' || target.kind === 'component';

/** A list of what can be tested, then one screen for the chosen target. */
export function createTestsPanel(
  body: HTMLElement,
  request: ReturnType<typeof createComponentClient>['testTargets'] | undefined,
  open: ((source: SourceReference, revision?: string) => Promise<void>) | undefined,
  ask?: (question: string, target: TestTarget) => void,
) {
  const section = add(body, 'section');
  section.className = 'test-targets-panel';
  section.hidden = true;
  const status = add(section, 'p');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  const back = add(section, 'button');
  back.type = 'button';
  back.className = 'test-link test-back';
  back.onclick = () => {
    const key = selected;
    close();
    render();
    body.scrollTop = listScroll;
    const button = buttons.get(key);
    const group = button?.closest('details');
    if (group) group.open = true;
    button?.focus({ preventScroll: true });
  };
  const list = add(section, 'div');
  const host = add(section, 'section');
  const live = runtimeChecks(section);
  let identity = '',
    selected = '',
    key = '',
    epoch = 0,
    listScroll = 0;
  const buttons = new Map<string, HTMLButtonElement>();
  const reviews = new Map<
    string,
    { review: ReturnType<typeof createReview>; session: ReturnType<typeof createSession> }
  >();
  let result: TestReport | undefined;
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
  let draft: AbortController | undefined;
  /** The target on screen. A new analysis of the same source updates its target and report. */
  let shown:
    | {
        target: TestTarget;
        report: TestReport;
        locale: DisplayLanguage;
        /** Ends an approval, a payload or an error of the earlier analysis. The cases stay. */
        renew?: () => void;
      }
    | undefined;
  let subject: Element | null = null;
  /** Why the element on screen cannot be analysed at the moment. */
  let failure: string | undefined;
  /** Requests of the target on screen wait here while its element is analysed again. */
  let refresh: { done: Promise<void>; finish: () => void } | undefined;
  function settle() {
    refresh?.finish();
    refresh = undefined;
  }
  /** Leave the screen of a target. Its cases stay until the source changes. */
  function close() {
    draft?.abort();
    shown = undefined;
    settle();
    generation++;
    next = undefined;
    selected = '';
    host.className = '';
    host.replaceChildren();
  }
  /**
   * Sends the requests of a target with its latest analysis. A new analysis of the same source
   * drops the request in progress, which is then sent again. AI requests are never repeated.
   */
  function sender(
    ask: NonNullable<typeof request>,
    current: NonNullable<typeof shown>,
    signal: AbortSignal,
  ): NonNullable<typeof request> {
    return async (_snapshot, _inspection, _target, job) => {
      for (;;) {
        await refresh?.done;
        if (signal.aborted) return;
        if (failure) {
          job?.failed(failure);
          return;
        }
        const { snapshot, inspection } = current.report;
        const analysis = analysisOf(current.report);
        let error: string | undefined;
        const response = await ask(
          snapshot,
          inspection,
          current.target.id,
          job && {
            ...job,
            failed: (code) => {
              error = code;
            },
          },
        );
        if (!response && (!error || error === 'SOURCE_CHANGED') && !job?.signal.aborted) {
          // The answer can be dropped just before the panel is told about the new analysis.
          await new Promise((done) => window.setTimeout(done, 200));
          await refresh?.done;
          const renewed = analysis !== analysisOf(current.report);
          if (renewed && job?.intent.action !== 'generate') continue;
        }
        if (error) job?.failed(error);
        return response;
      }
    };
  }
  function choose(target: TestTarget) {
    const report = result;
    if (!report || !request) return;
    draft?.abort();
    settle();
    const controller = new AbortController();
    draft = controller;
    const fetch = request;
    const identity = identityOf(target);
    function show(entry: NonNullable<ReturnType<typeof reviews.get>>, snapshot: TestReport) {
      const { review, session } = entry;
      const current: NonNullable<typeof shown> = { target, report: snapshot, locale };
      shown = current;
      const send = sender(fetch, current, controller.signal);
      const onRenew = (renew: () => void) => {
        current.renew = renew;
      };
      if (target.kind === 'unit')
        unitPanel({
          host,
          locale,
          target,
          review,
          session,
          report: snapshot,
          request: send,
          signal: controller.signal,
          open,
          ask,
          reload() {
            loadTargets(fetch);
            status.focus({ preventScroll: true });
          },
          settled: () => !refresh,
          onRenew,
        });
      else {
        const disabled = snapshot.context.some((entry) =>
          entry.code.replace(/\s/g, '').includes('disabled={!' + target.name + '}'),
        );
        showScenarios(
          host,
          locale,
          target,
          review,
          open,
          disabled,
          (bar, guide) =>
            draftPanel(
              host,
              bar,
              locale,
              review,
              target,
              snapshot,
              send,
              controller.signal,
              guide,
              refreshTargets,
              onRenew,
              ask,
              suggestions,
              open,
            ),
          !!snapshot.generation,
        );
        for (const note of targetNotes(target, locale)) add(host, 'p', note);
        host.append(targetDetails(target, locale));
      }
      if (back.matches(':focus') || status.matches(':focus'))
        host.querySelector('h4')?.focus({ preventScroll: true });
    }
    const known = reviews.get(identity);
    if (known && known.review.revision === report.graph) return show(known, report);
    const run = ++generation;
    host.textContent = label(locale, 'waiting');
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
      const entry = {
        review: createReview(response.review.plan, identity, response.graph),
        session: createSession(target),
      };
      reviews.set(identity, entry);
      show(entry, report);
    };
    void schedule(load);
  }
  let locale: DisplayLanguage = 'en';
  let loading = false;
  function reset() {
    live.reset();
    epoch++;
    close();
    reviews.clear();
    graph = failure = undefined;
    key = identity = '';
    result = undefined;
    loading = false;
    status.textContent = '';
    list.replaceChildren();
    back.hidden = true;
    delete section.dataset['view'];
  }
  function refreshTargets() {
    if (!request || !key || !identity) return;
    reviews.delete(selected);
    close();
    body.scrollTop = 0;
    loadTargets(request);
    status.focus({ preventScroll: true });
  }
  function render() {
    const { t } = words(locale);
    list.replaceChildren();
    buttons.clear();
    const target = result?.targets.find(
      (item) => isTestable(item) && identityOf(item) === selected,
    );
    section.dataset['view'] = target ? 'target' : 'list';
    list.hidden = !!target;
    host.hidden = !target;
    back.hidden = !target;
    back.textContent = '‹ ' + t('Danh sách', 'All targets', '一覧');
    if (!result) {
      status.textContent = loading ? label(locale, 'waiting') : label(locale, 'sourceChanged');
      return;
    }
    if (target) {
      status.textContent = '';
      choose(target);
      return;
    }
    selected = '';
    const { targets, candidates, limited } = result;
    const testable = targets.filter(isTestable).sort((a, b) => rank(a) - rank(b));
    status.textContent = candidates.length
      ? t(
          'Chưa xác định được nơi gọi. Kiểm tra các vị trí sau.',
          'Ambiguous caller. Check these locations.',
          '呼び出し元の候補を確認してください。',
        )
      : !targets.length
        ? t(
            'Chưa tìm thấy đích từ JSX đã chọn.',
            'No target found for this JSX.',
            '選択した JSX の対象が見つかりません。',
          )
        : !testable.length
          ? t(
              'Chưa có hàm phù hợp để kiểm thử độc lập.',
              'No eligible standalone function found.',
              '単体テストに適した関数は見つかりません。',
            )
          : testable.some((item) => item.kind === 'unit')
            ? t(
                'Chọn hàm muốn test.',
                'Choose a function to test.',
                'テストする関数を選択してください。',
              )
            : t(
                'Chọn phần muốn test.',
                'Choose what to test.',
                'テストする対象を選択してください。',
              );
    for (const candidate of candidates) add(list, 'code', locationOf(candidate));
    const direct = testable.filter((item) => !isCondition(item));
    const conditions = testable.filter(isCondition);
    direct.forEach((item, index) => {
      drawTarget(list, item, 'test-target-' + index);
    });
    if (conditions.length) {
      const group = add(list, 'details');
      group.className = 'test-conditions';
      group.open = !direct.length;
      add(
        group,
        'summary',
        t('Chỉ xem điều kiện', 'Conditions only', '条件のみ') + ' · ' + conditions.length,
      );
      conditions.forEach((item, index) => {
        drawTarget(group, item, 'test-condition-' + index);
      });
    }
    drawOthers(targets.filter((item) => !isTestable(item)));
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
    if (limited) add(list, 'p', label(locale, result.reason ?? 'testScope'));
    if (targets.length)
      add(
        list,
        'p',
        label(locale, 'noCache') + ' · ' + new Date(result.observedAt).toLocaleTimeString(locale),
      ).className = 'test-time';
  }
  function drawTarget(parent: HTMLElement, target: TestTarget, id: string) {
    const { t } = words(locale);
    const identity = identityOf(target);
    const button = add(parent, 'button');
    button.type = 'button';
    button.className = 'test-pick';
    button.dataset['kind'] = target.kind;
    button.setAttribute('aria-label', target.name);
    button.setAttribute('aria-describedby', id);
    buttons.set(identity, button);
    const about = add(button, 'span');
    add(about, 'strong', target.name);
    const place = add(about, 'span');
    place.id = id;
    add(
      place,
      'span',
      target.source.file + (target.source.start ? ':' + target.source.start.line : ''),
    ).className = 'test-file';
    if (target.kind === 'component')
      add(place, 'span', ' · ' + (target.renderForm ? 'Form' : 'Component Test'));
    if (target.possibleForm)
      add(
        place,
        'span',
        ' · ' +
          t(
            'Phần tử này còn được dùng ở nơi khác. Chỉ chọn nếu đây là form đang mở.',
            'This element is also used elsewhere. Choose it only if this form is open.',
            'この要素は他の場所でも使われています。このフォームが開いている場合のみ選択してください。',
          ),
      );
    const entry = reviews.get(identity);
    const last = entry && lastResult(entry.session, entry.review);
    const state = add(
      button,
      'span',
      last
        ? last.passed + '/' + last.total + ' ' + t('đạt', 'passed', '合格')
        : isCondition(target)
          ? t('Xem điều kiện', 'View conditions', '条件を表示')
          : entry?.session.saved || hasTest(target)
            ? t('Đã có test', 'Has a test', 'テストあり')
            : t('Chưa có test', 'No test yet', 'テストなし'),
    );
    state.className = 'test-state';
    if (last) state.dataset['result'] = last.passed === last.total ? 'passed' : 'failed';
    state.id = id + '-state';
    button.setAttribute('aria-describedby', id + ' ' + state.id);
    button.onclick = () => {
      selected = identity;
      listScroll = body.scrollTop;
      render();
      body.scrollTop = 0;
      // The heading takes over once the cases are on screen.
      (host.querySelector('h4') ?? back).focus({ preventScroll: true });
    };
  }
  function drawOthers(targets: readonly TestTarget[]) {
    if (!targets.length) return;
    const { t } = words(locale);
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
      unknown: t('Chưa xác định', 'Unknown', '未確認'),
    };
    const detail = add(list, 'details');
    detail.className = 'test-others';
    add(
      detail,
      'summary',
      t('Chưa test được', 'Not testable yet', 'まだテストできない対象') + ' · ' + targets.length,
    );
    for (const target of targets) {
      const item = add(detail, 'div');
      item.dataset['kind'] = target.kind;
      add(item, 'strong', target.name);
      add(item, 'span', ' · ' + kinds[target.kind]);
      add(item, 'p', reasons[target.reason]);
      const ref = locationOf(target.source);
      if (open) {
        const jump = add(item, 'button', ref);
        jump.type = 'button';
        jump.className = 'test-file';
        jump.title = label(locale, 'openSource');
        jump.onclick = () => void open(target.source);
      } else add(item, 'code', ref);
    }
  }
  /** Failures that end by themselves or when the user asks again. */
  const temporary = (error: string | null) =>
    canRetry(error) || error === 'BRIDGE_DISCONNECTED' || error === 'SOURCE_CHANGED';
  function update(
    language: DisplayLanguage,
    element: Element | null,
    metadata: ElementMetadata | null,
    snapshot: ComponentSnapshot | null,
    inspection: InspectionSnapshot | null,
  ) {
    const changed = locale !== language;
    locale = language;
    if (element !== subject) reset();
    subject = element;
    const mapping = metadata?.mapping;
    const analysis = inspection?.analysis;
    const failed = [analysis, snapshot].find((item) => item?.state === 'FAILED');
    if (
      !request ||
      !metadata ||
      metadata.redacted ||
      mapping?.status !== 'VERIFIED' ||
      (failed && !temporary(failed.error))
    ) {
      reset();
      status.textContent = label(locale, metadata?.redacted ? 'private' : 'unmapped');
      return;
    }
    const usable =
      !failed &&
      !!snapshot &&
      inspection?.elementId === mapping.elementId &&
      inspection.revision === mapping.revision &&
      analysis?.state !== 'STALE' &&
      analysis?.cache !== 'stale';
    if (!usable || snapshot.state !== 'READY' || analysis?.state !== 'READY') {
      // After its tab was left, the screen is built again. Until then it must not take any input.
      if (shown && !draft?.signal.aborted) return hold(failed?.error ?? undefined);
      // The cases of every function stay until the next list shows that their source changed.
      status.textContent = label(locale, usable ? 'waiting' : 'unmapped');
      list.replaceChildren();
      host.hidden = back.hidden = true;
      key = '';
      epoch++;
      generation++;
      draft?.abort();
      return;
    }
    identity = inspection.requestId;
    const controls = metadata.source ? controlsAt(snapshot.items, metadata.source) : [];
    suggestions = suggestedEndpoints(controls);
    if (metadata.source) live.update(element, controls, language, snapshot.requestId);
    else live.reset();
    if (key === snapshot.requestId) {
      if (changed) render();
      return;
    }
    key = snapshot.requestId;
    loadTargets(request, !draft?.signal.aborted);
  }
  /**
   * Editing any file starts a new analysis. Keep the target, its cases and an approved run on
   * screen until that analysis shows whether their source changed.
   */
  function hold(error: string | undefined) {
    live.reset();
    key = '';
    epoch++;
    failure = error;
    if (error) return settle();
    if (refresh) return;
    let finish = () => {};
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    refresh = { done, finish };
  }
  /** Continue with a new analysis of the same source. Otherwise the screen is built again. */
  function renew(report: TestReport) {
    const target = report.targets.find((item) => isTestable(item) && identityOf(item) === selected);
    if (!shown || !target || graph !== report.graph) return false;
    if (shown.locale !== locale && !approvalRunning(host)) return false;
    Object.assign(shown.report, report);
    Object.assign(shown.target, target);
    result = shown.report;
    shown.renew?.();
    return true;
  }
  /** A list can be refused while an earlier request ends. Nothing else would ask for it again. */
  async function readTargets(fetch: NonNullable<typeof request>, run: number) {
    for (const delay of [200, 400, 800]) {
      const report = await fetch(key, identity);
      if (report || run !== epoch) return report;
      await new Promise((done) => window.setTimeout(done, delay));
      if (run !== epoch) return;
    }
    return fetch(key, identity);
  }
  /** `keep` leaves the target on screen while the list is read. */
  function loadTargets(fetch: NonNullable<typeof request>, keep = false) {
    const run = ++epoch;
    const kept = keep && !!shown;
    if (!kept) {
      loading = true;
      result = undefined;
      render();
    }
    void readTargets(fetch, run).then((report) => {
      if (run !== epoch) return;
      loading = false;
      failure = undefined;
      if (kept && report && renew(report)) return settle();
      if (!report) {
        // An approved action checks its files itself. Otherwise nothing shows that the cases on
        // screen still match their source, so they wait for the next list.
        if (approvalRunning(host)) return settle();
        close();
      } else if (graph !== report.graph) {
        close();
        reviews.clear();
      }
      graph = report?.graph ?? graph;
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
