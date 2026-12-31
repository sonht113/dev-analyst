import { z } from 'zod';
import { editContextSchema, editPreviewSchema } from './coding.js';
import { serializedErrorSchema } from './errors.js';
import { findingSchema, sourceReferenceSchema } from './findings.js';
import { workspacePathSchema, taskProvidersSchema } from './config.js';
import { inspectorQuestionSchema, inspectorUpdateSchema } from './inspector.js';
import { pageElementSchema, pageProgressSchema } from './preanalysis.js';
import {
  componentRequestSchema,
  componentUpdateSchema,
  runtimeTextLimit,
  runtimeTranslationSchema,
  screenTranslationSchema,
  translationLanguageSchema,
} from './component-flow.js';

/** Versioned local bridge protocol. */
export const PROTOCOL_VERSION = 1;

// The browser selects indexes into the server's menu. It cannot supply CLI arguments.
const index = z.number().int().min(0).max(9);
const taskChoices = z.strictObject({
  translate: index,
  background: index,
  explain: index,
  chat: index,
  qa: index,
  coding: index,
});
const modelSettings = z.strictObject({
  revision: z.number().int().nonnegative(),
  providers: taskProvidersSchema.optional(),
  claude: taskChoices.optional(),
  codex: taskChoices.optional(),
});
export type TaskChoices = z.infer<typeof taskChoices>;
export type ModelSettings = z.infer<typeof modelSettings>;

/** Whether the active CLI can be used. Carries a stable code, never CLI output. */
export const aiStatusSchema = z.strictObject({
  state: z.enum(['off', 'checking', 'ready', 'unavailable']),
  /** Ready permits dispatch. Only a validated answer verifies inference. */
  verification: z.enum(['login-detected', 'inference-verified']).optional(),
  error: z
    .string()
    .regex(/^[A-Z_]{1,64}$/)
    .nullable(),
  /** True when the user allowed translating the selected element's visible text (opt-in). */
  runtimeText: z.boolean().optional(),
  models: modelSettings.optional(),
  routing: z
    .strictObject({
      active: z.enum(['claude', 'codex']),
      cooling: z
        .array(z.enum(['claude', 'codex']))
        .max(2)
        .optional(),
      notice: z
        .strictObject({
          id: z.number().int().positive(),
          task: z.enum(['translate', 'background', 'explain', 'chat', 'qa', 'check']),
          from: z.enum(['claude', 'codex']),
          to: z.enum(['claude', 'codex']),
          reason: z.string().regex(/^[A-Z_]{1,64}$/),
        })
        .optional(),
      selection: z.enum(['claude', 'codex', 'auto']),
      automatic: z.boolean(),
      switchable: z.boolean(),
      reason: z
        .string()
        .regex(/^[A-Z_]{1,64}$/)
        .nullable(),
      revision: z.number().int().nonnegative(),
    })
    .optional(),
});
export type AiStatus = z.infer<typeof aiStatusSchema>;

