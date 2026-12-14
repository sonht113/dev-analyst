# ADR 0032: One model per Claude task

## Status

Accepted on 2026-12-15 by owner request. Extends [ADR 0008](0008-claude-code-provider.md) and [ADR 0027](0027-component-flow-popup.md).

## Context

Every request used the `sonnet` alias. Screen translations are short, frequent and start when a screen opens; explanations reason about code and start on an explicit selection. One model for both is either wasteful or too weak.

## Measurement

On 2026-12-15 the 99 Japanese texts of the React playground that the built-in glossary does not cover were translated through the real provider, with Claude Code 2.1.346 on one machine and one run per model and language. The aliases resolved to Haiku 5.5 and Sonnet 5.5.

| Vietnamese and English together, 6 requests | Haiku 5.5 | Sonnet 5.5 |
| ------------------------------------------- | --------- | ---------- |
| Texts translated with valid placeholders    | 198/198   | 198/198    |
| Reported request time                       | 23.2 s    | 34.1 s     |
| Cost at API list price                      | $0.0049   | $0.0966    |

62 of 99 Vietnamese and 69 of 99 English translations were identical. A reading of the others found mostly differences in wording. The clearest one is 配送済み, which Haiku translated as "Delivered" and Sonnet as "Shipped". Haiku was slightly less consistent with repeated terms, for example two Vietnamese words for approval. This is one small application, not a general benchmark, and no native-speaker review took place.

## Decision

- `ai.models.translate` defaults to `haiku` and `ai.models.explain` to `sonnet`. Explanations include follow-up questions and background explanations.
- Resolution per task: `ai.models.<task>`, then the existing `preanalysis.claude.model`, then the default. Projects that already set the older option keep one model for both tasks.
- The values are Claude Code aliases or full model names. Aliases follow the installed CLI and may resolve to newer models over time.
- The model stays part of the cache identity of each answer. Changing one task's model keeps the stored answers of the other.

## Consequences

Screens translated with the previous default are translated once more with Haiku. Other cached explanations are also created again once, because the cache policy no longer contains the model of unrelated tasks. Consent, permitted paths and the content of requests do not change. Explanation quality with Haiku was not measured.
