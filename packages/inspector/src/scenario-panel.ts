import type { SourceReference, TestTarget } from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';
import { inlineCode } from './code-view.js';
import { words } from './qa-cases.js';
import { specificationPanel } from './specification-panel.js';
import {
  assessReview,
  isRendered,
  quoted,
  reviewBlocker,
  type createReview,
  type ReviewRow,
} from './test-review.js';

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
export function testGuide(locale: DisplayLanguage, generation: boolean) {
  const { t } = words(locale);
  const element = document.createElement('div');
  element.className = 'test-guide';
  const list = add(element, 'ol');
  list.setAttribute('aria-label', t('Các bước kiểm thử', 'Testing steps', 'テストの手順'));
  const steps = [
    ['choose', t('Chọn hàm', 'Select', '対象選択')],
    ['review', t('Duyệt ca', 'Review', 'ケース確認')],
  ] as const;
  const stages = generation
    ? ([...steps, ['preview', t('Xem trước', 'Preview', '送信確認')], ['ready', 'Vitest']] as const)
    : steps;
  const items: { stage: string; node: HTMLLIElement }[] = stages.map(([stage, label]) => ({
    stage,
    node: add(list, 'li', label),
  }));
  const hint = add(element, 'p');
  hint.setAttribute('aria-live', 'polite');
  function show(stage: 'choose' | 'review' | 'preview' | 'ready', instruction: string) {
    const current = items.findIndex((item) => item.stage === stage);
    items.forEach(({ node }, index) => {
      if (index === current) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
      node.dataset['marker'] = index < current ? '✓' : String(index + 1);
    });
    hint.textContent = instruction;
  }
  function runner(name: 'Vitest' | 'Jest') {
    const final = items.find((i) => i.stage === 'ready');
    if (final) final.node.textContent = name;
  }
  function local() {
    if (items.some((item) => item.stage === 'ready')) return;
    items.push({ stage: 'ready', node: add(list, 'li', 'Vitest') });
  }
  return { element, show, runner, local };
}

