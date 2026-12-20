import { z } from 'zod';
import {
  claudeModelSchema,
  configSchema,
  DevAnalystError,
  type DevAnalystConfig,
  type CodingModel,
  type ModelTask,
  type ProviderName,
  type TaskModelMenu,
} from '@devanalyst/core';

export const claudeOptionsSchema = z.strictObject({
  workspaceRoot: z.string().min(1).max(4096),
  source: configSchema.shape.source,
  ai: configSchema.shape.ai,
  /** Native executable or executable on PATH; command strings and batch files are unsupported. */
  executable: z.string().min(1).max(4096).default('claude'),
  /** One model for every task that `ai.models` leaves unset. */
  model: claudeModelSchema.optional(),
  maxQueue: z.number().int().min(0).max(32).default(8),
  retries: z.number().int().min(0).max(2).default(1),
  retryDelayMs: z.number().int().min(10).max(5000).default(1000),
  maxFindings: z.number().int().min(1).max(64).default(24),
  maxFiles: z.number().int().min(1).max(16).default(8),
  maxSourceBytes: z
    .number()
    .int()
    .min(256)
    .max(256 * 1024)
    .default(64 * 1024),
  maxContextBytes: z.number().int().min(512).max(64000).default(24000),
  maxInputTokens: z.number().int().min(1024).max(64000).default(16000),
  maxOutputTokens: z.number().int().min(256).max(8192).default(2048),
  maxTotalTokens: z.number().int().min(1024).max(128000).default(40000),
  maxBudgetUsd: z.number().min(0.01).max(10).default(0.5),
  maxOutputBytes: z
    .number()
    .int()
    .min(4096)
    .max(1024 * 1024)
    .default(256 * 1024),
});
export type ClaudeCodeOptions = z.input<typeof claudeOptionsSchema>;
export type CodexOptions = Omit<ClaudeCodeOptions, 'maxBudgetUsd'>;
export type Options = z.output<typeof claudeOptionsSchema>;
export type ClaudeTask = 'translate' | 'explain';
/**
 * The model of each task. Translations are short and frequent, so they default to the smaller
 * model; explanations reason about code. Callers that cache answers use this for their keys.
 */
export function claudeModels(
  ai: Pick<DevAnalystConfig['ai'], 'models'>,
  model?: string,
): Readonly<Record<ClaudeTask, string>> {
  return {
    translate: ai.models.translate ?? model ?? 'haiku',
    explain: ai.models.explain ?? model ?? 'sonnet',
  };
}
export function aiError(code: ConstructorParameters<typeof DevAnalystError>[0]): DevAnalystError {
  const messages: Partial<Record<typeof code, string>> = {
    AI_DISABLED:
      'Enable AI explicitly with permitted paths before sending context to the AI provider.',
    CLI_NOT_INSTALLED: 'Install the native AI CLI or configure its executable path.',
    AI_CLI_INCOMPATIBLE:
      'This AI CLI does not provide the restricted no-tools and structured-output options this adapter requires. Update the CLI, then retry.',
    AI_AUTH_UNAVAILABLE:
      'CLI authentication is unavailable. Authenticate the CLI separately; SDK access is not assumed.',
    AI_QUOTA_EXHAUSTED:
      'AI provider reported a billing or quota restriction. Check the configured CLI account.',
    AI_RATE_LIMITED: 'AI provider rate-limited this request. Retry later.',
    AI_PROVIDER_UNAVAILABLE:
      'AI provider could not complete the request. Check CLI/provider availability.',
    AI_CLI_FAILED:
      'AI provider exited unsuccessfully. Check the CLI separately; raw CLI output is intentionally omitted.',
    AI_PERMISSION_DENIED:
      'AI provider did not preserve the required no-tools execution policy. No result was accepted.',
    AI_INVALID_OUTPUT:
      'AI provider returned missing, malformed or unsupported structured output. No result was accepted.',
    AI_CONTEXT_REJECTED:
      'Context was excluded, sensitive, stale, too large or lacked matching source evidence.',
    AI_BUDGET_EXCEEDED: 'The request exceeded a configured context, output or token budget.',
    AI_QUEUE_FULL: 'The bounded AI provider request queue is full. Retry later.',
    AI_TIMEOUT: 'The AI provider request exceeded its deadline and was terminated.',
    CANCELLED: 'The AI provider request was cancelled and terminated.',
    DEVELOPMENT_ONLY: 'AI provider integration is available only outside production.',
  };
  return new DevAnalystError(
    code,
    messages[code] ?? 'AI provider integration could not safely complete this request.',
  );
}
/**
 * Options a Claude Code release must advertise before any context is sent. Compatibility is decided
 * by these capabilities and by the validated stream, never by a list of release numbers.
 */
