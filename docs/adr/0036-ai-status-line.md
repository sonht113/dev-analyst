# ADR 0036: Show whether Claude can be used

## Status

Accepted on 2026-12-15 by owner request. Extends [ADR 0008](0008-claude-code-provider.md).

## Context

A developer could not tell after installation whether AI was connected. A missing or signed-out CLI appeared only after a translation had already failed, and success was never reported.

## Decision

- When the bridge is ready and `ai.enabled` is true, the server runs the existing readiness check once: CLI version, required options and `claude auth status`. It sends nothing to a model and does not delay Vite startup.
- The terminal prints one line and the popup shows one line: off, ready, or why it cannot be used. Both follow `inspector.language`, except that the popup uses the display language chosen in the browser. `logLevel: 'silent'` hides the terminal line; `warn` and `error` keep only problems.
- A translation failure that affects every request, such as an exhausted quota, replaces the status.
- The browser receives a new `ai.status` bridge event with a state and a stable error code. No CLI output or account data is sent.

## Consequences

Enabling AI now starts the CLI at every dev server start, without inference cost. "Ready" means installed and signed in; quota and network failures can still appear with the first request. Failures of explanations and follow-up questions appear in their own panel sections and do not change the status line.
