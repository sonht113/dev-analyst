import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { z } from 'zod';
import {
  createWorkspaceAccess,
  isEditableFormWrapper,
  jsxLiteralRange,
  type WorkspaceAccess,
} from '@devanalyst/analyzer';
import {
  DevAnalystError,
  evidenceSchema,
  inspectorQuestionSchema,
  isSafeSourceContent,
  sourceReferenceSchema,
  reviewedCasesSchema,
  findingSchema,
  translationLanguageSchema,
  type DevAnalystConfig,
  type EditPreview,
  type Finding,
  type TranslationLanguage,
} from '@devanalyst/core';
import type {
  EditRequest,
  EditSource,
  ExplanationRequest,
  QaDraftRequest,
  TestNameInput,
  TranslationRequest,
} from './contracts.js';
import { aiError, claudeOptionsSchema, type Options } from './options.js';
import type { Deadline } from './process.js';
import {
  attributeContract,
  editContract,
  qaContract,
  testNamesContract,
  responseJsonSchema,
  systemPrompt,
  translationContracts,
} from './protocol.js';

const uiTextSchema = z
  .array(
    z.strictObject({
      id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
      text: z.string().trim().min(1).max(500),
    }),
  )
  .max(16);
const nodeIdSchema = z.string().regex(/^[a-f0-9]{64}$/);
const staticRelationSchema = z.object({
  kind: z.enum([
    'component',
    'value',
    'prop',
    'relationship',
    'condition',
    'visibility',
    'disabled',
    'handler',
    'call',
    'hook',
    'state',
    'navigation',
    'api',
    'side-effect',
  ]),
  targetId: nodeIdSchema.nullable().optional(),
  parent: nodeIdSchema.nullable().optional(),
  child: nodeIdSchema.nullable().optional(),
});
const conditionsSchema = z
  .array(
    z.strictObject({
      expression: z.string().min(1).max(2048),
      branch: z.enum(['truthy', 'falsy', 'nullish', 'non-nullish', 'iteration', 'unknown']),
      evidence: evidenceSchema,
    }),
  )
  .max(16);
