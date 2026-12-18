# ADR 0043 – Claude Code and Codex CLI routing

Accepted for the beta.8 candidate, 2026-12-17.

## Context

A developer with both CLI subscriptions needs to continue inspecting an element after Claude reaches its usage limit. Switching accounts changes the destination of potentially sensitive source evidence. The application also shares screen batches and pre-analysis across tabs.

## Decision

One Node router per dev server owns the allowed destinations, manual choice, cooldowns and bounded queue. It serves selected explanations, follow-up questions, QA drafts, screen and selected translations, and explicitly enabled background explanations. Claude is the default for legacy configurations. The configured provider list replaces that grant. Auto fallback requires both providers and explicit mode selection. The authenticated browser sends only a fixed choice or a login check. Other tabs receive a sanitized status. The server cancels queued and active operations when the choice changes. Restarting restores project settings.

A request shares one deadline across the queue, transient retries and at most one provider change. Only recognized availability, auth, rate and quota errors qualify, subject to configuration. The next eligible request after cooldown tries the preferred provider again. Exhausted destinations leave deterministic results available. No timer sends data to probe quota. With both destinations enabled, follow-ups use the current question and selected evidence to avoid forwarding prior turns. Browser translations and runtime text caches reset on destination changes. Selected and screen persistence use provider and model keys. Skip a selected cache write if routing changed during the request. Background AI persistence requires a fixed destination.

[ADR 0046](0046-coding-model-effort-context.md) adds a coding-specific choice in the source editor. Each proposal stays with the selected provider and model even in automatic mode. The shared choice for other tabs remains unchanged.

## CLI boundary

Keep the [Claude controls](0008-claude-code-provider.md). Both adapters use the same source policy, snapshot checks, secret filter, citations, bounded subprocess transport, cancellation and Zod validation. Codex beta support targets the native macOS CLI 0.177.4. Discovery checks version, required flags and ChatGPT login. A private temporary home links to the existing file login selected by [ADR 0057](0057-macos-codex-login.md). An outer macOS sandbox denies forks, denies project data access and restricts writes to the temporary directory and device streams. It permits system runtime files, the trusted executable and the login file. The CLI needs network access for inference. Its own read-only mode, disabled shell, hooks, plugins, agents, search and other tools, isolated configuration and strict event validation provide additional controls. Inputs travel over stdin. Only a completed final answer with valid usage and schema is accepted. The login may require a separate refresh via the normal CLI. The trusted native executable, system policy and provider remain trust boundaries. The Codex transport has no Claude-specific USD cap.

[ADR 0048](0048-windows-codex.md) adds native Windows x64 support for the same release. Other Codex versions and platforms fail compatibility checks. The default Claude flow continues to use capability detection. See [configuration and data transmission](../configuration.md#ai-providers) and the [Codex non-interactive interface](https://developers.openai.com/codex/noninteractive/).
