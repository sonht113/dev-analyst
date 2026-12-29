import { partialReason } from './partial-reason.js';
import { randomUUID, createHash } from 'node:crypto';
import type { createWorkerAnalyzer } from '@devanalyst/analyzer';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import type {
  ComponentReference,
  ScreenAnalysisResult,
  SourceReference,
  SourceDefinition,
  TestReport,
  ComponentRequest,
} from '@devanalyst/core';
import { componentKey, maxUsages } from '@devanalyst/analyzer';
import { contains, safeBlock } from './flow-context.js';
import { indexComponents } from './screen-view.js';
import type { createSourceLinks } from './source-links.js';
import { sourceValidator } from './validate-sources.js';
import { isRendered, testPlanSchema } from '@devanalyst/core';
import { isSafeCacheContent } from '@devanalyst/cache';
import { reviewedCases } from './reviewed-cases.js';

type Placement = ReturnType<typeof createSourceLinks>['placement'];
/**
 * Whether the files behind a target list are unchanged. Only an approved save can replace the
 * recorded hash of a test file. The proposed output may also be missing or new.
 */
export type CheckTestFiles = (
  saved: Readonly<Record<string, string>>,
  output?: string,
) => Promise<boolean>;
export type DiscoverTargets = ReturnType<typeof createWorkerAnalyzer>['testTargets'];

function sameStart(a: SourceReference, b: SourceReference) {
  return (
    a.file === b.file &&
    !!a.start &&
    a.start.line === b.start?.line &&
    a.start.column === b.start.column
  );
}

// The analyzer accepts eight declarations at a time and a report shows eight.
const batch = 8;
const maxPaths = 2 * batch;
const maxScopes = 96;
const maxForms = 4;

/**
 * Forms around the selection. The document names the enclosing components. A dialog often has no
 * element of its own, so the gaps between those components are filled from the places that render
 * them. Several forms can share one field, and a page can use it too. The result is certain only
 * when every known route from the selection leads through the same form.
 */
function enclosingForms(
  result: ScreenAnalysisResult,
  source: SourceReference,
  placement: Placement,
) {
  type At = Pick<SourceReference, 'file' | 'start'>;
  const formAt = ({ file, start }: At) =>
    result.componentScopes?.[file]?.find(
      (owner) => owner.formExport && contains(owner.component, start),
    );
  const direct = formAt(source);
  if (direct) return { forms: [direct], certain: true };
  const flows = indexComponents(result);
  const chain = [placement.component, ...placement.ancestors];
  /** Every component that can render this one, without going past `last` or past a form. */
  function above(from: ComponentReference, last?: string, sites?: Placement['sites']) {
    const found = new Map([[componentKey(from), from]]);
    for (const [key, item] of found) {
      if (key === last || (item !== from && formAt(item))) continue;
      const usages = (item === from && sites) || flows.get(key)?.usages || [];
      for (const { parent } of usages) found.set(componentKey(parent), parent);
    }
    found.delete(componentKey(from));
    return found;
  }
  for (const [index, item] of chain.entries()) {
    const own = index ? formAt(item) : undefined;
    if (own) return { forms: [own], certain: true };
    const next = chain[index + 1];
    const last = next && componentKey(next);
    const { selected, sites } = placement;
    const parents = above(item, last, index ? undefined : selected ? [selected] : sites);
    const forms = [...parents.values()].flatMap((parent) => {
      const form = formAt(parent);
      const fits = !last || componentKey(parent) === last || above(parent, last).has(last);
      return form && fits ? [form] : [];
    });
    if (!forms.length) continue;
    // `above` stops at forms, so whatever else it reaches does not need one.
    const outside = [...parents].some(
      ([key, parent]) => !formAt(parent) && (last ? key === last : !flows.get(key)?.usages.length),
    );
    const complete = [item, ...parents.values()].every(
      (parent) => (flows.get(componentKey(parent))?.usages.length ?? 0) < maxUsages,
    );
    const found = [...new Set(forms)];
    return { forms: found, certain: found.length === 1 && !outside && complete };
  }
  return { forms: [], certain: false };
}

