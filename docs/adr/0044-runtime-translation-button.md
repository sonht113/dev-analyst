# ADR 0044 — Translate runtime text on demand

The owner requested a button after encountering a Japanese label without a source translation. This updates the trigger and presentation in [ADR 0038](0038-hover-coverage-api-first-actions-and-layout-translation.md#4-selected-text-that-is-not-in-source-opt-in).

The expanded Overview offers **Translate this text** once source translation has settled without an answer and the server has granted `ai.translateRuntimeText` with AI enabled. Pressing the button sends the displayed Japanese text for that selection. A complete text of up to 200 characters is required. Selection and hover leave runtime text in the browser.

The authenticated bridge checks the current route. The server screens the submitted text for secrets and uses the configured provider under the existing read-only controls and request limits. Runtime translations remain in memory, keyed by text and language. Overview displays the result and its status in the translation box. An answer for a different selection or language does not fill that box.
