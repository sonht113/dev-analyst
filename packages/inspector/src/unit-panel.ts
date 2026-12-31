import type { SourceReference, TestReport, TestRunEvidence, TestTarget } from '@devanalyst/core';
import type { createComponentClient } from './component-client.js';
import { inlineCode, paintBlock } from './code-view.js';
import { comparisonPanel } from './comparison-panel.js';
import {
  analysisOf,
  approvalRunning,
  approvalUnavailable,
  connectionMessage,
  draftCode,
  failureQuestion,
  openApproval,
  providerName,
  requestDraft,
  type DraftPreview,
  type DraftRequest,
  type ReadyDraft,
} from './draft-view.js';
import { label as uiLabel, type DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import { coveragePanel, specificationPanel } from './specification-panel.js';
import {
  answer,
  assessReview,
  callText,
  inputRows,
  reviewBlocker,
  shown,
  validArgs,
  type createReview,
  type ReviewRow,
} from './test-review.js';

type Review = ReturnType<typeof createReview>;

/** Choices and results of one function. They survive a change of tab, language or target. */
export interface UnitSession {
  runner: 'vitest' | 'jest';
  /** AI writes the case names. The payload is always shown before it is sent. */
  naming: boolean;
  /** The test file was saved here, so the target list can be older. */
  saved: boolean;
  last?: {
    cases: NonNullable<Review['locked']>;
    run: TestRunEvidence;
    others: number;
    /** Result of the fault detection, if it was used. */
    faults: string;
    draft: ReadyDraft;
    /** The analysis that the approval belongs to. A later analysis needs a new approval. */
    analysis: string;
    /** When the approval was prepared. The bridge forgets it after five minutes. */
    since: number;
  };
}

function runnersOf(target: TestTarget) {
  const local = target.manifests.find((manifest) => manifest.file !== 'package.json');
  return new Set([
    ...target.tests.flatMap((test) => test.runners),
    ...(local?.runners.length ? local.runners : target.manifests.flatMap((m) => m.runners)),
  ]);
}

export function createSession(target: TestTarget): UnitSession {
  const runners = runnersOf(target);
  return {
    runner: runners.has('jest') && !runners.has('vitest') ? 'jest' : 'vitest',
    naming: false,
    saved: false,
  };
}

/** Passed cases of the last run, or nothing once a case changed after it. */
export function lastResult(session: UnitSession, review: Review) {
  const { last } = session;
  if (!last || last.cases !== review.locked) return;
  return { passed: last.run.passed.length, total: last.cases.cases.length };
}

export const hasTest = (target: TestTarget) =>
  target.tests.some((test) => test.reference === 'call');

function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
function button(parent: HTMLElement, title: string, click: () => void) {
  const node = add(parent, 'button', title);
  node.type = 'button';
  node.onclick = click;
  return node;
}

/** Facts about the source file that a reader should know before running a test of it. */
export function targetNotes(target: TestTarget, locale: DisplayLanguage) {
  const { t } = words(locale);
  const notes = {
    load: t(
      'Khi chạy test, import file này sẽ chạy thêm mã khởi tạo hoặc thư viện.',
      'Importing this file in a test also runs setup code or packages.',
      'テストでこのファイルを読み込むと、初期化コードやライブラリも実行されます。',
    ),
    timezone: t(
      'Kết quả có thể đổi theo múi giờ của máy chạy test.',
      'The result can change with the time zone of the test machine.',
      '結果はテストを実行する環境のタイムゾーンによって変わることがあります。',
    ),
  };
  return (target.notes ?? []).map((note) => notes[note]);
}

const locationOf = (ref: SourceReference) =>
  ref.file + (ref.start ? ':' + ref.start.line + ':' + ref.start.column : '');

/** Static evidence behind a target: how it was reached and which tests exist beside it. */
export function targetDetails(target: TestTarget, locale: DisplayLanguage) {
  const { t } = words(locale);
  const unknown = t('Chưa xác định', 'Unknown', '未確認');
  const references = {
    file: t('File cạnh module', 'Adjacent file', '隣接ファイル'),
    import: t('Import hàm', 'Imported', 'インポート'),
    call: t('Có lời gọi', 'Call found', '呼び出しあり'),
  };
  const detail = document.createElement('details');
  detail.className = 'test-related';
  add(
    detail,
    'summary',
    t('Nguồn và test liên quan', 'Source and related tests', 'ソースと関連テスト'),
  );
  add(detail, 'code', [...target.via, target.source].map(locationOf).join(' → '));
  if (target.preview) paintBlock(add(detail, 'pre'), [{ code: target.preview, line: null }]);
  add(
    detail,
    'strong',
    t('Công cụ', 'Framework', 'フレームワーク') +
      ' · ' +
      ([...runnersOf(target)].join(', ') || unknown),
  );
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
      target.kind +
      ' · ' +
      target.revision.slice(0, 10),
  );
  return detail;
}