// Start with the selected opening and its own expressions. A sibling or a nested
// button is not evidence for this selection, even if both share a component.
export function targetPaths(
  result: ScreenAnalysisResult,
  source: SourceReference,
  placement: Placement,
) {
  const elements = result.componentScopes?.[source.file]?.flatMap((owner) => owner.elements) ?? [];
  const selected = elements.find((element) => sameStart(element, source));
  const paths = new Map<
    string,
    { edge: SourceDefinition; via: SourceReference[]; possible?: boolean }
  >();
  const candidates: SourceReference[] = [];
  const site = placement.selected;
  let limited = placement.limited || result.completion === 'partial';
  if (!selected) return { paths, candidates, limited: true, context: [] };
  const context = [selected];
  const nested = elements.filter((e) => !sameStart(e, selected) && contains(selected, e.start));
  const queue: { scope: SourceReference; via: SourceReference[] }[] = [
    { scope: selected, via: [] },
  ];
  const action = site?.controls?.find((c) => sameStart(c.source, source))?.action;
  if (
    action &&
    site.mount &&
    action.source.file === site.mount.file &&
    contains(site.mount, action.source.start)
  )
    queue.push({ scope: action.source, via: [source] });
  if (!site && placement.sites.length > 1) {
    for (const s of placement.sites) if (s.mount && candidates.length < 8) candidates.push(s.mount);
    limited = true;
  }
  const owner = result.componentScopes?.[source.file]?.find(
    (o) => (o.buttonExport || o.controlExport) && o.elements.some((e) => sameStart(e, source)),
  );
  const subject = owner?.buttonExport ?? owner?.controlExport;
  if (owner && subject && !candidates.length) {
    paths.set(JSON.stringify(subject), {
      edge: { kind: 'function', token: source, target: subject, scope: owner.component },
      via: [source],
    });
  }
  const { forms, certain } = enclosingForms(result, source, placement);
  if (forms.length > maxForms) limited = true;
  for (const { component, formExport } of forms.slice(0, maxForms))
    if (formExport)
      paths.set(JSON.stringify(formExport), {
        edge: { kind: 'function', token: source, target: formExport, scope: component },
        via: [source],
        ...(certain ? {} : { possible: true }),
      });
  const visited = new Set<string>();
  for (const { scope, via } of queue) {
    const key = JSON.stringify(scope);
    if (visited.has(key)) continue;
    visited.add(key);
    for (const edge of result.definitions?.[scope.file] ?? []) {
      if (!contains(scope, edge.token.start)) continue;
      if (scope === selected && nested.some((child) => contains(child, edge.token.start))) continue;
      if (edge.site) {
        if (scope === selected) {
          if (!site?.mount || !sameStart(site.mount, edge.site.mount)) continue;
          if (context.length < 4 && !context.some((entry) => sameStart(entry, edge.scope)))
            context.push(edge.scope);
        } else if (edge.site.ambiguous) {
          limited = true;
          continue;
        }
      }
      if (via.length >= 8 || queue.length >= maxScopes) {
        limited = true;
        continue;
      }
      const chain = [...via, edge.token];
      const id = JSON.stringify(edge.target);
      if (edge.kind !== 'prop' && !paths.has(id)) {
        paths.set(id, { edge, via: chain });
      }
      queue.push({ scope: edge.scope, via: chain });
    }
  }
  if (paths.size <= maxPaths) return { paths, candidates, limited, context };
  // Prefer functions from other modules, then local functions, then local values.
  const rank = ({ edge }: { edge: SourceDefinition }) =>
    edge.callable ? (edge.kind === 'import' ? 0 : 1) : 2;
  const nearest = [...paths].sort(([, a], [, b]) => rank(a) - rank(b)).slice(0, maxPaths);
  return { paths: new Map(nearest), candidates, limited: true, context };
}

