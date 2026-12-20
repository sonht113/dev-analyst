import { DevAnalystError } from '@devanalyst/core';
import { expect, it } from 'vitest';
import {
  CodexCheck,
  missingCodexFlags,
  parseCodexVersion,
  requireCodexVersion,
} from './codex-policy.js';

it('only accepts complete native version lines and rejects untested releases', () => {
  expect(parseCodexVersion('codex-cli 0.177.4\r\n')).toBe('0.177.4');
  for (const output of [
    'codex-cli 0.177.4-dev',
    'codex-cli 0.177.4\nprivate',
    'codex-cli 123456.0.4',
    '0.177.4',
  ])
    expect(parseCodexVersion(output)).toBeNull();
  expect(() => requireCodexVersion('codex-cli 0.177.5', 0)).toThrow(
    expect.objectContaining({ code: 'AI_CLI_INCOMPATIBLE', version: '0.177.5' }),
  );
  expect(() => requireCodexVersion('codex-cli 0.177.4', 1)).toThrow();
});
it('requires exact option declarations, including the safety and JSONL switches', () => {
  const help = [
    '  -c, --config <KEY>',
    ' --model=NAME',
    ' --disable <FEATURE>',
    '--json-output',
    '  --ignore-user-config',
    '--ignore-rules',
    '--ephemeral',
    '--skip-git-repo-check',
    '--sandboxed',
    '--output-schema',
    '--strict-config',
    'See --sandbox and --json for details',
  ].join('\r\n');
  expect(missingCodexFlags(help)).toEqual(['--sandbox', '--json']);
  expect(missingCodexFlags(help + '\n-s, --sandbox <mode>\n--json')).toEqual([]);
});
it('never echoes process output or raw failure text in diagnostics', () => {
  const check = new CodexCheck();
  check.enter('compatibility');
  try {
    requireCodexVersion('codex-cli 0.177.4\nPRIVATE_STRING', 0);
    throw new Error('invalid version accepted');
  } catch (error) {
    expect(error).toMatchObject({ code: 'AI_CLI_INCOMPATIBLE', version: null });
    expect(JSON.stringify(error)).not.toContain('PRIVATE_STRING');
  }
  const failure = new DevAnalystError('AI_RATE_LIMITED', 'PRIVATE_STRING');
  expect(JSON.stringify(check.report(failure))).not.toContain('PRIVATE_STRING');
  expect(check.report()).toMatchObject({
    stage: 'compatibility',
    probeAttempted: false,
    missingFlags: [],
  });
});