const declarationsSchema = z.array(evidenceSchema).max(4);
/** Bounds the extra source sent with one request, on top of the findings themselves. */
const maxDeclarations = 16;
const secretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /\b(?:sk-(?:ant-|proj-)?[\w-]{16,}|gh[pousr]_[\w]{20,}|github_pat_[\w_]{20,}|AKIA[A-Z0-9]{16})\b/,
  /\bBearer\s+[a-zA-Z0-9._~+/-]{8,}/i,
  /\b(?:password|passwd|secret|credentials?|token|client[_-]?secret|private[_-]?key|api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|authorization)\b['"`]?\s*[:=]\s*(?:['"`][^'"`\r\n]{3,}['"`]|[0-9]{3,}\b)/i,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
  /[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/i,
];
export function sensitiveText(value: string): boolean {
  return secretPatterns.some((pattern) => pattern.test(value));
}
function sensitivePath(file: string): boolean {
  return (
    /(?:^|\/)(?:\.claude|\.codex|\.agents|\.aws|\.azure|\.gcloud)(?:\/|$)/i.test(file) ||
    /(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?)(?:[/._-]|$)/i.test(file) ||
    !/\.[cm]?[jt]sx?$/i.test(file)
  );
}
export function hash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
function offset(text: string, position: { line: number; column: number }): number | null {
  const lines = text.split('\n');
  const line = lines[position.line - 1];
  if (line === undefined || position.column > line.length + 1) return null;
  let result = position.column - 1;
  for (let index = 0; index < position.line - 1; index++) result += (lines[index]?.length ?? 0) + 1;
  return result;
}
export interface PreparedContext {
  readonly prompt: string;
  readonly tokenUpperBound: number;
  readonly evidence: ReadonlyMap<string, Finding>;
  readonly uiText: ReadonlyMap<string, string>;
  readonly snapshots: ReadonlyMap<string, string>;
  readonly access: WorkspaceAccess;
}
export async function prepareContext(
  options: Options,
  request: ExplanationRequest,
  deadline: Deadline,
): Promise<PreparedContext> {
  if (
    !Array.isArray(request.evidence) ||
    request.evidence.length > options.maxFindings ||
    !['shallow', 'standard', 'deep'].includes(request.depth) ||
    typeof request.requestId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(request.requestId)
  )
    throw aiError('AI_CONTEXT_REJECTED');
  const ui = uiTextSchema.safeParse(request.uiText ?? []);
  if (!ui.success || new Set(ui.data.map((item) => item.id)).size !== ui.data.length)
    throw aiError('AI_CONTEXT_REJECTED');
  const question =
    request.question ??
    'Giải thích mục đích, điều kiện hiển thị và hành vi theo bằng chứng nguồn; dịch UI tiếng Nhật sang tiếng Việt nếu có.';
  if (
    typeof question !== 'string' ||
    question.length > 2000 ||
    sensitiveText(question) ||
    ui.data.some((item) => sensitiveText(item.text))
  )
    throw aiError('AI_CONTEXT_REJECTED');
  if (!request.evidence.length && !ui.data.length) throw aiError('AI_CONTEXT_REJECTED');
  deadline.check();
  const access = await createWorkspaceAccess(options.workspaceRoot, options.source);
  const aiAccess = await createWorkspaceAccess(options.workspaceRoot, {
    include: options.ai.permittedPaths,
    exclude: options.source.exclude,
  });
  const snapshots = new Map<string, string>(),
    evidence = new Map<string, Finding>();
  const facts: Record<string, unknown>[] = [];
  const declared = new Map<string, Finding>();
  let sourceBytes = 0;
  for (const raw of request.evidence) {
    deadline.check();
    // Project only the public base contract; never serialize arbitrary extra fields/runtime values.
    if (typeof raw !== 'object' || raw === null) throw aiError('AI_CONTEXT_REJECTED');
    const parsed = findingSchema.safeParse({
      id: raw.id,
      type: raw.type,
      confidence: raw.confidence,
      explanation: raw.explanation,
      evidence: raw.evidence,
      analyzedAt: raw.analyzedAt,
      cacheStatus: raw.cacheStatus,
    });
    if (
      !parsed.success ||
      parsed.data.cacheStatus === 'stale' ||
      !parsed.data.evidence ||
      evidence.has(parsed.data.id)
    )
      throw aiError('AI_CONTEXT_REJECTED');
    const finding = parsed.data,
      reference = parsed.data.evidence.source;
    if (sensitivePath(reference.file) || !reference.start || !reference.end)
      throw aiError('AI_CONTEXT_REJECTED');
    let text = snapshots.get(reference.file);
    if (text === undefined) {
      const canonical = await aiAccess.canonicalSourcePath(
        resolve(options.workspaceRoot, reference.file),
      );
      if (snapshots.size >= options.maxFiles || !canonical || sensitivePath(canonical))
        throw aiError('AI_CONTEXT_REJECTED');
      text = await access.readSource(reference.file);
      sourceBytes += Buffer.byteLength(text);
      if (sourceBytes > options.maxSourceBytes || sensitiveText(text))
        throw aiError('AI_CONTEXT_REJECTED');
      const expected = request.sourceHashes?.[reference.file];
      if (
        typeof expected !== 'string' ||
        !/^[a-f0-9]{64}$/.test(expected) ||
        hash(text) !== expected
      )
        throw aiError('AI_CONTEXT_REJECTED');
      snapshots.set(reference.file, text);
    }
    const start = offset(text, reference.start),
      end = offset(text, reference.end);
    if (
      start === null ||
      end === null ||
      end <= start ||
      parsed.data.evidence.code.length > 2048 ||
      text.slice(start, end).slice(0, 2048).trim() !== parsed.data.evidence.code
    )
      throw aiError('AI_CONTEXT_REJECTED');
    evidence.set(finding.id, finding);
    const conditions = conditionsSchema.safeParse('conditions' in raw ? raw.conditions : []);
    if (!conditions.success) throw aiError('AI_CONTEXT_REJECTED');
    for (const condition of conditions.data) {
      const location = condition.evidence.source;
      if (location.file !== reference.file || !location.start || !location.end)
        throw aiError('AI_CONTEXT_REJECTED');
      const from = offset(text, location.start),
        to = offset(text, location.end);
      if (
        from === null ||
        to === null ||
        to <= from ||
        text.slice(from, to).slice(0, 2048).trim() !== condition.evidence.code ||
        condition.expression.trim() !== condition.evidence.code
      )
        throw aiError('AI_CONTEXT_REJECTED');
    }
    const detail =
      'detail' in raw && typeof raw.detail === 'object' && raw.detail !== null ? raw.detail : null;
    const declarations = declarationsSchema.safeParse(
      detail && 'declarations' in detail ? (detail.declarations ?? []) : [],
    );
    if (!declarations.success) throw aiError('AI_CONTEXT_REJECTED');
    for (const declaration of declarations.data) {
      const location = declaration.source;
      if (location.file !== reference.file || !location.start || !location.end)
        throw aiError('AI_CONTEXT_REJECTED');
      const from = offset(text, location.start),
        to = offset(text, location.end);
      if (
        from === null ||
        to === null ||
        to <= from ||
        text.slice(from, to).slice(0, 2048).trim() !== declaration.code
      )
        throw aiError('AI_CONTEXT_REJECTED');
      const key = `${location.file}:${from}:${to}`;
      if (!declared.has(key) && declared.size < maxDeclarations)
        declared.set(key, {
          id: randomUUID(),
          type: 'explanation',
          confidence: 'VERIFIED',
          explanation: 'Lexical declaration of an identifier used by the selected source.',
          evidence: declaration,
          analyzedAt: finding.analyzedAt,
          cacheStatus: finding.cacheStatus,
        });
    }
    const relation = detail ? staticRelationSchema.safeParse(detail) : null;
    const subject = 'subjectId' in raw ? nodeIdSchema.safeParse(raw.subjectId) : null;
    if ((relation && !relation.success) || (subject && !subject.success))
      throw aiError('AI_CONTEXT_REJECTED');
    facts.push({
      id: finding.id,
      type: finding.type,
      confidence: finding.confidence,
      execution: 'not-evaluated',
      source: reference,
      code: finding.evidence?.code,
      subjectId: subject?.success ? subject.data : null,
      relation: relation?.success ? relation.data : null,
      conditions: conditions.data,
    });
  }
  const payload = {
    language: 'vi',
    depth: request.depth,
    question,
    deterministicFindings: facts,
    uiText: ui.data,
  };
  const fits = (candidate: string): boolean => {
    const bound = Buffer.byteLength(candidate + systemPrompt + responseJsonSchema);
    return (
      Buffer.byteLength(candidate) <= options.maxContextBytes &&
      bound <= options.maxInputTokens &&
      bound + options.maxOutputTokens <= options.maxTotalTokens
    );
  };
  // Declarations are citable facts, but they never push an otherwise valid request over budget.
  for (const finding of declared.values()) {
    facts.push({
      id: finding.id,
      type: 'declaration',
      confidence: finding.confidence,
      execution: 'not-evaluated',
      source: finding.evidence?.source,
      code: finding.evidence?.code,
    });
    if (!fits(JSON.stringify(payload))) {
      facts.pop();
      break;
    }
    evidence.set(finding.id, finding);
  }
  const prompt = JSON.stringify(payload);
  const contextBytes = Buffer.byteLength(prompt);
  // Conservative byte-based ceiling for caller-supplied content, NOT a tokenizer or the CLI's hidden overhead.
  const tokenUpperBound = Buffer.byteLength(prompt + systemPrompt + responseJsonSchema);
  if (
    contextBytes > options.maxContextBytes ||
    tokenUpperBound > options.maxInputTokens ||
    tokenUpperBound + options.maxOutputTokens > options.maxTotalTokens
  )
    throw aiError('AI_BUDGET_EXCEEDED');
  deadline.check();
  return {
    prompt,
    tokenUpperBound,
    evidence,
    snapshots,
    access,
    uiText: new Map(ui.data.map((item) => [item.id, item.text])),
  };
}
export interface PreparedTranslation {
  readonly prompt: string;
  readonly contract: (typeof translationContracts)[TranslationLanguage];
  readonly tokenUpperBound: number;
  /** Short transport ids, so neither digests nor paths are transmitted. */
  readonly sent: ReadonlyMap<
    string,
    { readonly id: string; readonly text: string; readonly region?: string }
  >;
  readonly rejected: readonly string[];
  readonly snapshots: ReadonlyMap<string, string>;
  readonly access: WorkspaceAccess;
}
const translationTextsSchema = z
  .array(
    z.strictObject({
      id: z.string().min(1).max(128),
      text: z.string().trim().min(1).max(500),
      file: z.string().min(1).max(1024).optional(),
      /** A component name: letters, digits and the separators of a qualified name. */
      region: z
        .string()
        .max(80)
        .regex(/^[\p{L}\p{N}_$.-]+$/u)
        .optional(),
    }),
  )
  .min(1)
  .max(64);
