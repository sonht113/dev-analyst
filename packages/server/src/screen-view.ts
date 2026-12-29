import { componentKey, maxUsages } from '@devanalyst/analyzer';
import { isSafeCacheContent } from '@devanalyst/cache';
import type {
  ComponentFlow,
  ComponentControl,
  ComponentItem,
  ComponentNode,
  ComponentRequest,
  ComponentText,
  ComponentUsage,
  ScreenAnalysisResult,
} from '@devanalyst/core';

const maxNodes = 60,
  maxDepth = 6,
  maxTexts = 300;

export type ComponentIndex = ReadonlyMap<string, ComponentFlow>;
export const indexComponents = (result: ScreenAnalysisResult): ComponentIndex =>
  new Map(result.components.map((flow) => [componentKey(flow.reference), flow]));

/** Components mounted below one component, in source order. Route tables start another screen. */
function visit(
  index: ComponentIndex,
  flow: ComponentFlow,
  enter: (flow: ComponentFlow) => void,
  seen: Set<string>,
): void {
  const key = componentKey(flow.reference);
  if (seen.has(key)) return;
  seen.add(key);
  enter(flow);
  for (const child of flow.children) {
    const next = child.reference ? index.get(componentKey(child.reference)) : undefined;
    if (next && !flow.routed.includes(componentKey(next.reference)))
      visit(index, next, enter, seen);
  }
}
/** Distinct texts of the given components and everything they mount. */
export function screenTexts(
  index: ComponentIndex,
  roots: readonly ComponentFlow[],
): ComponentText[] {
  const texts = new Map<string, ComponentText>(),
    seen = new Set<string>();
  for (const root of roots)
    visit(
      index,
      root,
      (flow) => {
        for (const text of flow.texts) if (!texts.has(text.id)) texts.set(text.id, text);
      },
      seen,
    );
  return [...texts.values()];
}

/**
 * Texts in the order the screen shows them: components in the order of their first element in the
 * page (so a shared sidebar comes before the page that is its sibling), each followed by what it
 * mounts, and the texts of one component in source order. Components that own no element, such
 * as those that only compose library components, follow the component that mounts them.
 */
export function orderedScreenTexts(
  index: ComponentIndex,
  roots: readonly ComponentFlow[],
  rank: (file: string) => number,
): ComponentText[] {
  const ordered = roots
    .map((root, position) => ({ root, position }))
    .sort(
      (a, b) =>
        rank(a.root.reference.file) - rank(b.root.reference.file) || a.position - b.position,
    )
    .map(({ root }) => root);
  const position = (text: ComponentText): readonly [number, number] => [
    text.source.start?.line ?? 0,
    text.source.start?.column ?? 0,
  ];
  const texts = new Map<string, ComponentText>(),
    seen = new Set<string>();
  for (const root of ordered)
    visit(
      index,
      root,
      (flow) => {
        const own = [...flow.texts].sort((a, b) => {
          const [lineA, columnA] = position(a),
            [lineB, columnB] = position(b);
          return lineA - lineB || columnA - columnB;
        });
        for (const text of own) if (!texts.has(text.id)) texts.set(text.id, text);
      },
      seen,
    );
  return [...texts.values()];
}

/** What the open screen shows about the components that could have mounted something. */
export interface ScreenEvidence {
  readonly index: ComponentIndex;
  /** Files with an element on the screen since it opened. */
  readonly files: ReadonlySet<string>;
}
type Placement = Pick<ComponentRequest, 'ancestors' | 'instance'>;

/**
 * Several pages can hand a button to the same header. A page is ruled out when an element that it
 * always renders never appeared, and the last one left is accepted only when something that no other
 * page mounts did appear. Missing proof keeps every place, so the answer stays ambiguous.
 */
