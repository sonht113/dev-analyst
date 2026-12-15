# ADR 0038: Small elements, API-first actions, layout-ordered and selected-text translation

## Status

Accepted on 2026-12-15 by owner request, after the owner tested DevAnalyst on a real project and listed four problems. It extends [ADR 0006](0006-react-source-mapping.md) (origin mapping), [ADR 0027](0027-component-flow-popup.md) and [ADR 0031](0031-popup-summary-and-grouping.md) (popup and action effects) and [ADR 0029](0029-translation-language.md) (translation). It changes one rule in `AGENTS.md`, described under "Privacy", for one opt-in setting only.

## Problems reported

1. Hover mostly named large components and rarely small ones.
2. Only texts written in source were translated: not texts that come from an API, and shared layouts (`<Sidebar/>{children}`) translated poorly.
3. An action popup did not put the API first or say what happens after the request succeeds.

## Decisions

### 1. Mapping reaches elements it used to skip

Compile-time instrumentation attached `ref` only to intrinsic JSX elements without a `ref` or a spread, so an element with `{...props}` or its own `ref` was skipped and hover fell back to its nearest mapped ancestor, usually a large component.

- An existing `ref={expr}` becomes `ref={binding.ref(i, expr)}`. The runtime composes both refs (function refs, object refs and the cleanup function React 19 allows) and returns the same function for the same original, so React does not detach and attach on every render. A string ref, or two refs, is still skipped with `EXISTING_REF`.
- With spread props and no `ref`, each spread expression is wrapped `binding.keep(expr)` and `ref={binding.ref(i, binding.take())}` is added after the attributes, so a `ref` that arrives through the spread (the `forwardRef` / React 19 `ref` prop pattern) is kept and composed. `SPREAD_PROPS` is no longer reported.
- Custom elements (`-` in the tag) stay skipped (`CUSTOM_ELEMENT`).
- `GET /__devanalyst/diagnostics` and `devanalyst status` report counts of mapped files, unavailable files, sites and skipped sites per diagnostic code, so a developer can see why an element has no mapping. They carry no source text or paths.

Limitation: a spread that overrides the `ref` written before it replaces the app's ref in React itself; mapping is lost for that element, never the app's behavior.

### 2. Action popup: API first, then the outcome

The effect schema gains `payload` (what the request sends, as written in source) and `goesTo` (the screen a navigation reaches). The analyzer follows `form.handleSubmit(fn)`, `debounce(fn)` and `throttle(fn)` into the handler, recognizes `useMutation` (`@tanstack/react-query`, `react-query`) and `swr/mutation`, and places `onSuccess` / `onError` / `onSettled` (from the hook options and from `mutate(vars, options)`) at the moments `after` / `error` / `always`. `goesTo` is resolved only from react-router `<Route path element>` and route objects in the analyzed files; Next.js file-based routes are not resolved and stay `null`.

The card lists the request first in its phase, words the phases around it ("When the API succeeds / fails / either"), shows the payload, and the collapsed line adds "on success → …" with the first navigation, else the first change a component shows, else the first other non-minor step. All of this is source order and static evidence: a reference does not prove that the code ran.

### 3. Translation follows the screen, with context

The page index now keeps the order in which files first appear in the DOM (tree-walker order). Texts are ordered shared layout first, then each component's mounted children, each component's own texts in source order. Each text is sent with the name of its component as `region` (a plain identifier, validated and screened for secrets) so the translation can keep sidebar labels short and parallel and use the same wording across regions. The system prompt says the order and region are context only. The translation cache identity moved to `screen-translation-2` because the request changed.

Not sent: file paths, line numbers, code, DOM values.

### 4. Selected text that is not in source (opt-in)

`ai.translateRuntimeText` (default `false`, requires `ai.enabled`). When on, selecting an element in the expanded view sends that element's visible Japanese text (at most 200 characters, never from form controls, `[data-private]`, `[contenteditable]` or redacted elements) in a new `runtime.text` frame; the server screens it with the same secret detector, skips it if it is not Japanese or is already prepared from source for the open screen, translates it with the same no-tools Claude call and returns `runtime.translation`. The answer is kept in memory per language (500 entries) and is never written to SQLite or the cache. Limits: one request in flight per tab, 20 per minute, no automatic retry.

Hover never sends anything. The browser sends nothing unless the server announced `runtimeText: true` in `ai.status`, which only an opted-in configuration does.

## Privacy

`AGENTS.md` said browser requests carry only structural identity and text digests, never raw DOM text. For this one opt-in setting the browser sends the selected element's visible text to the local server, and the server sends it to Claude Code. That is the purpose of the feature, so the sentence now names the exception. Everything else is unchanged. With the setting off, no frame contains DOM text.

## Not done

- Page-wide translation of runtime text: only the selected element is translated, so no DOM scan or batch of page text is sent.
- Resolving `goesTo` for Next.js file-based routing.
- Verification on a real project and a live authenticated Claude call: unavailable in this environment. The tests use the fake Claude CLI.
