# ADR 0029: Choose the translation language in the popup

## Status

Accepted on 2026-12-14 by owner request. Extends [ADR 0027](0027-component-flow-popup.md) and [ADR 0011](0011-translation-and-inspector-ui.md), which fixed Vietnamese as the only target.

## Decision

The popup and the details view have a **Translate to** list with Vietnamese and English. Vietnamese stays the default. The choice applies to translations of Japanese texts only. AI explanations and follow-up answers stay Vietnamese, and the display language of the inspector is a separate setting.

- The choice is saved in the browser with the other display preferences and applies to every screen.
- The list sits outside the part of the popup that is redrawn while results arrive, so an open list is not closed.

### Transmission

Consent does not change. Choosing a language translates the open screen with the same texts, limits and settings as opening it. It sends nothing when `ai.enabled` or `ai.autoTranslate` is off. Hover still never starts Claude.

A request that is already running finishes after a change of language, because its answer is stored and returning to that language then sends nothing. The new language waits for at most that one request. Each request has one target language; tabs with different languages are served one after another.

### Protocol and cache

- `translation.language` carries only `vi` or `en`. The browser sends it after connecting, before the page index, and on each change. The server keeps it until the tab disconnects.
- `inspector.request` names the language of the selected text. `screen.translation` names the language of its results, so the browser ignores the progress of a language that is no longer shown.
- Results, failures and SQLite records are separate for each language. Existing Vietnamese records stay valid.
- The model must return the requested language code, otherwise the answer is rejected.
- The details view now uses the same translation request as the screen. It sends the text alone instead of the text with its source line.

## Limitations

- The returned language code does not prove that the text is in that language.
- Changing the language in the details view requests the selection again. Finished follow-up answers stay visible; a running one is cancelled.