export const requiredFlags: readonly string[] = Object.freeze([
  '--safe-mode',
  '--restricted',
  '--settings',
  '--setting-sources',
  '--tools',
  '--strict-mcp-config',
  '--mcp-config',
  '--permission-mode',
  '--disable-slash-commands',
  '--no-chrome',
  '--no-session-persistence',
  '--max-budget-usd',
  '--effort',
  '--model',
  '--json-schema',
  '--system-prompt',
]);
export const safetyArguments: readonly string[] = Object.freeze([
  '--safe-mode',
  '--restricted',
  '--setting-sources',
  '',
  '--settings',
  JSON.stringify({
    disableAllHooks: true,
    disableClaudeAiConnectors: true,
    permissions: {
      defaultMode: 'dontAsk',
      deny: [
        'Bash',
        'PowerShell',
        'Edit',
        'Write',
        'Read',
        'Glob',
        'Grep',
        'Agent',
        'WebFetch',
        'WebSearch',
        'Skill',
        'NotebookEdit',
      ],
    },
  }),
]);

const defaultCodexModel = 'gpt-6.3-astra';
// Shared by the menu and the CLI request validator. Keep hidden CLI entries out of the presets.
const codexPresets = [
  defaultCodexModel,
  'gpt-6.2-sol',
  'gpt-6.2-astra',
  'gpt-6.1-terra',
  'gpt-6.1-sol',
  'gpt-6-astra',
  'gpt-6-sol',
  'gpt-6-luna',
  'gpt-5.6-luna',
];

const claudePresets = ['sonnet', 'opus', 'haiku'];
export const modelTasks: readonly ModelTask[] = [
  'translate',
  'background',
  'explain',
  'chat',
  'qa',
  'coding',
];

export function taskModelMenu(
  ai: DevAnalystConfig['ai'],
  provider: ProviderName,
  fallback?: string,
): TaskModelMenu {
  const claude = provider === 'claude';
  const codex = ai.providers?.codex;
  const overrides = claude
    ? { ...ai.models, ...ai.providers?.claude?.models }
    : (codex?.models ?? {});
  // Inline legacy options are validated when the provider starts. Never expose an
  // invalid value in the browser menu or let it break the host's cache setup.
  const safeFallback = claudeModelSchema.safeParse(fallback).data;
  const base = claude ? safeFallback : (codex?.model ?? safeFallback);
  const light = base ?? (claude ? 'haiku' : 'gpt-6-luna');
  const analysis = overrides.explain ?? base ?? (claude ? 'sonnet' : 'gpt-6.2-sol');
  const choices = (first: string) => [
    ...new Set([first, ...(claude ? claudePresets : codexPresets)]),
  ];
  return {
    provider,
    choices: {
      translate: choices(overrides.translate ?? light),
      background: choices(overrides.background ?? light),
      explain: choices(analysis),
      chat: choices(overrides.chat ?? analysis),
      qa: choices(overrides.qa ?? analysis),
      coding: choices(
        overrides.coding ??
          (claude
            ? (overrides.explain ?? base ?? 'opus')
            : (codex?.codingModel ?? base ?? defaultCodexModel)),
      ),
    },
  };
}

/** Only project-configured models and these bounded presets can be requested by the inspector. */
export function codingModels(
  ai: DevAnalystConfig['ai'],
  provider: CodingModel['provider'],
  base?: string,
): CodingModel[] {
  return taskModelMenu(ai, provider, base).choices.coding.map((model) => {
    const efforts: CodingModel['efforts'][number][] = ['low', 'medium', 'high'];
    if (
      (provider === 'claude' && model === 'opus') ||
      (provider === 'codex' && model === 'gpt-6.3-astra')
    )
      efforts.push('xhigh', 'max');
    return { provider, model, efforts };
  });
}
