# ADR 0057 — Use the current Codex session on macOS

## Context

During live Next.js verification the session CLI could run the selected model, but the macOS adapter used the default profile and received a workspace credit error. Both profiles passed login discovery. Selecting the wrong account changes which workspace receives permitted source.

## Decision

Follow the session's explicit `CODEX_HOME` on macOS as on [Windows](0048-windows-codex.md). An unset or empty variable keeps the default profile. An override must be an absolute, canonical directory inside the user profile and outside the workspace. Require user ownership and reject group or world write permission on that directory. Only a private, user-owned regular `auth.json` with one link is eligible. Reject missing or unsafe overrides without trying the default login.

Keep the [macOS sandbox](0043-cli-provider-routing.md) and temporary home. Only the login file is linked read-only. Configuration, session history and hooks remain outside the allowlist. Diagnostics report the source category without a path. A workspace out of credits maps to `AI_QUOTA_EXHAUSTED` and follows the existing routing policy.

## Consequences

Start the development server from the intended Codex session. A valid login does not imply available credit or model access. The [Next.js live checks](../testing.md#kiểm-tra-bằng-codex-thật) require completed inference with Codex as the sole provider.
