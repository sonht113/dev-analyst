# 0087 · Control tests, response fixtures and Playwright handoff

Accepted · 2026-12-24. [ADR 0092](0092-endpoint-response-tables.md) adds responses per endpoint.

## Context

[ADR 0086](0086-local-tests-and-screen-limits.md) covers local drafts and in-memory steps. A full page load clears that state. A test of a protected flow also needs an independently provisioned test session and an observable success criterion.

## Decisions

Use the same TypeScript JSX classifier for screen discovery and target review. Retain the existing button flag. A named function or exported const arrow can also expose a form with a single submit button or a label wrapping a single text input or checkbox. Require direct prop bindings for disabled and the corresponding onSubmit or onChange. Stay within public source scopes. Test a labelled field via its label. Do not collect field contents. Render with synthetic props in jsdom and check callback counts. The text test uses a fixed sample string. The form handler prevents submission.

Use one local response profile per component draft. The transport and response enum are validated separately from the case review. The templates contain only fixed synthetic data. A simulated HTTP error resolves fetch with the error status and rejects Axios with a response. A simulated network error rejects both. Mocks are not a sandbox. Project code, dependencies and setup must be trusted.

Replace the 12-step limit with 40 explicit steps. Keep the five-minute in-memory expiry. A user can export the current list as versioned JSON and paste it into an empty list after a full navigation. The inspector validates the 65,536-character limit and the complete structure before replacing anything. Generate locator calls from typed data only. Export no URLs, cookies, credentials, field values or browser state. The user controls exported copies and must review imported actions.

An optional click assertion waits for the method and path on the starting origin, then checks the expected HTTP status. A concurrent matching response can satisfy the assertion. The generated spec uses authentication configured by the host Playwright project. There is no automatic sign-in, server source inspection or backend instrumentation.

For screen and test discovery only, when resolving extensionless imports with a single candidate base, stop probing after TypeScript resolves the current .ts or .tsx candidate. Keep earlier missing paths in the dependency fingerprint. Continue full resolution for other cases.

## Consequences

Other shapes, custom response bodies and multiple endpoint-specific fixtures still need hand-written tests. The browser checks a local HTTP fixture with a synthetic session. Real identity providers, external backends and application-specific business rules require separate validation.
