import { componentKey, maxUsages } from '@devanalyst/analyzer';
import type {
  ComponentFlow,
  ComponentRequest,
  ScreenAnalysisResult,
  SourceDefinition,
  SourceLink,
  SourceReference,
} from '@devanalyst/core';
import { exactSite, placements, type ScreenEvidence } from './screen-view.js';

// A view owns these ordinals. Only issue edges whose whole token is inside
// a delivered opening or a block that passed the preview checks.
export function createSourceLinks(
  result: ScreenAnalysisResult,
  flow: ComponentFlow,
  request: ComponentRequest,
  evidence?: ScreenEvidence,
) {
  const table: { item: number; edge: SourceDefinition; verified: boolean }[] = [];
  const parent = request.ancestors[0];
  const place = placements(flow, request, evidence);
  const sites = place.matched ? place.sites : [];
  // A common projected outcome does not make two JSX placements interchangeable.
  const mounts = new Set(sites.map((site) => JSON.stringify(site.mount)));
  const selected =
    sites.length === 1
      ? sites[0]
      : sites.length > 1 && flow.usages.length < maxUsages
        ? exactSite(sites, request.instance)
        : undefined;
  const choice = selected ?? (place.sites.length === 1 ? place.sites[0] : undefined);
  function links(
    item: number,
    source: SourceReference,
    budget: number,
    verified = true,
    /** A whole component can hold more edges than fit. Keep the ones nearest the selection. */
    near?: number,
  ) {
    const { start, end } = source;
    const out: SourceLink[] = [];
    if (!start || !end || budget < 80) return out;
    const limit = near === undefined ? 32 : 128;
    let edges = result.definitions?.[source.file] ?? [];
    if (near !== undefined) {
      const distance = (edge: SourceDefinition) => Math.abs((edge.token.start?.line ?? 0) - near);
      edges = [...edges].sort((a, b) => distance(a) - distance(b));
    }
    for (const edge of edges) {
      const { token, site } = edge;
      const a = token.start,
        b = token.end;
      if (
        !a ||
        !b ||
        edge.spread ||
        a.line !== b.line ||
        a.line < start.line ||
        b.line > end.line ||
        (a.line === start.line && a.column < start.column) ||
        (b.line === end.line && b.column > end.column)
      )
        continue;
      const bound =
        site &&
        componentKey(site.owner) === componentKey(flow.reference) &&
        flow.usages.length < maxUsages;
      if (bound && parent && !mounts.has(JSON.stringify(site.mount))) continue;
      if (bound && selected?.mount && JSON.stringify(selected.mount) !== JSON.stringify(site.mount))
        continue;
      let index = table.findIndex((v) => v.item === item && v.edge === edge);
      if (index < 0) index = table.length;
      if (index >= 512) continue;
      const link: SourceLink = {
        row: a.line - start.line,
        column: a.column - (a.line === start.line ? start.column : 1),
        length: b.column - a.column,
        kind: edge.kind,
        index,
        ...(site?.ambiguous && !(bound && selected?.mount) ? { candidate: edge.target } : {}),
      };
      const size = Buffer.byteLength(JSON.stringify(link)) + 1;
      if (size > budget) break;
      // A choice between inferred placements cannot authorize a later whole-file read.
      const trusted = verified && !site?.ambiguous;
      const previous = table[index];
      if (!previous) table.push({ item, edge, verified: trusted });
      else if (trusted) previous.verified = true;
      out.push(link);
      budget -= size;
      if (out.length >= limit) break;
    }
    return out;
  }
  return {
    links,
    placement: {
      selected:
        flow.usages.length < maxUsages && !place.refuted && !choice?.private ? choice : undefined,
      sites: place.sites.filter((site) => !site.private),
      limited: flow.usages.length >= maxUsages || place.refuted,
      component: flow.reference,
      /** Enclosing components, nearest first, as mounted in the browser. */
      ancestors: request.ancestors,
    },
    verified(item: number, index: number) {
      const entry = table[index];
      return entry?.item === item && entry.verified;
    },
    lookup(item: number, index: number) {
      const entry = table[index];
      return entry?.item === item ? entry.edge : undefined;
    },
  };
}