/** Applies the same source and consent policy as explanations, then keeps only the texts. */
export async function prepareTranslation(
  options: Options,
  request: TranslationRequest,
  deadline: Deadline,
): Promise<PreparedTranslation> {
  const runtime = request.runtime === true;
  const texts = translationTextsSchema.safeParse(request.texts),
    language = translationLanguageSchema.default('vi').safeParse(request.language);
  if (
    !texts.success ||
    !language.success ||
    typeof request.requestId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(request.requestId) ||
    new Set(texts.data.map((item) => item.id)).size !== texts.data.length ||
    // Source texts need their file for the source policy; runtime texts have none and are bounded.
    texts.data.some((item) =>
      runtime ? item.file !== undefined || item.text.length > 200 : item.file === undefined,
    ) ||
    (runtime && texts.data.length > 40)
  )
    throw aiError('AI_CONTEXT_REJECTED');
  deadline.check();
  const access = await createWorkspaceAccess(options.workspaceRoot, options.source);
  const aiAccess = await createWorkspaceAccess(options.workspaceRoot, {
    include: options.ai.permittedPaths,
    exclude: options.source.exclude,
  });
  const snapshots = new Map<string, string>(),
    permitted = new Map<string, boolean>();
  async function permit(file: string): Promise<boolean> {
    const known = permitted.get(file);
    if (known !== undefined) return known;
    deadline.check();
    let allowed = false;
    try {
      const canonical = await aiAccess.canonicalSourcePath(resolve(options.workspaceRoot, file));
      if (canonical && !sensitivePath(file) && !sensitivePath(canonical)) {
        const source = await access.readSource(file);
        allowed = hash(source) === request.sourceHashes[file];
        if (allowed) snapshots.set(file, source);
      }
    } catch {
      allowed = false;
    }
    permitted.set(file, allowed);
    return allowed;
  }
  const sent = new Map<string, { id: string; text: string; region?: string }>(),
    rejected: string[] = [];
  for (const item of texts.data) {
    if (sensitiveText(item.text) || (!runtime && !(await permit(item.file ?? ''))))
      rejected.push(item.id);
    else
      sent.set(`t${sent.size + 1}`, {
        id: item.id,
        text: item.text,
        // A name that looks like a secret is dropped; the text is still translated.
        ...(item.region && !sensitiveText(item.region) ? { region: item.region } : {}),
      });
  }
  const prompt = JSON.stringify({
    from: 'ja',
    to: language.data,
    texts: [...sent].map(([id, item]) => ({
      id,
      text: item.text,
      ...(item.region ? { region: item.region } : {}),
    })),
  });
  const contract = translationContracts[language.data];
  const tokenUpperBound = Buffer.byteLength(prompt + contract.systemPrompt + contract.jsonSchema);
  if (
    Buffer.byteLength(prompt) > options.maxContextBytes ||
    tokenUpperBound > options.maxInputTokens ||
    tokenUpperBound + options.maxOutputTokens > options.maxTotalTokens
  )
    throw aiError('AI_BUDGET_EXCEEDED');
  return { prompt, contract, tokenUpperBound, sent, rejected, snapshots, access };
}
/** Only the bounded case facts leave Node. Derived expressions can originate in imports. */
export async function prepareCase(options: Options, request: QaDraftRequest, deadline: Deadline) {
  const facts = z
    .strictObject({
      language: z.enum(['en', 'ja', 'vi']),
      label: z.string().min(1).max(160),
      event: z.string().max(160),
      scenario: z.string().min(1).max(500),
      evidence: z.string().max(6000),
    })
    .safeParse(request.facts);
  const files = z
    .array(z.string().min(1).max(1024))
    .min(1)
    .max(options.maxFiles)
    .safeParse(request.files);
  if (
    !facts.success ||
    !files.success ||
    !request.sourceHashes ||
    Object.values(facts.data).some(sensitiveText)
  )
    throw aiError('AI_CONTEXT_REJECTED');
  const prompt = JSON.stringify({ qaCase: facts.data });
  const tokenUpperBound = Buffer.byteLength(
    prompt + qaContract.systemPrompt + qaContract.jsonSchema,
  );
  if (
    Buffer.byteLength(prompt) > options.maxContextBytes ||
    tokenUpperBound > options.maxInputTokens ||
    tokenUpperBound + options.maxOutputTokens > options.maxTotalTokens
  )
    throw aiError('AI_BUDGET_EXCEEDED');
  const access = await createWorkspaceAccess(options.workspaceRoot, options.source);
  const aiAccess = await createWorkspaceAccess(options.workspaceRoot, {
    include: options.ai.permittedPaths,
    exclude: options.source.exclude,
  });
  const snapshots = new Map<string, string>();
  const origins = new Set([
    ...files.data,
    ...Object.keys(request.sourceHashes).filter((file) => /\.[cm]?[jt]sx?$/i.test(file)),
  ]);
  if (origins.size > 128) throw aiError('AI_BUDGET_EXCEEDED');
  let bytes = 0;
  for (const file of origins) {
    deadline.check();
    const path = resolve(options.workspaceRoot, file);
    const canonical = await aiAccess.canonicalSourcePath(path);
    if (
      !canonical ||
      sensitivePath(canonical) ||
      sensitivePath(file) ||
      canonical !== (await access.canonicalSourcePath(path))
    )
      throw aiError('AI_CONTEXT_REJECTED');
    if (!files.data.includes(file)) continue;
    const text = await access.readSource(file);
    if (hash(text) !== request.sourceHashes[file]) throw aiError('SOURCE_CHANGED');
    bytes += Buffer.byteLength(text);
    if (bytes > options.maxSourceBytes) throw aiError('AI_BUDGET_EXCEEDED');
    snapshots.set(file, text);
  }
  return { prompt, tokenUpperBound, access, snapshots };
}

