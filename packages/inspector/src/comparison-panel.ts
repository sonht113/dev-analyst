import type {
  CaseComparison,
  SourceReference,
  TestReport,
  TestRunEvidence,
  TestTarget,
} from '@devanalyst/core';
import type { createComponentClient } from './component-client.js';
import { inlineCode } from './code-view.js';
import { label, type DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import type { createReview } from './test-review.js';

type Finding = CaseComparison['findings'][number];

/**
 * Keeps three things apart for each case: the approved answer, the result inferred from source and
 * the result of a test run. The approved answer is never changed here.
 */
export function comparisonPanel(
  locale: DisplayLanguage,
  target: TestTarget,
  review: ReturnType<typeof createReview>,
  report: TestReport,
  request: ReturnType<typeof createComponentClient>['testTargets'],
  signal: AbortSignal,
  explain: (error: string) => string | undefined,
  busy: () => boolean,
  open?: (source: SourceReference, revision?: string) => Promise<void>,
) {
  const { t } = words(locale);
  const element = document.createElement('section');
  element.className = 'test-compare';
  element.hidden = true;
  const title = t('So đáp án với source', 'Compare answers with source', '期待値とソースを比較');
  element.setAttribute('aria-label', title);
  let locked: typeof review.locked;
  let work: AbortController | undefined;
  let result: { data: CaseComparison; observedAt: string } | undefined;
  let run: TestRunEvidence | undefined;

  function add<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = '',
    parent: HTMLElement = element,
  ) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function link(parent: HTMLElement, source: SourceReference) {
    const path = source.file + ':' + source.start?.line + ':' + source.start?.column;
    if (!open) return void add('code', path, parent);
    const button = add('button', path, parent);
    button.type = 'button';
    button.onclick = () =>
      void open(source, source.file === target.source.file ? target.revision : undefined);
  }
  function start(message: string | undefined = '', focus = false) {
    element.replaceChildren();
    const button = add('button', title);
    button.type = 'button';
    button.onclick = () => void compare(button);
    add(
      'p',
      t(
        'Tính các đáp án bạn đã duyệt theo mã nguồn, ngay trên máy. Không chạy code dự án và không gửi AI.',
        'Checks your approved answers against the source on this machine. It runs no project code and sends nothing to AI.',
        '確認済みの期待値をこの端末でソースと照合します。プロジェクトのコードは実行せず、AI にも送信しません。',
      ),
    );
    if (message) add('p', message).setAttribute('role', 'alert');
    if (focus) button.focus({ preventScroll: true });
  }

  async function compare(button: HTMLButtonElement) {
    if (signal.aborted || work || !review.supplied().length) return;
    // One request at a time uses the connection. A draft in progress must not be interrupted.
    if (busy()) return start(explain('ANALYSIS_BUSY'), button.matches(':focus'));
    // Choosing this button approves the answers that are on screen.
    const approved = review.locked ?? review.confirm();
    const cases = review.supplied();
    if (!approved || !cases.length) return;
    locked = approved;
    const controller = new AbortController();
    work = controller;
    // A disabled button would drop the keyboard focus.
    button.setAttribute('aria-busy', 'true');
    button.textContent = t('Đang so…', 'Comparing…', '比較中…');
    let error = 'SOURCE_CHANGED';
    const response = await request(report.snapshot, report.inspection, target.id, {
      intent: {
        action: 'compare',
        compare: { graph: approved.revision, cases: cases.map((item) => ({ ...item })) },
      },
      signal: controller.signal,
      failed: (code) => {
        error = code;
      },
    });
    if (work !== controller || signal.aborted || approved !== review.locked) return;
    work = undefined;
    const data = response?.comparison;
    const focused = button.matches(':focus');
    if (
      !data ||
      response.graph !== approved.revision ||
      data.cases.length !== cases.length ||
      data.cases.some((item, index) => item.id !== cases[index]?.id)
    ) {
      start(
        error === 'CANCELLED' ? '' : (explain(error) ?? label(locale, 'sourceChanged')),
        focused,
      );
      return;
    }
    result = { data, observedAt: response.observedAt };
    render();
    if (focused) element.querySelector('h5')?.focus({ preventScroll: true });
  }

  function describe(finding: Finding, parent: HTMLElement) {
    const cases = finding.cases.join(', ');
    if (finding.kind === 'unused') {
      add(
        'p',
        t(
          `Đáp án thay đổi theo ${finding.input}, nhưng phép tính trong source không đọc giá trị này. Ca liên quan: ${cases}.`,
          `The approved answers depend on ${finding.input}, but the source result never reads it. Cases: ${cases}.`,
          `期待値は ${finding.input} によって変わりますが、ソースの計算では参照されていません。対象: ${cases}。`,
        ),
        parent,
      );
      link(parent, finding.source);
      return;
    }
    const { kind, operator = '', replacement = '', operands } = finding;
    if (finding.text) inlineCode(parent, finding.text);
    link(parent, finding.source);
    const values = operands.map(({ left, right, outcome }) =>
      left === undefined
        ? String(outcome)
        : JSON.stringify(left) +
          (operator ? ' ' + operator + ' ' + JSON.stringify(right) : '') +
          ' → ' +
          outcome,
    );
    const messages = {
      boundary: t(
        `Ca rơi đúng mốc: ${values.join(', ')}. Nếu dùng ${replacement} thay cho ${operator} thì khớp: ${cases}.`,
        `The case is exactly at the limit: ${values.join(', ')}. With ${replacement} instead of ${operator}, these match: ${cases}.`,
        `境界値そのもののケースです: ${values.join(', ')}。${operator} を ${replacement} にすると一致します: ${cases}。`,
      ),
      inverse: t(
        `Điều kiện có thể đang bị đảo: ${values.join(', ')}. Nếu lấy kết quả ngược lại thì khớp: ${cases}.`,
        `The condition may be reversed: ${values.join(', ')}. With the opposite result, these match: ${cases}.`,
        `条件が逆の可能性があります: ${values.join(', ')}。逆の結果なら一致します: ${cases}。`,
      ),
      value: t(
        `Source đang cho kết quả: ${values.join(', ')}. Nếu ngược lại thì khớp: ${cases}.`,
        `The source gives: ${values.join(', ')}. With the opposite result, these match: ${cases}.`,
        `ソースの結果: ${values.join(', ')}。逆の結果なら一致します: ${cases}。`,
      ),
    };
    add('p', messages[kind], parent);
  }

  function render() {
    if (!result || !locked) return;
    const { data, observedAt } = result;
    const count = (state: string) => data.cases.filter((item) => item.state === state).length;
    element.replaceChildren();
    const names = {
      match: t('Khớp', 'Match', '一致'),
      differ: t('Lệch', 'Differ', '不一致'),
      unknown: t('Chưa xác định', 'Unknown', '未確認'),
    };
    const heading = add(
      'h5',
      title +
        ' · ' +
        (['match', 'differ', 'unknown'] as const)
          .map((state) => names[state] + ' ' + count(state))
          .join(' · '),
    );
    heading.tabIndex = -1;
    add(
      'p',
      'INFERRED · ' +
        t(
          'Suy ra từ source, chưa phải kết quả chạy test',
          'Inferred from source, not a test result',
          'ソースからの推定です。テスト結果ではありません',
        ) +
        ' · ' +
        target.revision.slice(0, 10) +
        ' · ' +
        new Date(observedAt).toLocaleTimeString(locale) +
        ' · ' +
        label(locale, 'noCache'),
    );
    const table = add('table');
    const head = add('tr', '', table);
    for (const text of [
      t('Ca', 'Case', 'ケース'),
      t('Đáp án đã duyệt', 'Approved', '確認済み'),
      t('Theo source', 'From source', 'ソース'),
      t('Chạy test', 'Test run', 'テスト'),
    ])
      add('th', text, head);
    let disagrees = false;
    for (const item of data.cases) {
      const approved = locked.cases.find((row) => row.id === item.id);
      const row = add('tr', '', table);
      row.dataset['compare'] = item.state;
      add('td', [...(approved?.requirements ?? []), item.id].join(' · '), row);
      const short = (text: string) => (text.length > 240 ? text.slice(0, 240) + '…' : text);
      inlineCode(add('td', '', row), short(approved?.expected ?? ''));
      const inferred = add('td', '', row);
      if (item.actual !== undefined) inlineCode(inferred, item.actual);
      add('span', names[item.state], inferred);
      if (item.stop) {
        add('p', t('Dừng tại', 'Stopped at', '停止位置'), inferred);
        if (item.stop.text) inlineCode(inferred, item.stop.text);
        link(inferred, item.stop.source);
      }
      const passed = run?.passed.includes(item.id);
      const failed = run?.failed.includes(item.id);
      add('td', passed ? 'PASS' : failed ? 'FAIL' : t('Chưa chạy', 'Not run', '未実行'), row);
      disagrees ||= (!!passed && item.state === 'differ') || (!!failed && item.state === 'match');
    }
    if (disagrees)
      add(
        'p',
        t(
          'Kết quả chạy test khác với suy luận từ source. Hãy dựa vào kết quả chạy.',
          'The test run disagrees with the inferred result. Rely on the test run.',
          'テスト結果が推定と異なります。テスト結果を優先してください。',
        ),
      ).dataset['compare'] = 'differ';
    if (data.findings.length)
      add('h6', t('Nguyên nhân có thể', 'Possible causes', '考えられる原因'));
    for (const finding of data.findings) {
      const box = add('div');
      box.className = 'test-compare-item';
      box.dataset['finding'] = finding.kind;
      describe(finding, box);
    }
    const differs = count('differ') > 0;
    if (differs)
      add(
        'p',
        (data.findings.length
          ? ''
          : t(
              'Không tìm thấy một điều kiện riêng lẻ nào giải thích được chênh lệch. ',
              'No single condition explains the difference. ',
              '差異を説明できる単独の条件は見つかりません。',
            )) +
          t(
            'Đáp án của bạn được giữ nguyên. Đối chiếu lại quy tắc trước khi sửa code hoặc đáp án.',
            'Your answers are unchanged. Check the rule before you change the code or the answer.',
            '期待値は変更していません。コードや期待値を直す前にルールを確認してください。',
          ),
      );
    if (data.gaps.length) {
      add(
        'h6',
        t(
          'Chưa có ca nào đúng mốc. Hãy hỏi lại quy tắc và thêm ví dụ.',
          'No case at these limits. Confirm the rule and add an example.',
          '境界値のケースがありません。ルールを確認して例を追加してください。',
        ),
      );
      for (const gap of data.gaps) {
        const box = add('div');
        box.className = 'test-compare-item';
        box.dataset['gap'] = String(gap.value);
        inlineCode(box, gap.text ?? gap.operator + ' ' + gap.value);
        link(box, gap.source);
        add('p', t('Mốc', 'Limit', '境界値') + ' ' + gap.value, box);
      }
    }
    if (data.limited) add('p', label(locale, 'partialAnalysis'));
  }

  return {
    element,
    /** Stop a pending comparison, so that another request can use the connection. */
    cancel() {
      const pending = work;
      work = undefined;
      pending?.abort();
      if (pending && !signal.aborted) start();
    },
    /** Clear the comparison when the cases change. */
    refresh() {
      element.hidden = !review.supplied().length;
      if (locked === review.locked && element.childElementCount) return;
      locked = review.locked;
      work?.abort();
      work = undefined;
      result = run = undefined;
      start();
    },
    ran(evidence?: TestRunEvidence) {
      run = evidence;
      render();
    },
  };
}
