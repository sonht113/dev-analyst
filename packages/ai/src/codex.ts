import { lstat, realpath, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { prepareWindowsLauncher, windowsCapabilities } from './codex-windows.js';
import {
  IncompatibleCodex,
  missingCodexFlags,
  requireCodexVersion,
  type CodexCheck,
} from './codex-policy.js';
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

function inside(root: string, candidate: string) {
  const path = relative(root, candidate);
  return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
}

// A desktop session can have a different account from the default file login. Use its
// login only, never its config, hooks or history. Do not silently substitute another account.
async function sessionLogin(profile: string, workspace: string) {
  const home = process.env['CODEX_HOME'] || join(profile, '.codex');
  const absolute = process.platform === 'win32' ? /^[a-z]:[\\/]/i.test(home) : isAbsolute(home);
  if (!absolute || !inside(profile, home) || inside(workspace, home))
    throw aiError('AI_PERMISSION_DENIED');
  // The default macOS login is checked by the sandboxed CLI, including on first login.
  if (process.platform === 'darwin' && !process.env['CODEX_HOME']) return join(home, 'auth.json');
  const canonical = await realpath(home).catch(() => {
    throw aiError('AI_AUTH_UNAVAILABLE');
  });
  const auth = join(canonical, 'auth.json');
  if (relative(home, canonical) || !inside(profile, canonical) || inside(workspace, auth))
    throw aiError('AI_PERMISSION_DENIED');
  if (process.platform === 'darwin') {
    const [directory, file] = await Promise.all([lstat(canonical), lstat(auth)]).catch(() => {
      throw aiError('AI_AUTH_UNAVAILABLE');
    });
    const uid = process.getuid?.();
    if (
      directory.uid !== uid ||
      (directory.mode & 0o022) !== 0 ||
      file.uid !== uid ||
      !file.isFile() ||
      file.nlink !== 1 ||
      (file.mode & 0o077) !== 0
    )
      throw aiError('AI_PERMISSION_DENIED');
  }
  return auth;
}

/** Read-only shell mode alone still allows project reads. Apply an outer OS policy even to discovery. */
async function isolation(executable: Executable, directory: string, workspaceRoot: string) {
  const cwd = await realpath(directory);
  const workspace = await realpath(workspaceRoot);
  if (inside(workspace, cwd)) throw aiError('AI_PERMISSION_DENIED');
  const profileRoot = await realpath(homedir());
  if (process.platform === 'win32') {
    const auth = await sessionLogin(profileRoot, workspace);
    const SystemRoot = process.env['SystemRoot'] ?? 'C:\\Windows';
    return {
      launcher: { command: join(cwd, 'isolate.exe'), prefix: [] },
      env: {
        SystemRoot,
        PATH: join(SystemRoot, 'System32'),
        TEMP: cwd,
        TMP: cwd,
        DEVANALYST_BINARY: executable.path,
        DEVANALYST_IDENTITY: executable.identity,
        DEVANALYST_LOGIN: auth,
        DEVANALYST_ROOT: workspace,
      },
      auth,
    };
  }
  if (process.platform !== 'darwin') throw aiError('AI_CLI_INCOMPATIBLE');
  const auth = await sessionLogin(profileRoot, workspace);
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
  return {
    launcher: { command: '/usr/bin/sandbox-exec', prefix: ['-p', profile, executable.path] },
    env,
    auth,
  };
}

export async function discoverCodex(
  executable: Executable,
  cwd: string,
  options: Options,
  signal: AbortSignal,
  detected?: (version: string) => void,
  diagnostics?: CodexCheck,
) {
  diagnostics?.enter('isolation');
  const sandbox = await isolation(executable, cwd, options.workspaceRoot);
  const run = async (args: string[]) => {
    const result = await runProcess(executable, args, cwd, options, signal, '', undefined, sandbox);
    if (process.platform === 'win32' && result.code === 125) throw aiError('AI_PERMISSION_DENIED');
    return result;
  };
  const check = async () => {
    const version = await run(['--version']);
    const release = requireCodexVersion(version.stdout, version.code);
    const help = await run(['exec', '--help']);
    const missing = missingCodexFlags(help.stdout);
    if (help.code !== 0 || missing.length) throw new IncompatibleCodex(release, missing);
    return release;
  };
  let launcher: string | undefined;
  if (process.platform === 'win32') {
    diagnostics?.enter('launcher');
    launcher = await prepareWindowsLauncher(cwd, options, signal, (reused) =>
      diagnostics?.lookup('launcher', reused),
    );
  }
  diagnostics?.enter('compatibility');
  const release = launcher
    ? await windowsCapabilities(executable, launcher, signal, check, (reused) =>
        diagnostics?.lookup('capabilities', reused),
      )
    : await check();
  detected?.(release);
  diagnostics?.enter('login');
  // A private home excludes project/user hooks, plugins, instructions and saved sessions.
  if (process.platform === 'darwin') await symlink(sandbox.auth, join(cwd, 'auth.json'));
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
// Native 0.177.4 can report a disabled host before turn.started, even with code_mode off.
const disabledHostNotice = z.strictObject({
  type: z.literal('item.completed'),
  item: z.strictObject({
    id: z.literal('item_0'),
    type: z.literal('error'),
    message: z.literal(
      'Code Mode is unavailable because code-mode host is disabled. Code mode will fail closed; enable `features.code_mode_host` and install `codex-code-mode-host`.',
    ),
  }),
});

/** Reject all tool events, partial turns and trailing messages, including on successful CLI exit. */
export class CodexStream {
  constructor(private readonly windows = process.platform === 'win32') {}
  private sawNotice = false;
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
      else if (
        this.windows &&
        this.stage === 1 &&
        !this.sawNotice &&
        disabledHostNotice.safeParse(value).success
      )
        this.sawNotice = true;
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
  sources: Iterable<string> = [],
  started?: () => void,
) {
  const sandbox = await isolation(executable, cwd, options.workspaceRoot);
  if (process.platform === 'win32') {
    const files = [...sources];
    if (files.length > 128 || files.some((file) => /[\r\n\0]/.test(file)))
      throw aiError('AI_CONTEXT_REJECTED');
    // Private to the launcher. The restricted process receives neither filenames nor this file.
    await writeFile(join(cwd, 'sources.txt'), files.join('\n'));
  }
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
    ...(process.platform === 'win32' ? ['--disable', 'code_mode_host'] : []),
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
    started,
  );
  if (process.platform === 'win32' && result.code === 125) throw aiError('AI_PERMISSION_DENIED');
  if (process.platform === 'win32' && result.code === 126) throw aiError('AI_AUTH_UNAVAILABLE');
  if (result.code !== 0) throw classifyFailure(result.stderr);
  return stream.finish(contract.schema, options);
}