/** One screen for one function: its cases, then one approval that saves and runs them. */
export function unitPanel(options: {
  host: HTMLElement;
  locale: DisplayLanguage;
  target: TestTarget;
  review: Review;
  session: UnitSession;
  report: TestReport;
  request: ReturnType<typeof createComponentClient>['testTargets'];
  signal: AbortSignal;
  open: ((source: SourceReference, revision?: string) => Promise<void>) | undefined;
  ask: ((question: string, target: TestTarget) => void) | undefined;
  /** Read the target list again. Cases stay when the source is unchanged. */
  reload: () => void;
  /** False while the element is analysed again. Requests then wait for the new analysis. */
  settled: () => boolean;
  /** Receives what to do once the same source was analysed again. */
  onRenew: (renew: () => void) => void;
}) {
  const { host, locale, target, review, session, report, request, signal, open, ask } = options;
  const { plan, rows } = review;
  const { t } = words(locale);
  const kinds = {
    base: t('Cơ sở', 'Baseline', '基本'),
    branch: t('Điều kiện', 'Branch', '条件'),
    boundary: t('Giá trị biên', 'Boundary', '境界値'),
    single: t('Một phần tử', 'Single item', '1 件'),
    empty: t('Mảng rỗng', 'Empty array', '空配列'),
    mixed: t('Trạng thái trộn', 'Mixed values', '混在'),
    uniform: t('Đồng nhất', 'Uniform values', '同一値'),
  };
  const returned = t('Phải trả về', 'Must return', '期待する戻り値');
  // All six kinds mean that the declared type gives no usable structure.
  const outputType = plan.returns.length === 6 ? 'JSON' : plan.returns.join(' | ');
  host.replaceChildren();
  host.className = 'test-review test-unit';
  add(host, 'h4', target.name).tabIndex = -1;
  link(host, target.source);

  if (!plan.returns.length) {
    add(
      host,
      'p',
      t(
        'Không thể tạo dữ liệu an toàn cho kiểu này.',
        'Cannot safely construct these inputs.',
        '安全な入力データを作成できません。',
      ),
    );
    host.append(targetDetails(target, locale));
    return;
  }

  const editor = add(host, 'div');
  const box = add(host, 'section');
  box.className = 'test-draft';
  box.hidden = true;
  box.setAttribute('aria-label', t('Mã test', 'Test code', 'テストコード'));
  const bar = add(host, 'div');
  bar.className = 'test-actions';
  const main = add(bar, 'button');
  main.type = 'button';
  main.className = 'test-primary';
  const status = add(bar, 'p');
  status.setAttribute('role', 'status');
  const extra = add(bar, 'div');

  let stage: 'edit' | 'work' | 'payload' | 'retry' | 'ready' = 'edit';
  let work: AbortController | undefined;
  let closeApproval: (() => void) | undefined;
  /** The approval in progress belongs to an earlier analysis and cannot be used again. */
  let expired = false;
  /** The user confirmed the open approval, so it no longer waits for a review. */
  let confirmed = false;
  /** A new analysis closed a review. Its reason stays on screen until the next action. */
  let interrupted = false;
  let seen = session.last?.run.observedAt;

  function link(parent: HTMLElement, source: SourceReference): HTMLElement {
    const path = source.file + ':' + source.start?.line;
    const node = open
      ? button(
          parent,
          path,
          () => void open(source, source.file === target.source.file ? target.revision : undefined),
        )
      : add(parent, 'code', path);
    node.className = 'test-file';
    return node;
  }

  const suggested = add(
    editor,
    'p',
    t(
      'Kết quả điền sẵn là gợi ý từ code. Hãy đối chiếu với yêu cầu.',
      'Filled-in results are suggestions from the code. Compare them with the requirement.',
      '入力済みの結果はコードからの提案です。要件と照合してください。',
    ),
  );
  for (const note of targetNotes(target, locale)) add(editor, 'p', note);
  if (plan.partial || plan.omitted)
    add(
      editor,
      'p',
      t(
        'Chưa đọc được hết hàm này nên có thể thiếu ca.',
        'This function was only partly analyzed, so cases may be missing.',
        'この関数は一部のみ解析したため、不足しているケースがある可能性があります。',
      ) +
        (plan.omitted
          ? ' ' +
            t(
              `Đã lược bớt ${plan.omitted} ca.`,
              `${plan.omitted} cases were left out.`,
              `${plan.omitted} 件を省略しました。`,
            )
          : ''),
    );

  // More fields than this do not fit beside the result, so each value then shows its name.
  const columns = plan.reads && plan.reads.length <= 4 ? plan.reads : undefined;
  const head = add(editor, 'div');
  head.className = 'test-row test-head';
  head.setAttribute('aria-hidden', 'true');
  const given = add(head, 'div');
  given.className = 'test-cells';
  for (const name of columns ?? [t('Khi gọi', 'When called', '呼び出し')]) add(given, 'span', name);
  add(head, 'span', returned);
  add(head, 'span');
  const list = add(editor, 'div');
  list.className = 'test-rows';
  const addCase = button(editor, '+ ' + t('Thêm ca', 'Add case', 'ケースを追加'), () => {
    const row = review.add(true);
    if (!row) return;
    details.add(row);
    draw();
    views.get(row)?.focusInput();
  });
  addCase.className = 'test-link';
  const evidence = add(editor, 'div');
  const coverage = coveragePanel(locale, target, review, open);
  evidence.append(coverage.element);

  const more = add(editor, 'details');
  more.className = 'test-options';
  add(more, 'summary', t('Tùy chọn', 'Options', 'オプション'));
  const runnerLabel = add(more, 'label', t('Trình chạy', 'Test runner', 'テストランナー') + ' ');
  const runner = add(runnerLabel, 'select');
  for (const name of ['Vitest', 'Jest']) add(runner, 'option', name).value = name.toLowerCase();
  runner.value = session.runner;
  runner.onchange = () => {
    session.runner = runner.value === 'jest' ? 'jest' : 'vitest';
    delete session.last;
    edited();
  };
  if (report.generation) {
    const naming = add(more, 'label');
    const check = add(naming, 'input');
    check.type = 'checkbox';
    check.checked = session.naming;
    naming.append(
      ' ' +
        t(
          'Nhờ AI đặt tên ca. Bạn sẽ xem dữ liệu trước khi gửi.',
          'Let AI name the cases. You review the data before it is sent.',
          'AI にケース名を付けてもらう。送信前にデータを確認できます。',
        ),
    );
    check.onchange = () => {
      session.naming = check.checked;
      refresh();
    };
  } else
    add(
      more,
      'p',
      t(
        'Bật ai.enabled và ai.generateTests nếu muốn AI đặt tên ca.',
        'Enable ai.enabled and ai.generateTests to let AI name the cases.',
        'AI による命名には ai.enabled と ai.generateTests を有効にしてください。',
      ),
    );
  more.append(
    specificationPanel(locale, target, review, () => {
      skipBlank();
      draw();
      edited();
    }),
  );
  const requirements = button(
    more,
    t('Tự nhập kết quả, không xem gợi ý', 'Enter results without suggestions', '提案を使わず入力'),
    () => {
      review.useRequirements();
      skipBlank();
      draw();
      edited();
      list.querySelector<HTMLElement>('input,select,textarea')?.focus();
    },
  );
  requirements.className = 'test-link';
  const rules = add(more, 'details');
  add(rules, 'summary', t('Điều kiện trong source', 'Source conditions', 'ソースの条件'));
  for (const entry of plan.rules) {
    inlineCode(rules, entry.text);
    link(rules, entry.source);
  }
  add(
    rules,
    'p',
    t(
      'Chỉ kiểm tra hàm này. Quyền, trạng thái giao diện và callback cần kiểm tra riêng.',
      'Only this function is covered. Check permissions, UI state and callbacks separately.',
      'この関数のみ対象です。権限、画面の状態とコールバックは別に確認してください。',
    ),
  );
  more.append(targetDetails(target, locale));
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

  const details = new Set<ReviewRow>();
  const views = new Map<ReviewRow, { update: () => void; focusInput: () => void }>();

  /** A blank result is a case that nobody answered, not a mistake. */
  function skipBlank() {
    for (const row of rows)
      if (row.selected && !row.expected.trim()) review.edit(row, { selected: false });
  }
  const current = () =>
    session.last && session.last.cases === review.locked ? session.last : undefined;

  function drawRow(row: ReviewRow) {
    const item = add(list, 'div');
    item.className = 'test-case';
    item.dataset['case'] = row.id;
    item.setAttribute('role', 'group');
    const rule = add(item, 'p');
    rule.className = 'test-rule';
    const line = add(item, 'div');
    line.className = 'test-row';
    const call = add(line, 'div');
    call.className = 'test-given';
    const result = add(line, 'div');
    result.className = 'test-result';
    result.dataset['label'] = returned;
    const side = add(line, 'div');
    side.className = 'test-side';
    const message = add(item, 'p');
    message.className = 'test-note';
    message.id = 'test-note-' + row.id;
    const panel = add(item, 'div');
    panel.className = 'test-more';

    let field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (plan.returns.length === 1 && plan.returns[0] === 'boolean') {
      field = add(result, 'select');
      for (const value of ['', 'true', 'false']) add(field, 'option', value || '—').value = value;
    } else if (plan.resultShape) {
      field = add(result, 'textarea');
      field.spellcheck = false;
      field.rows = row.expected.length > 24 ? 3 : 1;
    } else {
      field = add(result, 'input');
      field.type = 'text';
      field.autocomplete = 'off';
      field.placeholder = t('Chưa điền', 'Not filled in', '未入力');
    }
    field.setAttribute('aria-label', row.id + ' ' + returned);
    field.setAttribute('aria-describedby', message.id);
    const mark = add(side, 'span');
    const toggle = button(side, '', () => {
      if (details.has(row)) details.delete(row);
      else details.add(row);
      update();
    });
    toggle.className = 'test-link';

    let input: HTMLTextAreaElement | undefined;
    let skip: HTMLButtonElement | undefined;
    /** Everything that is not needed to read the case. */
    function drawDetails() {
      const about = add(panel, 'p', row.id);
      if (row.original) about.append(' · ' + kinds[row.original.kind]);
      about.append(' · ' + t('kiểu trả về', 'returns', '戻り値の型') + ' ' + outputType);
      const source = row.original && plan.rules[row.original.rule];
      if (source && !review.independent) {
        inlineCode(panel, source.text);
        link(panel, source.source);
      }
      const inputLabel = add(
        panel,
        'label',
        t('Đầu vào đầy đủ, dạng JSON', 'Full input as JSON', '入力の全体（JSON）'),
      );
      const area = add(inputLabel, 'textarea');
      input = area;
      area.setAttribute(
        'aria-label',
        row.id + ' ' + t('đối số JSON', 'JSON arguments', '引数 JSON'),
      );
      area.spellcheck = false;
      area.value = row.input.length > 50 ? pretty(row.input) : row.input;
      area.rows = Math.min(8, area.value.split('\n').length);
      area.oninput = () => {
        review.edit(row, { input: area.value, selected: false });
        field.value = '';
        edited();
      };
      add(
        panel,
        'p',
        t(
          'Danh sách đối số của hàm. Ví dụ [[]] là truyền một danh sách rỗng. Chỉ dùng dữ liệu giả.',
          'The list of arguments. For example, [[]] passes one empty list. Use synthetic data only.',
          '関数に渡す引数の配列です。例: [[]] は空の配列を 1 つ渡します。合成データのみ使用してください。',
        ),
      );
      const noteLabel = add(
        panel,
        'label',
        t('Ghi chú, chỉ lưu trên máy', 'Note, stays on this machine', 'メモ（この端末のみ）'),
      );
      const note = add(noteLabel, 'textarea');
      note.setAttribute('aria-label', row.id + ' ' + t('ghi chú', 'note', 'メモ'));
      note.rows = 1;
      note.maxLength = 800;
      note.value = row.note;
      note.oninput = () => review.edit(row, { note: note.value });
      const tools = add(panel, 'div');
      skip = button(tools, '', () => {
        review.edit(row, { selected: !row.selected });
        edited();
      });
      button(tools, t('Xóa ca', 'Delete case', '削除') + ' ' + row.id, () => {
        review.remove(row);
        details.delete(row);
        draw();
        edited();
        addCase.focus();
      });
    }
    function paint() {
      call.replaceChildren();
      const lines = inputRows(row.input, plan);
      if (!lines) return void inlineCode(call, callText(target.name, row.input));
      if (!lines.length)
        return void add(call, 'span', t('Danh sách rỗng', 'Empty list', '空のリスト'));
      if (!columns) {
        for (const { cells, count } of lines)
          inlineCode(
            call,
            cells.map((text, i) => plan.reads?.[i] + ': ' + text).join(', ') +
              (count > 1 ? ' × ' + count : ''),
          );
        return;
      }
      const table = add(call, 'table');
      const names = add(add(table, 'thead'), 'tr');
      for (const name of columns) add(names, 'th', name).scope = 'col';
      const body = add(table, 'tbody');
      for (const { cells, count } of lines) {
        const record = add(body, 'tr');
        cells.forEach((text, i) => {
          add(record, 'td', text + (count > 1 && i === cells.length - 1 ? ' × ' + count : ''));
        });
      }
    }
    let painted: string | undefined;
    function update() {
      if (painted !== row.input) {
        painted = row.input;
        paint();
      }
      const labels = row.requirements?.join(', ');
      rule.hidden = !labels;
      rule.textContent = labels ? labels + ' · ' + (row.rule ?? '') : '';
      item.setAttribute(
        'aria-label',
        row.id +
          ' · ' +
          (labels ??
            (row.original ? kinds[row.original.kind] : t('Tự thêm', 'Added by you', '手動追加'))),
      );
      const expanded = details.has(row);
      panel.hidden = !expanded;
      if (expanded && !input) drawDetails();
      toggle.textContent = expanded
        ? t('Đóng', 'Close', '閉じる')
        : t('Chi tiết', 'Details', '詳細');
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute(
        'aria-label',
        t('Chi tiết ca ', 'Details of case ', 'ケースの詳細 ') + row.id,
      );
      if (skip) {
        skip.hidden = !row.expected.trim();
        skip.textContent = row.selected
          ? t('Bỏ qua ca này', 'Skip this case', 'このケースを使わない')
          : t('Dùng lại ca này', 'Use this case', 'このケースを使う');
      }
      item.toggleAttribute('data-skipped', !row.selected);
      const { text, error } = noteFor(row);
      message.textContent = text;
      message.hidden = !text;
      message.dataset['error'] = String(error);
      field.setAttribute('aria-invalid', String(error));
      const outcome = outcomeOf(row);
      mark.hidden = !outcome;
      if (outcome) mark.dataset['result'] = outcome;
      else delete mark.dataset['result'];
      mark.textContent = outcome
        ? {
            passed: '✓ ' + t('Đạt', 'Pass', '合格'),
            failed: '✗ ' + t('Sai', 'Fail', '不合格'),
            unknown: t('Chưa rõ', 'Unknown', '未確認'),
          }[outcome]
        : '';
    }
    field.value = shown(row.expected, plan);
    field.addEventListener('input', () => {
      const expected = answer(field.value, plan);
      review.edit(row, { expected, selected: !!expected });
      edited();
    });
    views.set(row, {
      update,
      focusInput() {
        input?.focus();
      },
    });
  }

  function outcomeOf(row: ReviewRow) {
    const last = current();
    if (!last || !row.selected) return;
    const input = validArgs(row.input, plan);
    const id = last.cases.cases.find((item) => item.id === row.id || item.input === input)?.id;
    if (!id) return;
    if (last.run.passed.includes(id)) return 'passed' as const;
    return last.run.failed.includes(id) ? ('failed' as const) : ('unknown' as const);
  }

  let issues: ReturnType<typeof assessReview>['issues'] = new Map();
  const none = { text: '', error: false };
  function noteFor(row: ReviewRow): { text: string; error: boolean } {
    if (validArgs(row.input, plan) === undefined)
      return {
        text: t(
          'Đầu vào chưa đúng. Kiểm tra JSON, kiểu dữ liệu và thông tin nhạy cảm.',
          'This input is not valid. Check the JSON, the types and sensitive data.',
          '入力が正しくありません。JSON、型、機密情報を確認してください。',
        ),
        error: true,
      };
    const issue = issues.get(row.id);
    const same = () => {
      const input = validArgs(row.input, plan);
      return rows
        .filter((r) => r !== row && r.selected && validArgs(r.input, plan) === input)
        .map((r) => r.id)
        .join(', ');
    };
    if (issue === 'conflict')
      return {
        text: t(
          `Cùng đầu vào với ${same()} nhưng khác kết quả.`,
          `Same input as ${same()} but another result.`,
          `${same()} と同じ入力ですが、結果が異なります。`,
        ),
        error: true,
      };
    if (issue === 'duplicate')
      return {
        text: t(
          `Trùng với ${same()}. Chỉ tạo một test.`,
          `Same as ${same()}. Only one test is created.`,
          `${same()} と同じです。テストは 1 つだけ作成します。`,
        ),
        error: false,
      };
    if (issue)
      return {
        text: t(
          `Kết quả phải là ${outputType} và không chứa thông tin nhạy cảm.`,
          `The result must be ${outputType} without sensitive data.`,
          `結果は ${outputType} で入力し、機密情報を含めないでください。`,
        ),
        error: true,
      };
    if (row.expected.trim() && !row.selected)
      return { text: t('Đã bỏ qua ca này.', 'Skipped.', '対象外です。'), error: false };
    const { original } = row;
    if (!original || review.independent || row.input !== original.input) return none;
    const inferred = original.expectedJson ?? JSON.stringify(original.expected);
    const expected = row.expected.trim();
    if (inferred === undefined || !expected || expected === inferred) return none;
    const source = shown(inferred, plan);
    const own = shown(expected, plan);
    return {
      text: t(
        `Code đang cho ${source}. Giữ nguyên nếu yêu cầu đúng là ${own}.`,
        `The code gives ${source}. Keep your answer if the requirement is ${own}.`,
        `コードの結果は ${source} です。要件が ${own} ならこのままにしてください。`,
      ),
      error: false,
    };
  }

  function draw() {
    list.replaceChildren();
    views.clear();
    for (const row of rows) drawRow(row);
    refresh();
  }

  /** Any change of a case ends the draft and the results that belong to the earlier cases. */
  function edited() {
    stop();
    interrupted = false;
    if (stage !== 'edit') view('edit');
    if (session.last && session.last.cases !== review.locked) delete session.last;
    coverage.update();
    refresh();
  }
  function stop() {
    closeApproval?.();
    work?.abort();
    work = undefined;
  }
  signal.addEventListener('abort', stop, { once: true });

  function setMain(text: string, click: () => void, disabled = false) {
    main.hidden = false;
    main.textContent = text;
    main.disabled = disabled;
    main.removeAttribute('aria-busy');
    main.onclick = click;
  }
  function setExtra(...actions: (readonly [string, () => void] | undefined)[]) {
    extra.replaceChildren();
    for (const entry of actions)
      if (entry) button(extra, entry[0], entry[1]).className = 'test-link';
  }
  function say(text: string, kind: 'passed' | 'failed' | 'error' | '' = '') {
    if (status.textContent !== text) status.textContent = text;
    status.dataset['state'] = kind;
  }
  /** Only the inspector scrolls. The page keeps its position. */
  function top() {
    const body = host.closest<HTMLElement>('#panel-body');
    if (body?.clientHeight) body.scrollTop = 0;
  }
  function view(next: typeof stage) {
    const focused = host.matches(':focus-within');
    stage = next;
    host.dataset['stage'] = next;
    if (next === 'work') return focused;
    // Typing in a case also returns to this stage. Its position must not change then.
    const moved = next !== 'edit' || editor.hidden;
    editor.hidden = next !== 'edit';
    box.hidden = next === 'edit';
    box.replaceChildren();
    if (moved) top();
    return focused;
  }
  function edit(message = '', error = false) {
    stop();
    const focused = view('edit');
    refresh();
    if (message) say(message, error ? 'error' : '');
    if (focused) (main.disabled ? status : main).focus({ preventScroll: true });
  }
  status.tabIndex = -1;

  function refresh() {
    const { issues: found, ready } = assessReview(plan, rows);
    issues = found;
    for (const { update } of views.values()) update();
    comparison.refresh();
    addCase.disabled = rows.length >= 12;
    requirements.hidden = rules.hidden = review.independent;
    const last = current();
    suggested.hidden =
      review.independent || !!last || !rows.some((row) => row.selected && !row.edited);
    const failed = !!last?.run.failed.length;
    const place = failed ? evidence : more;
    if (comparison.element.parentElement !== place) place.append(comparison.element);
    if (stage !== 'edit') return;
    const exists = session.saved || hasTest(target);
    setMain(
      last
        ? t('Chạy lại', 'Run again', '再実行')
        : exists && report.runs
          ? t('Chạy test', 'Run test', 'テストを実行')
          : t('Tạo test', 'Create test', 'テストを作成'),
      begin,
      !ready,
    );
    offerAnswer(last);
    if (interrupted)
      return say(
        t(
          `Mã nguồn vừa được phân tích lại nên phần duyệt đã đóng. Bấm “${main.textContent}” để duyệt lại.`,
          `The code was analyzed again, so the review closed. Choose “${main.textContent}” to review again.`,
          `コードが再解析されたため、確認画面を閉じました。「${main.textContent}」でもう一度確認してください。`,
        ),
      );
    if (last) return result(last);
    const blank = rows.filter((row) => !row.expected.trim()).length;
    if (ready)
      return say(
        blank
          ? t(
              `Bỏ qua ${blank} ca chưa điền.`,
              `Skipped without a result: ${blank}.`,
              `結果が未入力の ${blank} 件は対象外です。`,
            )
          : '',
      );
    const blocker = reviewBlocker(plan, rows);
    say(
      blocker?.kind === 'empty' || !blocker
        ? t(
            'Điền kết quả cho ít nhất một ca.',
            'Enter the result of at least one case.',
            '少なくとも 1 件の結果を入力してください。',
          )
        : t(
            'Sửa ca ' + blocker.ids.join(', ') + '.',
            'Fix case ' + blocker.ids.join(', ') + '.',
            blocker.ids.join(', ') + ' を修正してください。',
          ),
    );
  }

  function result(last: NonNullable<UnitSession['last']>) {
    const { run, cases, others, draft } = last;
    const { failed } = run;
    say(
      run.passed.length +
        '/' +
        cases.cases.length +
        ' ' +
        t('ca đạt', 'cases passed', '件合格') +
        ' · ' +
        (draft.file.split('/').at(-1) ?? draft.file) +
        (others
          ? ' · ' +
            t(
              `${others} test khác trong file đang lỗi`,
              `Other failing tests in this file: ${others}`,
              `ファイル内の他のテスト ${others} 件が失敗`,
            )
          : '') +
        (last.faults ? ' · ' + last.faults : ''),
      failed.length || others ? 'failed' : 'passed',
    );
  }
  function offerAnswer(last: UnitSession['last']) {
    const wrong = last?.cases.cases.filter(({ id }) => last.run.failed.includes(id)) ?? [];
    setExtra(
      ask && wrong.length
        ? [
            t('Hỏi AI vì sao sai', 'Ask AI why it fails', '失敗の原因を AI に質問'),
            () => ask(failureQuestion(locale, target.name, wrong), target),
          ]
        : undefined,
    );
  }

  /** The main button: reopen a recent approval, or prepare a new one. */
  function begin() {
    if (work) return;
    interrupted = confirmed = false;
    const last = current();
    const usable = options.settled() && last?.analysis === analysisOf(report);
    if (last && usable && performance.now() - last.since < 270000)
      return approve(last.draft, last.since);
    preview(!session.naming || !report.generation || !!last);
  }
  function preview(local: boolean, approved?: DraftPreview) {
    const locked = review.locked ?? review.confirm();
    if (!locked) return;
    void run(
      {
        action: 'preview',
        ...(local ? { local: {} } : {}),
        format: session.runner,
        graph: locked.revision,
        language: locale,
        cases: locked.cases.map((item) => ({ ...item })),
      },
      approved,
    );
  }

  async function run(intent: DraftRequest, approved?: DraftPreview) {
    const locked = review.locked;
    if (!locked || work || signal.aborted) return;
    comparison.cancel();
    const controller = new AbortController();
    work = controller;
    const generating = intent.action === 'generate';
    view('work');
    // A disabled button would drop the keyboard focus.
    main.setAttribute('aria-busy', 'true');
    main.textContent = generating
      ? t('Đang chờ AI…', 'Waiting for AI…', 'AI を待機中…')
      : t('Đang tạo test…', 'Creating test…', 'テストを作成中…');
    say(
      generating
        ? t(
            'AI chỉ đặt tên ca. Kết quả mong đợi lấy từ ca bạn đã duyệt.',
            'AI only names the cases. The expected results come from the cases you approved.',
            'AI はケース名のみ付けます。期待値は確認済みのケースを使用します。',
          )
        : '',
    );
    setExtra([
      t('Hủy', 'Cancel', 'キャンセル'),
      () => edit(t('Đã hủy.', 'Cancelled.', 'キャンセルしました。')),
    ]);
    let clock: number | undefined;
    if (generating) {
      const timer = document.createElement('time');
      timer.setAttribute('role', 'timer');
      extra.prepend(timer);
      const since = performance.now();
      const tick = () => {
        const seconds = Math.floor((performance.now() - since) / 1000);
        timer.textContent = t(
          'Đã chờ ' + seconds + ' giây',
          'Waiting ' + seconds + 's',
          seconds + ' 秒経過',
        );
      };
      tick();
      clock = window.setInterval(tick, 1000);
    }
    const started = performance.now();
    const response = await requestDraft({
      request,
      report,
      review,
      target,
      runner: session.runner,
      intent,
      signal: controller.signal,
    }).finally(() => window.clearInterval(clock));
    if (signal.aborted || work !== controller || review.locked !== locked) return;
    work = undefined;
    if ('error' in response) return failed(response.error, generating ? approved : undefined);
    const { draft } = response;
    if (draft.stage === 'preview') {
      // Retry is explicit consent for the same request. The previous grant was consumed.
      if (
        approved &&
        draft.payload === approved.payload &&
        draft.file === approved.file &&
        draft.destination.provider === approved.destination.provider &&
        draft.destination.model === approved.destination.model
      )
        return void run({ action: 'generate', grant: draft.grant }, draft);
      return payload(draft);
    }
    if (
      draft.lines.length !== locked.cases.length ||
      draft.lines.some((line, i) => line.id !== locked.cases[i]?.id)
    )
      return failed('AI_INVALID_OUTPUT');
    ready(draft, started);
  }

  function failed(error: string, approved?: DraftPreview) {
    if (error === 'SOURCE_CHANGED') {
      edit(
        t(
          'Mã nguồn hoặc file test đã thay đổi. Tải lại để tiếp tục.',
          'The source or the test file changed. Reload to continue.',
          'ソースまたはテストファイルが変更されました。再読み込みしてください。',
        ),
        true,
      );
      setExtra([t('Tải lại', 'Reload', '再読み込み'), options.reload]);
      return;
    }
    const message = connectionMessage(error, locale, providerName(approved));
    if (!message)
      return edit(
        error +
          ' · ' +
          (['AI_BUDGET_EXCEEDED', 'ANALYSIS_LIMIT'].includes(error)
            ? t(
                'Giảm số ca hoặc kích thước dữ liệu rồi thử lại.',
                'Reduce the number or size of cases and retry.',
                'ケース数やサイズを減らしてください。',
              )
            : t(
                'Kiểm tra quyền, nguồn và provider rồi thử lại.',
                'Check permissions, source and provider, then retry.',
                '権限、ソースとプロバイダーを確認してください。',
              )),
        true,
      );
    if (!approved) return edit(message, true);
    const focused = view('retry');
    const alert = add(box, 'div');
    alert.className = 'test-retry';
    alert.setAttribute('role', 'alert');
    add(alert, 'strong', message);
    const destination = providerName(approved) + ' · ' + approved.destination.model;
    add(
      alert,
      'p',
      t(
        `“Thử lại” sẽ gửi lại dữ liệu đã duyệt cho ${destination}. Các ca vẫn được giữ.`,
        `Retry sends the approved data to ${destination} again. Your cases are kept.`,
        `「再試行」で承認済みデータを ${destination} に再送します。ケースは保持されます。`,
      ),
    );
    say('');
    setMain(uiLabel(locale, 'retry'), () => preview(false, approved));
    setExtra([t('Xem lại dữ liệu', 'Review data', '送信内容を確認'), () => preview(false)], back);
    if (focused) main.focus({ preventScroll: true });
  }
  const back = [t('Quay lại sửa', 'Back to cases', 'ケースに戻る'), () => edit()] as const;

  /** Exactly what would leave this machine. Nothing is sent before the user agrees. */
  function payload(draft: DraftPreview) {
    const focused = view('payload');
    add(
      box,
      'p',
      t(
        'Dữ liệu dưới đây sẽ được gửi cho AI để đặt tên ca. Ghi chú của bạn không được gửi.',
        'The data below will be sent to AI to name the cases. Your notes are not sent.',
        '以下のデータを AI に送信してケース名を付けます。メモは送信されません。',
      ),
    );
    add(
      box,
      'strong',
      draft.destination.provider + ' · ' + draft.destination.model + ' · ' + draft.bytes + ' bytes',
    );
    const text = add(box, 'pre');
    inlineCode(text, draft.payload);
    text.tabIndex = 0;
    text.setAttribute('aria-label', t('Dữ liệu gửi AI', 'Data for AI', 'AI への送信データ'));
    say('');
    setMain(
      t('Gửi AI và tạo test', 'Send to AI and create test', 'AI に送信してテストを作成'),
      () => {
        if (!work) void run({ action: 'generate', grant: draft.grant }, draft);
      },
    );
    setExtra(back);
    if (focused) main.focus({ preventScroll: true });
  }

  function ready(draft: ReadyDraft, since: number) {
    const focused = view('ready');
    const header = add(box, 'div');
    header.className = 'test-draft-head';
    add(header, 'strong', draft.file);
    if (draft.destination)
      add(header, 'span', draft.destination.provider + ' · ' + draft.destination.model);
    const { code, links, copy } = draftCode(
      locale,
      draft,
      t('Mã test', 'Test code', 'テストコード'),
      () => {
        // Scroll only the inspector body. Its frame must not move.
        const body = host.closest<HTMLElement>('#panel-body');
        const hidden = body && body.getBoundingClientRect().top - code.getBoundingClientRect().top;
        if (body && hidden && hidden > 0) body.scrollTop -= hidden + 8;
      },
      () => !signal.aborted && !!review.locked,
    );
    header.append(copy);
    box.append(code, links);
    if (draft.actions) {
      say('');
      setMain(
        draft.actions.run
          ? t('Duyệt và chạy', 'Review and run', '確認して実行')
          : t('Duyệt và ghi file', 'Review and save', '確認して保存'),
        () => approve(draft, since),
      );
      setExtra(back);
      if (focused) main.focus({ preventScroll: true });
      approve(draft, since);
      return;
    }
    main.hidden = true;
    say(
      t(
        'Mã chưa được ghi vào dự án. Bật source.writeTests, source.mergeTests và source.runTests để ghi và chạy ngay tại đây.',
        'Nothing was written to the project. Enable source.writeTests, source.mergeTests and source.runTests to save and run it here.',
        'プロジェクトには保存していません。ここで保存と実行を行うには source.writeTests、source.mergeTests、source.runTests を有効にしてください。',
      ),
    );
    setExtra(back);
    if (focused) copy.focus({ preventScroll: true });
  }

  function approve(draft: ReadyDraft, since: number) {
    const locked = review.locked;
    if (!locked || !draft.actions || closeApproval || signal.aborted) return;
    const analysis = analysisOf(report);
    expired = confirmed = false;
    closeApproval = openApproval({
      parent: host,
      locale,
      port: draft.actions.port,
      key: draft.grant,
      title: t('Duyệt file test', 'Approve the test file', 'テストファイルの確認'),
      cases: locked.cases,
      current: () => !signal.aborted && review.locked === locked,
      closed(failure) {
        closeApproval = undefined;
        // The bridge refused this approval, so its action still needs a review.
        if (failure) confirmed = false;
        if (expired) {
          interrupted = !confirmed;
          edit();
        } else if (failure) say(approvalUnavailable(locale), 'error');
      },
      message({ status: text, saved, duplicate, run, others, faults }) {
        // The page also reports a saved file when it opens, if the file already has this code.
        if (approvalRunning(host)) confirmed = true;
        if (saved) session.saved = true;
        // Reopening the page or checking faults reports the same run again.
        const known = run?.observedAt === seen;
        if (run) seen = run.observedAt;
        coverage.update(run, !run && duplicate);
        comparison.ran(run);
        if (run) session.last = { cases: locked, run, others, faults, draft, analysis, since };
        else delete session.last;
        if (run && !known) {
          // The rows show the new result, so the approval page is no longer needed.
          closeApproval?.();
          edit();
          main.focus({ preventScroll: true });
          return;
        }
        refresh();
        if (!run) say(text);
      },
    });
  }

  options.onRenew(() => {
    if (closeApproval && approvalRunning(host)) expired = true;
    else if (closeApproval || (stage !== 'edit' && stage !== 'work')) {
      interrupted = !confirmed;
      edit();
    } else if (stage === 'edit') refresh();
  });
  host.dataset['stage'] = 'edit';
  draw();
  const last = current();
  if (last) {
    coverage.update(last.run);
    comparison.ran(last.run);
  } else coverage.update();
}

function pretty(json: string) {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    // Show the original input for correction if a suggestion is incomplete.
    return json;
  }
}
