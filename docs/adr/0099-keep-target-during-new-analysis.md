# ADR 0099: Keep the open test target during a new analysis

- Status: Accepted
- Date: 2026-12-29
- Changes: [ADR 0079](0079-unit-test-review.md), [ADR 0081](0081-vitest-actions.md) and [ADR 0098](0098-one-approval-to-save-and-run.md)

## Context

Full verification failed once on `6ffaa40`. After the approval, the function screen disappeared while the test was being saved and run, and never came back. The same tests passed in the other jobs and in the next run.

The Inspector analyses the selected element again whenever any source file changes or the connection returns. Each time, the Unit Test tab dropped the open function, its edited cases and its approval, although the function had not changed. Closing the approval page also ended the run. Saving an unrelated file in an editor was enough to reproduce this every time.

Which event started the new analysis in the failed job is not known. It could not be reproduced with delayed file events, slow disk calls or a watcher like the one on Linux.

## Decision

1. **The open target stays during a new analysis.** The tab compares the digest of the reviewed source once the new analysis is ready. If it is the same, the cases, the results, the text being typed and the focus stay. If it changed, the tab returns to the list and drops the cases, as before. Selecting another element, a private element and an excluded route still clear the tab at once. Leaving the tab ends its requests, so the screen stays hidden until it is built again with the same cases.
2. **An approved action finishes.** From the click on, saving and running no longer depend on the current selection. The hashes of the source, its dependencies and the test file are still checked before the save, before the run and after it. The action ends when its page closes, when one of those files changes or when the server stops.
3. **Everything else needs a new approval.** An approval that nobody confirmed closes, because its key belongs to the earlier analysis. After an approved action the page offers no further action, and **Run again** prepares a new approval.
4. **Local requests wait and are sent again. AI requests are not.** A request made during a new analysis waits for it. If the new analysis drops a local request, the tab repeats it once the analysis is ready. A request that would send data to a provider is never repeated without a click.
5. **A refused list is requested again, at most three times.** The bridge used to answer that it was busy while the list of an ended selection was still being read, and nothing asked again. An ended selection no longer blocks the next one. If there is still no list, the target closes, because its cases cannot be compared with their source. They return with the next list if the source is the same. An approved action continues.
6. **A failed browser test records bridge event names.** The list has event types, states, error codes and paths of the disposable fixture. It has no source text, keys or tokens. Traces stay off.

## Consequences

A developer can save other files while filling in cases or waiting for a run. The page may show cases until the new analysis and its list are ready, even if their source changed, but nothing can be approved from them, because the server checks the hashes.

Component and form targets keep their cases and Vitest setup too. A finished result on their screen is cleared, because it is shown with a draft that can no longer be approved.

The cause of the original event remains open. If it happens again, the event list names the file or the error.

## Update · 2026-12-31 · A closed approval gives its reason

Decision 3 closed an unconfirmed approval without a word. In a trial, saving a file about 250 ms before the click also made the bridge refuse the confirmed approval, and the next analysis removed the message about it. The rule is unchanged, but the tab now says that the code was analyzed again and names the button that starts another review. The text stays through later analyses and ends with the next action or edit. Nothing is prepared or approved automatically: a page that changes under the pointer could be approved unread.

The approval page reports a saved file as soon as it opens if the file already has the same code. Only the progress message that follows a click shows that the user confirmed it.