export async function verifySnapshots(
  context: Pick<PreparedContext, 'snapshots' | 'access'>,
  deadline: Deadline,
): Promise<void> {
  for (const [file, text] of context.snapshots) {
    deadline.check();
    if (hash(await context.access.readSource(file)) !== hash(text)) throw aiError('SOURCE_CHANGED');
  }
}

interface SourcePolicy {
  workspaceRoot: string;
  source: DevAnalystConfig['source'];
  ai: DevAnalystConfig['ai'];
}
async function sourceReader(options: SourcePolicy, local = false) {
  if (local ? !options.source.editLiterals : !options.ai.enabled)
    throw aiError('AI_CONTEXT_REJECTED');
  const snapshots = new Map<string, string>();
  const access = await createWorkspaceAccess(options.workspaceRoot, options.source);
  const allowed = local
    ? access
    : await createWorkspaceAccess(options.workspaceRoot, {
        include: options.ai.permittedPaths,
        exclude: options.source.exclude,
      });
  async function read(request: EditSource, scope?: 'target' | 'component') {
    const source = sourceReferenceSchema.safeParse(request?.source);
    if (
      !source.success ||
      !source.data.start ||
      !source.data.end ||
      sensitivePath(source.data.file)
    )
      throw aiError('AI_CONTEXT_REJECTED');
    const { file, start, end } = source.data;
    let text = snapshots.get(file);
    if (text === undefined) {
      if (
        snapshots.size >= 8 ||
        (await allowed.canonicalSourcePath(resolve(options.workspaceRoot, file))) !== file
      )
        throw aiError('AI_CONTEXT_REJECTED');
      text = await access.readSource(file);
      snapshots.set(file, text);
    }
    if (hash(text) !== request.revision) throw aiError('SOURCE_CHANGED');
    const from = offset(text, start),
      to = offset(text, end);
    if (
      from === null ||
      to === null ||
      from >= to ||
      to - from > 8192 ||
      /[\r](?!\n)|[\u2028\u2029\ufffd\0]/u.test(text)
    )
      throw aiError('AI_CONTEXT_REJECTED');
    const fragment = text.slice(from, to);
    if (
      sensitiveText(fragment) ||
      sensitiveText(text) ||
      !fragment.trim() ||
      !isSafeSourceContent(fragment) ||
      /<\s*script\b|\bcontentEditable\b/i.test(fragment) ||
      (/<\s*(?:input|select|option|textarea)\b/i.test(fragment) &&
        (!scope || !isEditableFormWrapper(fragment, scope)))
    )
      throw aiError('AI_CONTEXT_REJECTED');

    return { fragment, start: from, end: to };
  }
  return { access, snapshots, read };
}

