import { randomUUID } from 'node:crypto';
import type {
  InspectorItem,
  MappingSite,
  StaticAnalysisResult,
  StaticAnalysisFinding,
  SourceReference,
} from '@devanalyst/core';
import { isSafeCacheContent } from '@devanalyst/cache';
function contains(source: SourceReference, point: SourceReference): boolean {
  const start = source.start,
    end = source.end,
    p = point.start;
  return (
    source.file === point.file &&
    !!start &&
    !!end &&
    !!p &&
    (start.line < p.line || (start.line === p.line && start.column <= p.column)) &&
    (end.line > p.line || (end.line === p.line && end.column > p.column))
  );
}
export function selectInspection(
  result: StaticAnalysisResult,
  site: MappingSite,
): { items: InspectorItem[]; findings: StaticAnalysisFinding[]; limited: boolean } {
  const candidates = result.graph.nodes.filter(
    (node) => node.kind === 'element' && node.source && contains(node.source, site.source),
  );
  candidates.sort((a, b) => {
    const size = (s: SourceReference | null) =>
      s?.start && s.end
        ? (s.end.line - s.start.line) * 1000000 + s.end.column - s.start.column
        : Number.MAX_SAFE_INTEGER;
    return size(a.source) - size(b.source);
  });
  const root = candidates[0];
  if (!root)
    return {
      items: [
        {
          id: randomUUID(),
          group: 'limitation',
          title: 'Source scope',
          description:
            'No supported AST subject matched this source origin. Behavior remains unknown.',
          confidence: 'UNKNOWN',
          evidence: null,
          trace: [],
          analyzedAt: new Date().toISOString(),
          cacheStatus: 'miss',
        },
      ],
      findings: [],
      limited: true,
    };
  return project(result, [root.id]);
}
/**
 * Additional evidence for an explicitly selected JSX container. Only include events,
 * restrictions and link destinations declared inside that range in the same component.
 * This never adds edit targets or widens the set of files sent to the provider.
 */
export function containerEvidence(
  result: StaticAnalysisResult,
  site: MappingSite,
  publicSites: readonly MappingSite[],
): StaticAnalysisFinding[] {
  if (
    !site.component ||
    ![
      'main',
      'div',
      'form',
      'section',
      'article',
      'aside',
      'nav',
      'header',
      'footer',
      'fieldset',
      'ul',
      'ol',
      'table',
    ].includes(site.tag)
  )
    return [];
  const starts = new Set(
    publicSites
      .filter(
        (child) =>
          child.id !== site.id &&
          child.component?.id === site.component?.id &&
          contains(site.source, child.source),
      )
      .map((child) => child.source.start?.line + ':' + child.source.start?.column),
  );
  if (!starts.size) return [];
  const ids = new Set(
    result.graph.nodes
      .filter(
        (node) =>
          node.kind === 'element' &&
          node.source?.file === site.source.file &&
          node.source.start &&
          starts.has(node.source.start.line + ':' + node.source.start.column),
      )
      .map((node) => node.id),
  );
  return result.findings
    .filter(
      (finding) =>
        ids.has(finding.subjectId) &&
        ['handler', 'navigation', 'disabled'].includes(finding.detail.kind) &&
        finding.evidence &&
        contains(site.source, finding.evidence.source) &&
        isSafeCacheContent(finding.evidence.code) &&
        isSafeCacheContent(finding.explanation),
    )
    .slice(0, 12);
}
const weight = (item: InspectorItem): number =>
  (item.confidence === 'UNKNOWN' ? 2 : 0) + (item.title.includes('=>') ? 1 : 0);
/** How many entries of each group a component summary carries. */
const SUMMARY_GROUPS = ['api', 'navigation', 'handler'] as const;
const SUMMARY_LIMIT = 4;
const RANK = { UNKNOWN: 0, INFERRED: 1, VERIFIED: 2 } as const;
/**
 * Summarizes the component that owns a source site: the requests, destinations and handlers found
 * in its source range and in the functions it reaches. Repeated facts appear once. Child components
 * are summarized by their own sites.
 */
