# 0090 · Recognize pure module data and calls in test targets

Accepted · 2026-12-24. Revises the suitability check in [ADR 0078](0078-unit-test-targets.md). [ADR 0091](0091-module-load-and-library-selects.md) supersedes the package import, time zone and type limits.

## Context

A trial on a React + Vite admin application found 2 eligible unit targets among 677 exported helpers. One array, object or enum constant disqualified every function in its module. So did reading an immutable constant or calling `Number`, `Math.min` or `String.replace`. The playground modules contain none of these.

## Decisions

Treat module initialization as inert when each constant is built only from literals, regular expressions, enums, functions, other declared constants, operators, spreads and calls known to compute a value. Inspect callbacks that run during initialization with the same rules as a target. Reject accessors, unknown calls and constructors, environment reads, class declarations and mutable bindings.

Allow a target to read those constants and enums. Allow a fixed list of string, array, map and UTC date methods that return a value, a fixed list of `Math`, `Number`, `Object`, `Array`, `String` and `Date` functions, `Set` and `Map`, and `new Date(Date.UTC(...))`. A name counts as a global only when the checker finds no symbol for it. A method declared by the project never counts as a built-in. `test` and `exec` require a literal expression without the global or sticky flag.

Package imports still disqualify a module. Clock, time zone, locale, randomness, in-place `sort` and assignments still disqualify a target.

## Consequences

The same trial finds 22 eligible targets, including a payment due date rule. Package imports remain the main reason for rejection. Eligibility is still inferred, and running a test still requires approval.

Correction, 2026-12-24: the first version of this record reported 0 targets before and 8 after. It also said that treating package imports as inert would add only two. That scan omitted the application's `@/` alias. With the alias, the figures are 2 before, 22 after and 40 with package imports treated as inert.
