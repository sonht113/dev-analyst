# ADR 0076 · Show the component around a selection

Accepted on 2026-12-22 by owner decision. Extends [ADR 0072](0072-source-reader.md) and [ADR 0073](0073-source-navigation.md).

## Context

The reader opened on the JSX opening tag. For a heading or a table cell that is a single short line, with no related position to open. The owner could not tell what the code belonged to.

## Decision

- The IDE Source tab lists the whole component that declares the selected element and marks the element. Elements of 24 lines or more only mark their opening tag. A nested component is preferred to the one that declares it.
- Positions inside the listed component scroll and mark in place without a request. Another file or a definition outside the component still uses the checked preview.
- The worker records coordinates of components and JSX elements. It leaves out any block with a private element. The browser sends a `component` step with the ID of its live expanded inspection. It never sends a file, a range or a component name for this read. Node resolves the position from the mapping and checks client, view, route, revision, hash and the content rules of [ADR 0063](0063-flow-source-preview.md).
- A listing that another request interrupts loads later, but never over a file being read. If that file is refused, the listing loads first and the reason stays on screen. When it replaces the opening tag, keyboard focus moves to the same symbol. Facts that arrive later for the same controls snapshot update the list and leave a chosen position, its history and an open file in place. A new snapshot or language starts again at the element.
- When the component is private, holds literal field values, or exceeds 65,536 characters or 2,000 lines, Node returns the widest enclosing element that passes. The reader says so. Without any such element it keeps the opening tag.
- The request starts when the Source tab is visible and the analysis is ready. Hover, the other tabs and the classic layout do not send it.
- The IDE keeps the edit form closed until its button or Quick Edit opens it. A new revision of the same element keeps an open form.

## Consequences

Opening the Source tab now delivers more source to the page than the opening tag did. Page scripts can observe it, as with other previews. Many form components have literal `<option value="…">` attributes and therefore show only a part. Relaxing that rule is a separate privacy decision. A listing carries up to 128 links, nearest to the selection first. Full file access keeps its own permission.
