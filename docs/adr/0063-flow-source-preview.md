# 0063. Local code context for Business steps

Accepted on 2026-12-20. Extends [ADR 0052](0052-business-flow.md).

## Context

A short expression can omit the error handling around an API call. A reducer branch can be represented by just its case label. Including every handler body in the controls projection would increase hover traffic and expose code before the user chooses a step.

## Decision

The screen worker keeps at most 2,048 mappings from step anchors to enclosing source ranges. These coordinates are independent of provider evidence. The inspector requests a preview only when a user activates a step, using the current controls snapshot, item ordinal, step group and index. Node checks the client, route, component and active run. It resolves positions from delivered items, reads through workspace access and checks the analyzed file hashes and source privacy rules. Each client can have one active read and one pending selection.

The preview contains the selected block and up to two related blocks from the static call path. Each preview is bounded to 32 lines and 4,096 characters within the bridge frame budget. Truncated blocks include their full line count. The user can request one entire block by its ordinal. Node reconstructs the same preview order and repeats the workspace, privacy and hash checks. It sends that block in byte-limited frames within the 256 KiB workspace file limit. The inspector assembles matching fragments before displaying the result. It keeps the original evidence when the preview is unavailable and ignores superseded responses. The preview adds no AI request, persistent source cache or file access by client-supplied path.

## Consequences

The [Business tab](../inspector-ui.md#nghiệp-vụ) can show a JSX control, handler or individual switch branch. A switch preview stays within its branch. When the enclosing handler exceeds the preview limits, expansion can reveal the complete handler after an independent privacy check. Very large blocks use plain text with selected lines highlighted to bound DOM work. The original source position remains the editor destination. The code establishes possible paths only.
