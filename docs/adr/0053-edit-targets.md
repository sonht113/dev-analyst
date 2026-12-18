# ADR 0053 — Select a source range from the compact inspector

Accepted on 2026-12-18.

A rendered title can come from a shared JSX template or a literal supplied by one caller. Replacing the shared expression with a constant can change every card.

The compact edit action opens explicit expanded inspection. Hover alone does not grant an edit or run a coding request. On the first local preview, a cancellable analysis worker resolves the selected JSX and optional mapped parent against current workspace snapshots. A direct text child, literal prop, JSX call, component definition and resolved event handler are candidate ranges. The browser provides structural coordinates and a bounded sibling position. It sends no additional DOM text or prop values.

The analyzer uses lexical binding and the mapped parent to restrict callers. A unique literal digest or matching direct sibling positions can narrow repeated calls. Caller matches are labeled INFERRED. Contradictions and ambiguous matches omit the caller. A source call may render multiple times. Counts describe mapped roots within the current parent and do not establish global usage.

The server reuses source and AI consent checks before issuing additional session-local IDs. The inspector chooses an ID and can inspect the snippet locally. Context references remain read-only. Each proposal still replaces one range in one file, requires the existing isolated review and rechecks the selection and source revisions. The default edit opt-in remains off.
