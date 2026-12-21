# 0067. Prioritize the selected element in Overview

Accepted on 2026-12-21. Extends [the developer inspector](0065-developer-inspector.md).

## Decision

In the IDE layout, put the selected element’s translation and relevant evidence above the component tree. Start the tree open for component selections. Collapse other translations and the longer source explanation. Omit a duplicate of the selected text from the component list. Keep the compact preview and classic layout available.

Use the existing element analysis, component descriptions and prepared translations. Match controls by exact workspace file, line and column of the verified JSX opening. Exclude related controls. Use the existing component data and filter steps for a table, with row ranges only where the analyzer found a slice. These describe the component scope. They can include multiple sources.

Keep native disabled, enabled and read-only states separate from the ARIA declaration. Display enablement requirements with links to their source, and keep the source expressions available. A static path to a handler, destination or API does not establish that it ran. Do not evaluate individual predicates in the application.

## Privacy and compatibility

Allow an explicitly selected ordinary input, textarea or select to use a static component description while keeping its element metadata redacted. Exclude password, hidden and file inputs and private ancestors. The optional control bindings list contains at most 12 source references with expressions, constraints, state or prop names and option origins. Omit bindings for dynamic input types and JSX spreads. Omit literal field defaults and option labels from this list. Never read form values for Overview.

There is no new provider request. Existing permission checks for explicit inspection, translation, editing and guarded navigation still apply. Missing mappings and unavailable evidence stay unresolved. Older descriptions without bindings remain valid.
