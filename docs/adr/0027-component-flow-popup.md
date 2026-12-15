# ADR 0027 — Explain the component flow and translate the screen in advance

Status: accepted by explicit owner request (2026-12-14). Replaces the card content of [ADR 0025](0025-component-hover-card.md); component ownership, outlining and panel entry from that record stay. Changes the translation consent of [ADR 0009](0009-predictive-page-preanalysis.md) and [ADR 0011](0011-translation-and-inspector-ui.md).

## Context

The hover card listed up to three requests, destinations and handlers without saying where data came from, what a handler led to, or which children a component had. Translation covered only the hovered text and waited for an explicit selection. The owner wants to understand a component's flow from the popup without opening its code.

## Decision

Hover describes the smallest component around the pointer, at any nesting level, in five sections. A section without content is left out.

1. **Translation** — every Japanese text written in the source of the component and its children, next to its Vietnamese translation.
2. **Structure** — the child tree, with repetition and conditions.
3. **Data source** — each value followed back through props, parents and state to its API, with short code lines, the endpoint and the declared response type.
4. **Conditions** — when the component or a part of it is shown, hidden or disabled, and how its data is filtered.
5. **Actions** — user event, handler and outcome: API call, state change and the components it affects, navigation, error branch.

Component names in the path and tree open that component in the same popup. The popup is at most 60% of the viewport height and scrolls. Long text lists are grouped by component and collapsed.

### Source analysis

Sections 2–5 come only from static analysis, without AI. `analyzeScreen` runs once per screen in the analysis worker and follows props through each place that renders a component. Values it cannot follow are labelled undetermined. When several places could have mounted the hovered instance and their facts differ, the popup shows the first and says so.

### Translation consent

With `ai.enabled`, nonempty `ai.permittedPaths` and `ai.autoTranslate` (default `true`), opening a screen sends its untranslated texts to Claude Code. This no longer needs `preanalysis.backgroundAI`, which still guards automatic **explanations**.

- Only the texts and short transport ids are sent. Expressions become placeholders such as `{count}`. Code, file paths, API data, DOM text and form values are not sent.
- Texts are skipped when their file is not permitted or has changed, when they look like a secret, or when their JSX is inside `data-private` or similar markers. A marker does not cover a child component whose JSX is declared elsewhere.
- Requests hold at most 40 texts and run one after another. A text left out of an answer is asked once more. Failures such as missing sign-in stop further requests until a screen is opened again.
- Hover, panel entry and following names never start Claude. Turning analysis off or closing the last tab cancels a request that is waiting or running.
- Results are stored in the local SQLite cache by file and text, so a reload, restart or edit sends only new texts.

### Protocol

`component.request` carries a component's name, file, position, revision, enclosing components and instance index. `component.update` returns bounded items. `screen.translation` pushes translations by SHA-256 text digest. The browser matches texts with the rendered page locally, only to order the list.

## Worker shutdown

Stopping an analysis worker while Node 24.15 was still loading its modules aborted the whole development server (`SIGABRT`). Workers are now stopped only after loading has finished.

## Limitations

- Static relationships do not prove that a path ran. Filters and transformations inside libraries or custom hooks outside the workspace stay undetermined.
- Texts that come from an API or are built at runtime are not listed.
- Very large screens are described partially, and the popup says so.
