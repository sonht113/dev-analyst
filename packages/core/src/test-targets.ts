import { z } from 'zod';
import { aiDestinationSchema, workspacePathSchema } from './config.js';
import { sourceReferenceSchema } from './findings.js';

const runners = z.array(z.enum(['vitest', 'jest'])).max(2);
const digest = z.string().regex(/^[a-f0-9]{64}$/);

const identifier = z.string().regex(/^[A-Za-z_$][\w$]{0,63}$/);
/** Visible text. A prop that the case supplies replaces the text written in source. */
const copySchema = z
  .strictObject({
    prop: identifier.optional(),
    text: z.string().trim().min(1).max(160).optional(),
  })
  .refine((copy) => copy.prop !== undefined || copy.text !== undefined);
/** How a generated test renders, fills and submits one React Hook Form component. */
export const formTemplateSchema = z.strictObject({
  entry: z.enum(['default', 'named']),
  /** Function props. The test passes a spy for each one. */
  callbacks: z.array(identifier).min(1).max(12),
  submit: z.strictObject({ callback: identifier, copies: z.array(copySchema).min(1).max(4) }),
  fields: z
    .array(
      z.strictObject({
        name: identifier,
        control: z.enum(['text', 'number', 'select', 'date', 'radio', 'check', 'switch']),
        labels: z.array(copySchema).max(4),
        placeholders: z.array(copySchema).max(4),
      }),
    )
    .min(1)
    .max(16),
  providers: z.strictObject({
    query: z.literal(true).optional(),
    /** The package that the application imports its router from. */
    router: z.enum(['react-router', 'react-router-dom']).optional(),
    /** The store exported by the application. */
    redux: z.strictObject({ file: workspacePathSchema, name: identifier }).optional(),
  }),
});
export type FormTemplate = z.infer<typeof formTemplateSchema>;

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
  /** Facts to show before a run: importing executes more code, or results follow the time zone. */
  notes: z
    .array(z.enum(['load', 'timezone']))
    .max(2)
    .optional(),
  renderButton: z.literal(true).optional(),
  renderControl: z.enum(['checkbox', 'text', 'submit']).optional(),
  renderForm: formTemplateSchema.optional(),
  /** The selected element can also lie outside this form, or inside another one. */
  possibleForm: z.literal(true).optional(),
  /** Why a form component has no template. */
  formIssue: z.enum(['props', 'submit', 'fields', 'store']).optional(),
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
/** Targets that a local draft renders in jsdom instead of calling directly. */
export function isRendered(
  target: Pick<TestTarget, 'renderButton' | 'renderControl' | 'renderForm'>,
) {
  return !!(target.renderButton || target.renderControl || target.renderForm);
}

const scalar = z.union([z.string().max(160), z.number().finite(), z.boolean(), z.null()]);
/** `json` accepts any JSON value, for data the source declares as unknown. */
export type TestShape =
  | { kind: 'number' | 'boolean' | 'string' | 'null' | 'json' }
  | { kind: 'enum'; values: (string | number | boolean | null)[] }
  | { kind: 'array'; item: TestShape }
  | { kind: 'record'; fields: Record<string, TestShape>; optional?: string[] | undefined }
  /** An object with any keys, for example Record<string, number>. */
  | { kind: 'map'; item: TestShape }
  | { kind: 'union'; options: TestShape[] };
const shape: z.ZodType<TestShape> = z.lazy(() =>
  z.union([
    z.strictObject({ kind: z.enum(['number', 'boolean', 'string', 'null', 'json']) }),
    z.strictObject({ kind: z.literal('enum'), values: z.array(scalar).min(1).max(16) }),
    z.strictObject({ kind: z.enum(['array', 'map']), item: shape }),
    z.strictObject({ kind: z.literal('union'), options: z.array(shape).min(2).max(8) }),
    z.strictObject({
      kind: z.literal('record'),
      fields: z.record(z.string().min(1).max(64), shape),
      optional: z.array(z.string().min(1).max(64)).max(80).optional(),
    }),
  ]),
);
export const testPlanSchema = z.strictObject({
  parameters: z.array(z.strictObject({ name: z.string().min(1).max(64), shape })).max(8),
  returns: z.array(z.enum(['number', 'boolean', 'string', 'null', 'record', 'array'])).max(6),
  resultShape: shape.optional(),
  /**
   * Fields of the only parameter, a record or a list of records, that the suggested cases read.
   * Absent when a case could not be followed to its result.
   */
  reads: z.array(z.string().min(1).max(64)).min(1).max(80).optional(),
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
      // Traceability only. Rule text never leaves the browser.
      requirements: z
        .array(z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,23} v[1-9]\d{0,4}$/))
        .min(1)
        .max(12)
        .optional(),
    }),
  )
  .min(1)
  .max(12)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length);
