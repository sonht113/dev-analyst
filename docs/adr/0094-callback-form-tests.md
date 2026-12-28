# 0094 · Component tests for forms that call a callback

Accepted · 2026-12-28. Extends [ADR 0087](0087-control-tests-and-workflow-handoff.md). Starts part B of the [P0 plan](../p0-release-plan.md).

## Context

The component templates covered one button, one labelled input or one form with a single submit button. No component in the admin application trial matched them. Its common case is a dialog built from shared components, with React Hook Form, a yup schema, Ant Design controls and a callback prop that receives the values.

## Decisions

### Supported form

Accept an exported component that calls `useForm` once, renders its fields through `Controller`, and has exactly one submit button whose handler reaches exactly one callback prop. Supported controls are text, number, select, date, radio, checkbox and switch. They can be native elements, direct Ant Design imports or workspace wrappers around either.

When a form is close to this shape, report why it has no test:

| Reason   | Meaning                                                                  |
| -------- | ------------------------------------------------------------------------ |
| `props`  | A required prop has no usable sample, or the component takes no callback |
| `submit` | No single submit button that reaches one callback                        |
| `fields` | No supported control                                                     |
| `store`  | The component needs Redux, but its imports lead to no exported store     |

### Cases from source

Evaluate a bounded subset of TypeScript without running it: module constants, enums, local functions, option lists, yup steps, `Controller` rules, effects that reset the form and change handlers. Every value that depends on the clock, a package or an unsupported statement stays unknown and is never replaced by a guess.

Suggest up to 12 cases: valid values, the untouched form, one wrong value per rule, choices that make another field required, and the other state of each toggle. The input lists the values to enter and the props. The expected result has two parts. `submitted` is the list of callback arguments, or `false` when the form must block. `errors` lists the messages on screen. `"(any)"` accepts every value where source gives no answer. A result that source does not determine stays empty for the reviewer.

These expectations describe the current source. The Inspector says so and asks the reviewer to compare them with the requirement.

### Generated test

Render the component in jsdom, find each control by its visible label, placeholder or name, enter the values, press the submit button and compare the result. Use the application's own Redux store, and a new query client and memory router for each case. Block `fetch` and XMLHttpRequest. When the form has a date field, fix only `Date`, so timers behave normally. Verify the draft by exact regeneration, as for other local drafts. Forms never use an AI provider.

### Finding the form from an element

A dialog often has no element of its own, so the document names only the shared components around the selection. Follow the analyzed places that render those components up to the nearest form, and drop forms outside the enclosing page. Only when every known route leads through one form is it listed first. When several forms or the page itself use the same component, list up to four forms after any function targets and ask the user to choose one only if it is open. An element can be selected before the server knows every file on the page. Opening the Tests tab therefore waits briefly for the page index and repeats the search on a wider analysis when files were missing.

### Transport and runner

A form test can be longer than one bridge message. Send its code in numbered parts below `maxMessageBytes`. The browser rejects a draft with a missing or repeated part and checks the joined result. Accept folder names such as `[id]` and `(group)` in the runner and escape them, because Vitest and Jest read paths as globs. A component draft can run for 30 seconds plus 10 seconds per case. Coverage makes a rendered case two to three times slower: six Ant Design cases took 16–20 seconds with coverage and 8 seconds without it on the development machine, and more than 48 seconds on a busy CI machine. The approval page shows the actual limit. One case can take 30 seconds, because a case that reaches its limit keeps running and disturbs the next case. Its own waits still end after 2 seconds, so a broken form fails early.

## Verification

Integration tests run generated files for an Ant Design dialog and a form with native controls against real React Hook Form, yup and React. Unchanged sources pass, and each of ten faults fails the expected cases. The generated code also passes strict type checking. A Chromium test selects a label in the dialog, reviews six cases, writes the file into a `[id]` folder, passes 6 of 6, and then sees the untouched-form case fail after one rule is removed.

In a local copy of the admin application, 13 of the 14 dialogs that call a callback received a test without edits, and all 13 passed. They detected 39 of 39 deliberate faults, such as a missing rule, a swapped argument, a lost value and a submit that skips validation. Form discovery was checked for shared elements inside each dialog and found the right form for all 13. These runs called the packages directly. They did not open the application behind its login. The remaining dialog has a required prop that cannot be sampled.

## Limits

- Only forms that finish in a callback are covered. Requests are blocked, so a form that sends its own request or needs a response before the callback is not.
- Field arrays, uploads, rich text editors, `register`, password inputs and schemas other than yup are not supported. A preset prop can supply the value of an unsupported required field.
- A date field checks that a day was chosen. The picker decides the text format, so its value is `"(any)"`.
- The Redux store must be reachable from the component's imports. Its initial state is used as it is.
- Ant Design inputs have no source mapping yet, except `Button` and `Select`. Select the label or another nearby element instead.
- Cases read from source cannot show that the source is wrong. Only a reviewed requirement can.
- The fault detection check for functions does not cover components.
