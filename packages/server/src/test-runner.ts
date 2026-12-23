import { execFile } from 'node:child_process';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { TestDraft } from '@devanalyst/core';
import type { VitestMerge } from '@devanalyst/analyzer';

export type ReadyDraft = Extract<TestDraft, { stage: 'ready' }>;
type RunDraft = ReadyDraft & { merged?: Extract<VitestMerge, { kind: 'merge' }> };
export type Outcome =
  | 'timeout'
  | 'missing'
  | 'error'
  | {
      failed: string[];
      duration: number;
      existing?: { passed: number; failed: number; skipped: number };
    };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

// Never relay process output, stack traces, or runtime values to the inspected page.
export function verdict(
  raw: string,
  exit: unknown,
  file: string,
  draft: RunDraft,
  duration: number,
): Outcome {
  const data: unknown = JSON.parse(raw);
  if (!record(data) || !Array.isArray(data['testResults']) || data['testResults'].length !== 1)
    return 'error';
  const suite: unknown = data['testResults'][0];
  if (!record(suite) || typeof suite['name'] !== 'string' || resolve(suite['name']) !== file)
    return 'error';
  const rows: unknown = suite['assertionResults'];
  if (!Array.isArray(rows)) return 'error';
  const failed: string[] = [];
  const existing = { passed: 0, failed: 0, skipped: 0 };
  const remaining = new Set((draft.merged?.lines ?? draft.lines).map((l) => l.id));
  for (const row of rows) {
    if (!record(row) || typeof row['title'] !== 'string') return 'error';
    if (draft.merged) {
      const ancestors: unknown = row['ancestorTitles'];
      if (!Array.isArray(ancestors)) return 'error';
      if (ancestors.length !== 1 || ancestors[0] !== draft.merged.suite) {
        switch (row['status']) {
          case 'passed':
            existing.passed++;
            break;
          case 'failed':
            existing.failed++;
            break;
          case 'pending':
          case 'skipped':
          case 'todo':
            existing.skipped++;
            break;
          default:
            return 'error';
        }
        continue;
      }
      if (!draft.merged.lines.some((l) => l.title === row['title'])) return 'error';
    }
    const id = row['title'].split(' · ')[0];
    if (!id || !remaining.delete(id)) return 'error';
    if (row['status'] === 'failed') failed.push(id);
    else if (row['status'] !== 'passed') return 'error';
  }
  const success = !failed.length && !existing.failed;
  if (remaining.size || exit !== (success ? 0 : 1) || data['success'] !== success) return 'error';
  return { failed, duration, ...(draft.merged ? { existing } : {}) };
}

export async function runVitest(
  root: string,
  draft: RunDraft,
  signal: AbortSignal,
  verify: () => Promise<boolean>,
): Promise<Outcome> {
  // include is a glob. Accept only literal paths, even if the project supports other filenames.
  if (!/^[\p{L}\p{N}_. @$/-]+\.(test|spec)\.tsx?$/u.test(draft.file)) return 'error';
  let entry: string;
  try {
    const manifest = createRequire(join(root, 'package.json')).resolve('vitest/package.json');
    entry = join(dirname(manifest), 'vitest.mjs');
  } catch {
    return 'missing';
  }
  const temp = await mkdtemp(join(tmpdir(), 'devanalyst-vitest-'));
  try {
    const config = join(temp, 'vitest.config.mjs');
    const settings = {
      envDir: false,
      cacheDir: join(temp, 'cache'),
      test: {
        include: [draft.file],
        environment: 'node',
        cache: false,
        pool: 'threads',
        maxWorkers: 1,
        silent: true,
        testTimeout: 5000,
      },
    };
    await writeFile(config, 'export default ' + JSON.stringify(settings), {
      flag: 'wx',
      mode: 0o600,
    });
    const env: NodeJS.ProcessEnv = {
      CI: '1',
      NODE_ENV: 'test',
      TEMP: temp,
      TMP: temp,
      TMPDIR: temp,
    };
    if (process.env['SystemRoot']) env['SystemRoot'] = process.env['SystemRoot'];
    if (!(await verify()) || signal.aborted) return 'error';
    const started = Date.now();
    const limit = AbortSignal.timeout(30000);
    const output = join(temp, 'report.json');
    const exit = await new Promise<number | null>((done) => {
      execFile(
        process.execPath,
        [
          entry,
          'run',
          '--root',
          root,
          '--config',
          config,
          '--reporter=json',
          '--outputFile',
          output,
        ],
        {
          cwd: root,
          env,
          windowsHide: true,
          shell: false,
          encoding: 'utf8',
          maxBuffer: 512 * 1024,
          signal: AbortSignal.any([signal, limit]),
          killSignal: 'SIGKILL',
        },
        (error) => done(!error ? 0 : error.code === 1 ? 1 : null),
      );
    });
    if (limit.aborted) return 'timeout';
    if (signal.aborted || exit === null) return 'error';
    // Vitest 5 defaults to writing its report in the project. Keep it private and bounded.
    const report = await open(output, 'r');
    try {
      const bytes = Buffer.alloc(512 * 1024 + 1);
      const read = await report.read(bytes);
      if (read.bytesRead === bytes.length) return 'error';
      return verdict(
        bytes.toString('utf8', 0, read.bytesRead),
        exit,
        resolve(root, draft.file),
        draft,
        Date.now() - started,
      );
    } finally {
      await report.close();
    }
  } catch {
    return 'error';
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}
