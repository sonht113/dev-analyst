import { z } from 'zod';
import {
  caseComparisonIntentSchema,
  partialReasonSchema,
  testReportSchema,
  testDraftIntentSchema,
} from './test-targets.js';
import { aiDestinationSchema, workspacePathSchema } from './config.js';
import { sourcePositionSchema, sourceReferenceSchema, type SourceReference } from './findings.js';

/**
 * What one component does, derived from source only: its texts, children, data origin, conditions
 * and actions. Nothing here is a runtime value, and nothing claims that a path was executed.
 */
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const label = z.string().max(160);
const code = z.string().max(320);
const errorCode = z
  .string()
  .regex(/^[A-Z_]{1,64}$/)
  .nullable();

/** Names a component by its declaration, exactly as compile-time mapping reports it. */
export const componentReferenceSchema = z.strictObject({
  name: z.string().min(1).max(160),
  file: workspacePathSchema,
  start: sourcePositionSchema,
});
export type ComponentReference = z.infer<typeof componentReferenceSchema>;

/** Source that supplies, changes or hides a part of a request address. */
export const requestNoteSchema = z.strictObject({
  kind: z.enum([
    'argument',
    'environment',
    'override',
    'defaults',
    'rewrite',
    'interceptor',
    'client',
    'options',
    'dynamic',
  ]),
  source: sourceReferenceSchema,
});
export type RequestNote = z.infer<typeof requestNoteSchema>;
/**
 * How far the read source supports the method and address. `VERIFIED` needs no assumption about an
 * argument, a setting or an interceptor. It never means that the request was sent or succeeded.
 */
const requestEvidence = {
  status: z.enum(['VERIFIED', 'INFERRED', 'UNKNOWN']).optional(),
  notes: z.array(requestNoteSchema).max(4).optional(),
};

export const componentApiSchema = z.strictObject({
  inferred: z.literal(true).optional(),
  ...requestEvidence,
  method: z.string().max(16).nullable(),
  /** Source literal, or the source expression when the endpoint is computed. */
  endpoint: code,
  /** Declared response type, never a response value. */
  response: code.nullable(),
  source: sourceReferenceSchema,
});
export type ComponentApi = z.infer<typeof componentApiSchema>;

export const componentTextSchema = z.strictObject({
  kind: z.literal('text'),
  /** SHA-256 of `text`; joins a text to its prepared translation. */
  id: digest,
  /** Literal source text. Expressions are kept as `{name}` placeholders. */
  text: z.string().min(1).max(500),
  /** Component that shows the text: the described one or one of its descendants. */
  component: label,
  source: sourceReferenceSchema,
});
export type ComponentText = z.infer<typeof componentTextSchema>;

const relation = z.strictObject({
  type: z.enum(['always', 'when', 'unless', 'each']),
  expression: code.nullable(),
});
export type ComponentRelation = z.infer<typeof relation>;

export const componentNodeSchema = z.strictObject({
  kind: z.literal('node'),
  depth: z.number().int().min(0).max(8),
  name: label,
  count: z.number().int().min(1).max(999),
  relation,
  /** Null for components without analyzable source, such as library components. */
  reference: componentReferenceSchema.nullable(),
});
export type ComponentNode = z.infer<typeof componentNodeSchema>;

export const componentStepSchema = z.strictObject({
  type: z.enum([
    'prop',
    'item',
    'derived',
    'state',
    'initial',
    'hook',
    'context',
    'call',
    'constant',
    'input',
    'unknown',
  ]),
  name: label,
  /** Component or function that holds this step. */
  owner: label.nullable(),
  code: code.nullable(),
  source: sourceReferenceSchema.nullable(),
});
export type ComponentStep = z.infer<typeof componentStepSchema>;

export const componentDataSchema = z.strictObject({
  kind: z.literal('data'),
  name: label,
  steps: z.array(componentStepSchema).max(10),
  apis: z.array(componentApiSchema).max(4),
  /** Source calls that change the originating state, other than API results. */
  updates: z.array(componentStepSchema).max(4),
});
export type ComponentData = z.infer<typeof componentDataSchema>;

