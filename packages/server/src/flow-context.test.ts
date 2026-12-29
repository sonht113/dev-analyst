import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import type { ComponentAction, ComponentRequest } from '@devanalyst/core';
import { flowContext, snippetFrames } from './flow-context.js';

function preview(code: string, line: number, current = code, branch = false) {
  const file = 'src/orders.ts';
  const lines = code.split(/\r?\n/);
  const source = { file, start: { line, column: 3 }, end: { line, column: 9 } };
  const range = {
    file,
    start: { line: 1, column: 1 },
    end: { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 },
  };
  const hash = createHash('sha256').update(code).digest('hex');
  const result = {
    flowRanges: {
      [JSON.stringify(source)]: branch ? { scope: source, handler: range } : { scope: range },
    },
    hashes: { [file]: hash },
  };
  const item: ComponentAction = {
    kind: 'action',
    event: 'useEffect',
    target: '',
    label: null,
    handler: 'send',
    when: null,
    limited: false,
    source,
    effects: [
      {
        type: 'api',
        text: 'send()',
        owner: null,
        when: null,
        moment: 'start',
        response: null,
        payload: null,
        goesTo: null,
        affects: [],
        source,
        via: [{ name: 'send', source }],
        notes: [{ kind: 'environment', source }],
      },
    ],
  };
  const readSource = vi.fn(async () => current);
  const step: NonNullable<ComponentRequest['step']> = {
    snapshot: crypto.randomUUID(),
    item: 0,
    group: 'effect',
    index: 0,
  };
  return {
    readSource,
    get: (change: Partial<typeof step> = {}, budget = 16000) =>
      flowContext({ readSource }, result, [item], { ...step, ...change }, budget),
  };
}

it('bounds long handlers around the selected line and deduplicates callback evidence', async () => {
  const code = Array.from({ length: 90 }, (_, i) =>
    i === 55 ? '  send()' : '  update(' + i + ')',
  ).join('\r\n');
  const { get, readSource } = preview(code, 56);
  const snippets = await get();
  expect(snippets).toHaveLength(1);
  expect(snippets[0]?.source.start).toEqual({ line: 42, column: 1 });
  expect(snippets[0]?.code.split('\n')).toHaveLength(32);
  expect(snippets[0]?.code.split('\n')[14]).toBe('  send()');
  expect(readSource).toHaveBeenCalledTimes(1);
  expect(snippets[0]?.totalLines).toBe(90);
  expect((await get({ expand: 0 }))[0]?.code).toBe(code.replaceAll('\r\n', '\n'));
  expect(await get({ expand: 1 })).toEqual([]);
  expect(await get({}, 100)).toEqual([]);
});

it('keeps long multilingual blocks intact across byte-limited frames and rechecks the file', async () => {
  const code = '  send()\n' + '  // 確認 🧾\n'.repeat(1500) + '  finish()';
  const [full] = await preview(code, 1).get({ expand: 0 });
  if (!full) throw Error('Missing expanded code');
  for (const budget of [380, 16000]) {
    const frames = [...snippetFrames(full, budget)];
    expect(frames.length).toBeGreaterThan(1);
    expect(frames.map((frame) => frame.snippet.code).join('')).toBe(code);
    expect(
      frames.every(
        ({ snippet }, i) =>
          snippet.code.length <= 4096 &&
          Buffer.byteLength(JSON.stringify(snippet)) < budget &&
          frames[i]?.reset === (i === 0) &&
          frames[i]?.last === (i === frames.length - 1),
      ),
    ).toBe(true);
  }
  expect(await preview(code, 1, code + ' changed').get({ expand: 0 })).toEqual([]);
  expect(await preview('  send()', 1).get({ expand: 0 })).toEqual([]);
  const giantLine = '  send() // ' + 'x'.repeat(5000);
  expect((await preview(giantLine, 1).get())[0]?.totalLines).toBe(1);
  expect((await preview(giantLine, 1).get({ expand: 0 }))[0]?.code).toBe(giantLine);
  expect(await preview(code + ' <div data-private/>', 1).get({ expand: 0 })).toEqual([]);
});

it('keeps the safe branch preview when a sibling makes the enclosing handler private', async () => {
  const code = '  send()\n' + '\n'.repeat(40) + '<div data-private/>';
  const { get } = preview(code, 1, code, true);
  expect(await get()).toMatchObject([{ code: 'send()' }]);
  expect(await get({ expand: 0 })).toEqual([]);
});

it('rejects unknown step ordinals before reading and rejects stale or protected blocks', async () => {
  const { get, readSource } = preview('  send()', 1);
  expect(await get({ item: 1 })).toEqual([]);
  expect(await get({ index: 1 })).toEqual([]);
  expect(await get({ group: 'disabled' })).toEqual([]);
  expect(readSource).not.toHaveBeenCalled();
  expect(await preview('  send()', 1, '  changed()').get()).toEqual([]);
  for (const protectedLine of [
    'const apiKey = "sensitive"',
    '<div data-private/>',
    '<div contentEditable/>',
    '<input value="sensitive"/>',
    'async function run(){ "use server"; }',
  ]) {
    expect(await preview(protectedLine + '\n'.repeat(50) + '  send()', 51).get()).toEqual([]);
  }
});

it('previews the source behind a request note and refuses a note the request does not have', async () => {
  const { get, readSource } = preview('const x = 1;\n  send();', 2);
  expect((await get({ note: 0 }))[0]?.code).toContain('send();');
  readSource.mockClear();
  expect(await get({ note: 1 })).toEqual([]);
  expect(readSource).not.toHaveBeenCalled();
});