function onScreen(sites: readonly ComponentUsage[], evidence: ScreenEvidence | undefined) {
  const parents = new Map(sites.map((site) => [componentKey(site.parent), site.parent]));
  if (parents.size < 2 || !evidence) return sites;
  const { index, files } = evidence;
  const always = (key: string) =>
    (index.get(key)?.children ?? []).flatMap((child) =>
      child.reference && child.relation.type === 'always' ? [child.reference] : [],
    );
  const absent = (key: string) =>
    !!index.get(key)?.anchored && !files.has(parents.get(key)?.file ?? '');
  const left = [...parents.keys()].filter(
    (key) =>
      !absent(key) &&
      !always(key).some(
        (child) => index.get(componentKey(child))?.anchored && !files.has(child.file),
      ),
  );
  const only = left[0];
  if (!only || left.length !== 1) return sites;
  const elsewhere = new Set(
    [...parents.keys()]
      .filter((key) => key !== only)
      .flatMap((key) => (index.get(key)?.children ?? []).map((child) => child.reference?.file)),
  );
  const proven =
    (index.get(only)?.anchored && files.has(parents.get(only)?.file ?? '')) ||
    always(only).some((child) => files.has(child.file) && !elsewhere.has(child.file));
  return proven ? sites.filter((site) => componentKey(site.parent) === only) : sites;
}
/**
 * JSX places that agree with the document around the selected instance. `matched` is false when the
 * document names no place; `refuted` means that it contradicts every known one.
 */
export function placements(
  flow: ComponentFlow,
  request: Placement,
  evidence?: ScreenEvidence,
): {
  readonly sites: readonly ComponentUsage[];
  readonly matched: boolean;
  readonly refuted: boolean;
} {
  const { usages } = flow;
  const around = request.ancestors[0];
  if (!around) return { sites: usages, matched: false, refuted: false };
  const key = componentKey(around);
  const matched = usages.filter((usage) =>
    (usage.hosts?.components ?? [usage.parent]).some((host) => componentKey(host) === key),
  );
  if (matched.length) return { sites: onScreen(matched, evidence), matched: true, refuted: false };
  const possible = usages.filter((usage) => usage.hosts?.open !== false);
  return possible.length || !usages.length
    ? { sites: possible, matched: false, refuted: false }
    : { sites: usages, matched: false, refuted: true };
}
/** Source order equals mounted order only when every place of one parent renders exactly once. */
export function exactSite(
  sites: readonly ComponentUsage[],
  instance: ComponentRequest['instance'],
): ComponentUsage | undefined {
  const parent = sites[0] && componentKey(sites[0].parent);
  const group = sites[0]?.siblingGroup;
  const ordered =
    sites.every((site) => site.single) ||
    (group !== undefined && sites.every((site) => site.siblingGroup === group));
  return ordered &&
    instance?.total === sites.length &&
    sites.every((site) => !site.hosts?.reordered && componentKey(site.parent) === parent)
    ? sites[instance.index]
    : undefined;
}
/** Chooses the place that mounted the hovered instance, or reports the ambiguity. */
export function selectUsage(
  flow: ComponentFlow,
  request: Placement,
  evidence?: ScreenEvidence,
): { readonly usage: ComponentUsage | null; readonly candidates: number } {
  const { sites, matched, refuted } = placements(flow, request, evidence);
  // Every known place is contradicted, so at least one more exists outside the analyzed source.
  if (refuted) return { usage: null, candidates: sites.length + 1 };
  const first = sites[0];
  if (!first) return { usage: null, candidates: 0 };
  if (sites.length === 1) return { usage: first, candidates: 1 };
  const facts = ({ data, conditions, actions, controls }: ComponentUsage) =>
    JSON.stringify([data, conditions, actions, controls]);
  const expected = facts(first);
  const exact =
    matched && flow.usages.length < maxUsages ? exactSite(sites, request.instance) : undefined;
  if (exact) return { usage: exact, candidates: 1 };
  if (sites.every((usage) => usage === first || facts(usage) === expected))
    return { usage: first, candidates: 1 };
  return { usage: null, candidates: sites.length };
}