/** Alternatives from source, matched locally against the mapped control at this JSX position. */
const dynamicLabelSchema = z.strictObject({
  start: sourcePositionSchema,
  choices: z.array(z.string().min(1).max(80)).min(1).max(8),
});

export const componentConditionSchema = z.strictObject({
  kind: z.literal('condition'),
  effect: z.enum(['component', 'part', 'text', 'disabled', 'filter']),
  /** What the condition controls; empty for the component itself. */
  target: label,
  dynamicLabel: dynamicLabelSchema.optional(),
  branch: z.enum(['when', 'unless']),
  expression: code,
  /**
   * The expression as a list, after following negations, props and local constants to a single
   * `&&` or `||`. With `negated`, the effect applies when the list does not hold.
   */
  parts: z
    .strictObject({
      operator: z.enum(['all', 'any']),
      negated: z.boolean(),
      items: z.array(code).min(2).max(8),
    })
    .nullable(),
  /** Declarations that explain names used by the expression. */
  notes: z.array(code).max(3),
  source: sourceReferenceSchema,
});
export type ComponentCondition = z.infer<typeof componentConditionSchema>;

export const componentEffectSchema = z.strictObject({
  /** A matching provider in the bounded graph may differ from the mounted provider. */
  inferred: z.literal(true).optional(),
  /** Static memo dependencies, independent of whether a render occurred. */
  derived: z
    .array(z.strictObject({ name: label, source: sourceReferenceSchema }))
    .max(3)
    .optional(),
  type: z.enum(['api', 'state', 'navigation', 'side-effect', 'call', 'unknown']),
  text: code,
  /** Present on requests only. */
  ...requestEvidence,
  /** Requests with the same number start without waiting for each other. */
  batch: z.number().int().min(0).max(11).optional(),
  /** Separate calls in that batch that source describes identically. */
  times: z.number().int().min(2).max(24).optional(),
  /** Bounded source expression for inline inspection of a flow step. */
  code: code.optional(),
  /** Component or function whose source performs the effect. */
  owner: label.nullable(),
  when: code.nullable(),
  /**
   * Position in the handler's source: at once, after something it waits for, in an error branch,
   * or on both outcomes. Source order only; it does not claim that a path was executed.
   */
  moment: z.enum(['start', 'after', 'error', 'always']),
  response: code.nullable(),
  /** Source of the request body, query parameters or mutation variables; never a runtime value. */
  payload: code.nullable().default(null),
  /** Screen that a navigation opens, when a route in the workspace matches its destination. */
  goesTo: label.nullable().default(null),
  /** Components whose rendering depends on the changed state. */
  stateKey: digest.optional(),
  via: z
    .array(z.strictObject({ name: label, source: sourceReferenceSchema }))
    .max(8)
    .optional(),
  affects: z.array(label).max(4),
  source: sourceReferenceSchema,
});
export type ComponentEffect = z.infer<typeof componentEffectSchema>;

export const componentActionSchema = z.strictObject({
  kind: z.literal('action'),
  event: label,
  /** Element tag, or the dependency list for an effect hook. */
  target: label,
  label: label.nullable(),
  dynamicLabel: dynamicLabelSchema.optional(),
  handler: code,
  /** Guards shared by every effect; each effect's own `when` adds to them. */
  when: code.nullable(),
  effects: z.array(componentEffectSchema).max(12),
  limited: z.boolean(),
  source: sourceReferenceSchema,
});
export type ComponentAction = z.infer<typeof componentActionSchema>;

