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

## Update · 2026-12-31 · Questions about failed test cases

**Ask AI why it fails** prepares a question about a tested function, but the selected element only calls that function. The model received the element and asked for the code of the function. On request of the owner, such a question now carries the source of the tested code.

- `inspector.ask` has an optional `target`, the id of an entry in the list of test targets that the server sent to this client. The page cannot name a file, a range or code. An unknown id, another selection or changed source answers `STALE`, and nothing is sent.
- The server takes the declaration of the target and follows its static definitions to helpers and constants, nearest first, at most 16 ranges. It does not follow props to a caller. A long declaration is split at line ends. The excerpts replace the evidence of the element and pass the same path, secret, size and hash checks as any other excerpt.
- When the tested source is too large or its content is refused, the evidence of the element is sent as before and the model is told what is missing. When its file lies outside `ai.permittedPaths`, the existing check rejects the whole request.
- The notice below the question names the function whose source is sent. Clearing the question, sending it or selecting another element removes the target.
- The actual result, errors and logs of the run are not sent. [ADR 0081](0081-vitest-actions.md) keeps them on the machine, so the model derives the returned value from the source and marks it INFERRED.

The evidence of a selected shared component was also incomplete. When it passes its handler on through `{...props}` and has several callers, the handler is recorded only for each usage. The lookup now reads the usages too, so the explanation and the chat receive the matching caller ([ADR 0077](0077-project-aliases-and-shared-components.md)).
