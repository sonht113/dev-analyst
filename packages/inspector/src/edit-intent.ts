import type { EditOption, EditContext } from '@devanalyst/core';

export const editCopy = {
  en: {
    pick: 'Select a static value to edit.',
    unavailable: 'No unique static value is available. Select a different element.',
    choose: 'Choose a target explicitly. The intended change or instance is unclear.',
    use: 'Use suggestion',
    related: 'Related code',
    calls: 'JSX calls in this parent',
    loop: 'Repeated JSX. Choose a shared scope or select another element.',
    method: 'Edit method',
    local: 'Local value · No AI request',
    attribute: 'Attribute',
    value: 'New literal value',
    data: 'Data sent to AI',
    references: 'references',
    diff: 'Review local diff',
  },
  vi: {
    pick: 'Chọn giá trị tĩnh cần sửa.',
    unavailable: 'Không có giá trị tĩnh duy nhất để sửa. Hãy chọn phần tử khác.',
    choose: 'Hãy chọn vùng sửa. Chưa xác định được ý định hoặc lần hiển thị cụ thể.',
    use: 'Dùng gợi ý',
    related: 'Mã liên quan',
    calls: 'Nơi gọi JSX trong phần tử cha',
    loop: 'JSX lặp lại. Chọn phạm vi dùng chung hoặc chọn phần tử khác.',
    method: 'Cách sửa',
    local: 'Sửa cục bộ · Không gọi AI',
    attribute: 'Thuộc tính',
    value: 'Giá trị mới',
    data: 'Dữ liệu gửi AI',
    references: 'tham khảo',
    diff: 'Duyệt diff cục bộ',
  },
  ja: {
    pick: '編集する固定値を選択してください。',
    unavailable: '一意の固定値がありません。別の要素を選択してください。',
    choose: '変更内容または対象が不明です。編集範囲を選択してください。',
    use: '提案を使用',
    related: '関連コード',
    calls: '親要素内の JSX 呼び出し',
    loop: '繰り返しの JSX です。共有範囲か別の要素を選択してください。',
    method: '編集方法',
    local: 'ローカル編集 · AI への送信なし',
    attribute: '属性',
    value: '新しい値',
    data: 'AI に送信するデータ',
    references: '参照',
    diff: 'ローカル差分を確認',
  },
};

// This heuristic only suggests existing grants. It never widens a submission on its own.
export function suggestEdit(
  input: string,
  targets: readonly EditOption[],
  instances = 1,
): { id: string; context: EditContext } | null {
  targets = targets.filter((item) => !item.localOnly);
  const text = input.toLowerCase();
  const element = { id: 'element', context: 'selection' } as const;
  const only = (items: EditOption[], context: EditContext = 'selection') => {
    const item = items[0];
    return items.length === 1 && item && !item.repeated ? { id: item.id, context } : null;
  };
  const matches = (kind: EditOption['kind']) => targets.filter((item) => item.kind === kind);
  const single = /only this|this (card|row|item)|riêng|chỉ .*này|この.*だけ/.test(text);
  const handler = /click|handler|nhấn|bấm|クリック/.test(text);
  const state = /disabled?|enabled?|vô hiệu|điều kiện|khi chưa|無効|有効/.test(text);
  const label =
    /rename|label|text|caption|đổi chữ|nội dung|nhãn|đổi tên|tiêu đề|文言|テキスト|ラベル/.test(
      text,
    );
  const attr = ['aria-label', 'placeholder', 'title', 'className', 'alt'].filter((name) =>
    new RegExp('\\b' + name + '\\b', 'i').test(text),
  );
  if (/tooltip|chú thích|ツールチップ/.test(text) && !attr.includes('title')) attr.push('title');
  if (
    attr.length > 1 ||
    Number(handler) + Number(state) + Number(label && !attr.length) + Number(!!attr.length) > 1
  )
    return null;
  if (single && instances > 1 && !matches('usage').length) return null;
  if (handler)
    return single && instances > 1
      ? null
      : only(
          matches('handler').filter((item) => item.name === 'onClick'),
          'related',
        );
  if (state) return single && instances > 1 ? null : { ...element, context: 'related' };
  if (attr.length) {
    const items = targets.filter(
      (item) => (item.kind === 'attribute' || item.kind === 'prop') && item.name === attr[0],
    );
    if (!items.length && attr[0] === 'title' && !single && /add|thêm|追加/.test(text))
      return element;
    return only(items);
  }
  if (label) return only([...matches('prop'), ...matches('text')]);
  if (single) return only(matches('usage'));
  if (/color|colour|style|màu|色/.test(text)) return element;
  return null;
}
