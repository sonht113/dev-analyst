# 0089 · Check whether approved tests detect injected faults

Accepted · 2026-12-24. Extends [ADR 0081](0081-vitest-actions.md) and [ADR 0083](0083-inspector-testing.md).

## Context

A passing assertion can miss an inverted condition or a wrong boundary. Coverage shows that code ran, not that a wrong result would be noticed. Reviewers need evidence for a specific function and a specific test file.

## Decisions

Offer **Check fault detection** in the existing approval frame after the saved Vitest file passes on the original source. It uses the `source.runTests` permission and needs its own one-use approval. Limit it to synchronous named exports that target discovery classifies as standalone. Changing a function with effects could reach a real system. Jest, component and async targets are excluded.

Plan changes from TypeScript syntax in the selected function and the same-file functions it calls or passes. Supported changes swap equality, comparison boundary, logical and arithmetic operators, remove a negation, disable an `if`, accept every item in an expression-bodied `filter`, `some`, `every` or `find` callback, and flip boolean literals. Skip text concatenation and changes that do not parse. Run at most 12 changes and report the number left out.

Run one change per Vitest process, in sequence. A plugin in the temporary configuration supplies the changed module from memory. The workspace file is never written. The plugin records that the module was loaded, so a test that never imports it cannot appear to miss the fault. Each run has 10 seconds and the whole check 60 seconds. Revalidate the source, dependencies and test file before each run.

Report five outcomes: caught with the failing case IDs, missed, timed out, could not run and not run. Do not convert the last three to a success or a score. The frame shows short before and after expressions from the reviewed source. Process output stays hidden.

## Consequences

The check executes changed project code with the user's local privileges and is not a sandbox. Target classification reduces side effects and cannot rule them out in imported modules. A missed change can be equivalent to the original and needs human judgment. Results describe one function, one file and these operators. They do not validate the business rule, which still depends on [independent expectations](0088-business-specification-import.md).
