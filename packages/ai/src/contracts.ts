import type { CodexDiagnostics } from './codex-policy.js';
import { z } from 'zod';
import { translationLanguageSchema } from '@devanalyst/core';
import type {
  DevAnalystConfig,
  AiDestination,
  CodingSelection,
  QaDraft,
  ReviewedCases,
  SourceReference,
  Finding,
  SerializedError,
  TranslationLanguage,
} from '@devanalyst/core';

export interface ExplanationRequest {
  readonly requestId: string;
  /** Deterministic AST findings, not model-authored source claims. */
  readonly evidence: readonly Finding[];
  readonly sourceHashes?: Readonly<Record<string, string>>;
  readonly depth: DevAnalystConfig['ai']['depth'];
  /** Explicitly selected public UI text; never pass form values or private DOM contents. */
  readonly uiText?: readonly { readonly id: string; readonly text: string }[];
  readonly question?: string;
  readonly signal?: AbortSignal;
}
export interface AIProvider {
  readonly id: string;
  explain(request: ExplanationRequest): Promise<readonly Finding[]>;
}
export interface ClaudeReadiness {
  readonly diagnostics?: CodexDiagnostics;
  readonly available: boolean;
  readonly version: string | null;
  readonly compatible: boolean;
  readonly authenticated: boolean | null;
  readonly nonInteractive: 'unverified' | 'ready' | 'unavailable';
  readonly error: SerializedError | null;
}
export interface ExplanationResult {
  readonly destination?: AiDestination;
  readonly requestId: string;
  readonly provider: 'claude-code' | 'codex';
  readonly language: 'vi';
  readonly findings: readonly Finding[];
  readonly citations: readonly {
    readonly findingId: string;
    readonly evidenceIds: readonly string[];
    readonly uiTextId: string | null;
  }[];
  readonly usage: {
    readonly attempts: number;
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly suppliedTokenUpperBound: number;
    readonly durationMs: number;
  };
}
export interface TranslationRequest {
  readonly requestId: string;
  /** Texts written in application source. Only `id`, `text` and `region` are transmitted. */
  readonly texts: readonly {
    readonly id: string;
    readonly text: string;
    /** Required for source texts; absent for runtime texts. */
    readonly file?: string;
    /**
     * Name of the component that shows the text, as context for the translation. Texts are given
     * in the order they appear on the screen. Only this name travels with the text.
     */
    readonly region?: string;
  }[];
  readonly sourceHashes: Readonly<Record<string, string>>;
  /** Target language; Vietnamese when omitted. */
  readonly language?: TranslationLanguage;
  /**
   * The texts were read from the running page instead of source files (opt-in
   * `translateRuntimeText`). They carry no file and so no source policy applies; they are limited
   * in number and length, and still screened for secrets.
   */
  readonly runtime?: boolean;
  readonly signal?: AbortSignal;
}
export interface TranslationResult {
  readonly destination?: AiDestination;
  readonly requestId: string;
  readonly translations: readonly { readonly id: string; readonly text: string }[];
  /** Texts that were never sent: their file is not permitted, changed, or the text looks secret. */
  readonly rejected: readonly string[];
  readonly usage: { readonly inputTokens: number; readonly outputTokens: number };
}
export interface QaDraftRequest {
  readonly facts: {
    language: QaDraft['language'];
    label: string;
    event: string;
    scenario: string;
    evidence: string;
  };
  readonly files: readonly string[];
  readonly sourceHashes: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal;
}
export interface TestNameInput extends EditSource {
  readonly language: TranslationLanguage | 'ja';
  readonly cases: ReviewedCases;
}
export interface TestNameRequest extends TestNameInput {
  readonly payload: string;
  readonly destination: AiDestination;
  readonly signal?: AbortSignal;
  readonly current: () => Promise<boolean>;
}
const title = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^\p{Cc}\p{Cf}\u2028\u2029]+$/u);
export const testNamesSchema = z.strictObject({
  suite: title,
  cases: z
    .array(z.strictObject({ id: z.string().regex(/^[RM][1-9]\d{0,5}$/), title }))
    .min(1)
    .max(12),
});
export type TestNames = z.infer<typeof testNamesSchema>;
export interface TestNamingProvider {
  nameTests(request: TestNameRequest): Promise<TestNames>;
}
export interface EditSource {
  readonly source: SourceReference;
  readonly revision: string;
  /** Only the server-resolved enclosing declaration for explicit Component context. */
  readonly role?: 'component';
}
export type EditStage = 'queued' | 'context' | 'startup' | 'provider' | 'validating' | 'retry';
export interface EditRequest extends EditSource {
  /** Additional server-granted attributes must belong to the same snapshot. */
  readonly additional?: readonly (EditSource & { targetId: string })[];
  /** Numeric errors selected in the isolated review, relative to the supplied draft. */
  readonly diagnostics?: readonly { code: number; line: number; column: number }[];
  /** Primary static attribute. */
  readonly attributeId?: string;
  /** Local progress. Provider is emitted once per spawned inference, including retries. */
  readonly onStage?: (stage: EditStage) => void;
  /** Further restrict retries to the remaining selection budget. */
  readonly maxAttempts?: number;
  readonly onRefinementBudget?: (bytes: number) => void;
  readonly progress?: (phase: 'thinking' | 'validating') => void;
  readonly coding?: Pick<CodingSelection, 'provider' | 'model' | 'effort'>;
  readonly context?: readonly EditSource[];
  /** Most recent server-validated replacement, for the same original range. */
  readonly draft?: string;
  readonly instruction: string;
  readonly signal?: AbortSignal;
}
export interface EditingProvider extends AnalysisProvider {
  /** Offsets are derived locally from the verified range. The model supplies only replacement text. */
  proposeEdit(request: EditRequest): Promise<{
    start: number;
    end: number;
    replacement: string;
    additional?: { start: number; end: number; replacement: string; targetId: string }[];
  }>;
}
export interface AnalysisProvider extends AIProvider {
  draftCase(request: QaDraftRequest): Promise<QaDraft>;
  /** Translates Japanese source texts to Vietnamese or English. Sends no code, paths or runtime values. */
  translate(request: TranslationRequest): Promise<TranslationResult>;
  /** Version/capabilities/auth status by default; probe sends only a synthetic greeting. */
  checkReadiness(options?: {
    readonly probe?: boolean;
    readonly signal?: AbortSignal;
  }): Promise<ClaudeReadiness>;
  explainDetailed(request: ExplanationRequest): Promise<ExplanationResult>;
}

export const modelResponseSchema = z.strictObject({
  language: z.literal('vi'),
  explanations: z
    .array(
      z.strictObject({
        kind: z.enum(['behavior', 'business-logic', 'translation', 'limitation']),
        text: z.string().trim().min(1).max(3000),
        confidence: z.enum(['VERIFIED', 'INFERRED', 'UNKNOWN']),
        evidenceIds: z.array(z.uuid()).max(8),
        uiTextId: z.string().min(1).max(64).nullable(),
      }),
    )
    .min(1)
    .max(20),
});
export type ModelResponse = z.infer<typeof modelResponseSchema>;
export const translationResponseSchema = z.strictObject({
  language: translationLanguageSchema,
  translations: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(16),
        text: z.string().trim().min(1).max(1500),
      }),
    )
    .min(1)
    .max(64),
});
export type TranslationResponse = z.infer<typeof translationResponseSchema>;

/** Kept for existing Claude integrations. */
export type ClaudeCodeProvider = AnalysisProvider;
