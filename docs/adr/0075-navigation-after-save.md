# ADR 0075 · Opening a development page during a save

Accepted on 2026-12-22. Extends [the HMR index decision](0059-hmr-index.md).

## Observation

A document opened immediately after a save can get the previous compiled client module while the native watcher is processing the write. In the playground, some new clients sent the previous revision with an inspection request after the server had already dropped its manifest. The old DOM could no longer support a verified result. Repeating the same request would still refer to the previous revision.

## Decision

For a trusted local GET with `Sec-Fetch-Dest: document`, the ready development integration checks metadata for up to 64 recently instrumented client modules. Only compiler-provided paths that pass workspace authorization are eligible. The check batches up to eight lookups at a time and reads no source text. Device, inode, size and modification and change times are scheduling hints. The transform records them before reading the source, so a write between the two reads can only cause an extra wait. The existing guarded source read, compiled manifest, live ref and revision checks remain authoritative.

A detected change holds the new document until the relevant native update. Vite can transform lazily on the subsequent module request, so its watcher invalidation is sufficient. Next.js normally recompiles its browser modules separately, so a changed file can hold the document until the next client transform. A notification for an already compiled revision leaves the new entry intact. A deleted or unreadable file can drop out of tracking.

Concurrent document requests share the pending check. The 300 ms budget includes metadata lookup. A stalled probe cannot start an additional batch after expiry. Shutdown releases waiting requests. A timed-out entry can be tracked again after another transform. Requests for assets, the bridge, API calls and ordinary in-page HMR updates bypass this wait. The check never initiates a reload, an AI call or a compiler transform.

## Trade-offs

A navigation just after a save can take longer. Files outside the recent set, missing fetch metadata, a further write while loading, or a slow compiler may still leave the page without a current binding. The inspector must keep unavailable evidence out of the reader. The document check cannot guarantee freshness and does not extend access to server modules.

## Webpack in Next.js

Added on 2026-12-25. The loader reports a module before webpack writes its chunk, so releasing the document at that point does not guarantee a current chunk. In 160 saves followed at once by a new page, 10 warm pages kept the previous code for the full eight seconds of observation. A control with plain Next.js 16.4.6 and no DevAnalyst had 8. Both also served a few chunks that were only partly written, and such a page never starts the inspector. Loading the page again gives the current code. The browser test therefore allows another load for webpack only. Vite and Turbopack must still be current on the first load. Waiting for webpack to finish writing is a possible improvement and has not been built.
