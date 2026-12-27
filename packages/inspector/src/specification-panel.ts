import type { SourceReference, TestTarget, TestRunEvidence } from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import {
  appliesTo,
  maxSpecification,
  readRequirements,
  requirementLabel,
  type RequirementIssue,
} from './requirements.js';
import type { createReview } from './test-review.js';

export function coveragePanel(
  locale: DisplayLanguage,
  target: TestTarget,
  review: ReturnType<typeof createReview>,
  open?: (source: SourceReference, revision?: string) => Promise<void>,
) {
  const { t } = words(locale);
  const element = document.createElement('section');
  element.className = 'test-coverage';
  const states = {
    missing: t('Thiếu đáp án', 'Missing expectation', '期待値なし'),
    detached: t('Mất liên kết sau sửa hoặc xóa', 'Edited or removed', '編集または削除済み'),
    excluded: t('Bỏ chọn', 'Deselected', '選択解除'),
    unconfirmed: t('Chưa xác nhận', 'Unconfirmed', '未確定'),
    pending: t('Chưa có kết quả', 'Not run', '未実行'),
    skipped: t(
      'Bỏ qua khi ghép · chưa xác định',
      'Skipped during merge · unknown',
      '追加時に除外・未確認',
    ),
    failed: 'FAIL',
    passed: 'PASS',
  };
  function line(parent: HTMLElement, text: string) {
    const p = document.createElement('p');
    p.textContent = text;
    parent.append(p);
    return p;
  }
  function details(title: string) {
    const box = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = title;
    box.append(summary);
    element.append(box);
    return box;
  }
  function update(run?: TestRunEvidence, duplicate = false) {
    const data = review.coverage(run, duplicate);
    const expanded = element.querySelector('details')?.open;
    element.replaceChildren();
    const hasRules = !!(data.items.length || data.emptyRules.length);
    element.hidden = !hasRules && !run;
    if (hasRules) {
      const n = data.items.length;
      const title =
        t('Ví dụ theo quy tắc', 'Rule examples', 'ルールの例') + ' · ' + data.ran + '/' + n;
      const missing =
        t('Quy tắc còn thiếu', 'Rules with gaps', '未完了ルール') + ' ' + data.gapCount;
      const result = run ? ' · ' + data.passed + ' PASS · ' + data.failed + ' FAIL' : '';
      const list = details(title + result + ' · ' + missing);
      list.dataset['complete'] = String(data.complete);
      list.open = !!expanded || duplicate || (!!run && (!data.complete || !!data.failed));
      line(
        list,
        [
          t('Có đáp án', 'Answered', '期待値あり') + ' ' + data.answered,
          t('Đã xác nhận', 'Confirmed', '確定') + ' ' + data.confirmed,
          t('Đã chạy', 'Run', '実行') + ' ' + data.ran,
        ].join(' · '),
      );
      for (const item of data.items) {
        const id = item.id && item.id !== item.rowId ? item.rowId + ' → ' + item.id : item.rowId;
        const row = line(list, item.label + ' · ' + id + ' · ' + states[item.state]);
        row.dataset['result'] = item.state;
      }
      for (const label of data.emptyRules)
        line(list, label + ' · ' + t('Chưa có ví dụ', 'No example', '例なし'));
    }
    if (!run) return;
    const gaps = run.branches;
    line(
      element,
      t('Lần chạy', 'Run at', '実行時刻') +
        ' ' +
        new Date(run.observedAt).toLocaleString(locale) +
        ' · ' +
        target.revision.slice(0, 10),
    );
    const title = t(
      'Nhánh chưa chạy trong file',
      'Uncovered branches in file',
      'ファイル内の未実行分岐',
    );
    if (typeof gaps === 'string') {
      const reasons = {
        unavailable: t(
          'Thiếu provider tương thích hoặc file ngoài phạm vi',
          'No compatible provider or unsupported file',
          'プロバイダーなし、または対象外',
        ),
        invalid: t(
          'Thiếu báo cáo hoặc dữ liệu không hợp lệ',
          'Missing or invalid report',
          'レポートなし、または無効',
        ),
        unmapped: t(
          'Không xác minh được source map',
          'Source map unverified',
          'ソースマップ未確認',
        ),
      };
      line(element, title + ' · UNKNOWN · ' + reasons[gaps]);
      return;
    }
    const list = details(title + ' · ' + (gaps.missed.length + gaps.unmapped + gaps.omitted));
    line(
      list,
      t(
        'V8 đo cả file. Chưa xác định ca nào đi qua từng nhánh.',
        'V8 measures the file. Per-case branch execution is unknown.',
        'V8 はファイル単位です。各ケースの分岐は未確認です。',
      ),
    );
    for (const { line: row, column } of gaps.missed) {
      const path = target.source.file + ':' + row + ':' + column;
      if (!open) line(list, path);
      else {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = path;
        button.onclick = () =>
          void open(
            { file: target.source.file, start: { line: row, column }, end: null },
            target.revision,
          );
        list.append(button);
      }
    }
    if (gaps.unmapped)
      line(list, 'UNKNOWN · ' + t('Thiếu vị trí', 'Unmapped', '位置不明') + ' ' + gaps.unmapped);
    if (gaps.omitted) line(list, t('Vượt giới hạn', 'Over limit', '上限超過') + ' ' + gaps.omitted);
  }
  return { element, update };
}

