import { execFile, spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, extname, isAbsolute, join } from 'node:path';
import { DevAnalystError } from '@devanalyst/core';
import { aiError, type Options } from './options.js';

export function cancellation(signal: AbortSignal): DevAnalystError {
  return signal.reason instanceof DevAnalystError ? signal.reason : aiError('CANCELLED');
}
export class Deadline {
  readonly started = performance.now();
  readonly controller = new AbortController();
  readonly signal: AbortSignal = this.controller.signal;
  private readonly timer: ReturnType<typeof setTimeout>;
  private readonly abort = () => this.controller.abort(aiError('CANCELLED'));
  constructor(
    private readonly ms: number,
    private readonly parent?: AbortSignal,
  ) {
    this.timer = setTimeout(() => this.controller.abort(aiError('AI_TIMEOUT')), ms);
    parent?.addEventListener('abort', this.abort, { once: true });
    if (parent?.aborted) this.abort();
  }
  check(): void {
    if (performance.now() - this.started >= this.ms) this.controller.abort(aiError('AI_TIMEOUT'));
    if (this.signal.aborted) throw cancellation(this.signal);
  }
  dispose(): void {
    clearTimeout(this.timer);
    this.parent?.removeEventListener('abort', this.abort);
  }
}
/** Slots include preparation, subprocesses, retries and cleanup. Queued requests retain their original deadline. */
export class RequestGate {
  private active = 0;
  private readonly queue: { grant: () => void; priority: number; skipped: number }[] = [];
  constructor(
    private readonly concurrency: number,
    private readonly maximum: number,
  ) {}
  async run<T>(signal: AbortSignal, work: () => Promise<T>, priority = 2): Promise<T> {
    if (signal.aborted) throw cancellation(signal);
    if (this.active >= this.concurrency) {
      if (this.queue.length >= this.maximum) throw aiError('AI_QUEUE_FULL');
      await new Promise<void>((resolve, reject) => {
        const grant = () => {
          signal.removeEventListener('abort', abort);
          resolve();
        };
        const abort = () => {
          const index = this.queue.findIndex((entry) => entry.grant === grant);
          if (index >= 0) this.queue.splice(index, 1);
          reject(cancellation(signal));
        };
        this.queue.push({ grant, priority, skipped: 0 });
        signal.addEventListener('abort', abort, { once: true });
      });
    } else this.active++;
    try {
      if (signal.aborted) throw cancellation(signal);
      return await work();
    } finally {
      // Age by grants, not wall time. After four bypasses even background work
      // ties coding. A strict comparison preserves arrival order on ties.
      let best = 0,
        rank = Infinity;
      for (const [index, entry] of this.queue.entries()) {
        const score = Math.max(0, entry.priority - entry.skipped);
        if (score < rank) {
          best = index;
          rank = score;
        }
      }
      for (let i = 0; i < best; i++) {
        const entry = this.queue[i];
        if (entry) entry.skipped++;
      }
      const next = this.queue.splice(best, 1)[0];
      if (next) next.grant();
      else this.active--;
    }
  }
}
export async function pause(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw cancellation(signal);
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(cancellation(signal));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
export interface Executable {
  readonly path: string;
  readonly identity: string;
}
export async function fileIdentity(file: string): Promise<string> {
  const item = await stat(file, { bigint: true });
  if (!item.isFile()) throw aiError('CLI_NOT_INSTALLED');
  // Keep the full NTFS file ID and timestamps. The Windows launcher compares the opened handle.
  return [item.dev, item.ino, item.size, item.mtimeNs, item.ctimeNs].join(':');
}
const windows = process.platform === 'win32';
const systemRoot = process.env['SystemRoot'] ?? 'C:\\Windows';
const systemDirectory = join(systemRoot, 'System32');

export async function resolveExecutable(command: string): Promise<Executable> {
  if (/\.(?:bat|cmd)$/i.test(command)) throw aiError('AI_CLI_INCOMPATIBLE');
  if (windows && !extname(command)) command += '.exe';
  const candidates = isAbsolute(command)
    ? [command]
    : command.includes('/') || command.includes('\\')
      ? []
      : (process.env['PATH'] ?? '')
          .split(delimiter)
          .filter(isAbsolute)
          .map((path) => join(path, command));
  for (const candidate of candidates) {
    try {
      const path = await realpath(candidate);
      if (windows && extname(path).toLowerCase() !== '.exe') throw aiError('AI_CLI_INCOMPATIBLE');
      await access(path, constants.X_OK);
      return { path, identity: await fileIdentity(path) };
    } catch (error) {
      if (error instanceof DevAnalystError && error.code === 'AI_CLI_INCOMPATIBLE') throw error;
      /* Try only the remaining explicit PATH candidates. */
    }
  }
  throw aiError('CLI_NOT_INSTALLED');
}
export function processEnvironment(options: Options): NodeJS.ProcessEnv {
  // No inherited NODE_OPTIONS, loader paths, CLI overrides, telemetry, helper commands or project variables.
  const env: NodeJS.ProcessEnv = {
    HOME: homedir(),
    PATH: windows ? systemDirectory : '/usr/bin:/bin:/usr/sbin:/sbin',
    ...(windows ? { SystemRoot: systemRoot, USERPROFILE: homedir() } : {}),
    LANG: 'en_US.UTF-8',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    CLAUDE_CODE_MAX_RETRIES: '0',
    MAX_STRUCTURED_OUTPUT_RETRIES: '0',
    CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(options.maxOutputTokens),
    MAX_THINKING_TOKENS: '0',
    CLAUDE_CODE_DISABLE_THINKING: '1',
    CLAUDE_CODE_SKIP_PROMPT_HISTORY: '1',
  };
  // macOS stores claude.ai login in the user's Keychain and the CLI looks it up by USER.
  const user = process.env['USER'];
  if (user && /^[a-zA-Z0-9._-]{1,64}$/.test(user)) env['USER'] = user;
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}
export interface ProcessResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}
export async function runProcess(
  executable: Executable,
  args: readonly string[],
  cwd: string,
  options: Options,
  signal: AbortSignal,
  input = '',
  observe?: (chunk: string, final: boolean) => void,
  sandbox?: { env: NodeJS.ProcessEnv; launcher?: { command: string; prefix: string[] } },
  started?: () => void,
): Promise<ProcessResult> {
  if (signal.aborted) throw cancellation(signal);
  try {
    if ((await fileIdentity(executable.path)) !== executable.identity)
      throw aiError('AI_CLI_INCOMPATIBLE');
  } catch (error: unknown) {
    throw error instanceof DevAnalystError ? error : aiError('CLI_NOT_INSTALLED');
  }
  if (signal.aborted) throw cancellation(signal);
  return new Promise((resolve, reject) => {
    const command = sandbox?.launcher?.command ?? executable.path;
    const argv = [...(sandbox?.launcher?.prefix ?? []), ...args];
    const child = spawn(command, argv, {
      cwd,
      env: sandbox?.env ?? processEnvironment(options),
      shell: false,
      detached: !windows,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '',
      stderr = '',
      bytes = 0,
      failure: DevAnalystError | undefined;
    let force: ReturnType<typeof setTimeout> | undefined;
    let abandon: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const kill = (kind: NodeJS.Signals) => {
      if (windows) {
        if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
        // Windows has no negative-PID process groups. Kill the tree before its parent exits.
        if (kind === 'SIGTERM') {
          execFile(
            join(systemDirectory, 'taskkill.exe'),
            ['/PID', String(child.pid), '/T', '/F'],
            { windowsHide: true, timeout: 1000 },
            (error) => {
              if (error && !done) child.kill('SIGKILL');
            },
          );
        } else child.kill('SIGKILL');
        return;
      }
      try {
        if (child.pid) process.kill(-child.pid, kind);
      } catch (error: unknown) {
        if (!(
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'ESRCH'
        ))
          failure ??= aiError('AI_PROVIDER_UNAVAILABLE');
      }
    };
    const finish = (code: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(force);
      clearTimeout(abandon);
      signal.removeEventListener('abort', abort);
      if (failure) reject(failure);
      else resolve({ code, stdout, stderr });
    };
    const stop = (error: DevAnalystError) => {
      if (failure || done) return;
      failure = error;
      kill('SIGTERM');
      if (!windows) force = setTimeout(() => kill('SIGKILL'), 200);
      abandon = setTimeout(() => {
        kill('SIGKILL');
        child.stdin.destroy();
        child.stdout.destroy();
        child.stderr.destroy();
        finish(null);
      }, 1500);
    };
    const abort = () => stop(cancellation(signal));
    signal.addEventListener('abort', abort, { once: true });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > options.maxOutputBytes) {
        stop(aiError('AI_BUDGET_EXCEEDED'));
        return;
      }
      stdout += chunk;
      try {
        observe?.(chunk, false);
      } catch (error: unknown) {
        stop(error instanceof DevAnalystError ? error : aiError('AI_INVALID_OUTPUT'));
      }
    });
    child.stderr.on('data', (chunk: string) => {
      if (Buffer.byteLength(stderr) + Buffer.byteLength(chunk) > 16384)
        stop(aiError('AI_BUDGET_EXCEEDED'));
      else stderr += chunk;
    });
    child.stdin.on('error', () => {
      /* EPIPE is classified from process exit/output, never logged with input. */
    });
    child.on('error', () => {
      failure ??= aiError('AI_PROVIDER_UNAVAILABLE');
      finish(null);
    });
    child.on('close', (code) => {
      if (!failure)
        try {
          observe?.('', true);
        } catch (error: unknown) {
          failure = error instanceof DevAnalystError ? error : aiError('AI_INVALID_OUTPUT');
        }
      // Terminate inherited pipe holders even if the CLI exited first.
      if (failure) kill('SIGKILL');
      finish(code);
    });
    if (started)
      child.once('spawn', () => {
        try {
          started();
        } catch {
          stop(aiError('AI_PROVIDER_UNAVAILABLE'));
        }
      });
    if (signal.aborted) abort();
    if (!failure) child.stdin.end(input);
    else child.stdin.end();
  });
}
