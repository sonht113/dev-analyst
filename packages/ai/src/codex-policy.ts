import { DevAnalystError } from '@devanalyst/core';

// Admit releases only after testing the sandbox, switches and event stream together.
const testedVersions = Object.freeze(
  process.platform === 'win32' && process.arch === 'x64'
    ? ['0.177.4', '0.177.3']
    : process.platform === 'darwin'
      ? ['0.177.4']
      : [],
);
const required = [
  '--model',
  '--config',
  '--disable',
  '--ignore-user-config',
  '--ignore-rules',
  '--strict-config',
  '--ephemeral',
  '--output-schema',
  '--sandbox',
  '--json',
  '--skip-git-repo-check',
];
export function parseCodexVersion(output: string) {
  return /^codex-cli (\d{1,5}\.\d{1,5}\.\d{1,5})\r?\n?$/.exec(output)?.[1] ?? null;
}

export function missingCodexFlags(help: string) {
  const flags = new Set<string>();
  for (const line of help.split(/\r?\n/)) {
    const match = /^\s*(?:-[a-zA-Z],\s+)?(--[a-z][a-z-]*)(?=[\s=]|$)/.exec(line);
    if (match?.[1]) flags.add(match[1]);
  }
  return required.filter((flag) => !flags.has(flag));
}

export class IncompatibleCodex extends DevAnalystError {
  constructor(
    readonly version: string | null,
    readonly missing: readonly string[] = [],
  ) {
    super(
      'AI_CLI_INCOMPATIBLE',
      missing.length
        ? 'The native Codex CLI lacks required options. Check the executable and install a tested build.'
        : 'Use a tested native Codex CLI version. See the Codex diagnostic for supported releases.',
    );
  }
}
export function requireCodexVersion(output: string, code: number | null) {
  const version = parseCodexVersion(output);
  if (code !== 0 || !version || !testedVersions.includes(version))
    throw new IncompatibleCodex(version);
  return version;
}

type Stage =
  | 'platform'
  | 'executable'
  | 'isolation'
  | 'launcher'
  | 'compatibility'
  | 'login'
  | 'inference'
  | 'complete';
const recovery: Record<Stage, string> = {
  platform: 'Use native Windows x64 or macOS and check AI consent.',
  executable: 'Check PATH or configure the absolute native CLI executable.',
  isolation:
    'Check private project and temporary directories and the location of the login directory.',
  launcher: 'Check the x64 .NET Framework compiler and permission to run local executables.',
  compatibility:
    'Use a tested CLI with all required flags. Check sandbox permissions if access was denied.',
  login:
    'Run codex login status in this session and renew the private ChatGPT file login if necessary.',
  inference: 'Check model access, quota, connectivity and certificate trust before trying again.',
  complete: 'No action required.',
};

function recoveryFor(stage: Stage, error?: DevAnalystError) {
  switch (error?.code) {
    case 'AI_AUTH_UNAVAILABLE':
      return recovery.login;
    case 'AI_PERMISSION_DENIED':
      return 'Check project and login permissions and confirm that the CLI and login have not changed.';
    case 'AI_DISABLED':
      return 'Enable Codex and AI explicitly before requesting a probe.';
    case 'AI_QUOTA_EXHAUSTED':
      return 'Check the Codex account quota before trying again.';
    case 'AI_RATE_LIMITED':
      return 'Wait for the Codex rate limit to reset.';
    case 'AI_TIMEOUT':
      return 'Check the recorded stage and the configured AI deadline.';
    case 'AI_INVALID_OUTPUT':
      return 'Check the CLI release and the structured response contract.';
    case 'AI_PROVIDER_UNAVAILABLE':
      return stage === 'complete' ? 'Check temporary directory cleanup.' : recovery[stage];
    default:
      return recovery[stage];
  }
}

/** All values are bounded and allowlisted. Never copy paths, process output or login data. */
export class CodexCheck {
  private stage: Stage = 'platform';
  private readonly cache: Partial<Record<'launcher' | 'capabilities', 'reused' | 'miss'>> = {};
  lookup(key: 'launcher' | 'capabilities', reused: boolean) {
    this.cache[key] = reused ? 'reused' : 'miss';
  }
  private started = performance.now();
  private readonly elapsed: Partial<Record<Stage, number>> = {};
  enter(stage: Stage) {
    const now = performance.now();
    this.elapsed[this.stage] = Math.round(now - this.started);
    this.started = now;
    this.stage = stage;
  }
  report(error?: DevAnalystError) {
    const stage = this.stage;
    return {
      stage,
      platform: process.platform,
      cache: { ...this.cache },
      probeAttempted: this.elapsed.inference !== undefined || stage === 'inference',
      architecture: process.arch,
      loginSource:
        (process.platform === 'win32' || process.platform === 'darwin') && process.env['CODEX_HOME']
          ? 'CODEX_HOME'
          : 'profile',
      testedVersions,
      missingFlags: error instanceof IncompatibleCodex ? error.missing : [],
      elapsedMs: { ...this.elapsed, [stage]: Math.round(performance.now() - this.started) },
      recovery: recoveryFor(stage, error),
    };
  }
}
export type CodexDiagnostics = ReturnType<CodexCheck['report']>;
