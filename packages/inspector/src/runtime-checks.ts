import type { ComponentControl } from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';
import { privateElement } from './metadata.js';
import { words } from './qa-cases.js';
import { paintBlock } from './code-view.js';

const flags = [
  'disabled',
  'hidden',
  'aria-disabled',
  'aria-expanded',
  'aria-pressed',
  'aria-busy',
] as const;
function stateOf(target: Element) {
  return (
    flags
      .flatMap((name) => {
        const value = target.getAttribute(name);
        if (!name.startsWith('aria-')) return target.hasAttribute(name) ? [name] : [];
        return value === 'false' || value === 'true' ? [name + '=' + value] : [];
      })
      .join(', ') || '—'
  );
}

// Only structural selectors leave the live DOM. No URLs, labels, input values or user IDs.
function selector(target: Element) {
  const path: string[] = [];
  for (
    let el: Element | null = target;
    el && el !== document.documentElement;
    el = el.parentElement
  ) {
    if (path.length >= 16 || !/^[a-z][a-z0-9-]*$/.test(el.localName)) return;
    let n = 1;
    for (
      let sibling = el.previousElementSibling;
      sibling;
      sibling = sibling.previousElementSibling
    ) {
      if (sibling.localName === el.localName) n++;
      if (n > 256) return;
    }
    path.unshift(el.localName + ':nth-of-type(' + n + ')');
  }
  const css = 'html > ' + path.join(' > ');
  if (path.length && document.querySelector(css) === target) return css;
}
export function runtimeChecks(host: HTMLElement) {
  const box = document.createElement('details');
  box.className = 'test-runtime';
  host.append(box);
  box.hidden = true;
  let dispose: (() => void) | undefined;
  let current: Element | undefined;
  let key = '';
  function reset() {
    dispose?.();
    dispose = undefined;
    current = undefined;
    key = '';
    box.hidden = true;
    box.open = false;
    box.replaceChildren();
  }
  function update(
    target: Element | null,
    controls: ComponentControl[],
    language: DisplayLanguage,
    revision: string,
  ) {
    if (
      !target ||
      !target.isConnected ||
      privateElement(target) ||
      target.getRootNode() !== document
    )
      return reset();
    if (target === current && key === language + revision) return;
    reset();
    current = target;
    key = language + revision;
    const { t } = words(language);
    function append<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
      const node = document.createElement(tag);
      node.textContent = text;
      box.append(node);
      return node;
    }
    const paths = new Set<string>();
    for (const c of controls)
      for (const e of c.action?.effects ?? []) {
        if (e.type !== 'api') continue;
        const path = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) (\/[\w./-]{1,180})$/.exec(
          e.text,
        )?.[1];
        if (path && !path.startsWith('//') && paths.size < 12) paths.add(path);
      }
    box.hidden = false;
    append(
      'summary',
      t(
        'Theo dõi API và trạng thái · Playwright',
        'API and state monitoring · Playwright',
        'API と状態の監視 · Playwright',
      ),
    );
    append(
      'p',
      t(
        'Theo dõi 60 giây trên máy. Chỉ đối chiếu đường dẫn trong mã. Trùng đường dẫn chưa xác nhận thao tác nào đã gửi yêu cầu.',
        'Observe for 60 seconds locally. Matching a source path does not identify the caller.',
        '60秒間ローカルで監視します。パスの一致だけでは呼び出し元を特定できません。',
      ),
    );
    if (!paths.size)
      append(
        'p',
        t(
          'Chưa có đường dẫn API tĩnh để đối chiếu.',
          'No static API path to match.',
          '照合できる静的 API パスがありません。',
        ),
      );
    const start = t('Bắt đầu theo dõi', 'Start monitoring', '監視を開始');
    const toggle = append('button', start);
    toggle.type = 'button';
    const events = append('ol');
    events.setAttribute('aria-live', 'polite');
    function record(value: string) {
      if (!target?.isConnected || privateElement(target)) return reset();
      if (events.childElementCount >= 20) events.firstElementChild?.remove();
      const li = document.createElement('li');
      li.textContent = new Date().toLocaleTimeString(language) + ' · ' + value;
      events.append(li);
    }
    toggle.onclick = () => {
      if (dispose) {
        dispose();
        return;
      }
      if (!target.isConnected || privateElement(target)) return reset();
      events.replaceChildren();
      const since = performance.now();
      let last = stateOf(target);
      record(last);
      const dom = new MutationObserver(() => {
        const next = stateOf(target);
        if (last !== next) record(last + ' → ' + next);
        last = next;
      });
      dom.observe(target, { attributes: true, attributeFilter: [...flags] });
      const resources =
        paths.size && typeof PerformanceObserver !== 'undefined'
          ? new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                if (
                  !(entry instanceof PerformanceResourceTiming) ||
                  entry.startTime < since ||
                  !['fetch', 'xmlhttprequest'].includes(entry.initiatorType)
                )
                  continue;
                const url = new URL(entry.name, location.origin);
                if (url.origin !== location.origin || !paths.has(url.pathname)) continue;
                record(
                  url.pathname +
                    ' · ' +
                    Math.round(entry.duration) +
                    ' ms' +
                    (entry.responseStatus ? ' · HTTP ' + entry.responseStatus : ''),
                );
              }
            })
          : undefined;
      resources?.observe({ entryTypes: ['resource'] });
      const timer = window.setTimeout(() => dispose?.(), 60000);
      toggle.textContent = t('Dừng theo dõi', 'Stop monitoring', '監視を停止');
      dispose = () => {
        window.clearTimeout(timer);
        dom.disconnect();
        resources?.disconnect();
        toggle.textContent = start;
        dispose = undefined;
      };
    };
    const generate = append(
      'button',
      t('Tạo test Playwright', 'Generate Playwright test', 'Playwright テストを生成'),
    );
    generate.type = 'button';
    const note = append('p');
    const pre = append('pre');
    pre.hidden = true;
    let script = '';
    generate.onclick = () => {
      if (!target.isConnected || privateElement(target)) return reset();
      const css = selector(target);
      if (!css) {
        note.textContent = t(
          'Chưa tìm được selector duy nhất.',
          'No unique selector found.',
          'セレクターを特定できません。',
        );
        return;
      }
      const code = [
        "import { test, expect } from '@playwright/test';",
        '',
        "test('selected control', async ({ page }) => {",
        "  await page.goto(process.env.TEST_URL ?? '/');",
        '  const control = page.locator(' + JSON.stringify(css) + ');',
        '  await expect(control).toHaveCount(1);',
        '  await expect(control).toBeVisible();',
        ...(target.matches('button,fieldset')
          ? [
              '  await expect(control).' +
                (target.matches(':disabled') ? 'toBeDisabled' : 'toBeEnabled') +
                '();',
            ]
          : []),
        ...flags.slice(2).flatMap((name) => {
          const v = target.getAttribute(name);
          return v === 'true' || v === 'false'
            ? ["  await expect(control).toHaveAttribute('" + name + "', '" + v + "');"]
            : [];
        }),
        '});',
        '',
      ].join('\n');
      note.textContent = t(
        'Đặt TEST_URL tới màn hình đã chọn. Kiểm tra lại selector khi bố cục đổi.',
        'Set TEST_URL to the selected page. Recheck the selector after layout changes.',
        'TEST_URL を対象ページに設定し、レイアウト変更後はセレクターを確認してください。',
      );
      pre.hidden = false;
      script = code;
      paintBlock(pre, [{ code, line: 1, verbatim: true }]);
      if (!box.querySelector('.copy-pw')) {
        const copy = append(
          'button',
          t('Sao chép Playwright', 'Copy Playwright', 'Playwright をコピー'),
        );
        copy.type = 'button';
        copy.className = 'copy-pw';
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(script);
            copy.textContent = t('Đã chép', 'Copied', 'コピー済み');
          } catch {
            note.textContent = t(
              'Chọn và sao chép mã bên trên.',
              'Select and copy the code above.',
              '上のコードを選択してコピーしてください。',
            );
          }
        };
      }
    };
  }
  return { reset, update };
}
