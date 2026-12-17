import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Uses shell builtins only. The same macOS profile used for Codex prevents launching child commands. */
export async function codexFixture(root: string) {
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
  await writeFile(
    path,
    `#!/bin/sh
case "$1" in
  --version) echo "codex-cli 0.177.4"; exit 0 ;;
  exec) echo "--model --config --ignore-user-config --ignore-rules --strict-config --ephemeral --output-schema --sandbox --json"; exit 0 ;;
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
  *'"qaCase"'*) printf '%s\\n' '${draft}' ;;
  *'"fragment"'*) case "$*" in
    *'model_reasoning_effort="high" --model gpt-6.3-astra'*) ;;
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
