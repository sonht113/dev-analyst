import type { ComponentEffect, RequestNote, SourceReference } from '@devanalyst/core';
import { label, type DisplayLanguage } from './inspection-strings.js';
import { certaintyOf, words } from './qa-cases.js';

/** What the source behind a note does to the address. It never repeats code or runtime values. */
export function noteText(kind: RequestNote['kind'], language: DisplayLanguage): string {
  const { t } = words(language);
  switch (kind) {
    case 'argument':
      return t(
        'Giá trị do nơi gọi truyền vào',
        'Value passed by the caller',
        '呼び出し元から渡された値',
      );
    case 'environment':
      return t(
        'Một phần địa chỉ lấy từ biến môi trường',
        'Part of the address comes from an environment variable',
        'アドレスの一部は環境変数の値です',
      );
    case 'override':
      return t(
        'Request này dùng baseURL riêng',
        'This request sets its own baseURL',
        'このリクエストは独自の baseURL を使います',
      );
    case 'defaults':
      return t(
        'Cấu hình mặc định của Axios được đổi ở đây',
        'The Axios defaults change here',
        'Axios の既定値がここで変更されます',
      );
    case 'rewrite':
      return t(
        'Interceptor đổi địa chỉ hoặc method trước khi gửi. Địa chỉ đang hiện là phần viết trong lời gọi',
        'An interceptor changes the address or method before sending. The address shown is the one written in the call',
        'インターセプターが送信前にアドレスまたはメソッドを変更します。表示中のアドレスは呼び出しに書かれた値です',
      );
    case 'interceptor':
      return t(
        'Chưa đọc được hết đoạn này, nó có thể đổi địa chỉ trước khi gửi',
        'This code could not be read completely and may change the address before sending',
        'このコードは完全に解析できず、送信前にアドレスを変更する可能性があります',
      );
    case 'client':
      return t(
        'Thư viện nhận client này có thể đổi địa chỉ',
        'A library receives this client and may change the address',
        'ライブラリがこのクライアントを受け取り、アドレスを変更する可能性があります',
      );
    case 'options':
      return t(
        'Cấu hình lấy từ đây và có thể bị đổi ở nơi khác',
        'Options come from here and may change elsewhere',
        '設定はここから取得され、別の場所で変更される可能性があります',
      );
    case 'dynamic':
      return t(
        'Địa chỉ chỉ có khi chạy',
        'The address is only known at runtime',
        'アドレスは実行時に決まります',
      );
  }
}
/** Requests that start without waiting for this one, counted from the same handler. */
export function togetherText(
  effect: ComponentEffect,
  effects: readonly ComponentEffect[],
  language: DisplayLanguage,
): string | null {
  const { t } = words(language);
  const count = effects
    .filter(
      (other) => other === effect || (effect.batch !== undefined && other.batch === effect.batch),
    )
    .reduce((sum, other) => sum + (other.times ?? 1), 0);
  const others = count - 1;
  return others > 0
    ? t(
        'Bắt đầu cùng lúc với ' + others + ' request khác',
        'Starts together with ' + others + (others === 1 ? ' other request' : ' other requests'),
        '他の ' + others + ' 件のリクエストと同時に開始',
      )
    : null;
}
const place = (source: SourceReference) =>
  source.file + (source.start ? ':' + source.start.line + ':' + source.start.column : '');

function add(parent: HTMLElement, tag: string, text: string) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
/** How sure the address is. It shares the line of the file name, so short windows keep the code. */
export function showStatus(
  parent: HTMLElement,
  effect: ComponentEffect,
  observed: readonly string[],
  language: DisplayLanguage,
): void {
  const certainty = certaintyOf(effect);
  const status = add(parent, 'span', label(language, certainty));
  status.className = 'request-status';
  status.dataset['certainty'] = certainty;
  status.title = [status.textContent, ...observed].join(' · ');
}
/**
 * When the source was read, the calls that lead to one request and the source behind every
 * assumption about its address.
 */
export function showRequest(
  parent: HTMLElement,
  effect: ComponentEffect,
  effects: readonly ComponentEffect[],
  observed: readonly string[],
  language: DisplayLanguage,
  open?: (source: SourceReference) => unknown,
): void {
  const { t } = words(language);
  const together = togetherText(effect, effects, language);
  const link = (to: HTMLElement, text: string, source: SourceReference) => {
    if (!open || !source.start) {
      add(to, 'code', text).title = place(source);
      return;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.title = label(language, 'openEditor') + ' · ' + place(source);
    button.addEventListener('click', () => void open(source));
    to.append(button);
  };
  const box = add(parent, 'div', '');
  box.className = 'request-trace';
  if (observed.length) add(box, 'p', observed.join(' · ')).className = 'request-observed';
  if (effect.via?.length) {
    const path = add(box, 'p', t('Đường gọi', 'Call path', '呼び出し経路') + ' · ');
    for (const hop of effect.via) {
      link(path, hop.name, hop.source);
      path.append(' → ');
    }
    link(path, effect.text, effect.source);
  }
  if (together) add(box, 'p', together);
  if (effect.notes?.length) {
    const list = add(box, 'ul', '');
    for (const item of effect.notes) {
      const row = add(list, 'li', noteText(item.kind, language) + ' · ');
      row.dataset['note'] = item.kind;
      link(row, place(item.source), item.source);
    }
  }
}
