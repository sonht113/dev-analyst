# 0091 · Separate target purity from module load and map library selects

Accepted · 2026-12-24. Supersedes the package import, time zone and type limits in [ADR 0090](0090-pure-module-data-and-calls.md). Extends the library controls in [ADR 0085](0085-screen-dependencies-and-library-controls.md).

## Context

Two gaps limited the admin application trial. Few exported helpers qualified as standalone unit targets, mostly because any package import or unrelated constant in the module disqualified them. Rules used only by an Ant Design `Select` could not be opened from the page, because its ref returns a handle instead of an element.

## Decisions

### Target purity and module load

Judge the function and its helpers separately from what importing the module runs. Classify the import as follows:

| Load    | Meaning                                                                                     | Result                         |
| ------- | ------------------------------------------------------------------------------------------- | ------------------------------ |
| `inert` | Defines data and functions only                                                             | Eligible                       |
| `code`  | Runs packages or project setup                                                              | Eligible, with a `load` note   |
| `live`  | Uses a browser or network global, throws, or loads a relative module that could not be read | Rejected as an external effect |

Package code is not inspected. The Tests tab shows the `load` note before a target is approved. Reading `import.meta` during load is allowed, but a target cannot read it.

Accept more calls that depend only on their arguments, including `JSON`, locale formatting with a literal locale, and dayjs with an explicit value. Add a `timezone` note when the result can depend on the machine's time zone. Accept reassigned locals and direct changes to containers created in the same call. Continue to reject clock reads, randomness, the machine locale, throws, changed inputs and captured mutable state.

### Input and result types

Describe optional fields, unions, enums, dictionaries, inherited interfaces and common utility types. When a type cannot be described, let the reviewer enter JSON and label the field as `JSON`. Expected values still come from the reviewer.

### Library selects

Map direct Ant Design `Select` imports through the `nativeElement` of the ref handle. The application's own ref still receives the original handle. A click inside the select offers **Inspect select**, which follows the same verification as **Inspect button**.

Follow a property through a rest spread when the component does not take, override or rename it. Rank called functions before plain values when choosing Tests targets, and list eligible targets first. Keep the limit of eight displayed targets.

## Verification

In the same trial, the original classifier accepted 2 of 677 exported helpers, ADR 0090 accepted 22, and this decision accepts 446. A temporary Vitest harness ran 444 of them for 6,188 calls under two time zones and two clocks. It found no failed import, unstable result, changed input, incorrect suggested value or network attempt. Every result that differed between environments carried the `timezone` note. Two helpers were skipped because they never return for some sample sizes. The harness blocks sockets and does not prove that a package has no other effect.

## Limits

Eligibility is inferred from source. It does not show that a helper terminates for every input, so the runner keeps its time limit. Other Ant Design controls, selects wrapped by another package and handles without `nativeElement` remain unmapped. Spread edges cover static JSX only.

## Update · 2026-12-31 · Searchable selects

The search box of a searchable select covers its value when nothing is selected, so a click reaches an `input`. Inputs are private, and **Inspect select** was not offered. It now accepts that box when it is an ordinary field: passwords, files, marked private content and anything inside it are still refused. The box stays redacted, and the select it belongs to must pass the same checks as before.
