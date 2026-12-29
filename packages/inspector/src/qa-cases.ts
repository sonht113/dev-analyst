import { label } from './inspection-strings.js';
import type {
  ComponentAction,
  ComponentControl,
  ComponentEffect,
  QaDraft,
  SourceReference,
} from '@devanalyst/core';

type Language = QaDraft['language'];
export function words(lang: Language) {
  const t = (vi: string, en: string, ja: string) => (lang === 'vi' ? vi : lang === 'ja' ? ja : en);
  return {
    t,
    name: t('Tình huống', 'Scenario', 'シナリオ'),
    given: t('Điều kiện tiên quyết', 'Preconditions', '前提条件'),
    steps: t('Các bước thực hiện', 'Steps', '手順'),
    expected: t('Kết quả mong đợi', 'Expected result', '期待結果'),
    actual: t('Kết quả thực tế', 'Actual result', '実際の結果'),
    status: t('Trạng thái', 'Status', 'ステータス'),
    states: [
      t('Chưa kiểm thử', 'Not run', '未実施'),
      t('Đạt', 'Passed', '合格'),
      t('Không đạt', 'Failed', '不合格'),
      t('Bị chặn', 'Blocked', '実施不可'),
    ],
    evidence: t('Bằng chứng mã nguồn', 'Source evidence', 'ソースの根拠'),
    manual: t(
      'Ghi chú và trạng thái chỉ giữ trong popup này. Sao chép trước khi đóng hoặc đổi component.',
      'Results stay in this popup. Copy before closing or changing components.',
      '結果はこのポップアップ内のみ保存されます。閉じる前にコピーしてください。',
    ),
    ai: t('Viết lại ca này bằng AI', 'Rewrite this case with AI', 'AI で書き直す'),
    notice: t(
      'Gửi nhãn, điều kiện và tác động của riêng ca này từ mã nguồn cho AI. Ghi chú và trạng thái luôn ở máy.',
      'Sends only this case’s label, conditions and effects from source to AI. Notes and status stay local.',
      'このケースのソース由来のラベル、条件、処理だけを AI に送信します。メモと結果は送信しません。',
    ),
    suggestion: t(
      'Gợi ý từ AI · cần đối chiếu',
      'AI suggestion · review required',
      'AI の提案・要確認',
    ),
    use: t('Dùng bản gợi ý', 'Use suggestion', '提案を使う'),
    original: t('Dùng bản gốc', 'Use original', '元に戻す'),
    overview: t(
      'Thao tác và kết quả có thể xảy ra',
      'Action and possible outcomes',
      '操作と想定結果',
    ),
    technical: t('Chi tiết kỹ thuật', 'Technical details', '技術詳細'),
  };
}
type T = ReturnType<typeof words>['t'];
const neg = (v: string) => '!(' + v + ')';
const ungroup = (v: string) =>
  v.startsWith('(') && v.endsWith(')') && !v.slice(1, -1).includes(')') ? v.slice(1, -1) : v;