const gateSchema = z.strictObject({
  expression: code,
  source: sourceReferenceSchema,
  notes: z.array(code).max(3),
  stateKey: digest.optional(),
});
// Zero-based UTF-16 positions relative to the delivered opening or snippet. A
// candidate is disclosed only when a prop needs an explicit call-site choice.
const linkSchema = z.strictObject({
  row: z.number().int().min(0).max(262144),
  column: z.number().int().min(0).max(262144),
  length: z.number().int().positive().max(160),
  index: z.number().int().min(0).max(511),
  kind: z.enum(['local', 'function', 'import', 'prop']),
  candidate: sourceReferenceSchema.optional(),
});
export type SourceLink = z.infer<typeof linkSchema>;
export interface SourceDefinition {
  readonly token: SourceReference;
  readonly target: SourceReference;
  readonly scope: SourceReference;
  readonly kind: SourceLink['kind'];
  readonly site?: { owner: ComponentReference; mount: SourceReference; ambiguous: boolean };
  /** The caller's attribute arrives through `{...rest}`, so the token has no single target. */
  readonly spread?: true;
  /** The target is a function rather than a value. */
  readonly callable?: true;
}
const links = z.array(linkSchema).max(128).optional();
const controlSchema = z.strictObject({
  kind: z.literal('control'),
  canViewFile: z.literal(true).optional(),
  links,
  /** Static JSX bindings and constraints, never field contents. */
  bindings: z
    .array(z.strictObject({ name: label, expression: code, source: sourceReferenceSchema }))
    .max(12)
    .optional(),
  owner: componentReferenceSchema,
  source: sourceReferenceSchema,
  label,
  visible: z.array(gateSchema).max(12),
  disabled: z.array(gateSchema).max(8),
  action: componentActionSchema.optional(),
  related: z.boolean().optional(),
});
export type ComponentControl = z.infer<typeof controlSchema>;
const impactSchema = z.strictObject({
  kind: z.literal('impact'),
  relation: z.enum(['action', 'data']),
  owner: componentReferenceSchema,
  ancestors: z.array(componentReferenceSchema).max(6),
  api: code,
  status: requestEvidence.status,
  trigger: code,
  when: code.nullable(),
  source: sourceReferenceSchema,
  origin: sourceReferenceSchema,
});
const scopeSchema = z.strictObject({
  kind: z.literal('scope'),
  files: z.array(workspacePathSchema).max(8),
  observedAt: z.iso.datetime(),
  reused: z.boolean(),
});

export const qaDraftSchema = z.strictObject({
  kind: z.literal('qaDraft'),
  language: z.enum(['vi', 'ja', 'en']),
  title: z.string().trim().min(1).max(150),
  given: z.string().trim().min(1).max(500),
  steps: z.array(z.string().trim().min(1).max(240)).min(1).max(5),
  expected: z.string().trim().min(1).max(500),
});
export type QaDraft = z.infer<typeof qaDraftSchema>;

export const componentItemSchema = z.discriminatedUnion('kind', [
  componentTextSchema,
  componentNodeSchema,
  componentDataSchema,
  componentConditionSchema,
  componentActionSchema,
  controlSchema,
  impactSchema,
  scopeSchema,
  qaDraftSchema,
]);
export type ComponentItem = z.infer<typeof componentItemSchema>;

