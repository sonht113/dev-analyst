# 0066. Choose an AI provider per task and announce automatic switches

Accepted on 2026-12-21 by owner direction. Extends [CLI provider routing](0043-cli-provider-routing.md) and [task model settings](0062-task-model-settings.md).

## Decision

The development server owns one default selection. Translation, background analysis, selected explanation, chat and coding can each prefer an explicitly enabled CLI. The trusted configuration supplies initial values through `ai.taskProviders`. The inspector sends the complete task preferences and model indexes with their revision. The server rejects stale revisions and unauthorized providers before changing any task. All tabs share the resulting settings until server restart.

Manual mode uses only the resolved provider for each task. Automatic mode tries the task preference first, then the other authorized CLI for configured quota, rate or availability errors. The original deadline and provider cooldowns apply across tasks. A preferred provider can differ from the healthy server default. Changing a task preference grants no new file, runtime text, background or edit permissions. With both CLIs enabled, follow-up requests omit previous turns.

Each new automatic switch broadcasts the task, provider pair, reason code and sequence number. Connected tabs announce the switch once and retain the reason in Settings during cooldown. The announcement describes routing. Only a successful response establishes which provider answered. Results identify the CLI and selected model, and cache hits use the matching identity. Glossary results have no AI attribution.

The source editor shows the chosen provider and model alongside the context preview. A review and its refinements keep the submitted destination. A failed edit requires an explicit new submission.

## Verification

Router tests exercise both directions of fallback, disabled permissions, manual choices and pinned edits. The Chromium analysis suite uses CLI fixtures to verify switch notices, preserved React state, coordinated tabs, task defaults and cache attribution. These checks establish local routing behavior only.
