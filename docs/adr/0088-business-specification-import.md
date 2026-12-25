# 0088 · Import business rules as test expectations

Accepted · 2026-12-24. Extends [ADR 0079](0079-unit-test-review.md) and [ADR 0086](0086-local-tests-and-screen-limits.md).

## Context

An expectation inferred from source can preserve the defect under investigation. The review accepts manual values, but they have no identity, version or reusable form. A reviewer cannot tell which requirement a generated test covers.

## Decisions

Read a Markdown or JSON specification in the inspected page. The user pastes the text or explicitly chooses a file. No bridge message, workspace path or file-read RPC is added. Both formats produce the same requirement: an ID, a positive version, an exported function name (optionally `src/file.ts#name`), a description and examples. Excel is deferred because it needs a separate parser dependency.

Accept a specification only as a whole. Missing fields, misspelled JSON keys, duplicate IDs and different answers for the same input stop the import and report a location. An omitted expectation is a valid open question and keeps the case unconfirmed. A rule without examples is reported as a gap. Limits are 65,536 characters, 64 rules, 12 examples per rule and 12 cases per function.

Importing removes unanswered suggestions and the previous import. Cases entered by the user remain and count towards the limit. The existing review still checks argument types, sensitive values, conflicts and confirmation. Editing an imported input or expectation removes its rule link, because the value no longer comes from the specification.

Send rule IDs and versions with the confirmed cases. The server validates them and adds them to generated test titles after naming, for example `M9 · [REV-01 v2] …`. They are not part of the AI naming payload. Rule descriptions stay in the browser. Merging identical cases keeps every rule ID.

## Consequences

The specification is held in memory and must be imported again after the review is discarded. DevAnalyst checks its structure and consistency. It cannot establish that a rule is correct or complete. When a [merge](0082-vitest-merge.md) skips an equivalent existing assertion, that assertion keeps its original title and gains no rule ID. Comparing rules with source conditions and reporting rule coverage are separate work.
