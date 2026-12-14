import { componentKey } from '@sonht113/analyzer';
import { isSafeCacheContent } from '@sonht113/cache';
import type {
  ComponentFlow,
  ComponentItem,
  ComponentRequest,
  ComponentText,
  ComponentUsage,
  ScreenAnalysisResult,
} from '@sonht113/core';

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
 * Chooses the place that mounted the hovered instance. Source order equals mounted order only when
 * every place renders exactly once; otherwise the ambiguity is reported instead of guessed.
 */
function selectUsage(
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
  const facts = ({ data, conditions, actions }: ComponentUsage) =>
    JSON.stringify([data, conditions, actions]);
  if (usages.every((usage) => facts(usage) === facts(first)))
    return { usage: first, candidates: 1 };
  if (request.instance?.total === usages.length && usages.every((usage) => usage.single))
    return { usage: usages[request.instance.index] ?? first, candidates: 1 };
  return { usage: first, candidates: usages.length };
}

export interface ComponentView {
  readonly items: readonly ComponentItem[];
  readonly candidates: number;
  readonly limited: boolean;
}
/** Combines one component with its descendants. Items that look like secrets never leave Node. */
export function describeComponent(
  index: ComponentIndex,
  flow: ComponentFlow,
  request: Pick<ComponentRequest, 'ancestors' | 'instance'>,
): ComponentView {
  const { usage, candidates } = selectUsage(flow, request);
  const items: ComponentItem[] = [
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
      if (items.length >= maxNodes) {
        limited = true;
        return;
      }
      items.push({ kind: 'node', depth, ...child });
      const key = child.reference ? componentKey(child.reference) : null;
      const next = key ? index.get(key) : undefined;
      if (!next || !key || path.includes(key) || parent.routed.includes(key)) continue;
      if (depth < maxDepth) tree(next, depth + 1, [...path, key]);
      else if (next.children.length) limited = true;
    }
  };
  tree(flow, 1, [componentKey(flow.reference)]);
  const texts = screenTexts(index, [flow]);
  if (texts.length > maxTexts) limited = true;
  const facts = usage ?? flow;
  const all = [
    ...texts.slice(0, maxTexts),
    ...items,
    ...facts.data,
    ...facts.conditions,
    ...facts.actions,
  ];
  const safe = all.filter((item) => isSafeCacheContent(JSON.stringify(item)));
  return { items: safe, candidates, limited: limited || safe.length !== all.length };
}
