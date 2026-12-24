import type { SourceReference, TestTarget } from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import { assessReview, type createReview, type ReviewRow } from './test-review.js';

function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, content = '') {
  const el = document.createElement(tag);
  el.textContent = content;
  parent.append(el);
  return el;
}
function button(parent: HTMLElement, title: string, action: () => void) {
  const el = add(parent, 'button', title);
  el.type = 'button';
  el.addEventListener('click', action);
  return el;
}
export function showScenarios(
  host: HTMLElement,
  locale: DisplayLanguage,
  target: TestTarget,
  review: ReturnType<typeof createReview>,
  open: ((source: SourceReference) => Promise<void>) | undefined,
  disabled: boolean,
  mountDraft: (bar: HTMLElement) => () => void,
) {
  const { plan, rows } = review;
  const { t, expected } = words(locale);
  host.replaceChildren();
  host.className = 'test-review';
  const heading = add(
    host,
    'h4',
    target.name + ' · ' + t('Duyệt ca', 'Review cases', 'ケースを確認'),
  );
  const kinds = {
    base: t('Cơ sở', 'Baseline', '基本'),
    branch: t('Điều kiện', 'Branch', '条件'),
    boundary: t('Giá trị biên', 'Boundary', '境界値'),
    single: t('Một phần tử', 'Single item', '1 件'),
    empty: t('Mảng rỗng', 'Empty array', '空配列'),
    mixed: t('Trạng thái trộn', 'Mixed values', '混在'),
    uniform: t('Đồng nhất', 'Uniform values', '同一値'),
  };
  const inferred = t('Suy ra từ source', 'Inferred from source', 'ソースから推定');
  const manual = t('Người dùng nhập', 'User supplied', '手入力');
  const unknown = t('Chưa xác định', 'Unknown', '未確認');
  function link(parent: HTMLElement, source: SourceReference) {
    const path = source.file + ':' + source.start?.line;
    if (open) button(parent, path, () => void open(source));
    else add(parent, 'code', path);
  }
  const rules = add(host, 'details');
  add(rules, 'summary', t('Điều kiện trong source', 'Source conditions', 'ソースの条件'));
  for (const entry of plan.rules) {
    add(rules, 'code', entry.text);
    link(rules, entry.source);
  }
  if (plan.partial || plan.omitted) {
    add(
      host,
      'p',
      t(
        'Phân tích chưa đầy đủ. Số ca vượt giới hạn',
        'Partial analysis. Omitted cases',
        '一部のみ解析。省略した件数',
      ) +
        ' · ' +
        plan.omitted,
    );
  }
  if (target.kind === 'component') {
    add(
      host,
      'p',
      t(
        'Cần Component Test. Mỗi dòng thay đổi một điều kiện. Kiểm tra thêm trạng thái nút và callback trên component.',
        'Component Test required. Vary one condition at a time. Verify the control state and callback on the component.',
        'コンポーネントで条件を一つずつ変更し、ボタン状態とコールバックを確認します。',
      ),
    );
    const lines = [
      [
        t('Ca', 'Case', 'ケース'),
        t('Điều kiện', 'Conditions', '条件'),
        target.name + ' · ' + inferred,
      ],
    ];
    if (disabled) add(host, 'code', 'disabled={!' + target.name + '}');
    for (const c of plan.cases)
      lines.push([
        kinds[c.kind],
        c.input,
        String(c.expected) + (disabled ? ' · disabled = ' + String(!c.expected) : ''),
      ]);
    if (!plan.cases.length)
      lines.push([
        target.name,
        t(
          'Kiểm tra thao tác và callback',
          'Check the interaction and callback',
          '操作とコールバックを確認',
        ),
        unknown,
      ]);
    const table = add(host, 'table');
    for (const [i, line] of lines.entries()) {
      const tr = add(table, 'tr');
      for (const cell of line) add(tr, i === 0 ? 'th' : 'td', cell);
    }
    const text = lines.map(
      (line) => '| ' + line.map((v) => v.replaceAll('|', '\\|')).join(' | ') + ' |',
    );
    text.splice(1, 0, '| --- | --- | --- |');
    const copy = button(host, t('Sao chép bảng', 'Copy table', '表をコピー'), () => {
      const value = text.join('\n');
      void Promise.resolve()
        .then(() => navigator.clipboard.writeText(value))
        .then(() => {
          copy.textContent = t('Đã sao chép', 'Copied', 'コピー済み');
        })
        .catch(() => {
          const box = add(host, 'textarea');
          box.readOnly = true;
          box.value = value;
          box.setAttribute('aria-label', t('Sao chép thủ công', 'Copy manually', '手動コピー'));
          box.select();
        });
    });
    return;
  }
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
    return;
  }
  add(
    host,
    'p',
    t(
      'Chỉ kiểm tra hàm này. Quyền, trạng thái giao diện và callback cần kiểm tra riêng.',
      'Only this function is covered. Check permissions, UI state and callbacks separately.',
      'この関数のみ対象です。権限、画面の状態とコールバックは別に確認してください。',
    ),
  );
  const names = plan.parameters.map((p) => p.name).join(', ');
  add(host, 'code', '[' + names + '] → ' + plan.returns.join(' | '));
  add(
    host,
    'p',
    t(
      'Nhập mảng đối số và kỳ vọng bằng JSON. Dùng "" cho chuỗi rỗng. Để trống nếu chưa rõ. Chỉ dùng dữ liệu giả.',
      'Use JSON for the argument list and expected value. Use "" for empty text. Leave unknown values blank. Use synthetic data only.',
      '引数の配列と期待値は JSON で指定します。空文字は ""、不明は空欄にします。合成データのみ使用してください。',
    ),
  );
  const bar = add(host, 'div');
  bar.className = 'test-review-actions';
  const notice = add(host, 'p');
  notice.setAttribute('role', 'status');
  const body = document.createElement('div');
  const messages = new Map<ReviewRow, HTMLElement>();
  const addCase = button(bar, t('Thêm ca', 'Add case', 'ケース追加'), () => {
    const row = review.add();
    if (!row) return;
    draw();
    body.querySelector('textarea')?.focus();
  });
  const confirm = button(bar, t('Xác nhận bộ ca', 'Confirm cases', 'ケースを確定'), () => {
    review.confirm();
    update();
  });
  confirm.className = 'test-primary';
  const updateDraft = mountDraft(bar);
  host.append(body);
  function update() {
    const { issues, ready, cases } = assessReview(plan, rows);
    confirm.disabled = !ready || !!review.locked;
    addCase.disabled = rows.length >= 12;
    const count = rows.filter((r) => r.selected).length;
    notice.textContent = review.locked
      ? t('Đã xác nhận', 'Confirmed', '確定済み') + ' · ' + review.locked.cases.length
      : t('Chưa xác nhận', 'Unconfirmed', '未確定') +
        ' · ' +
        count +
        '/' +
        rows.length +
        ' · ' +
        t('Hợp lệ sau gộp', 'Ready after merging', '統合後') +
        ' ' +
        cases.length;
    updateDraft();
    const labels = {
      duplicate: t(
        'Trùng ca. Sẽ gộp khi xác nhận.',
        'Duplicate. Will merge on confirmation.',
        '重複のため確定時に統合します。',
      ),
      conflict: t(
        'Cùng đầu vào có kỳ vọng khác nhau. Hãy sửa hoặc bỏ chọn.',
        'Conflicting expectations. Edit or deselect a case.',
        '期待値が競合しています。修正または選択を解除してください。',
      ),
      missing: t('Cần nhập kỳ vọng.', 'Expected value required.', '期待値が必要です。'),
      invalid: t(
        'Kiểm tra JSON, kiểu dữ liệu, thông tin nhạy cảm và giới hạn.',
        'Check JSON, types, sensitive data and size.',
        'JSON、型、機密情報、サイズを確認してください。',
      ),
    };
    for (const [row, msg] of messages) {
      const issue = issues.get(row.id);
      msg.textContent = issue
        ? labels[issue]
        : !row.selected
          ? t('Đã bỏ chọn', 'Excluded', '対象外')
          : review.locked
            ? t('Đã xác nhận', 'Confirmed', '確定済み')
            : t('Chờ xác nhận', 'Awaiting confirmation', '確認待ち');
      msg.dataset['error'] = String(!!issue && issue !== 'duplicate');
    }
  }
  function draw() {
    body.replaceChildren();
    messages.clear();
    for (const row of rows) {
      const box = add(body, 'fieldset');
      box.dataset['case'] = row.id;
      const legend = add(box, 'legend');
      const label = add(legend, 'label');
      const select = add(label, 'input');
      select.type = 'checkbox';
      select.checked = row.selected;
      label.append(row.id + ' · ' + (row.original ? kinds[row.original.kind] : manual));
      const rule = row.original && plan.rules[row.original.rule];
      if (rule) {
        add(box, 'code', rule.text);
        link(box, rule.source);
      }
      const inputLabel = t('Đối số JSON', 'JSON arguments', '引数 JSON');
      add(box, 'span', inputLabel);
      const input = add(box, 'textarea');
      input.setAttribute('aria-label', row.id + ' ' + inputLabel);
      input.rows = row.input.length > 80 ? 4 : 2;
      input.spellcheck = false;
      input.value = row.input;
      const baseline = row.original?.expected;
      if (row.original)
        add(
          box,
          'p',
          inferred + ' · ' + (baseline === undefined ? unknown : JSON.stringify(baseline)),
        );
      const title = add(box, 'span');
      const output = add(box, 'input');
      output.autocomplete = 'off';
      output.value = row.expected;
      output.setAttribute('aria-label', row.id + ' ' + expected);
      const notes = t(
        'Yêu cầu PM hoặc câu hỏi · chỉ trên máy',
        'PM requirement or question · local only',
        'PM 要件・質問（ローカルのみ）',
      );
      add(box, 'span', notes);
      const note = add(box, 'textarea');
      note.rows = 2;
      note.maxLength = 800;
      note.value = row.note;
      note.setAttribute('aria-label', row.id + ' ' + notes);
      const diff = add(box, 'p');
      const message = add(box, 'span');
      messages.set(row, message);
      function refresh() {
        title.textContent =
          expected + ' · ' + (row.edited ? manual : baseline === undefined ? unknown : inferred);
        const changed = !!row.original && row.input !== row.original.input;
        diff.textContent = changed
          ? t(
              'Đã đổi đầu vào. Giá trị suy ra thuộc ca gốc.',
              'Input changed. Inference applies to the original case.',
              '入力変更済み。推定は元のケースに対応します。',
            )
          : baseline !== undefined &&
              row.expected.trim() &&
              row.expected.trim() !== JSON.stringify(baseline)
            ? t(
                'Kỳ vọng khác source. Xác nhận nếu đây là yêu cầu mong muốn.',
                'Differs from source. Confirm if this is the intended requirement.',
                'ソースと異なります。要件を確認してください。',
              )
            : '';
      }
      refresh();
      input.oninput = () => {
        review.edit(row, { input: input.value });
        output.value = row.expected;
        refresh();
        update();
      };
      output.oninput = () => {
        review.edit(row, { expected: output.value });
        refresh();
        update();
      };
      note.oninput = () => {
        review.edit(row, { note: note.value });
        update();
      };
      select.onchange = () => {
        review.edit(row, { selected: select.checked });
        update();
      };
      button(box, t('Xóa ca', 'Delete case', '削除') + ' ' + row.id, () => {
        review.remove(row);
        draw();
        addCase.focus();
      });
    }
    update();
  }
  draw();
  heading.tabIndex = -1;
}