export type ReviewedCases = z.infer<typeof reviewedCasesSchema>;

/** Approved cases to evaluate from syntax. This runs no project code and calls no provider. */
export const caseComparisonIntentSchema = z.strictObject({
  graph: digest,
  cases: reviewedCasesSchema,
});
export type CaseComparisonIntent = z.infer<typeof caseComparisonIntentSchema>;
const condition = {
  source: sourceReferenceSchema,
  text: z.string().min(1).max(160).optional(),
};
const ordering = z.enum(['>', '>=', '<', '<=']);
const caseIds = z.array(caseId).min(1).max(12);
/** What the source would return for each approved case, inferred without running it. */
export const caseComparisonSchema = z.strictObject({
  target: z.uuid(),
  cases: z
    .array(
      z.strictObject({
        id: caseId,
        state: z.enum(['match', 'differ', 'unknown']),
        /** The inferred result as JSON. Absent when it is unknown or too long to show. */
        actual: z.string().min(1).max(240).optional(),
        /** The first expression that could not be evaluated. */
        stop: z.strictObject(condition).optional(),
      }),
    )
    .min(1)
    .max(12),
  /** Single changes that correct a differing case and keep every matching one. */
  findings: z
    .array(
      z.union([
        z.strictObject({
          kind: z.enum(['boundary', 'inverse', 'value']),
          ...condition,
          operator: z.union([ordering, z.enum(['===', '!=='])]).optional(),
          replacement: ordering.optional(),
          operands: z
            .array(
              z.strictObject({
                left: scalar.optional(),
                right: scalar.optional(),
                outcome: z.boolean(),
              }),
            )
            .min(1)
            .max(4),
          cases: caseIds,
        }),
        /** The approved answers depend on this input, but the source never reads it. */
        z.strictObject({
          kind: z.literal('unused'),
          source: sourceReferenceSchema,
          input: z.string().min(1).max(160),
          cases: caseIds,
        }),
      ]),
    )
    .max(4),
  /** Limits in source that no approved case reaches exactly. */
  gaps: z
    .array(z.strictObject({ ...condition, operator: ordering, value: z.number().finite() }))
    .max(8),
  limited: z.boolean(),
});
export type CaseComparison = z.infer<typeof caseComparisonSchema>;
const jsonText = z.string().min(1).max(2048);
const delay = z.number().int().min(1).max(1000).optional();
/** One mocked endpoint. The first match in the list answers, and the last reply repeats. */
export const mockEndpointSchema = z.strictObject({
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  /** A path with optional :name segments and required query values. The origin is ignored. */
  path: z
    .string()
    .max(200)
    .regex(/^\/(?!\/)[^\s#\\'"`<>]*$/),
  /** A JSON object. The request matches when it contains these fields. */
  body: jsonText.optional(),
  replies: z
    .array(
      z.union([
        z.strictObject({
          status: z.number().int().min(200).max(599),
          body: jsonText.optional(),
          delay,
        }),
        z.strictObject({ fail: z.enum(['offline', 'timeout']), delay }),
      ]),
    )
    .min(1)
    .max(4),
  calls: z.strictObject({
    enabled: z.number().int().min(0).max(20),
    disabled: z.number().int().min(0).max(20),
  }),
});
export type MockEndpoint = z.infer<typeof mockEndpointSchema>;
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
        endpoints: z.array(mockEndpointSchema).min(1).max(6).optional(),
        /** Interactions per enabled case, and how many of them must reach the callback. */
        attempts: z.number().int().min(2).max(3).optional(),
        callbacks: z.number().int().min(1).max(3).optional(),
        /** Query retries without waiting between them. */
        retry: z.number().int().min(1).max(3).optional(),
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
    /** A long draft arrives in several messages. The browser joins the code before use. */
    part: z
      .strictObject({
        index: z.number().int().min(1).max(64),
        total: z.number().int().min(2).max(64),
      })
      .optional(),
    lines: z
      .array(z.strictObject({ id: caseId, line: z.number().int().positive() }))
      .min(1)
      .max(12),
  }),
]);
export type TestDraft = z.infer<typeof testDraftSchema>;

/** Only the approval frame for this draft can report these cases. Positions are
 * one-based and relative to the already selected source, never a supplied path. */
export type BranchGaps =
  | 'unavailable'
  | 'invalid'
  | 'unmapped'
  | { missed: { line: number; column: number }[]; omitted: number; unmapped: number };

export interface TestRunEvidence {
  passed: string[];
  failed: string[];
  /** Approved cases without a result of their own. */
  skipped: string[];
  branches: BranchGaps;
  observedAt: number;
}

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
  /** An approved test file can also be run from the Inspector. */
  runs: z.boolean().optional(),
  draft: testDraftSchema.optional(),
  graph: digest.optional(),
  comparison: caseComparisonSchema.optional(),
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