/** Read a pasted or chosen specification in the page. Nothing here reaches the bridge. */
export function specificationPanel(
  locale: DisplayLanguage,
  target: TestTarget,
  review: ReturnType<typeof createReview>,
  imported: () => void,
) {
  const { t } = words(locale);
  const box = document.createElement('details');
  box.className = 'test-spec';
  function add<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = '',
    parent: HTMLElement = box,
  ) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  add('summary', t('Nhập đặc tả nghiệp vụ', 'Import a specification', '業務仕様を取り込む'));
  add(
    'p',
    t(
      'Mỗi quy tắc cần ID, phiên bản, tên hàm, mô tả và ví dụ. Nội dung được đọc trên máy. ID quy tắc sẽ có trong tên test.',
      'Each rule needs an ID, version, function name, description and examples. The text is read locally. Rule IDs appear in test names.',
      '各ルールには ID、バージョン、関数名、説明、例が必要です。内容はローカルで読み取り、ルール ID はテスト名に含まれます。',
    ),
  );
  const chooseLabel = t(
    'Chọn file .md hoặc .json',
    'Choose a .md or .json file',
    '.md / .json を選択',
  );
  const file = add('input');
  file.type = 'file';
  file.accept = '.md,.markdown,.json';
  file.setAttribute('aria-label', chooseLabel);
  const text = add('textarea');
  text.spellcheck = false;
  text.rows = 7;
  text.setAttribute('aria-label', t('Nội dung đặc tả', 'Specification text', '仕様の内容'));
  text.placeholder =
    '## REV-01 · v1 · ' +
    target.name +
    '\n' +
    t('Mô tả quy tắc', 'Describe the rule', 'ルールの説明') +
    '\n\n| input | expected |\n| --- | --- |\n| `[…]` | `…` |';
  const submit = add('button', t('Nhập quy tắc', 'Import rules', 'ルールを取り込む'));
  submit.type = 'button';
  const status = add('p');
  status.className = 'test-spec-status';
  status.setAttribute('aria-live', 'polite');
  const list = add('ul');
  list.hidden = true;
  function report(message: string, items: string[], failed: boolean) {
    status.textContent = message;
    status.dataset['state'] = failed ? 'error' : 'ready';
    list.replaceChildren();
    list.hidden = !items.length;
    for (const item of items.slice(0, 20)) add('li', item, list);
    if (items.length > 20) add('li', '+' + (items.length - 20), list);
  }
  const reasons: Record<RequirementIssue['code'], string> = {
    format: t('Sai cấu trúc', 'Invalid structure', '構造が不正です'),
    limit: t('Vượt giới hạn', 'Over the limit', '上限を超えています'),
    empty: t('Không tìm thấy quy tắc', 'No rules found', 'ルールが見つかりません'),
    id: t('Thiếu ID hoặc ID không hợp lệ', 'Missing or invalid ID', 'ID がないか不正です'),
    version: t(
      'Thiếu phiên bản, ví dụ v1',
      'Missing version, for example v1',
      'バージョンがありません（例 v1）',
    ),
    target: t(
      'Thiếu tên hàm hoặc tên không hợp lệ',
      'Missing or invalid function name',
      '関数名がないか不正です',
    ),
    rule: t(
      'Thiếu mô tả hoặc mô tả quá 800 ký tự',
      'Description missing or over 800 characters',
      '説明がないか 800 文字を超えています',
    ),
    example: t(
      'Ví dụ sai định dạng. Đầu vào là mảng JSON',
      'Invalid example. Input must be a JSON array',
      '例が不正です。入力は JSON 配列です',
    ),
    duplicate: t('Trùng ID', 'Duplicate ID', 'ID が重複しています'),
    conflict: t(
      'Cùng đầu vào, khác kỳ vọng',
      'Same input, different expectations',
      '同じ入力で期待値が異なります',
    ),
  };
  file.onchange = () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    // UTF-8 needs up to three bytes for each UTF-16 unit.
    if (chosen.size > maxSpecification * 3) {
      report(reasons.limit + ' · ' + maxSpecification, [], true);
      return;
    }
    void chosen.text().then(
      (content) => {
        text.value = content;
        report(
          t(
            'Đã đọc file. Kiểm tra rồi bấm Nhập quy tắc.',
            'File loaded. Review it, then choose Import rules.',
            '読み込みました。確認してから取り込んでください。',
          ),
          [],
          false,
        );
        submit.focus();
      },
      () => {
        report(t('Không đọc được file.', 'Cannot read this file.', '読み込めません。'), [], true);
      },
    );
  };
  submit.onclick = () => {
    const { requirements, issues } = readRequirements(text.value);
    if (issues.length) {
      report(
        t(
          'Chưa nhập quy tắc nào. Sửa các lỗi sau.',
          'Nothing imported. Fix these problems.',
          '取り込みを中止しました。次の問題を修正してください。',
        ),
        issues.map(({ code, at }) => (at ? at + ' · ' : '') + reasons[code]),
        true,
      );
      return;
    }
    const own = requirements.filter((item) => appliesTo(item, target.source.file, target.name));
    const examples = own.flatMap((item) =>
      item.examples.map((example) => ({
        ...example,
        label: requirementLabel(item),
        rule: item.rule,
      })),
    );
    // A rule without an example is a gap. Keep it visible.
    const gaps = own
      .filter((item) => !item.examples.length)
      .map(
        (item) =>
          requirementLabel(item) +
          ' · ' +
          t('Chưa có ví dụ', 'No example', '例がありません') +
          ' · ' +
          item.rule,
      );
    const others = requirements.length - own.length;
    const skipped = others
      ? ' · ' + t('Thuộc hàm khác', 'For other functions', '他の関数') + ' ' + others
      : '';
    if (!own.length) {
      report(
        t(
          'Không có ví dụ cho hàm này.',
          'No examples for this function.',
          'この関数の例がありません。',
        ) + skipped,
        gaps,
        true,
      );
      return;
    }
    const empty = own.filter((item) => !item.examples.length).map(requirementLabel);
    if (!review.applyRequirements(examples, empty)) {
      report(
        t(
          'Vượt 12 ca cho một hàm. Bớt ví dụ hoặc xóa ca tự thêm.',
          'More than 12 cases for one function. Remove examples or your own cases.',
          '1 関数につき 12 件までです。例または追加したケースを減らしてください。',
        ),
        [
          t(
            'Số ví dụ trong lần nhập bị từ chối',
            'Examples in rejected import',
            '取り込み対象の例',
          ) +
            ' · ' +
            examples.length,
        ],
        true,
      );
      return;
    }
    report(
      t('Đã nhập', 'Imported', '取り込み済み') +
        ' · ' +
        t('quy tắc', 'rules', 'ルール') +
        ' ' +
        own.length +
        ' · ' +
        t('ví dụ', 'examples', '例') +
        ' ' +
        examples.length +
        skipped,
      gaps,
      false,
    );
    imported();
  };
  return box;
}