/** Preview and dispatch derive the identical payload from a freshly verified range. */
export async function prepareTestNames(options: Options, request: TestNameInput) {
  if (!options.ai.enabled || !options.ai.generateTests) throw aiError('AI_DISABLED');
  const rows = reviewedCasesSchema.safeParse(request.cases);
  if (
    !rows.success ||
    !['en', 'vi', 'ja'].includes(request.language) ||
    /\.(?:test|spec)\.[jt]sx?$/i.test(request.source.file)
  )
    throw aiError('AI_CONTEXT_REJECTED');
  const { read, snapshots, access } = await sourceReader(options);
  const { fragment } = await read(request);
  if (fragment.length > 4096 || /['"]use server['"]|\bserver-only\b/.test(fragment))
    throw aiError('AI_CONTEXT_REJECTED');
  const cases = rows.data.map(({ id, input, expected }) => {
    let args: unknown, result: unknown;
    try {
      args = JSON.parse(input);
      result = JSON.parse(expected);
    } catch {
      throw aiError('AI_CONTEXT_REJECTED');
    }
    let remaining = 128;
    function valid(v: unknown, depth = 0): boolean {
      if (depth > 8 || --remaining < 0) return false;
      if (v === null || typeof v === 'boolean' || Number.isFinite(v)) return true;
      if (typeof v === 'string') return v.length <= 160 && !sensitiveText(v);
      if (!v || typeof v !== 'object') return false;
      if (Array.isArray(v)) return v.length <= 32 && v.every((x) => valid(x, depth + 1));
      return Object.entries(v).every(
        ([key, value]) =>
          /^[a-zA-Z_$][\w$]{0,63}$/.test(key) &&
          !/password|passwd|secret|token|credential|authorization|api_?key|private_?key|__proto__|^constructor$|^prototype$/i.test(
            key,
          ) &&
          valid(value, depth + 1),
      );
    }
    if (!Array.isArray(args) || !valid(result)) throw aiError('AI_CONTEXT_REJECTED');
    return { id, args, expected: result };
  });
  const prompt = JSON.stringify({
    unitTests: { language: request.language, declaration: fragment, cases },
  });
  if (
    sensitiveText(prompt) ||
    !isSafeSourceContent(prompt) ||
    /[a-z]:[\\/]|\/(?:home|Users|private|var|tmp|etc)\/|\\\\\\\\|[\w.+-]+@[\w.-]+\.\w+/i.test(
      prompt,
    )
  )
    throw aiError('AI_CONTEXT_REJECTED');
  const tokenUpperBound = Buffer.byteLength(
    prompt + testNamesContract.systemPrompt + testNamesContract.jsonSchema,
  );
  if (
    Buffer.byteLength(prompt) > options.maxContextBytes ||
    tokenUpperBound > options.maxInputTokens ||
    tokenUpperBound + options.maxOutputTokens > options.maxTotalTokens
  )
    throw aiError('AI_BUDGET_EXCEEDED');
  return { access, snapshots, prompt, tokenUpperBound };
}
export async function previewTestNames(options: SourcePolicy, request: TestNameInput) {
  return (await prepareTestNames(claudeOptionsSchema.parse(options), request)).prompt;
}

async function editReader(options: SourcePolicy) {
  if (!options.ai.editSource) throw aiError('AI_CONTEXT_REJECTED');
  return sourceReader(options);
}

/** Optional AST ranges. The normal explanation provider independently verifies every excerpt. */
export async function selectedSourceEvidence(
  options: SourcePolicy,
  sources: readonly EditSource[],
  signal: AbortSignal,
): Promise<Finding[]> {
  const reader = await sourceReader(options);
  const findings: Finding[] = [];
  let bytes = 0;
  for (const [index, item] of sources.slice(0, 64).entries()) {
    if (signal.aborted) throw aiError('CANCELLED');
    if (findings.length >= 22) break;
    try {
      const { fragment } = await reader.read(item);
      const code = fragment.trim();
      const size = Buffer.byteLength(JSON.stringify({ source: item.source, code })) + 200;
      if (
        fragment.length > 2048 ||
        bytes + size > 9700 ||
        [...reader.snapshots.values()].reduce((sum, text) => sum + Buffer.byteLength(text), 0) >
          65536
      ) {
        if (!index) return [];
        continue;
      }
      bytes += size;
      // Request-local UUIDs keep long multi-file citation lists easy to reproduce exactly.
      const id = '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0');
      findings.push({
        id,
        type: 'explanation',
        confidence: 'INFERRED',
        evidence: { source: item.source, code },
        analyzedAt: new Date().toISOString(),
        cacheStatus: 'miss',
        explanation: 'Static context for the selected action.',
      });
    } catch (error) {
      if (
        !(error instanceof DevAnalystError) ||
        !['WORKSPACE_ACCESS_DENIED', 'AI_CONTEXT_REJECTED', 'SOURCE_TOO_LARGE'].includes(error.code)
      )
        throw error;
      if (!index) return [];
    }
  }
  return findings;
}

// Reuse the exact source policy before offering a new edit range in the inspector.
export async function eligibleEditSources(
  options: SourcePolicy,
  sources: readonly EditSource[],
  signal: AbortSignal,
) {
  const reader = await editReader(options);
  return eligibleRanges(reader, sources, signal);
}
export async function eligibleLocalLiterals(
  options: SourcePolicy,
  sources: readonly EditSource[],
  signal: AbortSignal,
) {
  return eligibleRanges(await sourceReader(options, true), sources, signal);
}
async function eligibleRanges(
  reader: Awaited<ReturnType<typeof sourceReader>>,
  sources: readonly EditSource[],
  signal: AbortSignal,
) {
  const eligible = new Set<EditSource>();
  for (const item of sources.slice(0, 12)) {
    if (signal.aborted) throw aiError('CANCELLED');
    try {
      const { fragment } = await reader.read(item, 'target');
      if (/\bdata-(?:devanalyst-)?private\b/.test(fragment)) continue;
      eligible.add(item);
    } catch (error) {
      if (
        !(error instanceof DevAnalystError) ||
        !['WORKSPACE_ACCESS_DENIED', 'AI_CONTEXT_REJECTED', 'SOURCE_TOO_LARGE'].includes(error.code)
      )
        throw error;
    }
  }
  return eligible;
}

// The analyzer granted exactly one JSX text node or quoted attribute. A changed
// revision invalidates that proof. Never interpret the submitted value as source.
export function replaceLiteral(range: ReturnType<typeof jsxLiteralRange>, value: string) {
  if (!range) throw aiError('AI_CONTEXT_REJECTED');
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 500 ||
    /[\p{Cc}\p{Cf}\u2028\u2029\ud800-\udfff]/u.test(value) ||
    sensitiveText(value) ||
    !isSafeSourceContent(value)
  )
    throw aiError('AI_INVALID_OUTPUT');
  const encoded = value.replace(/[&<>{}"']/g, (char) => '&#' + char.charCodeAt(0) + ';');
  return range.prefix + encoded + range.suffix;
}

export async function previewLocalLiteral(
  options: SourcePolicy,
  item: EditSource,
  signal: AbortSignal,
) {
  const { fragment } = await (await sourceReader(options, true)).read(item, 'target');
  if (signal.aborted) throw aiError('CANCELLED');
  return { snippets: [{ index: 0, source: item.source, code: fragment }], limited: false };
}
export async function prepareLocalEdit(
  options: SourcePolicy,
  item: EditSource,
  kind: 'text' | 'attribute',
  value: string,
  signal: AbortSignal,
) {
  const reader = await sourceReader(options, true);
  const { start, end } = await reader.read(item, 'target');
  if (signal.aborted) throw aiError('CANCELLED');
  const file = item.source.file;
  const range = jsxLiteralRange(file, reader.snapshots.get(file) ?? '', start, end, kind);
  return { start, end, replacement: replaceLiteral(range, value) };
}
const attributeOverhead = Buffer.byteLength(
  attributeContract.systemPrompt + attributeContract.jsonSchema,
);
const editOverhead = Buffer.byteLength(editContract.systemPrompt + editContract.jsonSchema);
function promptLimit(
  options: Pick<
    Options,
    'maxContextBytes' | 'maxInputTokens' | 'maxOutputTokens' | 'maxTotalTokens'
  >,
  overhead = editOverhead,
) {
  return Math.min(
    options.maxContextBytes,
    options.maxInputTokens - overhead,
    options.maxTotalTokens - options.maxOutputTokens - overhead,
  );
}
// The inspector uses the default coding provider limits on both routes.
const defaults = claudeOptionsSchema.shape;
const defaultLimits = {
  maxContextBytes: defaults.maxContextBytes.parse(undefined),
  maxInputTokens: defaults.maxInputTokens.parse(undefined),
  maxOutputTokens: defaults.maxOutputTokens.parse(undefined),
  maxTotalTokens: defaults.maxTotalTokens.parse(undefined),
};
const editPromptBytes = promptLimit(defaultLimits);
const attributeBytes = promptLimit(defaultLimits, attributeOverhead);

/** Preview and inference run the same disclosure checks. Ignore only optional, ineligible ranges. */
export async function previewEditSources(
  options: SourcePolicy,
  sources: readonly EditSource[],
  signal: AbortSignal,
) {
  const reader = await editReader(options);
  const snippets: EditPreview['snippets'] = [];
  let limited = false;
  let bytes = 0;
  for (const [index, item] of sources.slice(0, 25).entries()) {
    if (signal.aborted) throw aiError('CANCELLED');
    try {
      const { fragment } = await reader.read(item, index === 0 ? 'target' : item.role);
      const size = Buffer.byteLength(JSON.stringify(fragment));
      if (bytes + size > 11500 || snippets.length >= 13) {
        if (!index) throw aiError('AI_BUDGET_EXCEEDED');
        limited = true;
        continue;
      }
      bytes += size;
      snippets.push({ index, source: item.source, code: fragment });
    } catch (error) {
      if (
        !index ||
        !(error instanceof DevAnalystError) ||
        !['WORKSPACE_ACCESS_DENIED', 'AI_CONTEXT_REJECTED', 'SOURCE_TOO_LARGE'].includes(error.code)
      )
        throw error;
      limited = true;
    }
  }
  if (signal.aborted) throw aiError('CANCELLED');
  return {
    snippets,
    limited: limited || sources.length > 25,
    attributeBytes,
    promptBytes: editPromptBytes,
  };
}

const selectedIssues = z
  .array(
    z.strictObject({
      code: z.number().int().positive().max(999999),
      line: z.number().int().positive().max(8193),
      column: z.number().int().positive().max(8193),
    }),
  )
  .min(1)
  .max(4);
/** Resolve all source ranges again for every submission, including the selected context. */
export async function prepareEdit(options: Options, request: EditRequest, deadline: Deadline) {
  deadline.check();
  const instruction = inspectorQuestionSchema.safeParse(request?.instruction);
  if (
    !instruction.success ||
    (request.draft !== undefined &&
      (typeof request.draft !== 'string' ||
        !request.draft.trim() ||
        request.draft.length > 8192 ||
        sensitiveText(request.draft) ||
        !isSafeSourceContent(request.draft) ||
        /[\ud800-\udfff]/u.test(request.draft))) ||
    sensitiveText(instruction.data) ||
    !isSafeSourceContent(instruction.data) ||
    (request.context && (!Array.isArray(request.context) || request.context.length > 12))
  )
    throw aiError('AI_CONTEXT_REJECTED');
  const { read, access, snapshots } = await editReader(options);
  const { fragment, start, end } = await read(request, 'target');
  const attribute = request.attributeId;
  const diagnostics = selectedIssues.optional().safeParse(request.diagnostics);
  if (
    !diagnostics.success ||
    (diagnostics.data && !request.draft) ||
    (request.additional !== undefined &&
      (!attribute ||
        !Array.isArray(request.additional) ||
        !request.additional.length ||
        request.additional.length > 3))
  )
    throw aiError('AI_CONTEXT_REJECTED');
  const targets: {
    file: string;
    targetId: string;
    fragment: string;
    start: number;
    end: number;
    range: NonNullable<ReturnType<typeof jsxLiteralRange>>;
  }[] = [];
  if (attribute !== undefined) {
    if (
      typeof attribute !== 'string' ||
      !/^scope-\d{1,2}$/.test(attribute) ||
      request.draft !== undefined
    )
      throw aiError('AI_CONTEXT_REJECTED');
    for (const item of [{ ...request, targetId: attribute }, ...(request.additional ?? [])]) {
      deadline.check();
      if (
        !item ||
        typeof item.targetId !== 'string' ||
        !/^scope-\d{1,2}$/.test(item.targetId) ||
        !item.source ||
        (item.source.file === request.source.file && item.revision !== request.revision)
      )
        throw aiError('AI_CONTEXT_REJECTED');
      const file = item.source.file;
      if (new Set([...targets.map((t) => t.file), file]).size > 2)
        throw aiError('AI_CONTEXT_REJECTED');
      const part = await read(item, 'target');
      if (
        targets.some(
          (t) =>
            t.targetId === item.targetId ||
            (t.file === file && part.start < t.end && part.end > t.start),
        )
      )
        throw aiError('AI_CONTEXT_REJECTED');
      const range = jsxLiteralRange(
        file,
        snapshots.get(file) ?? '',
        part.start,
        part.end,
        'attribute',
      );
      if (!range) throw aiError('AI_CONTEXT_REJECTED');
      targets.push({ file, targetId: item.targetId, ...part, range });
    }
  }
  const context: string[] = [];
  for (const item of request.context ?? []) {
    deadline.check();
    context.push((await read(item, item.role)).fragment);
  }
  if (snapshots.size > options.maxFiles) throw aiError('AI_BUDGET_EXCEEDED');
  const prompt = JSON.stringify({
    instruction: instruction.data,
    ...(attribute ? { targetId: attribute } : {}),
    ...(targets.length > 1
      ? { additional: targets.slice(1).map(({ targetId, fragment }) => ({ targetId, fragment })) }
      : {}),
    ...(diagnostics.data ? { diagnostics: diagnostics.data } : {}),
    ...(request.draft !== undefined ? { draft: request.draft } : {}),
    fragment,
    ...(context.length ? { context } : {}),
  });
  const overhead = attribute ? attributeOverhead : editOverhead;
  const tokenUpperBound = Buffer.byteLength(prompt) + overhead;
  const limit = promptLimit(options, overhead);
  if (
    Buffer.byteLength(
      fragment +
        targets
          .slice(1)
          .map((item) => item.fragment)
          .join('') +
        (request.draft ?? '') +
        context.join(''),
    ) > options.maxSourceBytes ||
    Buffer.byteLength(prompt) > limit
  )
    throw aiError('AI_BUDGET_EXCEEDED');
  // Remaining bytes for escaped instruction and draft contents (quotes included).
  request.onRefinementBudget?.(
    limit -
      Buffer.byteLength(
        JSON.stringify({
          instruction: '',
          draft: '',
          fragment,
          ...(context.length ? { context } : {}),
        }),
      ) +
      4,
  );
  return {
    prompt,
    tokenUpperBound,
    snapshots,
    access,
    targets,
    start,
    end,
  };
}