export interface ComponentView {
  readonly items: readonly ComponentItem[];
  readonly candidates: number;
  readonly limited: boolean;
}
function componentTree(index: ComponentIndex, flow: ComponentFlow) {
  const nodes: ComponentNode[] = [
    {
      kind: 'node',
      depth: 0,
      name: flow.reference.name,
      count: 1,
      relation: { type: 'always', expression: null },
      reference: flow.reference,
    },
  ];
  let limited = false;
  const tree = (parent: ComponentFlow, depth: number, path: readonly string[]): void => {
    for (const child of parent.children) {
      if (nodes.length >= maxNodes) {
        limited = true;
        return;
      }
      nodes.push({ kind: 'node', depth, ...child });
      const key = child.reference ? componentKey(child.reference) : null;
      const next = key ? index.get(key) : undefined;
      if (!next || !key || path.includes(key) || parent.routed.includes(key)) continue;
      if (depth < maxDepth) tree(next, depth + 1, [...path, key]);
      else if (next.children.length) limited = true;
    }
  };
  tree(flow, 1, [componentKey(flow.reference)]);
  return { nodes, limited };
}

/** Combines one component with its descendants. Items that look like secrets never leave Node. */
export function describeComponent(
  index: ComponentIndex,
  flow: ComponentFlow,
  request: Placement,
  files?: ReadonlySet<string>,
): ComponentView {
  const { usage, candidates } = selectUsage(flow, request, files && { index, files });
  const { nodes, limited: treeLimited } = componentTree(index, flow);
  const texts = screenTexts(index, [flow]);
  const facts = usage ?? flow;
  const limited =
    treeLimited ||
    texts.length > maxTexts ||
    !!facts.controlsLimited ||
    facts.actions.some((a) => a.limited) ||
    facts.actions.length >= 24;
  const all = [
    ...texts.slice(0, maxTexts),
    ...nodes,
    ...facts.data,
    ...facts.conditions,
    ...facts.actions.map((action) => ({
      ...action,
      effects: action.effects.map((effect) => {
        const copy = { ...effect };
        delete copy.code;
        delete copy.via;
        delete copy.stateKey;
        return copy;
      }),
    })),
  ];
  const safe = all.filter((item) => isSafeCacheContent(JSON.stringify(item)));
  return { items: safe, candidates, limited: limited || safe.length !== all.length };
}

interface Analysis {
  readonly result: ScreenAnalysisResult;
  readonly index: ComponentIndex;
  readonly observedAt: string;
}

