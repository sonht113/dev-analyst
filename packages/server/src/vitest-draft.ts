import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import {
  buildVitestDraft,
  planMutants,
  planVitestMerge,
  vitestLocation,
  type MutationPlan,
  type VitestMerge,
} from '@devanalyst/analyzer';
import { previewTestNames, type AIRouter, type TestNameInput } from '@devanalyst/ai';
import { isSafeCacheContent } from '@devanalyst/cache';
import {
  DevAnalystError,
  isRendered,
  type DevAnalystConfig,
  type SourceReference,
  type TestDraft,
  type TestDraftIntent,
  type TestPlan,
  type TestTarget,
} from '@devanalyst/core';
import { fixtureIssues } from '@devanalyst/inspector/api-fixtures';
import { reviewedCases } from './reviewed-cases.js';

export interface TestGrant {
  id: string;
  expires: number;
  target: string;
  graph: string;
  destination: NonNullable<TestDraft['destination']>;
  digest: string;
  input: TestNameInput;
  format: 'vitest' | 'jest';
}
function reject(
  code:
    | 'SOURCE_CHANGED'
    | 'AI_CONTEXT_REJECTED'
    | 'AI_DISABLED'
    | 'AI_INVALID_OUTPUT'
    | 'AI_BUDGET_EXCEEDED',
): never {
  throw new DevAnalystError(code, 'Cannot prepare the requested test draft.');
}
/** Titles come from the approved result, so they stay true when a user edits a case. */
function formTitle(row: { id: string; expected: string }, plan: TestPlan) {
  const expected: unknown = JSON.parse(row.expected);
  const submitted =
    !!expected && typeof expected === 'object' && 'submitted' in expected && !!expected.submitted;
  if (submitted) return 'submits the approved values';
  const suggestion = row.id.startsWith('R') ? plan.cases[Number(row.id.slice(1)) - 1] : undefined;
  return suggestion?.kind === 'empty' ? 'blocks the untouched form' : 'blocks the submission';
}
/** Say what the case checks, so a failure is clear without opening the file. */
function unitTitle(name: string, row: { input: string; expected: string }, language: string) {
  const { input, expected } = row;
  const call = name + '(' + input.slice(1, -1) + ')';
  if (call.length <= 60 && expected.length <= 40) return call + ' → ' + expected;
  if (expected.length <= 60)
    return language === 'vi'
      ? 'trả về ' + expected
      : language === 'ja'
        ? expected + ' を返す'
        : 'returns ' + expected;
  return language === 'vi'
    ? 'đúng kết quả đã duyệt'
    : language === 'ja'
      ? '確認済みの期待値と一致する'
      : 'matches the approved result';
}
export async function testDraft(options: {
  config: DevAnalystConfig;
  workspaceRoot: string;
  access: Promise<WorkspaceAccess>;
  router: AIRouter;
  request: TestDraftIntent;
  target: TestTarget;
  range: SourceReference;
  plan: TestPlan;
  graph: string;
  signal: AbortSignal;
  current: (output?: string, savedHash?: string, started?: boolean) => Promise<boolean>;
  register?: (
    draft: Extract<TestDraft, { stage: 'ready' }>,
    validate: (savedHash?: string, started?: boolean) => Promise<boolean>,
    plan: (original: string) => VitestMerge,
    mutants?: (source: string) => MutationPlan,
  ) => void;
  session: { testGrant?: TestGrant };
}): Promise<TestDraft> {
  const { config, request, target, range, plan, graph, session, router, signal } = options;
  const local = request.action === 'preview' ? request.local : undefined;
  if (local?.response && !local.fetch && !local.axios) reject('AI_CONTEXT_REJECTED');
  if (local && fixtureIssues(local).length) reject('AI_CONTEXT_REJECTED');
  if (local && (!isRendered(target) || target.renderForm) && Object.keys(local).length)
    reject('AI_CONTEXT_REJECTED');
  // Form drafts need no names from a provider.
  if (!local && target.renderForm) reject('AI_CONTEXT_REJECTED');
  if (!local && (!config.ai.enabled || !config.ai.generateTests)) reject('AI_DISABLED');
  if (
    (target.kind !== 'unit' && !(target.kind === 'component' && isRendered(target))) ||
    !plan.returns.length ||
    range.file !== target.source.file ||
    request.action === 'cancel'
  )
    reject('AI_CONTEXT_REJECTED');
  const prior = session.testGrant;
  delete session.testGrant;
  const format = request.action === 'preview' ? request.format : prior?.format;
  if (!format) reject('SOURCE_CHANGED');
  if (format === 'jest' && target.kind !== 'unit') reject('AI_CONTEXT_REJECTED');
  const runner = format === 'jest' ? ({ runner: format } as const) : {};
  const { file: standard } = vitestLocation(target, runner.runner);
  // Prefer the normal sibling. An unambiguous existing Vitest spec uses the same relative import.
  const sibling = target.tests.length === 1 ? target.tests[0] : undefined;
  const file =
    format === 'vitest' &&
    !isRendered(target) &&
    config.source.mergeTests &&
    sibling?.runners.length === 1 &&
    sibling.runners[0] === 'vitest' &&
    ['.spec.ts', '.test.tsx', '.spec.tsx'].some(
      (ext) => sibling.file === standard.slice(0, -8) + ext,
    )
      ? sibling.file
      : standard;
  // A sibling JS implementation or a TS file shadowing TSX would make the
  // proposed relative import ambiguous in a real runner.
  const siblings = [range.file.replace(/\.tsx?$/, '.js')];
  if (range.file.endsWith('.tsx')) siblings.push(range.file.slice(0, -1));
  async function current(output?: string, savedHash?: string, started?: boolean) {
    const access = await options.access;
    for (const path of siblings) {
      if (await access.sourcePath(resolve(options.workspaceRoot, path))) return false;
    }
    return options.current(output, savedHash, started);
  }
  const rows = request.action === 'preview' ? request.cases : prior?.input.cases;
  const language = request.action === 'preview' ? request.language : prior?.input.language;
  if (!rows || !language || (request.action === 'preview' && request.graph !== graph))
    reject('SOURCE_CHANGED');
  const cases = reviewedCases(plan, rows);
  if (!cases) reject('AI_CONTEXT_REJECTED');
  const input: TestNameInput = {
    source: range,
    revision: target.revision,
    cases,
    language,
  };
  const finish = (
    proposed: Parameters<typeof buildVitestDraft>[2],
    destination: TestDraft['destination'],
    grant: string,
  ): TestDraft => {
    // Add rule IDs after naming so they are never part of a provider payload.
    const names = {
      ...proposed,
      cases: proposed.cases.map((item) => {
        const rules = input.cases.find((row) => row.id === item.id)?.requirements;
        return rules ? { ...item, title: '[' + rules.join(', ') + '] ' + item.title } : item;
      }),
    };
    const draft = buildVitestDraft(target, input.cases, { ...names, ...runner });
    if (!isSafeCacheContent(draft.code)) reject('AI_INVALID_OUTPUT');
    const ready: TestDraft = {
      stage: 'ready',
      ...runner,
      target: target.id,
      grant,
      destination,
      ...draft,
      file,
    };
    options.register?.(
      ready,
      (hash, started) => current(file, hash, started),
      (original) => planVitestMerge(original, file, target, input.cases, names),
      // Only standalone functions qualify. Changed effects could reach real systems.
      target.kind === 'unit' && target.reason === 'standalone' && !target.async
        ? (source) => planMutants(source, target.source.file, target.name)
        : undefined,
    );
    return ready;
  };
  if (local) {
    if (signal.aborted || !(await current())) reject('SOURCE_CHANGED');
    return finish(
      {
        suite: target.name,
        cases: input.cases.map((row) => ({
          id: row.id,
          title: target.renderForm
            ? formTitle(row, plan)
            : isRendered(target)
              ? row.expected === 'true'
                ? 'calls the handler once'
                : 'skips the handler'
              : unitTitle(target.name, row, language),
        })),
        ...(isRendered(target) ? { environment: local } : {}),
      },
      null,
      randomUUID(),
    );
  }
  const destination = router.destination('qa');
  if (
    request.action === 'generate' &&
    (!prior ||
      request.grant !== prior.id ||
      prior.expires <= Date.now() ||
      prior.target !== target.id ||
      prior.graph !== graph ||
      destination.provider !== prior.destination.provider ||
      destination.model !== prior.destination.model)
  )
    reject('SOURCE_CHANGED');
  const payload = await previewTestNames(
    { ai: config.ai, source: config.source, workspaceRoot: options.workspaceRoot },
    input,
  );
  if (signal.aborted || !(await current())) reject('SOURCE_CHANGED');
  const digest = createHash('sha256').update(payload).digest('hex');
  if (request.action === 'preview') {
    const grant = randomUUID();
    session.testGrant = {
      id: grant,
      expires: Date.now() + 120000,
      target: target.id,
      graph,
      destination,
      digest,
      format,
      input,
    };
    return {
      stage: 'preview',
      ...runner,
      grant,
      target: target.id,
      destination,
      file,
      payload,
      bytes: Buffer.byteLength(payload),
    };
  }
  if (!prior || prior.digest !== digest) reject('SOURCE_CHANGED');
  const names = await router
    .provider()
    .nameTests({ ...input, destination, payload, current, signal });
  if (signal.aborted || !(await current())) reject('SOURCE_CHANGED');
  return finish(names, destination, prior.id);
}
