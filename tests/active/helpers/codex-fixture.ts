import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

export const hasCodexSandbox = process.platform === 'win32' || process.platform === 'darwin';

/** Each fixture runs in the real sandbox, without a secondary interpreter process. */
export async function codexFixture(
  root: string,
  version: '0.177.4' | '0.177.3' | '0.1.0' = '0.177.4',
  profile = root,
) {
  const path = join(root, 'codex-fixture');
  const answer = (value: unknown) =>
    JSON.stringify({
      type: 'item.completed',
      item: { type: 'agent_message', phase: 'final_answer', text: JSON.stringify(value) },
    });
  const translation = answer({
    language: 'vi',
    translations: [{ id: 't1', text: 'Codex translation' }],
  });
  const edit = answer({ replacement: '<button>確認</button>' });
  const names = answer({ suite: 'Codex review', cases: [{ id: 'R1', title: 'Approved result' }] });
  const draft = answer({
    kind: 'qaDraft',
    language: 'vi',
    title: 'Codex QA',
    given: 'Open',
    steps: ['Select'],
    expected: 'Done',
  });
  const explanation = answer({
    language: 'vi',
    explanations: [
      {
        kind: 'behavior',
        text: 'Codex response',
        confidence: 'UNKNOWN',
        evidenceIds: [],
        uiTextId: null,
      },
    ],
  });
  if (process.platform === 'win32') {
    // The sandbox blocks child processes, so the CLI itself must run all checks.
    const cli = path + '.exe';
    const source = path + '.cs';
    const compiler = join(
      process.env['SystemRoot'] ?? 'C:\\Windows',
      'Microsoft.NET/Framework64/v4.0.30319/csc.exe',
    );
    const login = join(profile, '.codex');
    await mkdir(login, { recursive: true });
    await writeFile(join(login, 'auth.json'), '{"fixture":true}');
    await writeFile(join(root, 'private.txt'), 'private');
    const literals = Object.entries({
      root,
      login,
      version,
      translation,
      names,
      edit,
      draft,
      explanation,
    }).map(([key, value]) => 'public const string ' + key + ' = ' + JSON.stringify(value) + ';');
    await writeFile(source, 'static class Data {' + literals.join('\n') + '}');
    await promisify(execFile)(
      compiler,
      [
        '/noconfig',
        '/nologo',
        '/codepage:65001',
        '/r:System.dll',
        '/out:' + cli,
        source,
        resolve('tests/fixtures/codex-windows.cs'),
      ],
      { windowsHide: true, timeout: 10000 },
    );
    // The .NET runtime reopens its own assembly. Only the disposable fixture needs this grant.
    await promisify(execFile)(
      join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32/icacls.exe'),
      [cli, '/grant', '*S-1-5-32-545:(RX)'],
      { windowsHide: true, timeout: 5000 },
    );
    return cli;
  }
  await writeFile(
    path,
    `#!/bin/sh
case "$1" in
  --version) echo "codex-cli ${version}"; exit 0 ;;
  exec) printf '%s\\n' --model --config --ignore-user-config --ignore-rules --strict-config --ephemeral --output-schema --sandbox --json --disable --skip-git-repo-check; exit 0 ;;
  login) echo "Logged in using ChatGPT" >&2; exit 0 ;;
esac
case "$*" in
  *"--no-daemon exec"*"--sandbox read-only"*"--disable shell_tool"*"--disable hooks"*"web_search="*) ;;
  *) exit 2 ;;
esac
[ -z "$ANTHROPIC_API_KEY$OPENAI_API_KEY" ] || exit 2
[ -r schema.json ] || exit 2
if { read -r secret < "\${0%/*}/src/App.tsx" || [ -n "$secret" ]; } 2>/dev/null; then exit 2; fi
input=''
while IFS= read -r line || [ -n "$line" ]; do input="$input$line"; done
echo '{"type":"thread.started"}'
echo '{"type":"turn.started"}'
case "$input" in
  *'"texts"'*) printf '%s\\n' '${translation}' ;;
  *'"unitTests"'*) printf '%s\\n' '${names}' ;;
  *'"qaCase"'*) printf '%s\\n' '${draft}' ;;
  *'"fragment"'*) case "$input" in
    *'P2 benchmark'*'function submit'*) expected=high ;;
    *'P2 benchmark'*'const canSave'*) expected=medium ;;
    *'P2 benchmark'*) case "$*" in
      *'model_reasoning_effort="low"'*) expected=low ;;
      *) expected=medium ;;
    esac ;;
    *) expected=high ;;
  esac
  case "$*" in
    *'model_reasoning_effort="'$expected'" --model gpt-6.3-astra'*) ;;
    *) exit 2 ;;
  esac
  printf '%s\\n' '${edit}' ;;
  *) printf '%s\\n' '${explanation}' ;;
esac
echo '{"type":"turn.completed","usage":{"input_tokens":36,"output_tokens":18}}'
`,
    { mode: 0o700 },
  );
  return path;
}