/** Structural request: which mapped component to describe and where it is mounted. */
export const componentRequestSchema = z
  .strictObject({
    tests: z
      .strictObject({
        snapshot: z.uuid(),
        inspection: z.uuid(),
        target: z.uuid().optional(),
        draft: testDraftIntentSchema.optional(),
        compare: caseComparisonIntentSchema.optional(),
      })
      .refine((t) => (!t.draft && !t.compare) || (!!t.target && !(t.draft && t.compare)))
      .optional(),
    requestId: z.uuid(),
    /** One step of the last delivered business diagram. No client-supplied source ranges. */
    step: z
      .strictObject({
        snapshot: z.uuid(),
        item: z.number().int().min(0).max(499),
        group: z.enum([
          'visible',
          'disabled',
          'action',
          'effect',
          'definition',
          'opening',
          'component',
        ]),
        /** Live expanded selection whose enclosing component is requested. */
        inspection: z.uuid().optional(),
        file: z
          .strictObject({
            inspection: z.uuid(),
            grant: z.uuid().optional(),
            cancel: z.literal(true).optional(),
          })
          .optional(),
        index: z.number().int().min(0).max(511),
        /** Explicit call-site ordinal within a delivered effect. */
        via: z.number().int().min(0).max(7).optional(),
        /** Ordinal of the source behind an assumption about a delivered request. */
        note: z.number().int().min(0).max(3).optional(),
        /** Ordinal of a truncated block in the preview, including related handlers. */
        expand: z.number().int().min(0).max(2).optional(),
      })
      .refine(
        (step) =>
          (!step.file || (step.expand === undefined && (!step.file.cancel || !!step.file.grant))) &&
          (step.group !== 'opening' || (!!step.file && step.index === 0)) &&
          (step.group === 'component'
            ? !!step.inspection && !step.file && step.index === 0 && step.expand === 0
            : !step.inspection) &&
          (step.via === undefined || step.group === 'effect') &&
          (step.note === undefined || (step.group === 'effect' && step.via === undefined)) &&
          (step.group === 'definition' ? !step.expand : step.index <= 11),
      )
      .optional(),
    /** One explicit rewrite of a server-generated case. No user-entered result travels. */
    qa: z
      .strictObject({
        snapshot: z.uuid(),
        index: z.number().int().min(0).max(199),
        language: z.enum(['vi', 'ja', 'en']),
      })
      .optional(),
    explore: z.enum(['controls', 'impact']).optional(),
    component: componentReferenceSchema,
    /** Mapped source revision; null when the component was chosen by name inside the panel. */
    revision: digest.nullable(),
    /** Enclosing components from the mapped DOM, nearest first. */
    ancestors: z.array(componentReferenceSchema).max(8),
    /** Position among the parent's mounted instances of this component; counts only. */
    instance: z
      .strictObject({
        index: z.number().int().min(0).max(999),
        total: z.number().int().min(1).max(1000),
      })
      .nullable(),
  })
  .refine(
    (request) =>
      !request.tests ||
      (request.explore === 'controls' && !!request.revision && !request.step && !request.qa),
  );
export type ComponentRequest = z.infer<typeof componentRequestSchema>;

export const componentUpdateSchema = z.strictObject({
  reason: partialReasonSchema.optional(),
  tests: testReportSchema.optional(),
  requestId: z.uuid(),
  state: z.enum(['ANALYZING', 'READY', 'FAILED']),
  error: errorCode,
  completion: z.enum(['complete', 'partial']),
  limited: z.boolean(),
  /** Source places in the parent that could have mounted this instance; above one is ambiguous. */
  candidates: z.number().int().min(0).max(999),
  reset: z.boolean(),
  items: z.array(componentItemSchema).max(32),
  fileGrant: z.strictObject({ id: z.uuid(), revision: digest }).optional(),
  filePart: z
    .strictObject({
      id: z.uuid(),
      revision: digest,
      part: z.number().int().min(1).max(256),
      total: z.number().int().min(1).max(256),
      bytes: z.number().int().min(1).max(262144),
    })
    .optional(),
  snippets: z
    .array(
      z.strictObject({
        source: sourceReferenceSchema,
        code: z.string().min(1).max(4096),
        links,
        canViewFile: z.literal(true).optional(),
        selection: sourceReferenceSchema.optional(),
        /** How much of the component the privacy and size checks allowed. */
        scope: z.enum(['component', 'element']).optional(),
        totalLines: z.number().int().positive().max(262145).optional(),
      }),
    )
    .max(3)
    .optional(),
});
export type ComponentUpdate = z.infer<typeof componentUpdateSchema>;

/** Languages that Japanese interface texts can be translated into. */
export const translationLanguageSchema = z.enum(['vi', 'en']);
export type TranslationLanguage = z.infer<typeof translationLanguageSchema>;

/** Prepared translations, pushed before any hover and joined to texts by digest. */
export const screenTranslationSchema = z
  .strictObject({
    /** Progress and items belong to this target; a frame for another target may still arrive. */
    language: translationLanguageSchema,
    state: z.enum(['TRANSLATING', 'READY', 'FAILED', 'AI_DISABLED']),
    error: errorCode,
    completed: z.number().int().min(0).max(100_000),
    total: z.number().int().min(0).max(100_000),
    items: z
      .array(
        z.strictObject({
          id: digest,
          text: z.string().min(1).max(1500),
          origin: z.enum(['glossary', 'ai']),
          destination: aiDestinationSchema.optional(),
        }),
      )
      .max(32),
  })
  .refine((value) => value.completed <= value.total);
