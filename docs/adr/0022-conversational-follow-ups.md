# ADR 0022 — Conversational follow-up questions

Status: accepted by explicit owner request to deliver F16 (2026-12-05).

## Context

F16 requires developers to ask AI follow-up questions about a selected element. The Claude provider already accepted a `question`. The inspector only sent fixed server-side questions and had no UI, protocol message or conversation state for developer questions.

## Decision

1. **Protocol.** The browser sends `inspector.ask` with the active selection's `requestId`, a new `questionId`, the element identity/revision, the route and the developer's question. The question is 1–500 printable characters (newlines allowed). Answers use the existing `inspector.update` message on a new `followup` lane. Only that lane carries `questionId`, and it always does. Both the core schema and the browser validator enforce this.
2. **Scope and consent.** A question is accepted only for the client's current **expanded** selection on the same route. Otherwise the server answers `NO_ACTIVE_SELECTION`. AI must be enabled with permitted paths, as for selected analysis. Hover, rendering and panel entry never send questions. Excluded routes answer `ROUTE_EXCLUDED`.
3. **Context.** The provider receives the same selected source evidence as the selected explanation (at most 24 findings). The server revalidates source hashes before and after inference and reports `STALE` on change. The provider's existing secret, path, size and token checks apply to the question. A rejected question returns `AI_CONTEXT_REJECTED` or `AI_BUDGET_EXCEEDED`.
4. **Conversation state.** The server keeps the last two question/answer pairs per selection in memory, clipped and labelled as model-authored INFERRED text. The combined instruction stays within the provider's 2000-character question limit by dropping the oldest turns first. History ends with the selection: a new selection, route change, source change, disconnect or analysis off clears it. Questions and answers are never cached, persisted or logged.
5. **Bounds.** One follow-up runs per selection at a time (`FOLLOWUP_BUSY`), with at most eight per selection (`FOLLOWUP_LIMIT`). Each has its own abort controller and a deadline of `ai.timeoutMs` + 10 s (`AI_TIMEOUT`). Cancelling the selection cancels its follow-up. `inspector.cancel` with a `questionId` cancels only that question.
6. **Presentation.** Expanded inspection shows an "Ask about this element" section with a labelled textarea (Enter sends, Shift+Enter adds a line), a transmission notice, and a polite live log of turns. Plain containers are used, so the panel adds no `<form>` or extra landmark to the host page. Answers are capped at INFERRED and cite their source evidence with editor navigation. English, Vietnamese and Japanese labels are provided.

## Consequences

- The developer's typed question is the only new user text that leaves the page. Rendered DOM text still travels only as a digest. The E2E suite checks that page text is absent from WebSocket frames.
- Answers are not reused across selections. Asking the same question again calls Claude again.
- Live authenticated answer quality remains unverified. Tests use the repository's owned Claude CLI fixture.