export async function discoverTests(
  workspaceRoot: string,
  access: Promise<WorkspaceAccess>,
  analyze: DiscoverTargets,
  result: ScreenAnalysisResult,
  placement: Placement,
  source: SourceReference,
  request: NonNullable<ComponentRequest['tests']>,
  signal: AbortSignal,
  prior?: TestReport,
  remember?: (check: CheckTestFiles) => void,
): Promise<TestReport | undefined> {
  const revision = result.hashes[source.file];
  if (!revision || signal.aborted) return;
  const { paths, candidates, limited, context } = targetPaths(result, source, placement);
  const report: TestReport = {
    snapshot: request.snapshot,
    inspection: request.inspection,

    observedAt: new Date().toISOString(),
    revision,
    reason: partialReason(result, false),
    limited,
    targets: [],
    candidates,
    context: [],
  };
  const validate = sourceValidator(workspaceRoot, access);
  if (!(await validate(result.hashes, result.missing, result.sourceAliases)) || signal.aborted)
    return;
  if (request.target) {
    const target = prior?.targets.find((t) => t.id === request.target);
    if (
      !target ||
      prior?.inspection !== request.inspection ||
      prior.snapshot !== request.snapshot ||
      !prior.graph ||
      (target.kind !== 'unit' && target.kind !== 'component') ||
      !paths.has(JSON.stringify(target.source))
    )
      return;
    const { compare } = request;
    if (compare && (target.kind !== 'unit' || compare.graph !== prior.graph)) return;
    const analysis = await analyze([target.source], signal, true, compare?.cases);
    const current = analysis.targets[0];
    if (
      signal.aborted ||
      !current ||
      current.name !== target.name ||
      current.renderControl !== target.renderControl ||
      current.renderButton !== target.renderButton ||
      JSON.stringify(current.renderForm) !== JSON.stringify(target.renderForm) ||
      !sameStart(current.source, target.source) ||
      current.revision !== target.revision ||
      current.kind !== target.kind ||
      Object.entries(analysis.hashes).some(
        ([file, hash]) => result.hashes[file] !== undefined && result.hashes[file] !== hash,
      ) ||
      !analysis.plan ||
      !(await validate(analysis.hashes, analysis.missing, analysis.aliases)) ||
      !(await validate(result.hashes, result.missing, result.sourceAliases))
    )
      return;
    const plan = testPlanSchema.parse(analysis.plan);
    if (
      !isSafeCacheContent(JSON.stringify(plan)) ||
      plan.rules.some((rule) => rule.source.file !== target.source.file)
    )
      return;
    if (compare) {
      const { comparison } = analysis;
      if (
        !comparison ||
        !reviewedCases(plan, compare.cases) ||
        !isSafeCacheContent(JSON.stringify(comparison))
      )
        return;
      return {
        ...report,
        graph: prior.graph,
        limited: comparison.limited,
        comparison: { target: target.id, ...comparison },
      };
    }
    return {
      ...report,
      graph: prior.graph,
      limited: report.limited || analysis.limited || plan.partial,
      review: { target: target.id, plan },
    };
  }
  if (!paths.size) return report;
  const sources = [...paths.values()].map(({ edge }) => edge.target);
  const analysis = await analyze(sources.slice(0, batch), signal);
  if (sources.length > batch && !signal.aborted) {
    const more = await analyze(sources.slice(batch), signal);
    analysis.targets.push(...more.targets);
    analysis.limited ||= more.limited;
    if (
      Object.entries(more.hashes).some(([file, hash]) => (analysis.hashes[file] ?? hash) !== hash)
    )
      return;
    analysis.hashes = { ...analysis.hashes, ...more.hashes };
    analysis.missing = [...new Set([...analysis.missing, ...more.missing])];
    analysis.aliases = { ...analysis.aliases, ...more.aliases };
  }
  if (signal.aborted) return;
  if (analysis.limited && !analysis.targets.length) return { ...report, limited: true };
  if (!(await validate(analysis.hashes, analysis.missing, analysis.aliases))) return;
  // A prepared page and an on-demand screen can have different unrelated roots.
  // Fingerprint the actual JSX paths and the worker's transitive dependencies.
  const { hashes, missing, aliases } = analysis;
  remember?.((saved, output) =>
    validate(
      { ...hashes, ...saved },
      missing.filter((file) => file !== output && !Object.hasOwn(saved, file)),
      aliases,
    ),
  );
  const relevant = new Set([source.file]);
  if (placement.selected?.mount) relevant.add(placement.selected.mount.file);
  for (const { via, edge } of paths.values()) {
    relevant.add(edge.target.file);
    for (const token of via) relevant.add(token.file);
  }
  // Saving a test does not change the reviewed source. Such files, and names that only a test
  // tried to resolve, stay out of this digest. `remember` still checks all of them.
  const isSource = (path: string) => !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path);
  const entries = (map: Readonly<Record<string, string>>) =>
    Object.keys(map)
      .filter(isSource)
      .sort()
      .map((key) => [key, map[key]]);
  report.graph = createHash('sha256')
    .update(
      JSON.stringify([
        [...relevant].sort().map((file) => [file, result.hashes[file]]),
        entries(analysis.hashes),
        entries(analysis.aliases),
      ]),
    )
    .digest('hex');
  const workspace = await access;
  const files = new Map<string, string[]>();
  async function readBlock(range: SourceReference) {
    let lines = files.get(range.file);
    if (!lines) {
      if (!result.hashes[range.file] || signal.aborted) return;
      const text = await workspace.readSource(range.file);
      if (createHash('sha256').update(text).digest('hex') !== result.hashes[range.file]) return;
      lines = text.split(/\r\n?|\n|\u2028|\u2029/);
      files.set(range.file, lines);
    }
    const block = safeBlock(lines, range);
    if (block && !/data-(?:private|devanalyst-ignore)\b|['"]server-only['"]/i.test(block.code))
      return block;
  }
  for (const range of context) {
    const block = await readBlock(range);
    if (block?.code && block.code.length <= 320)
      report.context.push({ source: range, code: block.code });
  }
  report.limited ||=
    analysis.limited || analysis.targets.length !== paths.size || paths.size > batch;
  // Internal state of a shared control must not hide the function that a caller passes in.
  const testable = (target: (typeof analysis.targets)[number]) =>
    target.renderForm
      ? paths.get(JSON.stringify(target.source))?.possible
        ? 2
        : 0
      : target.kind === 'unit' || isRendered(target)
        ? 1
        : 3;
  const shown = [...analysis.targets].sort((a, b) => testable(a) - testable(b)).slice(0, batch);
  for (const target of shown) {
    const path = paths.get(JSON.stringify(target.source));
    if (!path || target.revision !== result.hashes[target.source.file] || signal.aborted) return;
    // Discovery already excluded forms with private elements. A form can still be too sensitive
    // to show as source, for example because of a literal value.
    const block =
      (await readBlock(path.edge.scope)) ?? (target.renderForm ? { code: target.name } : undefined);
    if (!block) {
      report.limited = true;
      continue;
    }
    const preview = block.code.length > 640 ? block.code.slice(0, 639) + '…' : block.code;
    // Truncating an unrelated branch does not change a fully resolved path.
    const checked =
      (analysis.limited || placement.limited || candidates.length > 0) && target.kind === 'unit'
        ? ({ kind: 'unknown', reason: 'limit' } as const)
        : target;
    report.targets.push({
      ...target,
      ...checked,
      id: randomUUID(),
      via: path.via,
      preview,
      ...(path.possible ? { possibleForm: true } : {}),
    });
  }
  if (!(await validate(result.hashes, result.missing, result.sourceAliases)) || signal.aborted)
    return;
  return report;
}
