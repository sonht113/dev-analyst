import { z } from 'zod';
import { aiDestinationSchema } from './config.js';
import { evidenceSchema, sourceReferenceSchema } from './findings.js';
import { analysisStateSchema } from './preanalysis.js';
export const inspectorItemSchema = z
  .strictObject({
    id: z.uuid(),
    group: z.enum([
      'translation',
      'purpose',
      'value',
      'visibility',
      'disabled',
      'handler',
      'call',
      'api',
      'navigation',
      'state',
      'effect',
      'limitation',
    ]),
    title: z.string().max(160),
    description: z.string().max(2000),
    confidence: z.enum(['VERIFIED', 'INFERRED', 'UNKNOWN']),
    evidence: evidenceSchema.nullable(),
    trace: z.array(sourceReferenceSchema).max(8),
    analyzedAt: z.iso.datetime(),
    cacheStatus: z.enum(['miss', 'fresh', 'stale']),
  })
  .superRefine((item, context) => {
    if (item.confidence !== 'UNKNOWN' && (!item.evidence || item.cacheStatus === 'stale'))
      context.addIssue({
        code: 'custom',
        message: 'Current source evidence is required for confident inspector facts.',
      });
  });
export type InspectorItem = z.infer<typeof inspectorItemSchema>;
/** Developer-typed follow-up question; never DOM text, form values or page content. */
export const INSPECTOR_QUESTION_MAX_LENGTH = 500;
export const inspectorQuestionSchema = z
  .string()
  .trim()
  .min(1)
  .max(INSPECTOR_QUESTION_MAX_LENGTH)
  .refine(
    (value) =>
      [...value].every((character) => {
        const code = character.charCodeAt(0);
        return code === 10 || (code >= 32 && code !== 127);
      }),
    'Expected printable question text',
  );
export const inspectorUpdateSchema = z
  .strictObject({
    requestId: z.uuid(),
    elementId: z.string().regex(/^[a-f0-9]{64}$/),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    destination: aiDestinationSchema.optional(),
    lane: z.enum(['translation', 'analysis', 'ai', 'followup']),
    /** Present only on follow-up lane updates; identifies the answered question. */
    questionId: z.uuid().optional(),
    /** Short-lived capability for proposing an edit, never for approving one. */
    editKey: z.uuid().optional(),
    state: analysisStateSchema,
    cache: z.enum(['miss', 'fresh', 'stale']),
    completion: z.enum(['complete', 'partial']),
    error: z
      .string()
      .regex(/^[A-Z_]{1,64}$/)
      .nullable(),
    reset: z.boolean(),
    limited: z.boolean(),
    items: z.array(inspectorItemSchema).max(4),
    observedAt: z.iso.datetime(),
  })
  .superRefine((update, context) => {
    if (update.editKey && (update.lane !== 'analysis' || update.state !== 'READY'))
      context.addIssue({
        code: 'custom',
        message: 'Only completed analysis may grant an edit preview.',
      });
    if ((update.lane === 'followup') !== (update.questionId !== undefined))
      context.addIssue({
        code: 'custom',
        message: 'Only follow-up updates carry a question id, and they always do.',
      });
  });
export type InspectorUpdate = z.infer<typeof inspectorUpdateSchema>;
