# ADR 0096: Compare approved answers with source conditions

- Status: Accepted
- Date: 2026-12-29

## Context

An imported rule supplies answers that do not come from the code ([ADR 0088](0088-business-specification-import.md)). Until now a reviewer saw a disagreement only after generating, saving and running a test, and the failure named a value, not the condition behind it. A passing suite could also miss a wrong limit, because no example used the limit itself.

Parts A2.1 and A2.2 of the [release plan](../p0-release-plan.md) ask for a bounded comparison that names the example, the operator and the position.

## Decision

1. Add **Compare answers with source** to the review of a standalone function. It is available once the cases are confirmed and at least one answer was typed or imported. Answers inferred from the source are left out, because they always agree with it.
2. Evaluate each case from syntax in the analysis worker, with the evaluator that already suggests expected results. No project code runs, nothing is sent to a provider and nothing is written. The evaluator now also reads `const` values, enum members, `??`, `some`, and `includes` on lists of scalars.
3. Report each case as matching, differing or unknown. An unknown case names the first expression that could not be evaluated. The panel keeps the approved answer, the inferred result and the test run in separate columns and never changes the answer. When a test run disagrees with the inferred result, the panel says to rely on the run.
4. Explain a difference by trying one change to one condition: the neighboring operator when a case is exactly at the limit, the opposite result for the whole condition, or the opposite result for particular values. Offer a change only when it corrects a differing case and every matching case still matches. Otherwise say that no single condition explains the difference.
5. Report an input that the source never reads when two cases differ only in that input and have different approved answers. A missing permission check has this form.
6. List numeric limits that no case reaches exactly, and ask the reviewer to confirm the rule. The free text of a rule is not interpreted.
7. The request carries the confirmed cases and their rule IDs, which a test draft already sends to the local server. Rule descriptions stay in the browser. The server validates the cases, target, source graph and selection as it does for a draft. A comparison leaves a prepared draft and its approval in place, and it accepts the test file that the user has just approved and saved.

## Limits

All results are `INFERRED`. An explanation is a candidate for review, not a proven cause. Two separate mistakes that affect the same case can leave it without one.

There are at most 12 cases, four explanations, eight limits and 600 alternative evaluations. Text and date formatting, most library calls and destructured parameters are not evaluated. In a local copy of the admin application, 52 of 441 eligible functions could be evaluated for every suggested case and 93 for some of them. Most of the others format text or dates.

Conditions in another file are shown by position without their text.

## Update · 2026-12-29 · No separate confirmation

Since [ADR 0098](0098-one-approval-to-save-and-run.md), pressing **Compare answers with source** confirms the cases itself. The button is under **Options** and moves below the cases when a test run fails.
