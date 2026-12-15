# ADR 0035: Send declarations with explanations and match conditional texts

## Status

Accepted on 2026-12-15 by owner request. Extends [ADR 0008](0008-claude-code-provider.md) and [ADR 0011](0011-translation-and-inspector-ui.md).

## Context

Testing `0.1.0-beta.3` on a Japanese React application showed two gaps on a button written as `disabled={soldOut || reachedLimit}` with the content `{soldOut ? '在庫切れ' : reachedLimit ? '在庫上限です' : 'カートに追加'}`.

- The popup showed how `soldOut` and `reachedLimit` are declared, but the AI context carried only the code of each finding, so Claude answered that it could not tell how they are computed.
- The details view found no source text for the button, although the screen translation had all three texts. Per-element translation accepted only static JSX text.

## Decision

- Value, condition, visibility and disabled findings carry optional `declarations`: variables with an initializer, declared in the same file as the expression, whose whole text is at most 240 characters. Parameters, longer declarations and declarations in other files are left out. Only one level is followed.
- The AI provider checks every declaration against the current source at its location, as it does for conditions, and rejects the request on a mismatch. Each one is sent once as a citable fact, at most 16 per request, and only while the request stays within its context and token limits.
- An element whose content is built only from string literals and `?:` or `&&` keeps every possible text, at most eight. The server translates the one whose digest matches the digest from the browser. The browser still sends no text.
- Static and explanation cache schema versions change, so stored results without declarations are not reused.

## Consequences

An explanation request can send more lines of a permitted file that it already reads and scans for secrets. No new file becomes readable and consent settings are unchanged. Values that come from another file, from a parameter or from a second level of declarations remain unknown to the explanation. Content that mixes a runtime value, such as `{count}点`, still has no per-element translation. Selected analyses and explanations are computed once more after the upgrade.
