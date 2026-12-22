import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { configSchema, type ScreenAnalysisResult } from '@devanalyst/core';
import { fileView, type FileGrant, type FileViewPolicy } from './file-view.js';

async function transfer(
  code: string,
  options: {
    canonical?: string;
    maxMessageBytes?: number;
    mapped?: boolean;
    abort?: boolean;
    changed?: boolean;
  } = {},
) {
  const file = 'src/Panel.tsx';
  const revision = createHash('sha256').update(code).digest('hex');
  const origin = { file, start: { line: 1, column: 1 }, end: null };
  const controller = new AbortController();
  let reads = 0;
  const policy: FileViewPolicy = {
    config: configSchema.parse({ source: { fullFile: [file] } }),
    mapping: { revision: () => revision, publicModule: () => options.mapped ?? true },
    workspaceRoot: '/example',
    maxMessageBytes: options.maxMessageBytes ?? 16384,
    access: Promise.resolve({
      sourcePath: async () => file,
      canonicalSourcePath: async () => options.canonical ?? file,
      readSource: async () => (++reads > 1 && options.changed ? code + ' ' : code),
    }),
    fileSelection: () => ({ source: origin, revision, signal: controller.signal }),
  };
  const result: ScreenAnalysisResult = {
    hashes: { [file]: revision },
    components: [],
    completion: 'complete',
    missing: [],
    diagnostics: [],
    durationMs: 0,
  };
  const view: { grant?: FileGrant } = {};
  const inspection = randomUUID();
  const step = { group: 'opening' as const, snapshot: randomUUID(), item: 0, index: 0 };
  const request = {
    component: { name: 'Panel', file, start: origin.start },
    ancestors: [],
    instance: null,
    route: { pathname: '/', hashPath: null },
    revision,
  };
  const parts: string[] = [];
  async function run(grant?: string) {
    const selected = { ...step, file: { inspection, grant } };
    return fileView(
      policy,
      'browser',
      { ...request, step: selected, requestId: randomUUID() },
      selected,
      result,
      origin,
      origin,
      view,
      () => true,
      (update) => {
        if (update.snippets?.[0]) {
          parts.push(update.snippets[0].code);
          if (options.abort) controller.abort();
        }
      },
    );
  }
  expect(await run()).toBe(true);
  expect(parts).toEqual([]);
  const id = view.grant?.id;
  if (!id) throw Error('Missing file grant');
  return { ok: await run(id), parts };
}
const prefix =
  'export function Panel(){return <button>Open</button>}\n// ' + 'x'.repeat(16384) + '\n';
it('preflights all source bytes and the entire frame budget before delivery', async () => {
  for (const suffix of [
    '// data-devanalyst-private',
    '// password',
    '"use server"',
    "import 'server-only'",
    '// \uFFFD',
    '// sk-' + 'X'.repeat(20),
  ]) {
    expect(await transfer(prefix + suffix)).toEqual({ ok: false, parts: [] });
  }
  const limit = 'x'.repeat(256 * 1024);
  expect(await transfer(limit + 'x')).toEqual({ ok: false, parts: [] });
  expect(await transfer(limit, { maxMessageBytes: 1024 })).toEqual({ ok: false, parts: [] });
  const allowed = await transfer(limit);
  expect(allowed.ok).toBe(true);
  expect(allowed.parts.join('') === limit).toBe(true);
});
it('requires canonical identity, complete mapping and equal bytes, and interrupts on selection loss', async () => {
  for (const options of [{ canonical: 'src/Other.tsx' }, { mapped: false }, { changed: true }]) {
    expect(await transfer(prefix, options)).toEqual({ ok: false, parts: [] });
  }
  const interrupted = await transfer(prefix, { abort: true });
  expect(interrupted.ok).toBe(false);
  expect(interrupted.parts).toHaveLength(1);
});
