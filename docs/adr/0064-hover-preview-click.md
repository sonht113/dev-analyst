# 0064. Switch an open hover preview with a plain click

Accepted on 2026-12-20. Updates the open popup behavior in [ADR 0030](0030-hover-delay-code-view-editor-lookup.md).

## Context

Closing a preview as the pointer leaves a component makes a second component hard to inspect quickly. Developers also need to keep using the application while the preview is open.

## Decision

During the hover delay for another mapped component, keep the existing preview open. A plain primary pointer click on that component cancels the pending delay and requests a preview at hover priority. Compare mapped root elements so separate instances of the same component can be selected. A click within the current instance keeps the current preview and cancels any pending change.

Clicks before the initial preview opens still cancel the wait. Private targets and unmapped backgrounds dismiss the unpinned preview and leave pinned panels unchanged.

Pinning holds the selection during pointer movement. A plain click can change the component while preserving the pin, window placement and view. The compact preview remains at hover priority. In a detailed panel a new selection uses the existing expanded inspection policy, including configured AI consent. The host receives the click and focus. Overview still consumes clicks on visible text in the active component or original selected subtree for translation. Explicit inspection, Alt+Click and minimized windows retain their existing behavior.

## Consequences

The compact IDE and classic preview share the interaction. A native action can still navigate away or remove the target, ending the preview.
