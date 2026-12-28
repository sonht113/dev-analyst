import { posix } from 'node:path';
import {
  DevAnalystError,
  type FormTemplate,
  type ReviewedCases,
  type TestTarget,
} from '@devanalyst/core';

import { anything } from './static-values.js';

type Kind = FormTemplate['fields'][number]['control'];
interface Text {
  suite: string;
  cases: readonly { id: string; title: string }[];
}
function invalid(): never {
  throw new DevAnalystError('AI_INVALID_OUTPUT', 'The form draft failed its structural checks.');
}

const controls: Record<Kind, string> = {
  text: 'input:not([type]), input[type=text], input[type=email], input[type=tel], input[type=url], input[type=search], textarea',
  number: '[role=spinbutton], input[type=number]',
  select: '[role=combobox], select',
  date: '.ant-picker input',
  radio: '.ant-radio-group, [role=radiogroup]',
  check: 'input[type=checkbox]',
  switch: '[role=switch]',
};

const basics = `
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until<T>(find: () => T | undefined, missing: string): Promise<T> {
  const end = performance.now() + 2000;
  for (;;) {
    if (crashes.length) throw crashes[0];
    const found = find();
    if (found !== undefined) return found;
    if (performance.now() > end) throw new Error(missing);
    await wait(10);
  }
}
function all(selector: string, root: ParentNode = document.body) {
  return [...root.querySelectorAll<HTMLElement>(selector)].filter(
    (item) => !item.closest('[aria-hidden=true], [style*="display: none"]'),
  );
}
const textOf = (item: Element) => (item.textContent ?? '').trim();
function ownText(item: Element) {
  const nodes = [...item.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
  return nodes.map((node) => node.textContent).join('').trim();
}
function copies(list: readonly Copy[], props: Values) {
  return list.flatMap(({ prop, text }) => {
    const value = prop ? props[prop] : undefined;
    return typeof value === 'string' ? [value] : text ? [text] : [];
  });
}

/** Labels here are often plain text, so look for the closest control around the text. */
function control({ name, kind, labels, placeholders }: Field, props: Values) {
  const matches = (item: Element | null) => !!item && item.matches(selectors[kind]);
  const found = new Set<HTMLElement>();
  const titles = copies(labels, props);
  for (const item of titles.length ? all('*') : []) {
    if (!titles.includes(ownText(item)) && !titles.includes(textOf(item))) continue;
    if (item.closest('button, [role=listbox], .ant-select-placeholder')) continue;
    const linked = item instanceof HTMLLabelElement ? item.control : null;
    if (linked instanceof HTMLElement && matches(linked)) found.add(linked);
    for (let box = item.parentElement; !linked && box; box = box.parentElement) {
      if (!all(Object.values(selectors).join(), box).length) continue;
      const near = all(selectors[kind], box);
      if (near.length === 1 && near[0]) found.add(near[0]);
      break;
    }
  }
  const hints = copies(placeholders, props);
  if (found.size !== 1) {
    const hinted = all(selectors[kind]).filter((item) => {
      const shown = item.closest('.ant-select')?.querySelector('.ant-select-placeholder');
      return hints.includes(item.getAttribute('placeholder') ?? (shown ? textOf(shown) : ''));
    });
    if (hinted.length === 1) return hinted[0];
    const named = all(selectors[kind]).filter((item) => item.getAttribute('name') === name);
    if (named.length === 1) return named[0];
  }
  return found.size === 1 ? [...found][0] : undefined;
}
function button(names: readonly string[]) {
  // Ant Design can insert a space between two characters.
  const plain = (text: string) => text.replace(/\\s/g, '');
  const found = all('button, [role=button]').filter((item) =>
    names.some((name) => plain(name) === plain(textOf(item))),
  );
  return found.length === 1 ? found[0] : undefined;
}
function enabled(item: HTMLElement, name: string) {
  if (item.matches(':disabled, [readonly]:not([role=combobox]):not(.ant-picker input)'))
    throw new Error('The control cannot be edited: ' + name);
}
function write(item: HTMLElement, value: string, name: string) {
  const area = item instanceof HTMLTextAreaElement;
  if (!area && !(item instanceof HTMLInputElement)) throw new Error('Not a text control: ' + name);
  if (item.maxLength >= 0 && value.length > item.maxLength)
    throw new Error('A user cannot type this many characters: ' + name);
  const prototype = area ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(item, value);
  item.dispatchEvent(new Event('input', { bubbles: true }));
  item.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}
function press(item: HTMLElement) {
  item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  item.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  item.click();
}`;
const selectHelper = `
async function select(item: HTMLElement, value: unknown, name: string) {
  for (const label of Array.isArray(value) ? value : [value]) {
    if (item instanceof HTMLSelectElement) {
      const option = [...item.options].find((entry) => textOf(entry) === label);
      if (!option) throw new Error('Option not found: ' + String(label));
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(item, option.value);
      item.dispatchEvent(new Event('change', { bubbles: true }));
      continue;
    }
    const box = item.closest<HTMLElement>('.ant-select');
    if (!box) throw new Error('Unsupported list: ' + name);
    if (!all('.ant-select-dropdown:not(.ant-select-dropdown-hidden)').length)
      press(box.querySelector<HTMLElement>('.ant-select-selector') ?? box);
    const option = await until(
      () =>
        all('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option').find(
          (entry) => textOf(entry) === label,
        ),
      'Option not found: ' + String(label),
    );
    option.click();
    await wait(20);
  }
}`;
const dateHelper = `
async function pick(item: HTMLElement, day: string) {
  press(item);
  const popup = '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden) ';
  await until(() => all(popup + 'td[title]')[0], 'The calendar did not open.');
  for (let step = 0; step < 240; step++) {
    const cell = all(popup + 'td.ant-picker-cell-in-view[title="' + day + '"]')[0];
    if (cell?.classList.contains('ant-picker-cell-disabled'))
      throw new Error('This day is not available: ' + day);
    if (cell) {
      (cell.querySelector<HTMLElement>('.ant-picker-cell-inner') ?? cell).click();
      await wait(20);
      all(popup + '.ant-picker-ok button')[0]?.click();
      return;
    }
    const shown = all(popup + 'td.ant-picker-cell-in-view[title]')[0]?.title ?? '';
    all(popup + (shown < day ? '.ant-picker-header-next-btn' : '.ant-picker-header-prev-btn'))[0]?.click();
    await wait(5);
  }
  throw new Error('Day not found: ' + day);
}`;
const radioHelper = `
function choose(item: HTMLElement, label: unknown) {
  const option = all('label', item).find((entry) => textOf(entry) === label);
  const input = option?.querySelector('input');
  if (!input) throw new Error('Option not found: ' + String(label));
  if (input.disabled) throw new Error('This option is disabled: ' + String(label));
  input.click();
}`;