export function selectComponentSummary(
  result: StaticAnalysisResult,
  site: MappingSite,
): ReturnType<typeof selectInspection> {
  const owner = site.component;
  // Module-level JSX has no owning component, so its own element is the narrowest truthful scope.
  if (!owner) return selectInspection(result, site);
  const roots = result.graph.nodes
    .filter((node) => node.source && contains(owner.source, node.source))
    .map((node) => node.id);
  const selected = project(result, roots, SUMMARY_GROUPS);
  const items: InspectorItem[] = [];
  let limited = selected.limited;
  for (const group of SUMMARY_GROUPS) {
    const strongest = new Map<string, InspectorItem>();
    for (const item of selected.items) {
      if (item.group !== group) continue;
      const known = strongest.get(item.title);
      if (!known || RANK[item.confidence] > RANK[known.confidence]) strongest.set(item.title, item);
    }
    const unique = [...strongest.values()];
    // Named handlers say more than inline wrappers, and unresolved callbacks say least.
    if (group === 'handler') unique.sort((a, b) => weight(a) - weight(b));
    limited ||= unique.length > SUMMARY_LIMIT;
    items.push(...unique.slice(0, SUMMARY_LIMIT));
  }
  return { items, findings: selected.findings, limited };
}
function project(
  result: StaticAnalysisResult,
  roots: readonly string[],
  only?: readonly InspectorItem['group'][],
): { items: InspectorItem[]; findings: StaticAnalysisFinding[]; limited: boolean } {
  const selectedRoots = new Set(roots);
  const reached = new Map<string, { ids: string[]; confidence: InspectorItem['confidence'] }>(
    roots.map((id) => [id, { ids: [id], confidence: 'VERIFIED' }]),
  );
  const adjacency = new Map<string, (typeof result.graph.edges)[number][]>();
  for (const edge of result.graph.edges) {
    if (!['handler', 'calls', 'callback'].includes(edge.kind)) continue;
    const edges = adjacency.get(edge.from) ?? [];
    edges.push(edge);
    adjacency.set(edge.from, edges);
  }
  const nodes = new Map(result.graph.nodes.map((node) => [node.id, node]));
  const pending = [...roots];
  const lower = (
    a: InspectorItem['confidence'],
    b: InspectorItem['confidence'],
  ): InspectorItem['confidence'] =>
    a === 'UNKNOWN' || b === 'UNKNOWN'
      ? 'UNKNOWN'
      : a === 'INFERRED' || b === 'INFERRED'
        ? 'INFERRED'
        : 'VERIFIED';
  let limited = false;
  for (let index = 0; index < pending.length; index++) {
    const id = pending[index];
    if (!id) continue;
    const path = reached.get(id);
    if (!path) continue;
    for (const edge of adjacency.get(id) ?? []) {
      if (reached.has(edge.to)) continue;
      if (reached.size >= roots.length + 159 || path.ids.length >= 12) {
        limited = true;
        continue;
      }
      reached.set(edge.to, {
        ids: [...path.ids, edge.to],
        confidence: lower(path.confidence, edge.confidence),
      });
      pending.push(edge.to);
    }
  }
  const groups: Record<StaticAnalysisFinding['detail']['kind'], InspectorItem['group']> = {
    component: 'purpose',
    prop: 'purpose',
    relationship: 'purpose',
    value: 'value',
    condition: 'visibility',
    visibility: 'visibility',
    disabled: 'disabled',
    handler: 'handler',
    call: 'call',
    hook: 'state',
    state: 'state',
    navigation: 'navigation',
    api: 'api',
    'side-effect': 'effect',
  };
  // A whole component can own hundreds of findings; its summary keeps only the requested groups.
  const cap = only ? 400 : 80;
  const findings = result.findings
    .filter(
      (finding) =>
        reached.has(finding.subjectId) && (!only || only.includes(groups[finding.detail.kind])),
    )
    .map((finding) => {
      const path = reached.get(finding.subjectId);
      return {
        ...finding,
        traces: path
          ? [
              {
                confidence: path.confidence,
                path: path.ids
                  .flatMap((id) => {
                    const source = nodes.get(id)?.source;
                    return source ? [source] : [];
                  })
                  .slice(0, 8),
              },
            ]
          : [],
      };
    });
  const items: InspectorItem[] = [];
  for (const finding of findings.slice(0, cap)) {
    const detail = finding.detail;
    const title =
      detail.kind === 'handler'
        ? `${detail.event}: ${detail.expression}`
        : detail.kind === 'call'
          ? detail.expression
          : detail.kind === 'api'
            ? `${detail.method ?? 'UNKNOWN method'} ${detail.endpoint ?? 'UNKNOWN endpoint'}`
            : detail.kind === 'navigation'
              ? `${detail.mechanism}: ${detail.destination ?? `UNKNOWN (${detail.expression})`}`
              : detail.kind === 'value'
                ? detail.expression
                : detail.kind === 'condition'
                  ? `${detail.branch}: ${detail.expression}`
                  : detail.kind === 'visibility' || detail.kind === 'disabled'
                    ? `${detail.attribute}: ${detail.expression}`
                    : 'expression' in detail
                      ? detail.expression
                      : 'name' in detail
                        ? detail.name
                        : detail.kind;
    const path = reached.get(finding.subjectId);
    const chain = path?.ids
      .map((id) => nodes.get(id)?.name ?? 'UNKNOWN')
      .join(' → ')
      .slice(0, 500);
    const guards = !selectedRoots.has(finding.subjectId)
      ? finding.conditions
          .map((condition) => `${condition.branch}: ${condition.expression}`)
          .join('; ')
      : '';
    const declared = ('declarations' in detail ? (detail.declarations ?? []) : []).map(
      (declaration) => declaration.code,
    );
    const description =
      detail.kind === 'value'
        ? detail.bindings.join('\n')
        : `${chain && ['call', 'handler', 'api', 'navigation', 'state'].includes(detail.kind) ? 'Source path: ' + chain + '\n' : ''}${finding.explanation}${declared.length ? '\nDeclarations: ' + declared.join('; ') : ''}${guards ? '\nGuards: ' + guards : ''}`;
    const safe =
      isSafeCacheContent(description) &&
      isSafeCacheContent(title) &&
      isSafeCacheContent(finding.explanation) &&
      (!finding.evidence || isSafeCacheContent(finding.evidence.code));
    items.push({
      id: finding.id,
      group: safe ? groups[detail.kind] : 'limitation',
      title: safe ? title.slice(0, 160) : 'Private evidence omitted',
      description: safe
        ? description.slice(0, 2000)
        : 'This source context is excluded from inspector disclosure. Behavior remains unknown.',
      confidence: safe ? lower(finding.confidence, path?.confidence ?? 'UNKNOWN') : 'UNKNOWN',
      evidence:
        safe && finding.evidence
          ? { source: finding.evidence.source, code: finding.evidence.code.slice(0, 768) }
          : null,
      trace: safe ? (finding.traces[0]?.path ?? []).slice(0, 8) : [],
      analyzedAt: finding.analyzedAt,
      cacheStatus: finding.cacheStatus,
    });
    for (const condition of (!only && selectedRoots.has(finding.subjectId)
      ? finding.conditions
      : []
    ).slice(0, 4)) {
      if (
        findings.some(
          (candidate) =>
            candidate.subjectId === finding.subjectId &&
            candidate.detail.kind === 'condition' &&
            candidate.detail.expression === condition.expression &&
            candidate.detail.branch === condition.branch,
        )
      )
        continue;
      if (
        items.some(
          (item) =>
            item.group === 'visibility' &&
            (item.description === condition.expression ||
              item.title === `${condition.branch}: ${condition.expression}`),
        )
      )
        continue;
      if (isSafeCacheContent(condition.expression) && isSafeCacheContent(condition.evidence.code))
        items.push({
          id: randomUUID(),
          group: 'visibility',
          title: `${condition.branch} guard`,
          description: condition.expression,
          confidence: 'VERIFIED',
          evidence: {
            source: condition.evidence.source,
            code: condition.evidence.code.slice(0, 768),
          },
          trace: [],
          analyzedAt: finding.analyzedAt,
          cacheStatus: finding.cacheStatus,
        });
    }
    if (items.length >= cap) {
      limited = true;
      break;
    }
  }
  const safeFindings = findings.filter(
    (finding) =>
      finding.evidence &&
      isSafeCacheContent(finding.evidence.code) &&
      isSafeCacheContent(finding.explanation),
  );
  return {
    items: items.slice(0, cap),
    findings: safeFindings,
    limited: limited || findings.length > cap,
  };
}