/** On-demand projection. Only reuse bounded, non-invalidated runs observed by this client. */
export function exploreComponent(
  current: Analysis,
  previous: readonly Analysis[],
  flow: ComponentFlow,
  request: ComponentRequest,
  reused: boolean,
  files?: ReadonlySet<string>,
): ComponentView {
  const { usage, candidates } = selectUsage(
    flow,
    request,
    files && { index: current.index, files },
  );
  const items: ComponentItem[] = [];
  const seen = new Set<string>();
  let limited = false;
  function add(item: ComponentItem) {
    const key = JSON.stringify(item);
    // Identical tree rows can belong to different parents.
    if (item.kind !== 'node' && seen.has(key)) return;
    if (items.length >= 500 || !isSafeCacheContent(key)) {
      limited = true;
      return;
    }
    seen.add(key);
    items.push(item);
  }
  if (request.explore === 'impact') {
    const files = new Set<string>();
    for (const run of [current, ...previous]) {
      const fresh = Object.keys(run.result.hashes).filter((file) => !files.has(file));
      fresh.forEach((file) => files.add(file));
      for (let i = 0; i < fresh.length; i += 8)
        add({
          kind: 'scope',
          files: fresh.slice(i, i + 8),
          observedAt: run.observedAt,
          reused: run !== current || reused,
        });
      if (run.result.completion === 'partial') limited = true;
    }
    outer: for (const run of [current, ...previous])
      for (const component of run.index.values()) {
        const owner = component.reference;
        for (const site of component.usages.length ? component.usages : [component]) {
          if (items.length >= 500) {
            limited = true;
            break outer;
          }
          const ancestors: ComponentUsage['parent'][] = [];
          const path = new Set([componentKey(owner)]);
          let parent = 'parent' in site ? site.parent : undefined;
          while (parent && ancestors.length < 6 && !path.has(componentKey(parent))) {
            const ancestor = run.index.get(componentKey(parent));
            if (ancestor?.routed.includes(componentKey(ancestors[0] ?? owner))) break;
            ancestors.unshift(parent);
            path.add(componentKey(parent));
            parent = ancestor?.usages.length === 1 ? ancestor.usages[0]?.parent : undefined;
          }
          const base = { kind: 'impact', owner, ancestors } as const;
          if (
            site.controlsLimited ||
            site.actions.length >= 24 ||
            site.data.length >= 12 ||
            component.usages.length >= maxUsages
          )
            limited = true;
          for (const action of site.actions) {
            if (action.limited) limited = true;
            const control = site.controls?.find((c) => c.action === action);
            const trigger = [control?.label ?? action.label, action.event, action.handler]
              .filter(Boolean)
              .join(' · ')
              .slice(0, 320);
            for (const effect of action.effects)
              if (effect.type === 'api') {
                const when = [
                  ...(control?.visible.map((g) => g.expression) ?? []),
                  ...(control?.disabled.map((g) => '!(' + g.expression + ')') ?? []),
                  action.when,
                  effect.when,
                ]
                  .filter(Boolean)
                  .join(' && ');
                add({
                  ...base,
                  relation: 'action',
                  api: effect.text,
                  ...(effect.status ? { status: effect.status } : {}),
                  trigger,
                  when: when.length > 320 ? when.slice(0, 319) + '…' : when || null,
                  source: effect.source,
                  origin: action.source,
                });
              }
          }
          for (const data of site.data)
            for (const api of data.apis)
              add({
                ...base,
                api: ((api.method ?? '?') + ' ' + api.endpoint).slice(0, 320),
                ...(api.status ? { status: api.status } : {}),
                relation: 'data',
                trigger: data.name,
                when: null,
                source: api.source,
                origin: data.steps[0]?.source ?? api.source,
              });
        }
      }
  } else {
    add({ kind: 'scope', files: [], observedAt: current.observedAt, reused });
    const parents = new Set(
      [flow.reference, ...request.ancestors, ...(usage ? [usage.parent] : [])].map(componentKey),
    );
    const selected = new Set<ComponentControl>();
    visit(
      current.index,
      flow,
      (child) => {
        const sites =
          child === flow
            ? [usage ?? flow]
            : child.usages.filter((site) => parents.has(componentKey(site.parent)));
        parents.add(componentKey(child.reference));
        for (const site of sites.length ? sites : [child]) {
          if (
            site.controlsLimited ||
            child.usages.length >= maxUsages ||
            site.actions.some((a) => a.limited)
          )
            limited = true;
          for (const control of site.controls ?? []) {
            selected.add(control);
            add(control);
          }
          for (const action of site.actions) if (action.event.startsWith('use')) add(action);
        }
      },
      new Set(),
    );
    // A matching state declaration is only evidence for a possible subsequent user action.
    const keys = new Set(
      [...selected].flatMap((c) => c.action?.effects.flatMap((e) => e.stateKey ?? []) ?? []),
    );
    if (keys.size)
      for (const other of current.index.values())
        for (const site of other.usages.length ? other.usages : [other]) {
          if ('parent' in site && !parents.has(componentKey(site.parent))) continue;
          for (const control of site.controls ?? [])
            if (
              !selected.has(control) &&
              control.visible.some((g) => g.stateKey && keys.has(g.stateKey))
            )
              add({ ...control, related: true });
        }
    // Keep Overview available when returning from QA without replacing the controls snapshot.
    const texts = screenTexts(current.index, [flow]);
    if (texts.length > maxTexts) limited = true;
    for (const text of texts.slice(0, maxTexts)) add(text);
    const structure = componentTree(current.index, flow);
    limited ||= structure.limited;
    for (const node of structure.nodes) add(node);
  }
  return { items, candidates, limited };
}
