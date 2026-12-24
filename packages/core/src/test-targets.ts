import { z } from 'zod';
import { aiDestinationSchema, workspacePathSchema } from './config.js';
import { sourceReferenceSchema } from './findings.js';

const runners = z.array(z.enum(['vitest', 'jest'])).max(2);
const digest = z.string().regex(/^[a-f0-9]{64}$/);

export const testTargetSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1).max(160),
  source: sourceReferenceSchema,
  revision: digest,
  via: z.array(sourceReferenceSchema).min(1).max(8),
  kind: z.enum(['unit', 'component', 'hook', 'dependency', 'unknown']),
  reason: z.enum([
    'standalone',
    'local',
    'hook',
    'async',
    'effects',
    'types',
    'unresolved',
    'limit',
  ]),
  preview: z.string().max(640).optional(),
  async: z.literal(true).optional(),
  renderButton: z.literal(true).optional(),
  renderControl: z.enum(['checkbox', 'text', 'submit']).optional(),
  manifests: z.array(z.strictObject({ file: workspacePathSchema, runners })).max(2),
  tests: z
    .array(
      z.strictObject({
        file: workspacePathSchema,
        runners,
        reference: z.enum(['file', 'import', 'call']),
      }),
    )
    .max(4),
});
export type TestTarget = z.infer<typeof testTargetSchema>;

const scalar = z.union([z.string().max(160), z.number().finite(), z.boolean(), z.null()]);
export type TestShape =
  | { kind: 'number' | 'boolean' | 'string' | 'null' }
  | { kind: 'enum'; values: (string | number | boolean | null)[] }
  | { kind: 'array'; item: TestShape }
  | { kind: 'record'; fields: Record<string, TestShape> };
const shape: z.ZodType<TestShape> = z.lazy(() =>
  z.union([
    z.strictObject({ kind: z.enum(['number', 'boolean', 'string', 'null']) }),
    z.strictObject({ kind: z.literal('enum'), values: z.array(scalar).min(1).max(16) }),
    z.strictObject({ kind: z.literal('array'), item: shape }),
    z.strictObject({
      kind: z.literal('record'),
      fields: z.record(z.string().min(1).max(64), shape),
    }),
  ]),
);
export const testPlanSchema = z.strictObject({
  parameters: z.array(z.strictObject({ name: z.string().min(1).max(64), shape })).max(8),
  returns: z.array(z.enum(['number', 'boolean', 'string', 'null', 'record', 'array'])).max(6),
  resultShape: shape.optional(),
  rules: z
    .array(z.strictObject({ source: sourceReferenceSchema, text: z.string().min(1).max(180) }))
    .max(16),
  cases: z
    .array(
      z.strictObject({
        kind: z.enum(['base', 'branch', 'boundary', 'empty', 'single', 'mixed', 'uniform']),
        rule: z.number().int().min(0).max(15),
        input: z.string().max(4096),
        expected: scalar.optional(),
        expectedJson: z.string().max(1024).optional(),
      }),
    )
    .max(12),
  omitted: z.number().int().nonnegative(),
  partial: z.boolean(),
});
export type TestPlan = z.infer<typeof testPlanSchema>;
export type TestScenario = TestPlan['cases'][number];

const caseId = z.string().regex(/^[RM][1-9]\d{0,5}$/);
export const reviewedCasesSchema = z
  .array(
    z.strictObject({
      id: caseId,
      input: z.string().min(2).max(4096),
      expected: z.string().min(1).max(1024),
    }),
  )
  .min(1)
  .max(12)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length);
export type ReviewedCases = z.infer<typeof reviewedCasesSchema>;
export const testDraftIntentSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('preview'),
    local: z
      .strictObject({
        redux: z.literal(true).optional(),
        query: z.literal(true).optional(),
        router: z.literal(true).optional(),
        response: z.enum(['list', 'unauthorized', 'invalid', 'serverError', 'offline']).optional(),
        fetch: z.literal(true).optional(),
        axios: z.literal(true).optional(),
      })
      .optional(),
    graph: digest,
    language: z.enum(['en', 'vi', 'ja']),
    format: z.enum(['vitest', 'jest']),
    cases: reviewedCasesSchema,
  }),
  z.strictObject({ action: z.literal('generate'), grant: z.uuid() }),
  z.strictObject({ action: z.literal('cancel'), requestId: z.uuid() }),
]);
export type TestDraftIntent = z.infer<typeof testDraftIntentSchema>;
const draftBase = {
  runner: z.literal('jest').optional(),
  target: z.uuid(),
  grant: z.uuid(),
  destination: aiDestinationSchema,
  file: workspacePathSchema,
};
export const testDraftSchema = z.discriminatedUnion('stage', [
  z.strictObject({
    ...draftBase,
    stage: z.literal('preview'),
    payload: z.string().min(1).max(16000),
    bytes: z.number().int().positive().max(16000),
  }),
  z.strictObject({
    ...draftBase,
    stage: z.literal('ready'),
    destination: aiDestinationSchema.nullable(),
    actions: z
      .strictObject({
        port: z.number().int().min(1).max(65535),
        write: z.boolean(),
        merge: z.boolean().optional(),
        run: z.boolean(),
      })
      .optional(),
    code: z.string().min(1).max(32768),
    lines: z
      .array(z.strictObject({ id: caseId, line: z.number().int().positive() }))
      .min(1)
      .max(12),
  }),
]);
export type TestDraft = z.infer<typeof testDraftSchema>;

export const partialReasonSchema = z.enum([
  'fileBudget',
  'timeBudget',
  'analysisBudget',
  'resultBudget',
  'callerUnknown',
  'testScope',
]);
export const testReportSchema = z.strictObject({
  reason: partialReasonSchema.optional(),
  generation: z.boolean().optional(),
  draft: testDraftSchema.optional(),
  graph: digest.optional(),
  review: z.strictObject({ target: z.uuid(), plan: testPlanSchema }).optional(),
  inspection: z.uuid(),
  snapshot: z.uuid(),
  observedAt: z.iso.datetime(),
  revision: digest,
  targets: z.array(testTargetSchema).max(8),
  candidates: z.array(sourceReferenceSchema).max(8),
  context: z
    .array(z.strictObject({ source: sourceReferenceSchema, code: z.string().min(1).max(320) }))
    .max(4),
  limited: z.boolean(),
});
export type TestReport = z.infer<typeof testReportSchema>;