export const bridgeBootstrapSchema = z.strictObject({
  version: z.literal(PROTOCOL_VERSION),
  endpoint: z.url().refine((value) => {
    try {
      const url = new URL(value);
      return (
        url.protocol === 'ws:' &&
        url.hostname === '127.0.0.1' &&
        url.pathname === '/__devanalyst/ws' &&
        !url.search &&
        !url.hash &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }, 'Expected a loopback WebSocket endpoint'),
  token: z.string().regex(/^[a-f0-9]{64}$/),
  reconnectAttempts: z.number().int().min(0).max(20),
});

export type BridgeBootstrap = z.infer<typeof bridgeBootstrapSchema>;

const envelope = {
  version: z.literal(PROTOCOL_VERSION),
  id: z.uuid(),
  timestamp: z.iso.datetime({ offset: true }),
};

/** Excludes query strings and fragments; callers must also avoid sensitive path segments. */
export const routePathSchema = z
  .string()
  .min(1)
  .max(2048)
  .startsWith('/')
  .refine(
    (value) =>
      !value.includes('?') &&
      !value.includes('#') &&
      [...value].every(
        (character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
      ),
    'Expected a route pathname only',
  );

/** Query strings and opaque fragments are never collected. Hash routes are pathnames only. */
export const routePayloadSchema = z.strictObject({
  pathname: routePathSchema,
  hashPath: routePathSchema.nullable().optional(),
  reason: z
    .enum(['initial', 'pushState', 'replaceState', 'popstate', 'hashchange', 'reconnect'])
    .optional(),
});

export type RoutePayload = z.infer<typeof routePayloadSchema>;

export const clientEventSchema = z.discriminatedUnion('type', [
  z.strictObject({
    ...envelope,
    type: z.literal('ai.select'),
    payload: z.union([
      z.strictObject({ selection: z.enum(['claude', 'codex', 'auto', 'check']) }),
      z.strictObject({ selection: z.literal('models'), models: modelSettings }),
    ]),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('editor.open'),
    payload: z.strictObject({
      requestId: z.uuid(),
      source: sourceReferenceSchema,
      revision: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('inspector.request'),
    payload: z.strictObject({
      requestId: z.uuid(),
      pageId: z.uuid(),
      element: pageElementSchema,
      placement: z
        .strictObject({
          ancestors: componentRequestSchema.shape.ancestors,
          instance: componentRequestSchema.shape.instance,
        })
        .optional(),
      route: routePayloadSchema,
      textDigest: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .nullable(),
      mode: z.enum(['compact', 'expanded']),
      /** Direct Quick Edit. Defer both AI explanation and uncached source translation. */
      deferExplanation: z.literal(true).optional(),
      /** Target language of the selected text. */
      language: translationLanguageSchema,
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('edit.context'),
    payload: z.strictObject({
      id: z.uuid(),
      requestId: z.uuid(),
      target: z.string().min(1).max(48),
      parent: pageElementSchema.optional(),
      instance: z
        .strictObject({
          index: z.number().int().min(0).max(999),
          total: z.number().int().min(1).max(1000),
        })
        .refine((value) => value.index < value.total)
        .optional(),
      context: editContextSchema,
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('inspector.translate'),
    payload: z.strictObject({ requestId: z.uuid(), route: routePayloadSchema }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('inspector.explain'),
    payload: z.strictObject({ requestId: z.uuid(), route: routePayloadSchema }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('inspector.ask'),
    payload: z.strictObject({
      /** The active expanded inspection this question follows. */
      requestId: z.uuid(),
      questionId: z.uuid(),
      elementId: z.string().regex(/^[a-f0-9]{64}$/),
      revision: z.string().regex(/^[a-f0-9]{64}$/),
      route: routePayloadSchema,
      question: inspectorQuestionSchema,
      /** A test target from the list of this client. The server chooses the source it stands for. */
      target: z.uuid().optional(),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('inspector.cancel'),
    payload: z.strictObject({ requestId: z.uuid() }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('component.request'),
    payload: componentRequestSchema.safeExtend({ route: routePayloadSchema }),
  }),
  z.strictObject({
    ...envelope,
    /** Target language of this tab's prepared translations; sent on connection and on change. */
    type: z.literal('translation.language'),
    payload: z.strictObject({ language: translationLanguageSchema }),
  }),
  z.strictObject({
    ...envelope,
    /**
     * The visible Japanese text of the element the user selected, to translate when it is not in
     * the source. Sent only after an explicit selection and only when the server allowed it.
     */
    type: z.literal('runtime.text'),
    payload: z.strictObject({
      requestId: z.uuid(),
      language: translationLanguageSchema,
      text: z.string().trim().min(1).max(runtimeTextLimit),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('page.index'),
    payload: z.strictObject({
      requestId: z.uuid(),
      route: routePayloadSchema,
      elements: z.array(pageElementSchema).max(8),
      limited: z.boolean(),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('page.priority'),
    payload: z.strictObject({
      requestId: z.uuid(),
      element: pageElementSchema,
      priority: z.enum(['hovered', 'selected']),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('route.changed'),
    payload: routePayloadSchema,
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('inspection.requested'),
    payload: z.strictObject({
      requestId: z.uuid(),
      elementId: z.string().min(1).max(128),
      pathname: routePathSchema,
      source: sourceReferenceSchema.nullable(),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('analysis.cancelled'),
    payload: z.strictObject({ requestId: z.uuid() }),
  }),
]);

export const serverEventSchema = z.discriminatedUnion('type', [
  z.strictObject({
    ...envelope,
    type: z.literal('mapping.invalidated'),
    payload: z.strictObject({
      moduleId: z.string().regex(/^[a-f0-9]{64}$/),
      revision: z.string().regex(/^[a-f0-9]{64}$/),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('editor.result'),
    payload: z.strictObject({ requestId: z.uuid(), error: serializedErrorSchema.nullable() }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('edit.preview'),
    payload: editPreviewSchema,
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('inspector.update'),
    payload: inspectorUpdateSchema,
  }),
  z.strictObject({ ...envelope, type: z.literal('page.progress'), payload: pageProgressSchema }),
  z.strictObject({
    ...envelope,
    type: z.literal('component.update'),
    payload: componentUpdateSchema,
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('screen.translation'),
    payload: screenTranslationSchema,
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('runtime.translation'),
    payload: runtimeTranslationSchema,
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('bridge.ready'),
    payload: z.strictObject({ clientId: z.uuid() }),
  }),
  z.strictObject({ ...envelope, type: z.literal('ai.status'), payload: aiStatusSchema }),
  z.strictObject({
    ...envelope,
    type: z.literal('route.acknowledged'),
    payload: z.strictObject({ clientId: z.uuid(), route: routePayloadSchema }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('source.changed'),
    payload: z.strictObject({
      file: workspacePathSchema,
      kind: z.enum(['add', 'change', 'unlink']),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('analysis.completed'),
    payload: z.strictObject({ requestId: z.uuid(), findings: z.array(findingSchema).max(500) }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('analysis.progress'),
    payload: z
      .strictObject({
        requestId: z.uuid(),
        completed: z.number().int().nonnegative(),
        total: z.number().int().nonnegative(),
      })
      .refine((value) => value.completed <= value.total, 'Completed work exceeds total work'),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal('bridge.error'),
    payload: z.strictObject({ requestId: z.uuid().nullable(), error: serializedErrorSchema }),
  }),
]);

export type ClientEvent = z.infer<typeof clientEventSchema>;
export type ServerEvent = z.infer<typeof serverEventSchema>;