export function showScenarios(
  host: HTMLElement,
  locale: DisplayLanguage,
  target: TestTarget,
  review: ReturnType<typeof createReview>,
  open: ((source: SourceReference) => Promise<void>) | undefined,
  disabled: boolean,
  mountDraft: (bar: HTMLElement, guide: ReturnType<typeof testGuide>) => () => void,
  generation: boolean,
) {
  const { plan, rows } = review;
  const { t, expected } = words(locale);
  host.replaceChildren();
  host.className = 'test-review';
  const guide = testGuide(
    locale,
    generation && (target.kind === 'unit' || (isRendered(target) && !target.renderForm)),
  );
  host.append(guide.element);
  const heading = add(
    host,
    'h4',
    target.name + ' · ' + t('Duyệt ca', 'Review cases', 'ケースを確認'),
  );
  heading.tabIndex = -1;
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
    inlineCode(rules, entry.text);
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
  if (target.renderControl) {
    const event = target.renderControl === 'submit' ? 'onSubmit' : 'onChange';
    add(
      host,
      'p',
      target.renderControl +
        ' · ' +
        t(
          'Đầu vào [disabled]. Kỳ vọng true khi thao tác gọi đúng một lần hàm ',
          'Input [disabled]. Expect true when the interaction calls this handler once — ',
          '入力 [disabled]。操作で次の関数が一度呼ばれた場合は true — ',
        ) +
        event,
    );
  }
  if (target.renderButton)
    add(
      host,
      'p',
      t(
        'React + jsdom · Đầu vào [disabled]. Kỳ vọng true nếu bấm nút gọi onClick đúng một lần. Chỉ kiểm tra component nút với props mẫu.',
        'React + jsdom · Input [disabled]. Expect true for one onClick call. Tests the button with synthetic props.',
        'React + jsdom · 入力 [disabled]。クリックで onClick が一度呼ばれれば true。合成 props で検証します。',
      ),
    );
  if (target.renderForm) {
    const { submit } = target.renderForm;
    add(
      host,
      'p',
      t(
        'React + jsdom · Đầu vào gồm giá trị nhập vào form và props của component. Trường không ghi sẽ giữ nguyên.',
        'React + jsdom · The input lists the values to enter and the component props. Unlisted fields stay unchanged.',
        'React + jsdom · 入力値とコンポーネントの props を指定します。記載のない項目は変更しません。',
      ),
    );
    add(
      host,
      'p',
      t(
        'Kỳ vọng: submitted là danh sách đối số mà form gửi vào ',
        'Expected: submitted lists the arguments passed to ',
        '期待値: submitted は次の関数へ渡す引数です — ',
      ) +
        submit.callback +
        t(
          ', hoặc false nếu form phải chặn. errors là các thông báo hiện trên màn hình. "(any)" nhận mọi giá trị.',
          ', or false when the form must block. errors lists the messages on screen. "(any)" accepts any value.',
          '。送信を止める場合は false。errors は画面に表示されるメッセージです。"(any)" は任意の値を許可します。',
        ),
    );
    add(
      host,
      'p',
      t(
        'Kỳ vọng được suy ra từ source hiện tại. Hãy đối chiếu với yêu cầu trước khi xác nhận.',
        'These expectations come from the current source. Compare them with the requirement before you confirm.',
        '期待値は現在のソースから推定しています。確定前に要件と照合してください。',
      ),
    );
  }
  if (target.formIssue)
    add(
      host,
      'p',
      {
        props: t(
          'Chưa tạo được form test: có props bắt buộc mà công cụ không dựng được dữ liệu mẫu, hoặc form không nhận hàm callback.',
          'No form test: a required prop has no usable sample, or the form receives no callback.',
          'フォームテスト不可: 必須 props のサンプルを作れないか、コールバックがありません。',
        ),
        submit: t(
          'Chưa tạo được form test: chưa xác định được một nút gửi gọi đúng một callback.',
          'No form test: there is no single submit button that reaches one callback.',
          'フォームテスト不可: 1 つのコールバックを呼ぶ送信ボタンを特定できません。',
        ),
        fields: t(
          'Chưa tạo được form test: không có trường nhập nào được hỗ trợ.',
          'No form test: no supported input was found.',
          'フォームテスト不可: 対応する入力欄がありません。',
        ),
        store: t(
          'Chưa tạo được form test: component cần Redux nhưng không tìm thấy store được export.',
          'No form test: the component needs Redux, but no exported store was found.',
          'フォームテスト不可: Redux が必要ですが、export された store がありません。',
        ),
      }[target.formIssue],
    );
  if (target.kind === 'component' && !isRendered(target)) {
    guide.show(
      'review',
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
    guide.show(
      'review',
      t(
        'Không thể tạo dữ liệu an toàn cho kiểu này.',
        'Cannot safely construct these inputs.',
        '安全な入力データを作成できません。',
      ),
    );
    return;
  }
  if (!target.renderForm)
    add(
      rules,
      'p',
      t(
        'Chỉ kiểm tra hàm này. Quyền, trạng thái giao diện và callback cần kiểm tra riêng.',
        'Only this function is covered. Check permissions, UI state and callbacks separately.',
        'この関数のみ対象です。権限、画面の状態とコールバックは別に確認してください。',
      ),
    );
  const names = plan.parameters.map((p) => p.name).join(', ');
  // All six kinds mean that the declared type gives no usable structure.
  const outputType = plan.returns.length === 6 ? 'JSON' : plan.returns.join(' | ');
  inlineCode(
    heading,
    '[' + names + '] → ' + (target.async ? 'Promise<' + outputType + '>' : outputType),
  );
  const help = add(host, 'details');
  add(help, 'summary', t('Cách nhập dữ liệu', 'How to enter data', '入力方法'));
  add(
    help,
    'p',
    t(
      'Nhập mảng đối số và kỳ vọng bằng JSON. Dùng "" cho chuỗi rỗng. Để trống nếu chưa rõ. Chỉ dùng dữ liệu giả.',
      'Use JSON for the argument list and expected value. Use "" for empty text. Leave unknown values blank. Use synthetic data only.',
      '引数の配列と期待値は JSON で指定します。空文字は ""、不明は空欄にします。合成データのみ使用してください。',
    ),
  );
  if (plan.parameters.length === 1 && plan.parameters[0]?.shape.kind === 'array')
    add(
      help,
      'p',
      t(
        'Ví dụ, [[]] truyền một danh sách rỗng cho hàm.',
        'For example, [[]] passes one empty list to the function.',
        '例として、[[]] は空の配列を 1 つ渡します。',
      ),
    );
  const requirements = button(
    host,
    t('Nhập kỳ vọng theo nghiệp vụ', 'Enter business expectations', '要件から期待値を入力'),
    () => {
      review.useRequirements();
      draw();
      body.querySelector<HTMLInputElement>('input:not([type=checkbox])')?.focus();
    },
  );
  add(
    host,
    'p',
    t(
      'Ẩn gợi ý và xóa kết quả suy ra. Giữ lại dữ liệu bạn đã nhập.',
      'Hide suggestions and clear inferred results. Your own edits stay.',
      '推定結果を消去し、提案を隠します。入力済みの値は保持されます。',
    ),
  );
  host.append(
    specificationPanel(locale, target, review, () => {
      draw();
    }),
  );
  const bar = add(host, 'div');
  bar.className = 'test-review-actions';
  // The toolbar stays in view, so the reason is visible beside the case being edited.
  const reason = add(bar, 'p');
  reason.className = 'test-blocker';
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
  const updateDraft = mountDraft(bar, guide);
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
    notice.dataset['state'] = review.locked ? 'confirmed' : ready ? 'valid' : 'incomplete';
    updateDraft();
    const blocker = review.locked ? undefined : reviewBlocker(plan, rows);
    const ids = blocker?.ids.join(', ') ?? '';
    const reasons = {
      empty: t(
        'Tích chọn ít nhất một ca để xác nhận.',
        'Select at least one case to confirm.',
        '確定するケースを 1 つ以上選択してください。',
      ),
      missing: t(
        'Còn thiếu kết quả mong đợi ở ' + ids + '.',
        'Enter the expected value for ' + ids + '.',
        ids + ' の期待値を入力してください。',
      ),
      unquoted: t(
        'Đặt chữ trong dấu ngoặc kép ở ' + ids + '.',
        'Put the text in double quotes in ' + ids + '.',
        ids + ' の文字列を二重引用符で囲んでください。',
      ),
      invalid: t(
        'Kiểm tra lại dữ liệu ở ' + ids + '.',
        'Check the data in ' + ids + '.',
        ids + ' のデータを確認してください。',
      ),
      conflict: t(
        ids + ' cùng đầu vào nhưng khác kết quả mong đợi.',
        ids + ' share an input but expect different results.',
        ids + ' は同じ入力で期待値が異なります。',
      ),
    };
    const why = blocker ? reasons[blocker.kind] : '';
    reason.hidden = !why;
    if (reason.textContent !== why) reason.textContent = why;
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
        ? issue === 'unquoted'
          ? t('Viết là ', 'Write it as ', '次のように入力: ') + (quoted(row.expected, plan) ?? '')
          : labels[issue]
        : !row.selected
          ? t('Đã bỏ chọn', 'Excluded', '対象外')
          : review.locked
            ? t('Đã xác nhận', 'Confirmed', '確定済み')
            : t('Chờ xác nhận', 'Awaiting confirmation', '確認待ち');
      msg.dataset['error'] = String(!!issue && issue !== 'duplicate');
    }
  }
  function draw() {
    rules.hidden = review.independent;
    requirements.disabled = review.independent;
    if (review.independent)
      requirements.textContent = t(
        'Kỳ vọng do bạn nhập',
        'Business expectations active',
        '要件の期待値を使用中',
      );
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
      const caseName = document.createElement('span');
      label.append(caseName);
      const requirement = add(box, 'p', row.rule);
      requirement.className = 'test-rule';
      const rule = row.original && plan.rules[row.original.rule];
      if (rule && !review.independent) {
        inlineCode(box, rule.text);
        link(box, rule.source);
      }
      const inputLabel = t('Đối số JSON', 'JSON arguments', '引数 JSON');
      const fields = add(box, 'div');
      fields.className = 'test-fields';
      const args = add(fields, 'div');
      const result = add(fields, 'div');
      const caption = add(args, 'div');
      caption.className = 'test-label';
      add(caption, 'span', inputLabel);
      const input = add(args, 'textarea');
      input.setAttribute('aria-label', row.id + ' ' + inputLabel);
      input.rows = row.input.length > 80 ? 5 : 2;
      input.spellcheck = false;
      input.value = row.input;
      if (row.original && row.input === row.original.input) {
        const preview = add(args, 'div');
        preview.className = 'test-json';
        preview.tabIndex = 0;
        let sample = row.input;
        if (sample.length > 50) {
          try {
            sample = JSON.stringify(JSON.parse(sample), null, 2);
          } catch {
            // Show the original input for correction if a suggestion is incomplete.
            sample = row.input;
          }
        }
        inlineCode(preview, sample);
        input.hidden = true;
        const edit = button(caption, t('Sửa', 'Edit', '編集'), () => {
          preview.remove();
          edit.remove();
          input.hidden = false;
          input.focus();
        });
        edit.setAttribute('aria-label', row.id + ' · ' + edit.textContent + ' ' + inputLabel);
      }
      const baseline = row.original?.expectedJson ?? JSON.stringify(row.original?.expected);
      const title = add(result, 'span');
      const output = plan.resultShape ? add(result, 'textarea') : add(result, 'input');
      if (row.original && !review.independent)
        add(result, 'p', inferred + ' · ' + (baseline ?? unknown));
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
      note.rows = 1;
      note.maxLength = 800;
      note.value = row.note;
      note.setAttribute('aria-label', row.id + ' ' + notes);
      const diff = add(result, 'p');
      diff.className = 'test-diff';
      const footer = add(box, 'div');
      footer.className = 'test-case-footer';
      const message = add(footer, 'span');
      messages.set(row, message);
      function refresh() {
        const rules = row.requirements?.join(', ');
        caseName.textContent =
          row.id + ' · ' + (rules ?? (row.original ? kinds[row.original.kind] : manual));
        requirement.hidden = !rules;
        title.textContent = rules
          ? expected + ' · ' + t('Theo đặc tả', 'From specification', '仕様')
          : row.edited
            ? expected + ' · ' + manual
            : expected;
        const changed = !!row.original && row.input !== row.original.input;
        diff.textContent = review.independent
          ? ''
          : changed
            ? t(
                'Đã đổi đầu vào. Giá trị suy ra thuộc ca gốc.',
                'Input changed. Inference applies to the original case.',
                '入力変更済み。推定は元のケースに対応します。',
              )
            : baseline !== undefined && row.expected.trim() && row.expected.trim() !== baseline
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
      button(footer, t('Xóa ca', 'Delete case', '削除') + ' ' + row.id, () => {
        review.remove(row);
        draw();
        addCase.focus();
      });
    }
    update();
  }
  draw();
}
