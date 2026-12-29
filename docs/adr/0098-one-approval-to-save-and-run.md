# ADR 0098: Save and run a test with one approval

- Status: Accepted
- Date: 2026-12-29
- Changes: [ADR 0079](0079-unit-test-review.md), [ADR 0081](0081-vitest-actions.md), [ADR 0082](0082-vitest-merge.md) and [ADR 0096](0096-approved-rule-comparison.md)

## Context

Testing one function took five buttons on three screens: confirm the cases, generate the draft, open the review, write the file, run it. Changing one expected result afterwards meant starting again, and the merge stopped with a conflict because the file still had the old expectation. The owner tried the tab in the React playground, found it too complicated, and approved a mockup with one approval button.

## Decision

1. **One approval saves and runs.** When `source.runTests` is on, approving the file also runs it, and the button says so: **Write file and run**, **Add to file and run** or **Update file and run**. Without that permission the button only saves. The three permissions stay separate and off by default. The approval page, its one-use key and its checks on origin, gesture, visibility and dependencies stay as in ADR 0081. The file and the source are checked again between the save and the run.
2. **A changed expectation updates its own test.** Under `source.mergeTests`, a test that DevAnalyst generated gets the new title and expectation when exactly one test states an exact result for that input. The approval page shows the old and the new text. A test written by hand is never edited, and a contradiction with one still blocks the save. No test is deleted.
3. **A function has one screen.** The list is replaced by the selected function, with a button back to the list. Each case is one row with its inputs, an editable expected result and the outcome of the last run. The other settings are under **Options**.
4. **The main button confirms the cases.** It is **Create test**, **Run test** or **Run again**. It takes a frozen copy of the cases, prepares the draft and opens the approval page, which closes when the results are in the rows. Cases without an expected result are left out, and the screen gives their number. An invalid case or a contradiction disables the button and is named beside it.
5. **AI only names cases, and only on request.** The checkbox is off for each function. The payload is shown before it is sent, as in [ADR 0080](0080-vitest-draft.md).
6. **Saving a test keeps the function open.** The digest that identifies a list of targets no longer includes `.test` and `.spec` files. Each action still checks their hashes, so a test file that someone else changes makes the review stale.
7. **Comparing answers with source confirms the cases too.** The button moves below the cases when a run fails.

Components and forms keep the separate case screen, with **Confirm cases** and **Generate without AI**. Their approval page already uses the single button.

## Consequences

The user reads the code and approves once. Running still executes project code with the user's privileges, so the approval page names both steps on the button before the click. A user who only wants to save turns off `source.runTests`.

A case removed from the screen stays in the test file. Reusing a case ID does not matter, because an update is matched by input and not by ID. Edited inputs therefore add a new test and leave the old one in place.

Cases, results and choices stay in browser memory until the source changes or the Inspector closes.
