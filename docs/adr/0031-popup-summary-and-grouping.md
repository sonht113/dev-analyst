# ADR 0031: Summary, condition lists and action phases in the popup

## Status

Accepted on 2026-12-15 by owner request. Extends [ADR 0027](0027-component-flow-popup.md). The popup is written mainly for developers, so code stays visible.

## Context

The popup repeated the source correctly but in source order. One button showed eleven numbered state updates, the same `useState` line appeared under four conditions, and the four requirements for approving an order were one long expression behind `!canApprove`.

## Decision

Everything below comes from static analysis. No AI is involved, hover still starts no request to Claude, and no additional data leaves the machine.

- **Summary** is the first section: data origins, actions with their main outcome, effects that run by themselves, and what disables or hides parts. It restates facts from the sections below and adds no interpretation.
- **Condition lists.** The analyzer follows negations, props and `const` declarations to a single `&&` or `||` and reports its operands. `negated` tells whether the effect applies when the list does not hold, so `disabled={!canApprove}` reads as "enabled when all of these are true". Lists of more than 8 operands, reassigned variables and mixed expressions keep the original expression. The original code stays available under **Original code**.
- **Grouped conditions.** Conditions on the same expression form one entry with several consequences. A declaration is shown once and is left out when **Data source** already shows it.
- **Action phases.** Each effect has a `moment`: `start`, `after`, `error` or `always`. It comes from `await`, promise and timer callbacks, `catch` and `finally`. Code after an awaited call whose error is handled is `always`. `moment` replaces the earlier `onError` flag in the bridge protocol.
- **Small steps.** In actions with more than four effects, setters called with a boolean, `null`, `undefined` or an empty string that no analyzed component depends on move to a closed **loading or reset steps** list. They are counted, never dropped.

## Limits

- `moment` describes order in the source. It does not claim that a request succeeded; a `fetch` that returns an error status still continues in the `after` phase.
- Callbacks in option objects, such as `onSuccess` of a mutation library, are still not followed.
- The summary says what the code does, not why. A written explanation of business intent would need AI and would send component source, which requires a separate consent setting and decision.
