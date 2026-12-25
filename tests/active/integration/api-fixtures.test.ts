import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildVitestDraft } from '@devanalyst/analyzer';
import type { MockEndpoint, TestTarget } from '@devanalyst/core';
import { fixtureIssues, type LocalSetup } from '../../../packages/inspector/src/api-fixtures.js';
import { runVitest } from '../../../packages/server/src/test-runner.js';

// Real Axios, React, jsdom and Vitest. The host does not exist, so an escaped request would fail.
const sources = {
  'client.ts': [
    "import axios from 'axios';",
    "export const client = axios.create({ baseURL: 'https://api.example.test/v1', timeout: 500 });",
    "client.interceptors.request.use((config) => { config.headers.set('X-Page', 'orders'); return config; });",
    'client.interceptors.response.use((response) => response.data);',
  ],
  'SaveOrder.tsx': [
    "import { isAxiosError } from 'axios';",
    "import { useEffect, useRef, useState } from 'react';",
    "import { client } from './client.js';",
    'export function SaveOrder({ disabled, onClick }: { disabled: boolean; onClick(): void }) {',
    '  const [lines, setLines] = useState<unknown[]>([]);',
    '  const seen = useRef(0);',
    '  useEffect(() => {',
    "    client.get<unknown, { items: unknown[] }>('/orders', { params: { status: 'open' } }).then((data) => setLines(data.items), () => {});",
    '  }, []);',
    '  async function save() {',
    '    try {',
    "      const data = await client.post<unknown, { id: number }>('/orders', { name: 'Sample', lines, attempt: 1 });",
    '      if (data.id === 7 && seen.current === 422) onClick();',
    '    } catch (error) {',
    '      if (isAxiosError(error)) seen.current = error.response?.status ?? 0;',
    '    }',
    '  }',
    '  return <button disabled={disabled} onClick={save}>Save</button>;',
    '}',
  ],
  'Reload.tsx': [
    'export function Reload({ disabled, onClick }: { disabled: boolean; onClick(): void }) {',
    '  async function load() {',
    '    for (let left = 2; left > 0; left--) {',
    '      try {',
    "        const response = await fetch('/api/orders/42?view=full', { signal: AbortSignal.timeout(3000) });",
    '        if (response.ok) return onClick();',
    '      } catch (error) {',
    "        if (!(error instanceof DOMException && error.name === 'TimeoutError')) throw error;",
    '      }',
    '    }',
    '  }',
    '  return <button disabled={disabled} onClick={load}>Reload</button>;',
    '}',
  ],
};
let root = '';
beforeAll(async () => {
  root = await mkdtemp(resolve('apps/playground-react/.devanalyst-api-'));
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  for (const [file, lines] of Object.entries(sources))
    await writeFile(join(root, file), lines.join('\n') + '\n');
});
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));

const rows = [
  { id: 'R1', input: '[false]', expected: 'true' },
  { id: 'R2', input: '[true]', expected: 'false' },
];
function draftFor(name: string, environment: LocalSetup) {
  expect(fixtureIssues(environment)).toEqual([]);
  const target: TestTarget = {
    id: randomUUID(),
    name,
    source: { file: name + '.tsx', start: { line: 1, column: 1 }, end: null },
    revision: 'a'.repeat(64),
    via: [{ file: name + '.tsx', start: { line: 1, column: 1 }, end: null }],
    kind: 'component',
    reason: 'standalone',
    renderButton: true,
    manifests: [],
    tests: [],
  };
  return buildVitestDraft(target, rows, {
    suite: name,
    cases: rows.map(({ id }) => ({ id, title: 'case' })),
    environment,
  });
}
async function run(name: string, environment: LocalSetup) {
  const draft = draftFor(name, environment);
  // Every scenario has its own file, so they can run together.
  const file = name + '.' + randomUUID() + '.component.test.ts';
  await writeFile(join(root, file), draft.code);
  const outcome = await runVitest(
    root,
    {
      stage: 'ready',
      target: randomUUID(),
      grant: randomUUID(),
      destination: null,
      ...draft,
      file,
    },
    new AbortController().signal,
    () => Promise.resolve(true),
  );
  return typeof outcome === 'string' ? outcome : outcome.failed;
}

const list: MockEndpoint = {
  method: 'GET',
  path: '/orders?status=open',
  replies: [{ status: 200, body: '{"items":[{"id":1}]}', delay: 30 }],
  calls: { enabled: 1, disabled: 1 },
};
const save: MockEndpoint = {
  method: 'POST',
  path: '/v1/orders',
  body: '{"name":"Sample","lines":[{"id":1}]}',
  replies: [
    { status: 422, body: '{"message":"Invalid input"}' },
    { status: 201, body: '{"id":7}' },
  ],
  calls: { enabled: 2, disabled: 0 },
};
const orders: LocalSetup = { axios: true, attempts: 2, endpoints: [list, save] };
const reload: LocalSetup = {
  fetch: true,
  endpoints: [
    {
      method: 'GET',
      path: '/api/orders/:id?view=full',
      replies: [{ fail: 'timeout' }, { status: 200, body: '{}', delay: 50 }],
      calls: { enabled: 2, disabled: 0 },
    },
  ],
};

it('answers each endpoint in order and detects wrong requests, bodies and counts', async () => {
  const outcomes = [];
  for (const batch of [
    [
      ['SaveOrder', orders],
      ['Reload', reload],
      // The second reply is never requested.
      ['SaveOrder', { ...orders, attempts: undefined }],
      ['SaveOrder', { ...orders, callbacks: 2 }],
    ],
    [
      ['SaveOrder', { ...orders, endpoints: [list, { ...save, body: '{"name":"Other"}' }] }],
      ['SaveOrder', { ...orders, endpoints: [{ ...list, path: '/orders?status=closed' }, save] }],
      ['Reload', { fetch: true, endpoints: [{ ...list, path: '/api/orders' }] }],
      // Axios was not selected, so its real transport must be refused.
      ['SaveOrder', { ...orders, axios: undefined, fetch: true }],
    ],
  ] as [string, LocalSetup][][])
    outcomes.push(
      ...(await Promise.all(
        batch.map(([name, setup]) =>
          run(name, Object.fromEntries(Object.entries(setup).filter(([, value]) => value))),
        ),
      )),
    );
  expect(outcomes).toEqual([
    [],
    [],
    ['R1'],
    ['R1'],
    ['R1'],
    ['R1', 'R2'],
    ['R1', 'R2'],
    ['R1', 'R2'],
  ]);
}, 90000);

it('generates strictly typed code for both transports', async () => {
  const files = [];
  for (const [name, setup] of [
    ['SaveOrder', { ...orders, fetch: true }],
    ['Reload', reload],
  ] as [string, LocalSetup][]) {
    const file = join(root, name + '.types.ts');
    await writeFile(file, draftFor(name, setup).code);
    files.push(file);
  }
  const program = ts.createProgram(files, {
    strict: true,
    noEmit: true,
    noUncheckedIndexedAccess: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2024.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    types: [],
  });
  expect(
    ts
      .getPreEmitDiagnostics(program)
      .map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n')),
  ).toEqual([]);
}, 60000);
