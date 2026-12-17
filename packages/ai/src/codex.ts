import { realpath, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { aiError, type Options } from './options.js';
import { runProcess, type Executable } from './process.js';
import { classifyFailure, type Contract } from './protocol.js';

const disabled = [
  'shell_tool',
  'unified_exec',
  'apps',
  'plugins',
  'hooks',
  'multi_agent_v2',
  'image_generation',
  'browser_use',
  'computer_use',
  'shell_snapshot',
  'code_mode',
  'js_repl',
  'memories',
  'skill_mcp_dependency_install',
  'tool_search',
  'artifact',
];

/** Read-only shell mode alone still allows project reads. Apply an outer OS policy even to discovery. */
async function isolation(executable: Executable, directory: string, workspaceRoot: string) {
  if (process.platform !== 'darwin') throw aiError('AI_CLI_INCOMPATIBLE');
  const cwd = await realpath(directory);
  const workspace = await realpath(workspaceRoot);
  if (cwd === workspace || cwd.startsWith(workspace + '/')) throw aiError('AI_PERMISSION_DENIED');
  const auth = join(await realpath(homedir()), '.codex', 'auth.json');
  const literal = (path: string) => {
    if (/["\\]/.test(path) || [...path].some((char) => char.charCodeAt(0) < 32))
      throw aiError('AI_PERMISSION_DENIED');
    return '"' + path + '"';
  };
  // No subprocesses. The trusted native CLI can use its existing login, never overwrite it.
  const profile = `(version 1)
(allow default)
(deny process-fork)
(deny file-read-data file-write*)
(allow file-read-data (literal "/") (subpath "/System") (subpath "/Library")
  (subpath "/usr") (subpath "/bin") (subpath "/private/etc") (subpath "/private/var/db")
  (literal ${literal(auth)}))
(deny file-read-data (subpath ${literal(workspace)}))
(allow file-read-data (literal ${literal(executable.path)}))
(allow file-read-data file-write* (subpath ${literal(cwd)}) (literal "/dev/null") (literal "/dev/urandom"))`;
  const env = {
    HOME: cwd,
    CODEX_HOME: cwd,
    TMPDIR: cwd,
    PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
    LANG: 'en_US.UTF-8',
  };
  return { profile, env, auth };
}

export async function discoverCodex(
  executable: Executable,
  cwd: string,
  options: Options,
  signal: AbortSignal,
  detected?: (version: string) => void,
) {
  const sandbox = await isolation(executable, cwd, options.workspaceRoot);
  const run = (args: string[]) =>
    runProcess(executable, args, cwd, options, signal, '', undefined, sandbox);
  const version = await run(['--version']);
  const release = /^codex-cli (\d+\.\d+\.\d+)\s*$/.exec(version.stdout)?.[1];
  // The disabled feature names and JSONL lifecycle are version-specific.
  if (version.code !== 0 || release !== '0.177.4') throw aiError('AI_CLI_INCOMPATIBLE');
  detected?.(release);
  const help = await run(['exec', '--help']);
  if (
    help.code !== 0 ||
    [
      '--model',
      '--config',
      '--ignore-user-config',
      '--ignore-rules',
      '--strict-config',
      '--ephemeral',
      '--output-schema',
      '--sandbox',
      '--json',
    ].some((flag) => !help.stdout.includes(flag))
  )
    throw aiError('AI_CLI_INCOMPATIBLE');
  // A private home excludes project/user hooks, plugins, instructions and saved sessions.
  await symlink(sandbox.auth, join(cwd, 'auth.json'));
  const login = await run(['login', 'status']);
  const authenticated =
    login.code === 0 && /^Logged in using ChatGPT\s*$/m.test(login.stdout + '\n' + login.stderr);
  return { executable, version: release, authenticated };
}

const usageSchema = z.looseObject({
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
});
const message = z.looseObject({
  type: z.literal('item.completed'),
  item: z.looseObject({
    type: z.literal('agent_message'),
    phase: z.literal('final_answer'),
    text: z.string(),
  }),
});
const event = z.looseObject({ type: z.string() });

/** Reject all tool events, partial turns and trailing messages, including on successful CLI exit. */
export class CodexStream {
  private pending = '';
  private stage = 0;
  private answer = '';
  private usage: z.infer<typeof usageSchema> | undefined;
  observe = (chunk: string, final: boolean) => {
    this.pending += chunk;
    const lines = this.pending.split('\n');
    this.pending = final ? '' : (lines.pop() ?? '');
    for (const line of lines) {
      if (!line.trim()) continue;
      const value = event.parse(JSON.parse(line));
      if (value.type === 'turn.failed' || value.type === 'error') {
        const error = z.looseObject({ message: z.string() }).safeParse(value['error'] ?? value);
        throw classifyFailure(error.success ? error.data.message : '');
      }
      if (this.stage === 0 && value.type === 'thread.started') this.stage++;
      else if (this.stage === 1 && value.type === 'turn.started') this.stage++;
      else if (this.stage === 2 && value.type === 'item.completed') {
        const result = message.safeParse(value);
        if (!result.success) throw aiError('AI_PERMISSION_DENIED');
        this.answer = result.data.item.text;
        this.stage++;
      } else if (this.stage === 3 && value.type === 'turn.completed') {
        this.usage = usageSchema.parse(value['usage']);
        this.stage++;
      } else throw aiError('AI_PERMISSION_DENIED');
    }
  };
  finish<T>(schema: z.ZodType<T>, options: Options) {
    if (!this.usage) throw aiError('AI_INVALID_OUTPUT');
    const { input_tokens: inputTokens, output_tokens: outputTokens } = this.usage;
    if (
      outputTokens > options.maxOutputTokens ||
      inputTokens + outputTokens > options.maxTotalTokens
    )
      throw aiError('AI_BUDGET_EXCEEDED');
    try {
      return { response: schema.parse(JSON.parse(this.answer)), inputTokens, outputTokens };
    } catch {
      throw aiError('AI_INVALID_OUTPUT');
    }
  }
}

export async function invokeCodex<T>(
  executable: Executable,
  cwd: string,
  options: Options,
  signal: AbortSignal,
  contract: Contract<T>,
  prompt: string,
) {
  const sandbox = await isolation(executable, cwd, options.workspaceRoot);
  await writeFile(join(cwd, 'schema.json'), contract.jsonSchema, { mode: 0o600 });
  const model = contract.coding?.model ?? options.model;
  const args = [
    '--no-daemon',
    'exec',
    '-c',
    'approval_policy="never"',
    '--ignore-user-config',
    '--ignore-rules',
    '--ephemeral',
    '--strict-config',
    '--sandbox',
    'read-only',
    '--skip-git-repo-check',
    '--json',
    '--output-schema',
    'schema.json',
    ...disabled.flatMap((name) => ['--disable', name]),
    '-c',
    'web_search="disabled"',
    '-c',
    'skills.bundled.enabled=false',
    '-c',
    'project_doc_max_bytes=0',
    '-c',
    'check_for_update_on_startup=false',
    '-c',
    'model_reasoning_effort=' + JSON.stringify(contract.coding?.effort ?? 'low'),
    ...(model ? ['--model', model] : []),
    '-',
  ];
  const stream = new CodexStream();
  const result = await runProcess(
    executable,
    args,
    cwd,
    options,
    signal,
    contract.systemPrompt + '\n\n' + prompt,
    stream.observe,
    sandbox,
  );
  if (result.code !== 0) throw classifyFailure(result.stderr);
  return stream.finish(contract.schema, options);
}
