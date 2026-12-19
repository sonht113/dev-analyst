import { z } from 'zod';
import { claudeModelSchema } from './config.js';
import { sourceReferenceSchema } from './findings.js';

export const editContextSchema = z.enum(['selection', 'component', 'related']);
export type EditContext = z.infer<typeof editContextSchema>;
export const codingSelectionSchema = z.strictObject({
  provider: z.enum(['claude', 'codex']),
  model: claudeModelSchema,
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']),
  context: editContextSchema,
  // Index zero is always the required edit target.
  include: z.array(z.number().int().min(1).max(24)).max(12),
});
export type CodingSelection = z.infer<typeof codingSelectionSchema>;
export interface CodingModel {
  provider: CodingSelection['provider'];
  model: string;
  efforts: readonly CodingSelection['effort'][];
}
export interface CodingMenu {
  project: string;
  models: readonly CodingModel[];
  effort: CodingSelection['effort'];
}
const editOptionSchema = z.strictObject({
  id: z.string().regex(/^scope-\d{1,2}$/),
  kind: z.enum(['prop', 'text', 'usage', 'component', 'handler']),
  name: z.string().max(160),
  source: sourceReferenceSchema,
  inferred: z.boolean(),
});
export type EditOption = z.infer<typeof editOptionSchema>;
export const editPreviewSchema = z.strictObject({
  id: z.uuid(),
  targets: z.array(editOptionSchema).max(12).optional(),
  snippets: z
    .array(
      z.strictObject({
        index: z.number().int().min(0).max(24),
        source: sourceReferenceSchema,
        code: z.string().min(1).max(8192),
      }),
    )
    .max(13),
  limited: z.boolean(),
  error: z.enum(['unavailable', 'limit', 'restricted']).nullable(),
});
export type EditPreview = z.infer<typeof editPreviewSchema>;
