import { execFile } from 'node:child_process';
import { access, mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { BranchGaps, TestDraft } from '@devanalyst/core';
import { readBranches } from './branch-coverage.js';
import { readTsconfigPaths, type MutationPlan, type VitestMerge } from '@devanalyst/analyzer';

export type ReadyDraft = Extract<TestDraft, { stage: 'ready' }>;
type RunDraft = ReadyDraft & {
  subject?: string;
  originalSource?: string;
  merged?: Extract<VitestMerge, { kind: 'merge' }>;
  /** The file already had every approved case, so nothing was added. */
  covered?: Extract<VitestMerge, { kind: 'duplicate' }>['tests'];
};
export type Outcome =
  | 'timeout'
  | 'missing'
  | 'error'
  | {
      failed: string[];
      duration: number;
      coverage?: Coverage;
      branches?: BranchGaps;
      observedAt?: number;
      /** The other tests of the file, without the approved cases. */
      existing?: { passed: number; failed: number; skipped: number };
      /** Approved cases whose existing test could not be told apart in the report. */
      unmatched?: string[];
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
  // Every other test of the file. Approved cases are counted on their own.
  const existing = { passed: 0, failed: 0, skipped: 0 };
  const statuses = {
    passed: 'passed',
    failed: 'failed',
    pending: 'skipped',
    skipped: 'skipped',
    todo: 'skipped',
  } as const;
  const isStatus = (value: unknown): value is keyof typeof statuses =>
    typeof value === 'string' && Object.hasOwn(statuses, value);
  const { merged, covered } = draft;
  const remaining = new Set((covered ? [] : (merged?.lines ?? draft.lines)).map((l) => l.id));
  const found = new Map<string, (keyof typeof existing)[]>();
  for (const row of rows) {
    if (!record(row) || typeof row['title'] !== 'string') return 'error';
    const { title, status } = row;
    if (merged || covered) {
      const ancestors: unknown = row['ancestorTitles'];
      if (!Array.isArray(ancestors)) return 'error';
      if (!merged?.lines.length || ancestors.length !== 1 || ancestors[0] !== merged.suite) {
        if (!isStatus(status)) return 'error';
        const state = statuses[status];
        existing[state]++;
        const key = JSON.stringify([...ancestors, title]);
        found.set(key, [...(found.get(key) ?? []), state]);
        continue;
      }
      if (!merged.lines.some((l) => l.title === title)) return 'error';
    }
    const id = title.split(' · ')[0];
    if (!id || !remaining.delete(id)) return 'error';
    if (status === 'failed') failed.push(id);
    else if (status !== 'passed') return 'error';
  }
  const success = !failed.length && !existing.failed;
  if (!rows.length || remaining.size || exit !== (success ? 0 : 1) || data['success'] !== success)
    return 'error';
  if (!merged && !covered) return { failed, duration };
  const unmatched: string[] = [];
  for (const { id, path } of covered ?? merged?.tests ?? []) {
    const [state, other] = (path && found.get(JSON.stringify(path))) ?? [];
    // Two tests with the same titles cannot be told apart, so neither proves this case.
    if (!state || other || state === 'skipped') {
      unmatched.push(id);
      continue;
    }
    existing[state]--;
    if (state === 'failed') failed.push(id);
  }
  return { failed, duration, existing, unmatched };
}

type Coverage = Record<'lines' | 'branches' | 'functions' | 'statements', string>;
async function summary(path: string, subject: string) {
  try {
    const report = await open(path, 'r');
    try {
      const bytes = Buffer.alloc(65537);
      const { bytesRead } = await report.read(bytes);
      if (bytesRead === bytes.length) return;
      const json: unknown = JSON.parse(bytes.toString('utf8', 0, bytesRead));
      if (!record(json)) return;
      const row = json[subject];
      if (!record(row)) return;
      const result: Coverage = { lines: '', branches: '', functions: '', statements: '' };
      let branches: { total: number; covered: number } | undefined;
      for (const key of ['lines', 'branches', 'functions', 'statements'] as const) {
        const metric = row[key];
        if (!record(metric)) return;
        const { covered, total } = metric;
        if (
          typeof covered !== 'number' ||
          typeof total !== 'number' ||
          !Number.isSafeInteger(total) ||
          !Number.isSafeInteger(covered) ||
          covered < 0 ||
          covered > total
        )
          return;
        if (key === 'branches') branches = { total, covered };
        result[key] = total
          ? Math.floor((covered * 1000) / total) / 10 + '% (' + covered + '/' + total + ')'
          : '—';
      }
      return { metrics: result, branches };
    } finally {
      await report.close();
    }
  } catch {
    return;
  }
}

async function manifest(req: NodeJS.Require, name: string): Promise<unknown> {
  const path = req.resolve(name + '/package.json');
  if (!path.endsWith('package.json')) return;
  const fd = await open(path, 'r');
  try {
    const bytes = Buffer.alloc(65537);
    const { bytesRead } = await fd.read(bytes);
    if (bytesRead === bytes.length) return;
    return JSON.parse(bytes.toString('utf8', 0, bytesRead));
  } finally {
    await fd.close();
  }
}
/** The Vite that this Vitest loads. The project can have another one for its own server. */
async function usesEsbuild(vitest: string): Promise<boolean> {
  try {
    const vite = await manifest(createRequire(vitest), 'vite');
    return record(vite) && typeof vite['version'] === 'string' && parseInt(vite['version']) < 8;
  } catch {
    return false;
  }
}
/** The aliases of the project. Like TypeScript, prefer an exact, then the longest, match. */
function tsconfigAliases(root: string) {
  return Object.entries(readTsconfigPaths(root, root))
    .map(([pattern, targets]) => {
      const [prefix = '', suffix] = pattern.split('*');
      return { prefix, suffix, targets: targets.map((target) => resolve(root, target)) };
    })
    .sort(
      (a, b) =>
        Number(a.suffix !== undefined) - Number(b.suffix !== undefined) ||
        b.prefix.length - a.prefix.length,
    );
}
/** Vite 7 has no `resolve.tsconfigPaths`. */
function tsconfigPlugin(root: string): string {
  return (
    '{name:"devanalyst-tsconfig-paths",enforce:"pre",async resolveId(id,importer,options){' +
    'if(!importer||importer.includes("/node_modules/")||id.startsWith(".")||id.startsWith("/"))return;' +
    'for(const {prefix,suffix,targets} of ' +
    JSON.stringify(tsconfigAliases(root)) +
    '){if(suffix===undefined?id!==prefix:id.length<prefix.length+suffix.length||!id.startsWith(prefix)||!id.endsWith(suffix))continue;' +
    'const part=suffix===undefined?"":id.slice(prefix.length,id.length-suffix.length);' +
    'for(const target of targets){const found=await this.resolve(target.replace("*",()=>part),importer,{...options,skipSelf:true});' +
    'if(found)return found;}return;}}}'
  );
}

/** Jest fails on a mapped name that does not exist, so `*` from `baseUrl` becomes a search folder. */
function jestAliases(root: string) {
  const moduleNameMapper: Record<string, string[]> = {};
  const modulePaths: string[] = [];
  const literal = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
  for (const { prefix, suffix, targets } of tsconfigAliases(root)) {
    if (!prefix && suffix === '') {
      modulePaths.push(...targets.map((target) => target.replace(/\*$/, '')));
      continue;
    }
    const pattern = literal(prefix) + (suffix === undefined ? '' : '(.*)' + literal(suffix));
    moduleNameMapper['^' + pattern + '$'] = targets.map((target) => target.replace('*', '$1'));
  }
  return { moduleNameMapper, modulePaths };
}

async function coverageAvailable(req: NodeJS.Require) {
  try {
    const vitest: unknown = await manifest(req, 'vitest');
    const provider: unknown = await manifest(req, '@vitest/coverage-v8');
    return (
      record(provider) &&
      record(vitest) &&
      typeof vitest['version'] === 'string' &&
      provider['version'] === vitest['version']
    );
  } catch {
    return false;
  }
}

// Route folders such as `[id]` and `(group)` are part of ordinary file names.
const literalPath = /^[\p{L}\p{N}_. @$/()[\]-]+$/u;
/** The runners accept only globs. Make every special character match itself. */
export function literalGlob(path: string) {
  return path.replace(/[[\]()@$]/g, (character) =>
    character === ']' ? '[\\]]' : '[' + character + ']',
  );
}

/** Each case renders the component again, and coverage makes that two to three times slower. */
export function runSeconds(draft: ReadyDraft) {
  return 30 + (draft.file.endsWith('.component.test.ts') ? 10 * draft.lines.length : 0);
}

export async function runVitest(
  root: string,
  draft: RunDraft,
  signal: AbortSignal,
  verify: () => Promise<boolean>,
  // Replace one module in the temporary process. The workspace file is never written.
  mutation?: { code: string; timeout: number },
): Promise<Outcome> {
  if (!literalPath.test(draft.file) || !/\.(?:test|spec)\.tsx?$/.test(draft.file)) return 'error';
  const jest = draft.runner === 'jest';
  const req = createRequire(join(root, 'package.json'));
  const subject = draft.subject;
  if (mutation && (jest || !subject)) return 'error';
  const coverage =
    !mutation &&
    subject &&
    literalPath.test(subject) &&
    /\.tsx?$/.test(subject) &&
    !subject.startsWith('/') &&
    !subject.split('/').includes('..') &&
    (jest || (await coverageAvailable(req)))
      ? subject
      : undefined;
  let entry: string;
  let compiler: string | undefined;
  let esbuild = false;
  try {
    const path = req.resolve(jest ? 'jest/package.json' : 'vitest/package.json');
    entry = join(dirname(path), jest ? 'bin/jest.js' : 'vitest.mjs');
    if (!jest) esbuild = await usesEsbuild(path);
    if (jest) compiler = req.resolve('typescript');
  } catch {
    return 'missing';
  }
  const temp = await mkdtemp(join(tmpdir(), 'devanalyst-vitest-'));
  try {
    const config = join(temp, jest ? 'jest.config.cjs' : 'vitest.config.mjs');
    const transform = join(temp, 'transform.cjs');
    const reportsDirectory = join(temp, 'coverage');
    if (jest)
      await writeFile(
        transform,
        'const ts = require(' +
          JSON.stringify(compiler) +
          ');\n' +
          'module.exports={process(source,fileName){return {code:ts.transpileModule(source,{fileName,compilerOptions:{inlineSourceMap:true,inlineSources:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText}}};',
        { flag: 'wx', mode: 0o600 },
      );
    const aliases = jest ? jestAliases(root) : undefined;
    const settings = jest
      ? {
          rootDir: root,
          roots: [root],
          testEnvironment: 'node',
          cache: false,
          cacheDirectory: join(temp, 'cache'),
          testMatch: ['<rootDir>/' + literalGlob(draft.file)],
          transform: { '^.+\\.tsx?$': transform },
          modulePaths: aliases?.modulePaths,
          moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1', ...aliases?.moduleNameMapper },
          ...(coverage
            ? {
                collectCoverage: true,
                coverageProvider: 'v8',
                collectCoverageFrom: [literalGlob(coverage)],
                coverageDirectory: reportsDirectory,
                coverageReporters: ['json-summary', 'json'],
              }
            : {}),
        }
      : {
          envDir: false,
          // A function can import an alias or JSX just like a component does.
          ...(esbuild
            ? { esbuild: { jsx: 'automatic' } }
            : { resolve: { tsconfigPaths: true }, oxc: { jsx: { runtime: 'automatic' } } }),
          cacheDir: join(temp, 'cache'),
          test: {
            include: [literalGlob(draft.file)],
            ...(coverage
              ? {
                  coverage: {
                    enabled: true,
                    provider: 'v8',
                    include: [literalGlob(coverage)],
                    reporter: ['json-summary', 'json'],
                    reportsDirectory,
                    reportOnFailure: true,
                    clean: false,
                    excludeAfterRemap: true,
                  },
                }
              : {}),
            environment: 'node',
            cache: false,
            pool: 'threads',
            maxWorkers: 1,
            silent: true,
            testTimeout: 5000,
          },
        };
    const loaded = join(temp, 'mutant-loaded');
    const plugins = esbuild ? [tsconfigPlugin(root)] : [];
    // Without the marker an unused replacement would look like an undetected fault.
    if (mutation && subject)
      plugins.push(
        '{name:"devanalyst-mutant",enforce:"pre",load(id){' +
          'if(id.split("?")[0].replaceAll("\\\\","/")!==' +
          JSON.stringify(resolve(root, subject).replaceAll('\\', '/')) +
          ')return;process.getBuiltinModule("node:fs").writeFileSync(' +
          JSON.stringify(loaded) +
          ',"");return ' +
          JSON.stringify(mutation.code) +
          ';}}',
      );
    await writeFile(
      config,
      jest
        ? 'module.exports=' + JSON.stringify(settings)
        : 'export default {plugins:[' +
            plugins.join(',') +
            '],...' +
            JSON.stringify(settings) +
            '}',
      {
        flag: 'wx',
        mode: 0o600,
      },
    );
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
    const limit = AbortSignal.timeout(mutation?.timeout ?? runSeconds(draft) * 1000);
    const output = join(temp, 'report.json');
    const exit = await new Promise<number | null>((done) => {
      execFile(
        process.execPath,
        jest
          ? [
              entry,
              '--runInBand',
              '--runTestsByPath',
              draft.file,
              '--config',
              config,
              '--json',
              '--silent',
              '--outputFile',
              output,
            ]
          : [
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
    if (mutation) await access(loaded);
    // Vitest 5 defaults to writing its report in the project. Keep it private and bounded.
    const report = await open(output, 'r');
    try {
      const bytes = Buffer.alloc(512 * 1024 + 1);
      const read = await report.read(bytes);
      if (read.bytesRead === bytes.length) return 'error';
      const result = verdict(
        bytes.toString('utf8', 0, read.bytesRead),
        exit,
        resolve(root, draft.file),
        draft,
        Date.now() - started,
      );
      if (typeof result === 'object' && !mutation) {
        result.observedAt = Date.now();
        result.branches = 'unavailable';
        if (coverage) {
          const file = resolve(root, coverage);
          const report = await summary(join(reportsDirectory, 'coverage-summary.json'), file);
          if (report) result.coverage = report.metrics;
          result.branches =
            report?.branches && draft.originalSource !== undefined
              ? await readBranches(
                  join(reportsDirectory, 'coverage-final.json'),
                  file,
                  draft.originalSource,
                  report.branches,
                )
              : 'invalid';
        }
        if (signal.aborted || !(await verify())) return 'error';
      }
      return result;
    } finally {
      await report.close();
    }
  } catch {
    return 'error';
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

export interface MutationReport {
  results: {
    id: string;
    line: number;
    before: string;
    after: string;
    outcome: 'caught' | 'missed' | 'timeout' | 'failed' | 'skipped';
    /** Approved case IDs that failed. Empty when only another test of the file noticed. */
    by: string[];
  }[];
  omitted: number;
  duration: number;
}
/** Run each fault separately against a test file that already passed on the original source. */
export async function runMutants(
  root: string,
  draft: RunDraft,
  signal: AbortSignal,
  verify: () => Promise<boolean>,
  plan: MutationPlan,
  limits = { each: 10000, total: 60000 },
): Promise<MutationReport> {
  const started = Date.now();
  const results: MutationReport['results'] = [];
  for (const { code, id, line, before, after } of plan.mutants) {
    let outcome: MutationReport['results'][number]['outcome'] = 'skipped';
    let by: string[] = [];
    // Too little time left would report a slow start as a timeout.
    if (Date.now() - started + limits.each <= limits.total && !signal.aborted) {
      const result = await runVitest(root, draft, signal, verify, {
        code,
        timeout: limits.each,
      });
      if (result === 'timeout') outcome = 'timeout';
      else if (typeof result === 'string') outcome = 'failed';
      else {
        by = result.failed;
        outcome = by.length || result.existing?.failed ? 'caught' : 'missed';
      }
    }
    results.push({ id, line, before, after, outcome, by });
  }
  return { results, omitted: plan.omitted, duration: Date.now() - started };
}
