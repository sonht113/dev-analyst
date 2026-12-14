# ADR 0025 — Hover describes the component

Status: accepted by explicit owner request (2026-12-14). Changes the hover content of [ADR 0011](0011-translation-and-inspector-ui.md) and [ADR 0015](0015-element-flow-summary.md). Panel entry, dwell and transfer behavior from [ADR 0014](0014-interactive-hover-and-commerce-playgrounds.md) stay. The card content is replaced by [ADR 0027](0027-component-flow-popup.md). The rule that empty layout areas close the card is replaced by [ADR 0030](0030-hover-delay-code-view-editor-lookup.md).

## Context

The hover preview described one element. For a typical button it was 392 px tall, mostly connection, cache and AI state, and it grew to 622 px with 11 controls when the pointer entered. It did not show the handler or API facts that the server had already sent. Hovering a layout container filled the preview with the text of the whole page.

## Decision

- Plain hover shows a card for the **component that declares the hovered JSX**: name, declaration file and line, and up to three requests, destinations and handlers each. The outline follows the component.
- The card appears only for elements with their own text or an interaction. Empty layout areas close it. Alt+hover and inspection mode skip this filter and outline the exact element a click would select.
- The translation of the hovered text stays as one line, shown only when a translation exists.
- Connection or source problems are shown only when they limit the result. `VERIFIED` facts carry no badge; `INFERRED` and `UNKNOWN` facts do. Evidence, timestamps and cache state stay in the details view.
- Controls have reserved space, so entering the card does not resize it.
- Alt+Click still opens the full analysis of the exact element. Missing evidence is one `UNKNOWN` line instead of one empty section each. Language, theme, copy actions and diagnostics are under **More options**.

## Component ownership

Ownership comes only from the compile-time source mapping; React internals are not read.

- The boundary is the nearest DOM ancestor that is an outermost JSX element of the same component. JSX passed as children through another component belongs to the component that declared it. Nested instances of a recursive component stay separate.
- An element without a mapping (library output, spread props) belongs to the nearest mapped ancestor's component.
- Module-level JSX has no component, so the card falls back to the element.

## Component facts

Compact inspector requests now return a component summary. It covers the component's source range and the functions reachable from it. Child components are not included. Repeated facts appear once with their strongest evidence. The request still carries only structural identity and a text digest. For a private control or an unmapped element, the request names the component's own element and carries no digest. Hover never starts analysis or AI; it waits up to three seconds for page analysis that is already running.

## Limitations

- A component that renders a whole page has a whole-page boundary. The card then follows the hovered element, and its facts are limited to the first entries.
- A component that returns a fragment has several outermost elements. Only the one around the pointer is outlined.
- Click handlers on plain elements are recognized by their pointer cursor. Without one, use Alt+hover.
