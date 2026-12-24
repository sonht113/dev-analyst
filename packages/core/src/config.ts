import { z } from 'zod';

/** Minimum exclusions. Filesystem enforcement belongs to the source-access runtime. */
export const sensitivePathPatterns: readonly string[] = Object.freeze([
  '**/.env',
  '**/.env.*',
  '**/.git/**',
  '**/.ssh/**',
  '**/*.{pem,key,p12,pfx}',
  '**/node_modules/**',
]);

/** Workspace-relative syntax only; this does not resolve paths or symlinks. */
export const workspacePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(1024)
  .refine((value) => {
    const normalized = value.replaceAll('\\', '/');
    return (
      !normalized.startsWith('/') &&
      !/^[a-z]:/i.test(normalized) &&
      !normalized.includes('\0') &&
      !normalized.includes(':') &&
      !normalized.split('/').includes('..')
    );
  }, 'Expected a workspace-relative path without parent traversal');

export const cacheDirectorySchema = workspacePathSchema.refine(
  (value) => !value.includes('\\') && value.split('/').every((part) => part !== '' && part !== '.'),
  'Use a dedicated normalized cache directory inside the workspace.',
);

export const logLevelSchema = z.enum(['debug', 'info', 'warn', 'error', 'silent']);

/** Local bridge policy. Remote binding is deliberately unsupported. */
export const bridgeOptionsSchema = z.strictObject({
  host: z.literal('127.0.0.1').default('127.0.0.1'),
  port: z.number().int().min(0).max(65535).default(0),
  strictPort: z.boolean().default(true),
  maxPortAttempts: z.number().int().min(1).max(20).default(10),
  maxConnections: z.number().int().min(1).max(128).default(32),
  maxMessageBytes: z.number().int().min(1024).max(65_536).default(16_384),
  reconnectAttempts: z.number().int().min(0).max(20).default(12),
});

export type BridgeOptionsInput = z.input<typeof bridgeOptionsSchema>;
export type BridgeOptions = z.output<typeof bridgeOptionsSchema>;

const shortcutSchema = z
  .string()
  .max(64)
  .regex(/^(?:(?:Alt|Control|Meta|Shift)\+)+(?:Key[A-Z]|F(?:[1-9]|1[0-2]))$/);

/** A Claude Code model alias such as `haiku`, or a full model name. */
export const claudeModelSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/);

/** Validated defaults are local, bounded, and do not opt the developer into AI. */
const providerName = z.enum(['claude', 'codex']);
export const taskProvidersSchema = z.strictObject({
  translate: providerName.optional(),
  background: providerName.optional(),
  explain: providerName.optional(),
  chat: providerName.optional(),
  coding: providerName.optional(),
});
export const aiDestinationSchema = z.strictObject({
  provider: providerName,
  model: claudeModelSchema,
});
export type AiDestination = z.infer<typeof aiDestinationSchema>;
const models = z.strictObject({
  translate: claudeModelSchema.optional(),
  background: claudeModelSchema.optional(),
  explain: claudeModelSchema.optional(),
  chat: claudeModelSchema.optional(),
  qa: claudeModelSchema.optional(),
  coding: claudeModelSchema.optional(),
});
export type ModelTask = keyof z.infer<typeof models>;
export interface TaskModelMenu {
  provider: z.infer<typeof providerName>;
  /** The first choice for each task is the trusted project default. */
  choices: Record<ModelTask, readonly string[]>;
}
const cli = z.strictObject({
  enabled: z.boolean(),
  executable: z
    .string()
    .min(1)
    .max(4096)
    .regex(/^[^\0\r\n]+$/)
    .optional(),
});

