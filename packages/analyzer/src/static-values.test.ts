import ts from 'typescript';
import { expect, it } from 'vitest';
import { AnalysisBudget, analyzerOptionsSchema } from './analysis-options.js';
import {
  contentOf,
  matches,
  Spy,
  StaticReader,
  toJson,
  unknown,
  type Value,
} from './static-values.js';

function read(code: string): { reader: StaticReader; value: Value } {
  const name = '/values.tsx';
  const options = { noLib: true, noResolve: true, jsx: ts.JsxEmit.Preserve };
  const host: ts.CompilerHost = {
    ...ts.createCompilerHost(options),
    getSourceFile: (path) =>
      path === name ? ts.createSourceFile(path, code, ts.ScriptTarget.ES2022, true) : undefined,
    fileExists: (path) => path === name,
  };
  const program = ts.createProgram([name], options, host);
  const file = program.getSourceFile(name);
  const last = file?.statements.at(-1);
  if (!last || !ts.isExpressionStatement(last)) throw new Error('Missing final expression');
  const { limits } = analyzerOptionsSchema.parse({ workspaceRoot: '/' });
  const reader = new StaticReader(program.getTypeChecker(), new AnalysisBudget(limits));
  return { reader, value: reader.read(last.expression) };
}

it('evaluates module data, enums, local functions and list methods', () => {
  const { value } = read(`
    enum State { Open = 'open', Closed = 'closed' }
    enum Level { Low = 1, High }
    const names: Record<State, string> = { [State.Open]: 'Opened', [State.Closed]: 'Closed' };
    const options = Object.values(State).map((value) => ({ value, label: names[value] }));
    function total(items: number[], { rate = 2 } = {}) {
      const [first = 0, ...rest] = items;
      if (!items.length) return 0;
      return first * rate;
    }
    const base = { a: 1, b: 'x' };
    ({
      options, levels: Object.values(Level), total: total([3, 4]), text: \`\${'  Hi '.trim()}-\${base.a}\`,
      merged: { ...base, b: null }, missing: names['none']?.length ?? 'none',
      picked: options.filter((item) => item.value !== State.Open).map((item) => item.label).join(),
      check: typeof base.b === 'string' && !base.none ? [1, 2].includes(2) : 'no',
    });
  `);
  expect(toJson(value)).toEqual({
    options: [
      { value: 'open', label: 'Opened' },
      { value: 'closed', label: 'Closed' },
    ],
    levels: ['Low', 'High', 1, 2],
    total: 6,
    text: 'Hi-1',
    merged: { a: 1, b: null },
    missing: 'none',
    picked: 'Closed',
    check: true,
  });
});

it.each([
  ['a mutable variable', 'let count = 1; count;'],
  ['the clock', 'Date.now();'],
  ['a package call', "import { build } from 'library'; build(1);"],
  ['a loop', 'function sum() { for (;;) {} } sum();'],
  ['endless recursion', 'const again = () => again(); again();'],
  ['machine dependent separators', '(12345).toLocaleString();'],
  ['a condition without a result', "Math.random() > 1 ? 'a' : 'b';"],
])('leaves %s unknown', (_, code) => {
  expect(read(code).value).toBe(unknown);
});

it('records callbacks and reports code that could change which calls happen', () => {
  const calls = (body: string) => {
    const { reader, value } = read('((save, ready) => { ' + body + ' });');
    const { calls: found, uncertain } = reader.observe(() =>
      reader.call(value, [new Spy('save'), unknown]),
    );
    return [found.map(({ name, args }) => [name, toJson(args)]), uncertain];
  };
  expect(calls("save('a', { id: 1 });")).toEqual([[['save', ['a', { id: 1 }]]], false]);
  expect(calls("if (ready) save('a');")).toEqual([[], true]);
  expect(calls("ready && save('a');")).toEqual([[], true]);
  expect(calls('ready(save);')).toEqual([[], true]);
  // An unknown part of an argument is marked. It is never replaced by an invented value.
  expect(calls('save(ready, 1);')).toEqual([[['save', ['(any)', 1]]], false]);
});

it('joins rendered text and keeps partly unknown text unknown', () => {
  expect(contentOf(read('<p>\n  Total <b>{1 + 1}</b>\n</p>;').value)).toBe('Total 2');
  expect(contentOf(read('<p>Total {Date.now()}</p>;').value)).toBe(unknown);
});

it('refuses patterns that could block the worker', () => {
  expect(matches(/^[^\s@]+@[^\s@]+$/, 'sample@example.com')).toBe(true);
  expect(matches(/^(?:\d{3}-\d{4}|\d{7})$/, '123-4567')).toBe(true);
  expect(matches(/^[(a+)|]+$/, '(a)')).toBe(true);
  for (const pattern of [/^(a+)+$/, /^((a+))+$/, /^(?:a|a)*$/, /^(a*){2,}$/, /^(?:(?:a?){3,})*$/])
    expect(matches(pattern, 'a'.repeat(30) + '!')).toBe(unknown);
  expect(matches(/a/, 'a'.repeat(41))).toBe(unknown);
});
