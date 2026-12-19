# ADR 0060 — Reviewed edits to form containers and component definitions

Accepted on 2026-12-19.

The source reader rejected every range containing a form control. In the React playground this blocked the entire `OrderFilters` toolbar even with a verified JSX origin. The shared-component warning describes possible impact and has no bearing on permission.

For an explicit [reviewed edit](0045-reviewed-source-edits.md), the analyzer checks a complete JSX container or mapped component definition. Supported controls include text, search, number, checkbox and radio inputs, selects, options and textareas without children. Every matching opening tag must correspond to an allowed JSX node. The check rejects individual control targets, password fields, unsupported attributes, spreads on controls, unknown input types, default values and literal input, textarea or select values. An identifier such as `query` stays source code. Static option values, labels, handlers and other permitted source in the target are visible in the preview and sent to the selected provider on submission. The inspector never reads live form values for this operation.

When the developer selects **Component** context, the server marks the mapped enclosing definition as a read-only reference. It passes the same form checks at preview and submission. Related code and [selected analysis](0056-selected-ai-context.md) retain the previous form exclusions. Path, revision, private content, secret and budget checks still apply.

If the preview contains only a valid edit target, the inspector switches to **Selection**, announces the change and saves it for the project. This also handles a component that is already the target. A restricted or unavailable target stays blocked. Manually unchecking all references still requires choosing a reference or changing scope. Approval and undo remain unchanged.