export const configSchema = z
  .strictObject({
    bridge: bridgeOptionsSchema.prefault({}),
    analysis: z
      .strictObject({ depth: z.enum(['shallow', 'standard', 'deep']).default('standard') })
      .prefault({}),
    routes: z
      .strictObject({
        exclude: z
          .array(
            z
              .string()
              .min(1)
              .max(512)
              .startsWith('/')
              .refine(
                (value) =>
                  !/[?#]/.test(value) &&
                  [...value].every(
                    (character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
                  ),
                'Use a pathname glob without query, fragment or control characters',
              ),
          )
          .max(100)
          .default([]),
      })
      .prefault({}),
    editor: z
      .strictObject({
        enabled: z.boolean().default(true),
        command: z.enum(['code', 'cursor', 'zed']).default('code'),
      })
      .prefault({}),
    workspaceRoot: z.string().trim().min(1).max(4096).default('.'),
    translation: z
      .strictObject({
        glossary: workspacePathSchema.refine(
          (value) =>
            /^(?:\.\/)?[\p{L}\p{N}_. /-]+\.json$/u.test(value) &&
            value
              .replace(/^\.\//, '')
              .split('/')
              .every((part) => part !== '.' && part !== ''),
        ),
        preferGlossary: z.boolean().default(true),
      })
      .optional(),
    source: z
      .strictObject({
        fullFile: z
          .array(
            workspacePathSchema.refine(
              (path) =>
                /^[\p{L}\p{N}_ .@/-]+\.[jt]sx$/u.test(path) &&
                path.split('/').every((part) => part && part !== '.' && part !== '..'),
            ),
          )
          .max(64)
          .optional(),
        editLiterals: z.boolean().default(false).optional(),
        /** Independent, explicit approvals for generated Vitest and Jest files in trusted workspaces. */
        writeTests: z.boolean().optional(),
        /** Allow a separately reviewed addition to an existing Vitest file. */
        mergeTests: z.boolean().optional(),
        runTests: z.boolean().optional(),
        include: z.array(workspacePathSchema).min(1).max(100).default(['src/**']),
        exclude: z
          .array(workspacePathSchema)
          .max(100)
          .default([])
          .transform((patterns) => [...new Set([...sensitivePathPatterns, ...patterns])]),
      })
      .prefault({}),
    ai: z
      .strictObject({
        enabled: z.boolean().default(false),
        provider: z.enum(['claude-code', 'codex']).default('claude-code'),
        mode: z.enum(['manual', 'auto-fallback']).default('manual'),
        providers: z
          .strictObject({
            claude: cli.extend({ models: models.optional() }).optional(),
            codex: cli
              .extend({
                model: claudeModelSchema.optional(),
                models: models.optional(),
                codingModel: claudeModelSchema.optional(),
              })
              .optional(),
          })
          .optional(),
        taskProviders: taskProvidersSchema.optional(),
        priority: z.array(providerName).min(1).max(2).optional(),
        fallback: z
          .strictObject({
            onQuotaExceeded: z.boolean().default(true),
            onRateLimit: z.boolean().default(true),
            onUnavailable: z.boolean().default(true),
            cooldownMinutes: z.number().int().min(1).max(1440).default(30),
          })
          .prefault({}),
        permittedPaths: z.array(workspacePathSchema).max(100).default([]),
        /**
         * Translate the Japanese texts written in a screen's source when the screen opens, before
         * any hover. Requires `enabled` and `permittedPaths`; only those texts are sent.
         */
        autoTranslate: z.boolean().default(true),
        /**
         * Translate the Japanese text of an element the user selects when that text is not in the
         * source (for example text returned by an API). Sends that one visible text, never on
         * hover, and keeps the result in memory only. Requires `enabled`.
         */
        translateRuntimeText: z.boolean().default(false),
        /** Allow explicit proposals and developer-approved edits of selected source ranges. */
        editSource: z.boolean().default(false),
        /** Explicit opt-in for naming reviewed test cases. Never grants write access. */
        generateTests: z.boolean().default(false),
        effort: z
          .strictObject({ coding: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional() })
          .optional(),
        /** Claude task defaults. More specific provider settings take precedence. */
        models: models.prefault({}),
        depth: z.enum(['shallow', 'standard', 'deep']).default('standard'),
        concurrency: z.number().int().min(1).max(4).default(1),
        timeoutMs: z.number().int().min(1000).max(300_000).default(60_000),
      })
      .prefault({}),
    cache: z
      .strictObject({
        enabled: z.boolean().default(true),
        directory: cacheDirectorySchema.default('.cache/devanalyst'),
        maxSizeMb: z.number().int().min(1).max(4096).default(256),
      })
      .prefault({}),
    inspector: z
      .strictObject({
        enabled: z.boolean().default(true),
        shortcuts: z
          .strictObject({
            toggle: shortcutSchema.default('Alt+Shift+KeyI'),
            pin: shortcutSchema.default('Alt+KeyP'),
            copy: shortcutSchema.default('Alt+KeyC'),
          })
          .prefault({}),
        layout: z.enum(['classic', 'ide']).optional(),
        theme: z.enum(['system', 'light', 'dark']).default('system'),
        language: z.enum(['ja', 'vi', 'en']).default('en'),
        /** How long the pointer stays on an element before its popup opens; 0 opens it at once. */
        hoverDelayMs: z.number().int().min(0).max(10_000).default(2000),
      })
      .prefault({}),
    logLevel: logLevelSchema.default('info'),
  })
  .superRefine((config, context) => {
    const { ai } = config;
    const allowed = enabledProviders(ai);
    if (
      !allowed.length ||
      (ai.mode === 'auto-fallback' && allowed.length !== 2) ||
      (ai.priority &&
        (new Set(ai.priority).size !== ai.priority.length ||
          ai.priority.length !== allowed.length ||
          ai.priority.some((name) => !allowed.includes(name))))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['ai', 'providers'],
        message:
          'Enable each provider explicitly and list each once in priority. Auto fallback requires both.',
      });
    }
    for (const [task, provider] of Object.entries(ai.taskProviders ?? {})) {
      if (provider && !allowed.includes(provider))
        context.addIssue({
          code: 'custom',
          path: ['ai', 'taskProviders', task],
          message: 'Choose an explicitly enabled provider.',
        });
    }
    const shortcuts = Object.values(config.inspector.shortcuts);
    const normalized = shortcuts.map((shortcut) => shortcut.split('+').sort().join('+'));
    if (
      new Set(normalized).size !== normalized.length ||
      shortcuts.some((shortcut) => new Set(shortcut.split('+')).size !== shortcut.split('+').length)
    )
      context.addIssue({
        code: 'custom',
        path: ['inspector', 'shortcuts'],
        message: 'Use distinct shortcuts without repeated modifiers',
      });
    if (config.ai.enabled && config.ai.permittedPaths.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['ai', 'permittedPaths'],
        message: 'Enabling AI requires explicit permitted workspace paths',
      });
    }
  });

export type DevAnalystConfigInput = z.input<typeof configSchema>;
export type DevAnalystConfig = z.output<typeof configSchema>;
export type LogLevel = z.infer<typeof logLevelSchema>;

/** Validate and normalize a configuration without loading files or starting services. */
export function defineConfig(input: DevAnalystConfigInput): DevAnalystConfig {
  return configSchema.parse(input);
}

export type ProviderName = z.infer<typeof providerName>;
/** An explicit provider list replaces the legacy single-provider grant. */
function enabledProviders(ai: DevAnalystConfig['ai']): ProviderName[] {
  if (!ai.providers) return [ai.provider === 'codex' ? 'codex' : 'claude'];
  return providerName.options.filter((name) => ai.providers?.[name]?.enabled);
}
export function providerOrder(ai: DevAnalystConfig['ai']): readonly ProviderName[] {
  if (ai.priority) return ai.priority;
  const names = enabledProviders(ai);
  return ai.provider === 'codex' ? names.reverse() : names;
}