/** A deterministic program. The approved rows are the only variable data. */
export function formDraft(
  target: TestTarget,
  specifier: string,
  rows: ReviewedCases,
  names: Text,
  quote: (value: unknown, indent?: number) => string,
) {
  const form = target.renderForm;
  if (!form || names.cases.length !== rows.length) invalid();
  const kinds = [...new Set(form.fields.map((field) => field.control))];
  const { redux, query, router } = form.providers;
  const parsed = rows.map((row) => {
    const args: unknown = JSON.parse(row.input);
    const expected: unknown = JSON.parse(row.expected);
    const title = names.cases.find((item) => item.id === row.id)?.title;
    if (!Array.isArray(args) || args.length !== 2 || title === undefined) invalid();
    if (!expected || typeof expected !== 'object' || !('errors' in expected)) invalid();
    const [values, props]: unknown[] = args;
    if (!Array.isArray(expected.errors)) invalid();
    return { row, values, props, expected, errors: expected.errors, title };
  });
  const messages = [...new Set(parsed.flatMap(({ errors }): unknown[] => errors))];
  const partial = rows.some((row) => row.expected.includes(quote(anything)));
  const store = redux && posix.relative(posix.dirname(target.source.file), redux.file);
  const has = (kind: Kind) => kinds.includes(kind);
  /** Compare only with the kinds of this form, so the generated types stay exact. */
  const when = (...wanted: Kind[]) =>
    wanted
      .filter(has)
      .map((kind) => 'kind === ' + quote(kind))
      .join(' || ');
  const fills = [
    when('text', 'number') &&
      '  if (' +
        when('text', 'number') +
        ") write(item, value === null ? '' : String(value), name);",
    when('check', 'switch') &&
      '  if (' +
        when('check', 'switch') +
        ') {\n' +
        "    const on = item.matches(':checked, [aria-checked=true]');\n" +
        '    if (on !== value) item.click();\n' +
        '  }',
    when('radio') && '  if (' + when('radio') + ') choose(item, value);',
    when('select') && '  if (' + when('select') + ') await select(item, value, name);',
    when('date') && '  if (' + when('date') + ') await pick(item, String(value));',
  ].filter(Boolean);

  const parts = [
    '// @vitest-environment jsdom',
    "import { describe, expect, it, vi } from 'vitest';",
    "import { createElement, type ComponentType, type ReactElement } from 'react';",
    "import { createRoot } from 'react-dom/client';",
    ...(redux
      ? [
          "import { Provider } from 'react-redux';",
          'import { ' +
            redux.name +
            ' as store } from ' +
            quote((store?.startsWith('.') ? store : './' + store).replace(/\.tsx?$/, '.js')) +
            ';',
        ]
      : []),
    ...(query ? ["import { QueryClient, QueryClientProvider } from '@tanstack/react-query';"] : []),
    ...(router
      ? ['import { createMemoryRouter, RouterProvider } from ' + quote(router) + ';']
      : []),
    form.entry === 'default'
      ? 'import Subject from ' + quote(specifier) + ';'
      : 'import { ' + target.name + ' as Subject } from ' + quote(specifier) + ';',
    '',
    '// Browser features that jsdom does not have. No test can reach a server.',
    'vi.hoisted(() => {',
    '  const none = () => undefined;',
    "  vi.stubGlobal('ResizeObserver', class { observe = none; unobserve = none; disconnect = none; });",
    "  vi.stubGlobal('matchMedia', (media: string) => ({",
    '    matches: false, media, onchange: null, addListener: none, removeListener: none,',
    '    addEventListener: none, removeEventListener: none, dispatchEvent: () => false,',
    '  }));',
    "  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Requests are blocked in this test.')));",
    '  XMLHttpRequest.prototype.send = function () {',
    "    queueMicrotask(() => this.dispatchEvent(new ProgressEvent('error')));",
    '  };',
    ...(has('date')
      ? ["  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 15, 12) });"]
      : []),
    '});',
    '',
    'type Values = Record<string, unknown>;',
    'type Copy = { prop?: string; text?: string };',
    'type Kind = ' + kinds.map((kind) => quote(kind)).join(' | ') + ';',
    'type Field = { name: string; kind: Kind; labels: Copy[]; placeholders: Copy[] };',
    'type Result = { submitted: unknown; errors: string[] };',
    'const selectors: Record<Kind, string> = {',
    ...kinds.map((kind) => '  ' + kind + ': ' + quote(controls[kind]) + ','),
    '};',
    'const fields: Field[] = [',
    ...form.fields.map(
      ({ name, control, labels, placeholders }) =>
        '  ' + quote({ name, kind: control, labels, placeholders }) + ',',
    ),
    '];',
    'const submitCopies: Copy[] = ' + quote(form.submit.copies) + ';',
    'const messages: string[] = ' + quote(messages) + ';',
    'const crashes: unknown[] = [];',
    basics.trimStart(),
    ...(has('select') ? [selectHelper.trimStart()] : []),
    ...(has('date') ? [dateHelper.trimStart()] : []),
    ...(has('radio') ? [radioHelper.trimStart()] : []),
    'async function fill(field: Field, value: unknown, props: Values) {',
    '  const { name, kind } = field;',
    "  const item = await until(() => control(field, props), 'Control not found: ' + name);",
    '  enabled(item, name);',
    ...fills,
    '  await wait(20);',
    '}',
    '',
    '/** Render the form, fill it in, press the submit button and report what a user would see. */',
    'async function run(values: Values, props: Values, expected: Result): Promise<Result> {',
    '  crashes.length = 0;',
    '  const calls: unknown[][] = [];',
    '  const callbacks = {',
    ...form.callbacks.map((name) =>
      name === form.submit.callback
        ? '    ' + name + ': vi.fn((...args: unknown[]) => { calls.push(args); }),'
        : '    ' + name + ': vi.fn(),',
    ),
    '  };',
    "  const host = document.createElement('div');",
    '  document.body.append(host);',
    "  const options = { identifierPrefix: 'form-', onUncaughtError: (error: unknown) => { crashes.push(error); } };",
    '  const root = createRoot(host, options);',
    '  const Form = Subject as unknown as ComponentType<Values>;',
    '  let tree: ReactElement = createElement(Form, { ...props, ...callbacks });',
    ...(router
      ? [
          "  const router = createMemoryRouter([{ path: '*', element: tree }]);",
          '  tree = createElement<object>(RouterProvider as ComponentType<object>, { router });',
        ]
      : []),
    ...(query
      ? [
          '  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });',
          '  tree = createElement<object>(QueryClientProvider as ComponentType<object>, { client, children: tree });',
        ]
      : []),
    ...(redux
      ? [
          '  tree = createElement<object>(Provider as unknown as ComponentType<object>, { store, children: tree });',
        ]
      : []),
    ...(partial
      ? [
          '  /** Accept every value where source did not determine the result. */',
          '  function open(actual: unknown, wanted: unknown): unknown {',
          "    if (wanted === '(any)') return actual === undefined ? actual : wanted;",
          '    if (Array.isArray(actual) && Array.isArray(wanted))',
          '      return actual.map((item, index) => open(item, wanted[index]));',
          "    if (!actual || !wanted || typeof actual !== 'object' || typeof wanted !== 'object') return actual;",
          '    const known = new Map(Object.entries(wanted));',
          '    return Object.fromEntries(',
          '      Object.entries(actual).map(([name, item]) => [name, open(item, known.get(name))]),',
          '    );',
          '  }',
        ]
      : []),
    '  function result(): Result {',
    '    let shown = document.body.textContent ?? ' + "'';",
    '    const visible = new Set<string>();',
    '    // Remove longer messages first: one message can contain another.',
    '    for (const text of [...messages].sort((a, b) => b.length - a.length))',
    '      if (shown.includes(text)) {',
    '        visible.add(text);',
    "        shown = shown.replaceAll(text, '');",
    '      }',
    '    const errors = [...new Set([...expected.errors, ...messages])].filter((text) => visible.has(text));',
    "    if (calls.length > 1) return { submitted: 'called ' + calls.length + ' times', errors };",
    '    const [args] = calls;',
    '    if (!args || !Array.isArray(expected.submitted)) return { submitted: !!args, errors };',
    '    // Later arguments, such as events and functions, have no JSON form.',
    '    const values = args.slice(0, expected.submitted.length);',
    partial
      ? '    return { submitted: open(JSON.parse(JSON.stringify(values)), expected.submitted), errors };'
      : '    return { submitted: JSON.parse(JSON.stringify(values)), errors };',
    '  }',
    '  try {',
    '    root.render(tree);',
    "    await until(() => button(copies(submitCopies, props)), 'Submit button not found.');",
    '    for (const field of fields)',
    '      if (Object.hasOwn(values, field.name)) await fill(field, values[field.name], props);',
    "    (await until(() => button(copies(submitCopies, props)), 'Submit button not found.')).click();",
    '    // Validation is asynchronous. Also leave time for a call that must not happen.',
    '    const started = performance.now();',
    '    for (;;) {',
    '      await wait(25);',
    '      if (crashes.length) throw crashes[0];',
    '      const elapsed = performance.now() - started;',
    '      const same = JSON.stringify(result()) === JSON.stringify(expected);',
    '      if ((same && elapsed > 250) || elapsed > 2000) return result();',
    '    }',
    '  } finally {',
    '    root.unmount();',
    ...(query ? ['    client.clear();'] : []),
    '    document.body.replaceChildren();',
    '  }',
    '}',
    '',
    'describe(' + quote(names.suite) + ', () => {',
  ];
  const lines: { id: string; line: number }[] = [];
  const nested = (value: unknown) => {
    const inline = quote(value);
    return inline.length <= 80 ? inline : quote(value, 2).replaceAll('\n', '\n    ');
  };
  let line = parts.join('\n').split('\n').length;
  for (const { row, values, props, expected, title } of parsed) {
    const head = [
      '  it(' + quote(row.id + ' · ' + title) + ', async () => {',
      '    const values = ' + nested(values) + ';',
      '    const props = ' + nested(props) + ';',
      '    const expected: Result = ' + nested(expected) + ';',
    ].join('\n');
    line += head.split('\n').length;
    lines.push({ id: row.id, line: line + 1 });
    line += 2;
    parts.push(
      head,
      '    expect(await run(values, props, expected)).toEqual(expected);',
      // Every wait above is bounded. A case stopped here would keep running and disturb the next one.
      '  }, 30000);',
    );
  }
  return { code: [...parts, '});', ''].join('\n'), lines };
}