function conditionText(raw: string, t: T, positive = true, notes: readonly string[] = []) {
  let value = raw.trim();
  for (let i = 0; i < 6; i++) {
    value = ungroup(value);
    if (/^![\w.]+$/.test(value)) value = value.slice(1);
    else if (value.startsWith('!(') && value.endsWith(')') && !/\)\s*(&&|\|\|)/.test(value))
      value = value.slice(2, -1);
    else break;
    positive = !positive;
  }
  // Only substitute a simple, unambiguous comparison from the matched declaration.
  if (/^[a-zA-Z_$][\w$]*$/.test(value)) {
    const prefix = value + ' = ';
    const expressions = new Set(
      notes.filter((note) => note.startsWith(prefix)).map((note) => note.slice(prefix.length)),
    );
    const [definition] = expressions;
    if (
      expressions.size === 1 &&
      definition &&
      /^[\w$.]+\s*(?:===|!==|<=|>=|<|>)\s*(?:-?\d+(?:\.\d+)?|[\w$.]+)$/.test(definition)
    )
      value = definition;
  }
  const choice = (yes: string, no: string) => (positive ? yes : no);
  const status = (s: string) => (s === 'pending' ? t('chờ xử lý', 'pending', '保留中') : s);
  const count = /^count\s*(<=|>=|<|>)\s*(\d+)$/.exec(value);
  if (count) {
    const limit = count[2];
    const less = t('Số đếm nhỏ hơn ', 'Count is less than ', 'カウントが次の値未満 ');
    const more = t('Số đếm lớn hơn ', 'Count exceeds ', 'カウントが次の値より大きい ');
    const minimum = t('Số đếm ít nhất là ', 'Count is at least ', 'カウントが次の値以上 ');
    const maximum = t('Số đếm tối đa là ', 'Count is at most ', 'カウントが次の値以下 ');
    switch (count[1]) {
      case '<':
        return choice(less, minimum) + limit;
      case '>':
        return choice(more, maximum) + limit;
      case '<=':
        return choice(maximum, more) + limit;
      case '>=':
        return choice(minimum, less) + limit;
    }
  }
  // Retain the actual operands for identifiers without a known business meaning.
  const comparison =
    /^([a-zA-Z_$][\w$.]*)\s*(<=|>=|<|>)\s*(-?\d+(?:\.\d+)?|[a-zA-Z_$][\w$.]*)$/.exec(value);
  if (comparison && comparison[1] !== 'selected.length' && comparison[1] !== 'selectedIds.length') {
    const expr = comparison.slice(1).join(' ');
    return positive ? expr : neg(expr);
  }
  const role = /^(?:[\w.]+\.)?role\s*(===?|!==?)\s*['"]([^'"]+)['"]$/.exec(value);
  if (role) {
    const name = role[2];
    if (role[1]?.startsWith('!')) positive = !positive;
    return (
      choice(
        t('Dùng tài khoản có vai trò ', 'Use an account with role ', '権限が次のアカウントを使う '),
        t('Dùng tài khoản có vai trò khác ', 'Use a role other than ', '次の権限以外を使う '),
      ) + name
    );
  }
  if (/^selected(?:Ids)?\.length\s*>\s*0$/.test(value))
    return choice(
      t('Chọn ít nhất một mục', 'Select at least one item', '1件以上選択する'),
      t('Không chọn mục nào', 'Select no items', '何も選択しない'),
    );
  if (/^generation\s*===\s*operation\.current$/.test(value))
    return choice(
      t(
        'Thao tác này vẫn là thao tác hiện tại',
        'This operation is still current',
        '現在の操作が有効',
      ),
      t('Đã chuyển sang thao tác khác', 'Operation superseded', '別の操作に切替済み'),
    );
  const every = /^selected\.every\(\(?(\w+)\)?\s*=>\s*\1\.status\s*===?\s*['"]([\w-]+)['"]\)$/.exec(
    value,
  );
  if (every?.[2]) {
    const orders = every[1] === 'order';
    return (
      choice(
        orders
          ? t(
              'Chỉ chọn đơn hàng ở trạng thái ',
              'Select only orders with status ',
              '次の状態の注文のみを選択 ',
            )
          : t(
              'Chỉ chọn các mục có trạng thái ',
              'Select only items with status ',
              '次の状態のみを選択 ',
            ),
        orders
          ? t(
              'Chọn ít nhất một đơn có trạng thái khác ',
              'Select an order with status other than ',
              '次の状態以外の注文を含める ',
            )
          : t(
              'Chọn một mục có trạng thái khác ',
              'Select an item with status other than ',
              '次の状態以外を含める ',
            ),
      ) + status(every[2])
    );
  }
  if (/^(?:busy|isBusy|submitting|isSubmitting)$/.test(value))
    return choice(
      t('Đang xử lý thao tác trước', 'Another action is in progress', '前の処理が進行中'),
      t('Không có thao tác đang xử lý', 'No action in progress', '処理中ではない'),
    );
  const order = /^order\.status\s*===?\s*['"]([\w-]+)['"]$/.exec(value);
  if (order?.[1])
    return (
      choice(
        t('Đơn hàng có trạng thái ', 'Order status is ', '注文の状態は '),
        t('Đơn hàng có trạng thái khác ', 'Order status is not ', '注文の状態が異なる '),
      ) + status(order[1])
    );
  if (value === 'open')
    return choice(t('Đang mở', 'Open', '開いている'), t('Đã đóng', 'Closed', '閉じている'));
  return (
    choice(
      t('Thỏa điều kiện ', 'Require ', '条件を満たす '),
      t('Không thỏa điều kiện ', 'Exclude ', '条件を満たさない '),
    ) + value
  );
}
export function describeGuard(
  value: string,
  lang: Language,
  positive = true,
  notes: readonly string[] = [],
) {
  return conditionText(value, words(lang).t, positive, notes);
}
export type Certainty = 'verified' | 'inferred' | 'unknown';
/** How far source supports one effect. A verified relation does not prove that it ran. */
export function certaintyOf(e: ComponentEffect): Certainty {
  if (e.status === 'UNKNOWN') return 'unknown';
  if (e.inferred || e.status === 'INFERRED') return 'inferred';
  if (e.status === 'VERIFIED') return 'verified';
  if (e.type === 'unknown' || e.type === 'call') return 'unknown';
  // A navigation such as `?tab=open` is a real target, not a missing method.
  if (e.type === 'api' && e.text.startsWith('?')) return 'unknown';
  return e.text.includes('${') ? 'inferred' : 'verified';
}
/** Label of an effect that source does not settle, or nothing. */
export function doubtOf(e: ComponentEffect, language: Language): string {
  const certainty = certaintyOf(e);
  // Outside requests, a dynamic segment is part of the text and not a doubt about the effect.
  const settled = certainty === 'inferred' && e.type !== 'api' && !e.inferred;
  return certainty === 'verified' || settled ? '' : label(language, certainty);
}
export function effectText(e: ComponentEffect, language: Language) {
  const { t } = words(language);
  const times = e.times ? ' ×' + e.times : '';
  if (e.type === 'api') {
    const doubt = doubtOf(e, language);
    return (
      (doubt ? doubt + ' · ' : t('Gửi yêu cầu ', 'Send request ', 'リクエストを送信 ')) +
      e.text +
      times
    );
  }
  if (e.inferred) return label(language, 'inferred') + ' · ' + e.text;
  if (e.type === 'navigation')
    return t('Chuyển đến ', 'Navigate to ', '遷移先 ') + (e.goesTo ?? e.text);
  if (e.type === 'state') {
    if (/^setOrders\(/.test(e.text))
      return t('Cập nhật danh sách đơn hàng', 'Update the order list', '注文一覧を更新');
    if (/^setSelectedIds\(\[\]\)/.test(e.text))
      return t('Bỏ chọn các mục', 'Clear the selection', '選択を解除');
    if (/^set(?:Order)?Error\((?!['"]['"]\))/.test(e.text))
      return t('Ghi nhận lỗi', 'Record the error', 'エラーを設定');
    if (/^setEditing\(null\)$/.test(e.text))
      return t('Đặt lại trạng thái chỉnh sửa', 'Reset the editing state', '編集状態をリセット');
    if (/^setActivity\(/.test(e.text))
      return t('Cập nhật hoạt động gần đây', 'Update recent activity', '最近の操作を更新');
    if (/^setNotice\((?!['"]['"]\))/.test(e.text))
      return t('Cập nhật thông báo', 'Update the notice', '通知を更新');
    if (/^set(?:Busy|Submitting)\(false\)/.test(e.text))
      return t('Kết thúc trạng thái đang xử lý', 'End the busy state', '処理中状態を解除');
    if (/^set(?:Busy|Submitting)\(true\)/.test(e.text))
      return t('Bắt đầu xử lý', 'Start processing', '処理を開始');
    return t('Cập nhật trạng thái ', 'Change state ', '状態を変更 ') + e.text;
  }
  if (e.type === 'side-effect' && /^(?:window\.)?alert\(/.test(e.text))
    return (
      t('Hiện thông báo ', 'Show alert ', 'アラートを表示 ') +
      e.text.slice(e.text.indexOf('(') + 1, -1)
    );
  return (
    (e.type === 'unknown' || e.type === 'call' ? label(language, 'unknown') + ' · ' : '') + e.text
  );
}
export function actionText(action: ComponentAction, subject: string, lang: Language) {
  const { t } = words(lang);
  const verb =
    action.event === 'onClick'
      ? t('Bấm', 'Click', 'クリック')
      : action.event === 'onSubmit'
        ? t('Gửi biểu mẫu', 'Submit', '送信')
        : action.event === 'onChange'
          ? t('Thay đổi', 'Change', '変更')
          : action.event;
  return verb + ' “' + subject + '”';
}
export function outcomes(action: ComponentAction, language: Language) {
  const { t } = words(language);
  const phases = {
    start: t('Khi thao tác', 'On action', '操作時'),
    after: t('Sau khi hoàn tất', 'After completion', '完了後'),
    error: t('Khi có lỗi', 'On error', 'エラー時'),
    always: t('Sau cả hai nhánh', 'In both cases', '共通処理'),
  };
  const result: { name: string; moment: ComponentEffect['moment']; effects: ComponentEffect[] }[] =
    [];
  for (const moment of ['start', 'after', 'error', 'always'] as const) {
    const effects = action.effects.filter((e) => e.moment === moment);
    if (!effects.length) continue;
    const primary = effects.filter(
      (e) =>
        !['unknown', 'call'].includes(e.type) &&
        !(
          moment === 'start' &&
          e.type === 'state' &&
          /^(?:set(?:Error|Notice|OrderError)\(['"]['"]\)|set(?:Busy|Submitting)\(true\))$/.test(
            e.text,
          )
        ),
    );
    result.push({ name: phases[moment], moment, effects: primary.length ? primary : effects });
  }
  return result;
}

export interface QaCase {
  id: string;
  title: string;
  given: string;
  steps: string[];
  expected: string;
  actual: string;
  state: number;
  source: SourceReference;
  evidence: string;
  refs: SourceReference[];
  control: ComponentControl;
  rewrite?: QaDraft;
  useDraft?: boolean;
}
const location = (s: SourceReference) =>
  s.file + (s.start ? ':' + s.start.line + ':' + s.start.column : '');
export function qaCases(controls: readonly ComponentControl[], language: Language) {
  const w = words(language),
    { t } = w;
  const cases: QaCase[] = [];
  for (const c of controls) {
    if (c.related || cases.length >= 200) continue;
    const label = '“' + c.label + '”';
    const visible = c.visible.map((g) => g.expression);
    const restrictions = c.disabled.flatMap((g) =>
      /^[\w.]+(?:\s*\|\|\s*[\w.]+)+$/.test(g.expression)
        ? g.expression.split(/\s*\|\|\s*/).map((expression) => ({ ...g, expression }))
        : [g],
    );
    const enabled = restrictions.map((g) => neg(g.expression));
    const ready = [...visible, ...enabled];
    const orderSelection = c.disabled.some((g) =>
      /selected\.every\(\(?order\)?/.test(g.expression),
    );
    const enter =
      t(
        'Mở màn hình có thành phần ',
        'Open the screen with component ',
        '次のコンポーネントの画面を開く ',
      ) + c.owner.name;
    const inspect = t('Kiểm tra trạng thái của ', 'Inspect the state of ', '状態を確認 ') + label;
    const readySteps = [enter, inspect];
    const add = (
      name: string,
      requirements: string[],
      expected: string,
      source: SourceReference,
      steps = readySteps,
      effects: ComponentEffect[] = [],
    ) => {
      if (cases.length >= 200) return;
      const refs = [
        source,
        c.source,
        ...c.visible.map((g) => g.source),
        ...c.disabled.map((g) => g.source),
        ...effects.flatMap((e) => [e.source, ...(e.via ?? []).map((step) => step.source)]),
        ...(effects.length && c.action ? [c.action.source] : []),
      ];
      const selection: string[] = [];
      const prerequisites: string[] = [];
      const empty = requirements.some((v) => /^(?:!\()+selected\.length\s*>\s*0\)$/.test(v));
      for (const req of requirements) {
        if (empty && req.includes('selected.every(')) continue;
        const gate = [...c.visible, ...restrictions].find(
          (g) => req === g.expression || req === neg(g.expression),
        );
        let message = conditionText(req, t, true, gate?.notes);
        if (orderSelection)
          message = message
            .replace('một mục', 'một đơn hàng')
            .replace('mục nào', 'đơn hàng nào')
            .replace('one item', 'one order')
            .replace('no items', 'no orders');
        if (req.includes('selected.every(') || /selected(?:Ids)?\.length\s*>\s*0/.test(req))
          selection.push(message);
        else if (req.length > 64 && req.includes('&&'))
          prerequisites.push(
            t(
              'Kiểm tra thêm điều kiện xử lý trong phần bằng chứng',
              'Check the additional handler guard in source evidence',
              '処理条件は根拠を参照',
            ),
          );
        else prerequisites.push(message);
      }
      steps = [steps[0] ?? enter, ...selection, ...steps.slice(1)];
      const given =
        [...new Set(prerequisites)].join(' · ') ||
        t(
          'Không có điều kiện bổ sung trong mã nguồn',
          'No additional source condition',
          '追加条件なし',
        );
      const evidence = [
        requirements.join(' && '),
        ...effects.map((e) => [e.text, e.payload].filter(Boolean).join(' → ')),
      ]
        .filter(Boolean)
        .join(' · ');
      cases.push({
        id: 'QA-' + String(cases.length + 1).padStart(3, '0'),
        title: name + ' · ' + c.label,
        given,
        steps,
        expected,
        source,
        evidence,
        actual: '',
        state: 0,
        refs,
        control: c,
      });
    };
    const hidden = c.visible.find((g) => g.expression === '!true' || g.expression === 'false');
    const locked = restrictions.find((g) => g.expression === 'true');
    const hide =
      t('Không hiển thị tại vị trí JSX này', 'Hidden at this JSX site', 'この JSX 位置では非表示') +
      ' · ' +
      label +
      ' · ' +
      location(c.source);
    if (hidden) {
      add(
        t('Luôn ẩn tại đây', 'Always hidden here', '常に非表示'),
        [hidden.expression],
        hide,
        hidden.source,
      );
      continue;
    }
    if (locked)
      add(
        t('Luôn bị hạn chế', 'Always restricted', '常に制限'),
        [...visible, locked.expression],
        t('Bị hạn chế ', 'Restricted ', '制限あり ') + label,
        locked.source,
      );
    if (!locked && ready.length)
      add(
        t('Đủ điều kiện', 'All requirements met', '条件を満たす'),
        ready,
        label +
          (enabled.length
            ? t(
                ' hiển thị và không bị hạn chế bởi các điều kiện đã xét',
                ' is visible and unrestricted by these conditions',
                ' は表示され、対象の制限なし',
              )
            : t(' hiển thị', ' is visible', ' は表示される')),
        c.source,
      );
    c.visible.forEach((g, i) => {
      if (g.expression === 'true' || g.expression === '!false') return;
      add(
        conditionText(neg(g.expression), t),
        [...visible.slice(0, i), neg(g.expression)],
        hide + ' · ' + g.expression,
        g.source,
      );
    });
    if (locked) continue;
    restrictions.forEach((g, i) => {
      if (g.expression === 'false') return;
      const base = [...visible, ...enabled.filter((_, index) => index !== i)];
      const restricted =
        label +
        (c.action?.target === 'button'
          ? t(' ở trạng thái bị khóa', ' is disabled', ' は無効')
          : t(' bị hạn chế', ' is restricted', ' は制限される'));
      const name = conditionText(g.expression, t, true, g.notes);
      add(
        orderSelection
          ? name.replace('mục nào', 'đơn hàng nào').replace('no items', 'no orders')
          : name,
        [...base, g.expression],
        restricted,
        g.source,
      );
      const part = g.expression,
        note = g.notes.find((n) => n.startsWith(part + ' = '));
      const match = /^([\w.]+)\s*(>=|<=|>|<|===)\s*(\d+|[\w.]+)$/.exec(
        note?.slice(part.length + 3) ?? part,
      );
      if (!match) return;
      const [, left, op, right] = match;
      if (!op) return;
      for (const [expr, blocked] of [
        [left + ' === ' + right, op.includes('=')],
        [left + (op.startsWith('<') || op === '===' ? ' > ' : ' < ') + right, false],
      ] as const)
        add(
          t('Giá trị biên', 'Boundary', '境界') + ' · ' + expr,
          [...base, expr],
          blocked
            ? restricted
            : t(
                'Không bị hạn chế theo điều kiện trên',
                'Unrestricted by these conditions',
                '対象の制限なし',
              ),
          g.source,
        );
    });
    const a = c.action;
    if (!a) continue;
    for (const outcome of outcomes(a, language)) {
      const effects = outcome.effects.filter((e) => e.type !== 'unknown' && e.type !== 'call');
      if (!effects.length) continue;
      const prepare =
        outcome.moment === 'error'
          ? t(
              'Dùng dữ liệu thử để tái hiện nhánh lỗi',
              'Use test data to exercise the error branch',
              'テストデータでエラーを再現',
            )
          : outcome.moment === 'after'
            ? t(
                'Chuẩn bị trường hợp xử lý thành công',
                'Prepare the successful path',
                '正常系を準備',
              )
            : '';
      const steps = [
        enter,
        prepare,
        actionText(a, c.label, language),
        t('Đối chiếu kết quả bên dưới', 'Check the expected result below', '期待結果と照合'),
      ].filter(Boolean);
      const byGuard = new Map<string, ComponentEffect[]>();
      for (const effect of effects) {
        const guard = effect.when ?? '';
        byGuard.set(guard, [...(byGuard.get(guard) ?? []), effect]);
      }
      for (const [guard, group] of byGuard) {
        if (!group[0]) continue;
        const result = group.map((e) => effectText(e, language)).join(' → ');
        add(
          outcome.name,
          [...ready, ...[a.when, guard].flatMap((value) => (value ? [value] : []))],
          result,
          group[0].source,
          steps,
          group,
        );
      }
    }
  }
  return {
    language,
    cases,
    headers: [
      'ID',
      w.name,
      w.given,
      w.steps,
      w.expected,
      w.actual,
      w.status,
      t('Nguồn', 'Source', 'ソース'),
      w.evidence,
      t('Bản soạn', 'Draft', '原稿'),
    ],
  };
}
export function caseContent(row: QaCase) {
  return row.useDraft && row.rewrite ? row.rewrite : row;
}
export function exportCases(data: ReturnType<typeof qaCases>, format: 'Markdown' | 'TSV') {
  const w = words(data.language);
  const rows = [
    data.headers,
    ...data.cases.map((row) => {
      const shown = caseContent(row);
      return [
        row.id,
        shown.title,
        shown.given,
        shown.steps.map((s, i) => i + 1 + '. ' + s).join(' '),
        shown.expected,
        row.actual || '—',
        w.states[row.state] ?? '',
        location(row.source),
        row.evidence,
        shown === row ? 'AST' : 'AI · ' + label(data.language, 'inferred'),
      ];
    }),
  ];
  if (format === 'TSV')
    return rows
      .map((row) =>
        row
          .map((value) => {
            const cell = value.replace(/[\t\r\n]/g, ' ');
            return /^\s*[=+@-]/.test(cell) ? "'" + cell : cell;
          })
          .join('\t'),
      )
      .join('\r\n');
  rows.splice(
    1,
    0,
    data.headers.map(() => '---'),
  );
  return rows
    .map(
      (row) =>
        '| ' +
        row
          .map((value) =>
            value
              .replace(/\\/g, '\\\\')
              .replace(/\|/g, '\\|')
              .replace(/[\r\n]/g, ' '),
          )
          .join(' | ') +
        ' |',
    )
    .join('\n');
}
