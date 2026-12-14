# ADR 0023 — Verify Claude Code 2.1.337 and fix the live connection

Status: accepted by explicit owner request to connect Claude correctly (2026-12-05). The verified version list is superseded by [ADR 0024](0024-claude-cli-capability-check.md); the schema and `USER` fixes remain.

## Context

ADR 0008 supports exactly Claude Code 2.1.323 and requires other releases to fail closed until verified. The installed CLI was 2.1.337. Running the adapter's exact arguments against it showed three problems. Two of them were defects that also affected live use on macOS:

1. `--json-schema` rejected the response schema: `no schema with key or ref "https://json-schema.org/draft/2020-12/schema"`. `z.toJSONSchema` adds that meta-schema URI.
2. Inference answered `Not logged in` while `auth status` in a normal shell reported a claude.ai login. The provider's environment allowlist dropped `USER`, which the CLI uses to find the macOS Keychain login. With only `HOME`, `PATH` and `LANG`, `auth status` reported `loggedIn: false` (reproduced three times; adding `USER` alone fixed it).
3. The release check and stream metadata required exactly `2.1.323`. 2.1.337 also reports a new built-in plugin, `cc-plugin-verbs`.

## Decision

- Remove `$schema` from the generated response schema. The remaining keywords (`type`, `properties`, `required`, `enum`, `const`, `anyOf`, length/item bounds, `pattern`, `format`) are shared by common drafts. Response validation still uses the same Zod schema.
- Pass `USER` to the CLI when it is a plain account name (`[a-zA-Z0-9._-]{1,64}`). It carries no credential. All other inherited variables stay excluded.
- Replace the single version with a verified list: `2.1.323` and `2.1.337`. `--version` must report a listed release, and the stream's `init.claude_code_version` must equal that same release. Readiness reports the detected release.
- Accept `cc-plugin-verbs` only as a built-in plugin (`path: builtin`, `source: cc-plugin-verbs@builtin`). The tools list must still be exactly `StructuredOutput`, with no MCP servers, no skills and `permissionMode: dontAsk`.

## Verification

On macOS arm64 with Claude Code 2.1.337 (claude.ai login):

- All required flags are present in `--help`. `--max-turns` is accepted though not listed.
- The stream's init metadata reported only `StructuredOutput`, no MCP servers or skills, and `dontAsk`.
- `checkReadiness({ probe: true })` returned compatible, authenticated and `nonInteractive: ready`. The probe sends only a synthetic Japanese greeting.
- A temporary Vite app with synthetic source returned a live selected explanation and a live follow-up answer, both READY. Answers were INFERRED or UNKNOWN and cited `src/App.tsx` and `src/service.ts`. The app was deleted afterwards. No repository source was sent.

## Consequences

- A newer CLI release still fails with `AI_CLI_INCOMPATIBLE` until it is verified the same way and added to the list.
- 2.1.323 was not re-run live in this session. Its acceptance is unchanged and still covered by the owned CLI fixture.
- The fixed live connection is not in the published betas.
