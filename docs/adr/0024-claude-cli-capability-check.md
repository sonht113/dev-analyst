# ADR 0024 — Accept Claude Code releases by capability

Status: accepted by explicit owner request to support every Claude CLI version (2026-12-14). Supersedes the verified version list in [ADR 0023](0023-claude-cli-2-1-337-compatibility.md) and the exact release in [ADR 0008](0008-claude-code-provider.md).

## Context

The provider accepted only 2.1.323 and 2.1.337. The installed CLI had moved to 2.1.346, so AI stopped with `AI_CLI_INCOMPATIBLE`. Claude Code updates itself often, so a list of releases breaks on nearly every update.

## Decision

- Accept any release whose `--version` output is a recognizable Claude Code version. No release number is compared with a list.
- Before any context is sent, `--help` must advertise every option the adapter depends on (`requiredFlags`). This includes the options that remove tools, MCP servers, settings sources, commands, Chrome and session persistence. A release without one of them gets `AI_CLI_INCOMPATIBLE`, and its version is still reported.
- Keep the stream checks. The init message must report the same release as `--version`, `dontAsk`, no tool except `StructuredOutput`, no MCP servers and no skills. A violation ends the process and rejects the output.
- Accept any plugin the CLI reports as its own built-in (`path: builtin`, `source: <name>@builtin`). Built-in names differ between releases. Plugins from any other source are rejected.
- Ignore unknown informational message types. Types that mention hooks, tasks, agents, tools, permissions or control are rejected.

## Verification

On macOS arm64 with Claude Code 2.1.346 (claude.ai login), `checkReadiness({ probe: true })` returned compatible, authenticated and `nonInteractive: ready`. The probe sends only a synthetic Japanese greeting. Fixture tests cover 2.1.323, 2.1.346, 3.0.0 and a prerelease, each with an unknown built-in plugin and message type. They also cover releases that lack a required option.

## Consequences

- CLI updates no longer need a DevAnalyst release unless Claude Code removes or renames a required option.
- "Every version" means every version with the restricted no-tools options. Older releases without them cannot run safely and are refused before any source is sent.
- The stream checks run after the prompt is written. Earlier releases were verified by hand first; for new releases the adapter trusts the installed CLI to honor the options it advertises. Output from a CLI that does not is rejected, but the permitted evidence has already been sent to the provider.
