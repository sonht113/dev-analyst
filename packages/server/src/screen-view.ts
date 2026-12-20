import { componentKey } from '@devanalyst/analyzer';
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

/**
 * Chooses the place that mounted the hovered instance. Source order equals mounted order only when
 * every place renders exactly once; otherwise the ambiguity is reported instead of guessed.
 */
export function selectUsage(
  flow: ComponentFlow,
  request: Pick<ComponentRequest, 'ancestors' | 'instance'>,
): { readonly usage: ComponentUsage | null; readonly candidates: number } {
  const parent = request.ancestors[0];
  const same = parent
    ? flow.usages.filter((usage) => componentKey(usage.parent) === componentKey(parent))
    : [];
  const usages = same.length ? same : flow.usages;
  const first = usages[0];
  if (!first) return { usage: null, candidates: 0 };
  if (usages.length === 1) return { usage: first, candidates: 1 };
  const facts = ({ data, conditions, actions, controls }: ComponentUsage) =>
    JSON.stringify([data, conditions, actions, controls]);
  const expected = facts(first);
  if (usages.every((usage) => usage === first || facts(usage) === expected))
    return { usage: first, candidates: 1 };
  if (
    same.length &&
    request.instance?.total === usages.length &&
    usages.every((usage) => usage.single)
  ) {
    const exact = usages[request.instance.index];
    if (exact) return { usage: exact, candidates: 1 };
  }
  return { usage: null, candidates: usages.length };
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
  request: Pick<ComponentRequest, 'ancestors' | 'instance'>,
): ComponentView {
  const { usage, candidates } = selectUsage(flow, request);
  const { nodes, limited: treeLimited } = componentTree(index, flow);
  const texts = screenTexts(index, [flow]);
  const limited = treeLimited || texts.length > maxTexts;
  const facts = usage ?? flow;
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
): ComponentView {
  const { usage, candidates } = selectUsage(flow, request);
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
            component.usages.length >= 12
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
            child.usages.length >= 12 ||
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
