# ADR 0059 · Refreshing the page index after source edits

Accepted on 2026-12-19 for beta.9. Extends [page pre-analysis](0009-predictive-page-preanalysis.md) and [worker reuse](0058-first-inspection.md).

## Observation

In the React playground a save updated the DOM in about 50–65 ms at the median. A new page index could arrive much later, especially during the first viewport scan. The worker could already be analyzing an importer by then. Cancelling another file's nearly finished analysis also incurred the cost of loading TypeScript again.

## Decision

- The browser remembers at most one weak DOM reference per indexed site. A source notice schedules a short check of sites for that file in the main document, with the normal privacy, visibility and binding checks. It checks up to 24 candidates or 4 ms per pass and allows one retry for a late React commit. Replacement nodes, frames and shadow roots still use the sliced scan. No DOM references enter snapshots, storage or messages.
- Changed revisions lead the next batch of up to eight sites. Remaining slots serve normal page discovery. Edited batches are spaced at least 50 ms apart. The server still matches each site to the current manifest. Vite's ordinary resolve and load hooks skip client enumeration for unrelated module IDs.
- Invalidation immediately removes obsolete evidence. When a mounted file changes, the queue gives its replacement revision priority over ordinary work. Affected importers can wait 225 ms after the latest edit before rebuilding. Hover and explicit selection still take precedence. An edit to a dependency without its own page entry does not incur this delay.
- An in-flight AST job for another root with unknown dependencies can finish for up to 75 ms before cancellation. Its generation changes immediately, so the reply cannot publish. Direct changes, known affected jobs, topology changes, route cancellation and shutdown keep immediate cancellation. AI jobs receive no grace period.
- Rebuilding a known stale graph skips the historical SQLite lookup. On other misses, component lookup precedes checks of page and element indexes. A generation change stops further writes from an obsolete batch of page snapshots. Storage still checks transactional generations, hashes, aliases, missing paths and payload privacy.

## Trade-offs

Rapid saves can postpone background rebuilding of importers. They remain stale during that time. The benchmark reports the edited file and the final page separately in [the beta.9 measurements](../beta9-performance.md). HMR never waits for the index.