export type ScreenTranslation = z.infer<typeof screenTranslationSchema>;

/** Longest visible text that is translated when it is not in the source. */
export const runtimeTextLimit = 200;
/** Answer to one selected text. It is kept in memory only and is never stored or cached. */
export const runtimeTranslationSchema = z.strictObject({
  destination: aiDestinationSchema.optional(),
  requestId: z.uuid(),
  language: translationLanguageSchema,
  state: z.enum(['TRANSLATING', 'READY', 'FAILED', 'DISABLED', 'SKIPPED']),
  error: errorCode,
  translation: z.string().min(1).max(600).nullable(),
});
export type RuntimeTranslation = z.infer<typeof runtimeTranslationSchema>;

/** Analyzer output for one component before it is combined with its descendants. */
export interface ComponentUsage {
  /** Node-only JSX opening at this call site. */
  readonly mount?: SourceReference;
  readonly private?: true;
  readonly routeGuard?: {
    readonly role: string;
    readonly path: string;
    readonly route: SourceReference;
    readonly guard: SourceReference;
  };
  readonly controls?: readonly ComponentControl[];
  readonly controlsLimited?: boolean;
  readonly parent: ComponentReference;
  /**
   * Components whose own element can directly surround this one in the document. `open` means that
   * the path left the analyzed source; `reordered` means that source order is not mounted order.
   */
  readonly hosts?: {
    readonly components: readonly ComponentReference[];
    readonly open: boolean;
    readonly reordered: boolean;
  };
  /** Rendered exactly once where it is written, so source order equals mounted order. */
  readonly single: boolean;
  /** Same direct JSX sibling list under one guard, never inside an iterator. */
  readonly siblingGroup?: number;
  readonly data: readonly ComponentData[];
  readonly conditions: readonly ComponentCondition[];
  readonly actions: readonly ComponentAction[];
}
export interface ComponentFlow {
  readonly controls?: readonly ComponentControl[];
  readonly controlsLimited?: boolean;
  /** Every result of the component starts with an element of its own, so it shows when mounted. */
  readonly anchored?: true;
  readonly reference: ComponentReference;
  readonly texts: readonly ComponentText[];
  readonly children: readonly Omit<ComponentNode, 'kind' | 'depth'>[];
  /** Facts that do not need a parent. Used alone when no analyzed parent renders the component. */
  readonly data: readonly ComponentData[];
  readonly conditions: readonly ComponentCondition[];
  readonly actions: readonly ComponentAction[];
  /** The same facts resolved through each analyzed place that renders the component. */
  readonly usages: readonly ComponentUsage[];
  /** Components this one mounts only through a route table; they belong to another screen. */
  readonly routed: readonly string[];
}
export interface ScreenAnalysisResult {
  /** Node-only edges from uses to declarations, indexed by source file. */
  readonly definitions?: Readonly<Record<string, readonly SourceDefinition[]>>;
  /** Node-only enclosing blocks for local diagram previews, separate from provider evidence. */
  readonly flowRanges?: Readonly<
    Record<string, { scope: SourceReference; handler?: SourceReference }>
  >;
  /** Node-only component and JSX ranges by file. Blocks with private elements are left out. */
  readonly componentScopes?: Readonly<
    Record<
      string,
      readonly {
        readonly component: SourceReference;
        readonly buttonExport?: SourceReference;
        readonly controlExport?: SourceReference;
        readonly formExport?: SourceReference;
        readonly complete: boolean;
        /** Enclosing elements come before the elements inside them. */
        readonly elements: readonly SourceReference[];
      }[]
    >
  >;
  /** Node-only source ranges linked to gates, callbacks and state transitions. */
  readonly excerpts?: Readonly<Record<string, readonly SourceReference[]>>;
  readonly sourceAliases?: Readonly<Record<string, string>>;
  readonly completion: 'complete' | 'partial';
  readonly components: readonly ComponentFlow[];
  readonly hashes: Readonly<Record<string, string>>;
  readonly missing: readonly string[];
  readonly diagnostics: readonly string[];
  readonly durationMs: number;
}
