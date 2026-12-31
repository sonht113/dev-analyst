import { componentKey, maxUsages } from '@devanalyst/analyzer';
import type {
  ComponentControl,
  ComponentRequest,
  ComponentUsage,
  ScreenAnalysisResult,
  SourceReference,
} from '@devanalyst/core';
import { exactSite, placements, selectUsage, type ComponentIndex } from './screen-view.js';

type Placement = Pick<ComponentRequest, 'ancestors' | 'instance'>;
const sameStart = (a: SourceReference, b: SourceReference) =>
  a.file === b.file &&
  !!a.start &&
  a.start.line === b.start?.line &&
  a.start.column === b.start.column;

function roleGuard(control: ComponentControl) {
  for (const gate of control.visible) {
    const role = /^\(?(?:[A-Za-z_$][\w$]*\??\.)?role\s*===\s*['"]([\w-]+)['"]\)?$/.exec(
      gate.expression,
    )?.[1];
    if (role) return role;
  }
  return undefined;
}

/** Resolve only server-owned ranges. A client can distinguish occurrences but cannot supply code. */
export function actionSources(
  result: ScreenAnalysisResult,
  index: ComponentIndex,
  selected: SourceReference,
  placement: Placement,
  files?: ReadonlySet<string>,
) {
  // A handler from `{...props}` belongs to a usage, so the definition can lack the control.
  const flows = result.components.filter(
    (flow) =>
      flow.reference.file === selected.file &&
      [flow, ...flow.usages].some((site) =>
        site.controls?.some((control) => sameStart(control.source, selected)),
      ),
  );
  const flow = flows[0];
  if (!flow || flows.length !== 1) return;
  const evidence = files && { index, files };
  const place = placements(flow, placement, evidence);
  const siblings = place.matched ? place.sites : [];
  const { usage: matched, candidates } = selectUsage(flow, placement, evidence);
  // The component view may collapse equal facts. An AI excerpt still needs an exact mount.
  const repeated = siblings.length > 1;
  const usage = repeated ? exactSite(siblings, placement.instance) : matched;
  if (repeated && !usage) return;
  if (candidates > 1 || flow.usages.length >= maxUsages) return;
  if (usage && (!usage.mount || usage.private)) return;
  if (usage && flow.usages.length > 1 && !place.matched) return;
  const controls = (usage ?? flow).controls?.filter((c) => sameStart(c.source, selected));
  const control = controls?.[0];
  if (!control?.action || controls?.length !== 1) return;
  const ranges = new Map<string, SourceReference>();
  function add(ref?: SourceReference) {
    if (!ref?.start || !ref.end || !result.hashes[ref.file] || ranges.size >= 64) return;
    const start = ref.start,
      end = ref.end;
    for (const outer of ranges.values()) {
      if (outer.file !== ref.file || !outer.start || !outer.end) continue;
      if (
        (outer.start.line < start.line ||
          (outer.start.line === start.line && outer.start.column <= start.column)) &&
        (outer.end.line > end.line ||
          (outer.end.line === end.line && outer.end.column >= end.column))
      )
        return;
    }
    ranges.set(JSON.stringify(ref), ref);
  }
  const links = (ref: SourceReference) => result.excerpts?.[JSON.stringify(ref)] ?? [];
  function expand(ref: SourceReference) {
    const linked = links(ref);
    if (linked.length) linked.forEach(add);
    else add(ref);
  }
  add(control.source);
  add(usage?.mount);
  links(control.source).forEach(add);
  add(control.action.source);
  for (const gate of control.disabled) expand(gate.source);
  const effects = control.action.effects;
  function parentMount(site: ComponentUsage) {
    if (site.mount) links(site.mount).forEach(add);
    const parent = index.get(componentKey(site.parent));
    if (parent?.usages.length === 1 && !parent.usages[0]?.private) add(parent.usages[0]?.mount);
  }
  if (usage) {
    parentMount(usage);
    // Compare other layouts only when the very same action leads to the same effect locations.
    const signature = (item: ComponentControl) =>
      JSON.stringify(item.action?.effects.map((e) => [e.type, e.text, e.source]));
    if (effects.some((e) => e.source.file !== selected.file))
      for (const other of flow.usages) {
        if (
          other.private ||
          other === usage ||
          componentKey(other.parent) === componentKey(usage.parent)
        )
          continue;
        const match = other.controls?.find((c) => sameStart(c.source, selected));
        if (!match || signature(match) !== signature(control)) continue;
        add(other.mount);
        parentMount(other);
        for (const gate of match.visible) add(gate.source);
      }
  }
  for (const effect of effects) {
    for (const step of effect.via ?? []) expand(step.source);
    if (effect.inferred || effect.type === 'api' || effect.type === 'navigation')
      expand(effect.source);
  }
  for (const gate of control.visible) expand(gate.source);
  // Follow the same state declaration to a sibling's visibility, never to its handlers.
  if (usage) {
    const states = new Set(effects.flatMap((e) => e.stateKey ?? []));
    if (states.size)
      for (const sibling of index.values()) {
        for (const candidate of sibling.usages) {
          if (
            candidate.private ||
            candidate === usage ||
            componentKey(candidate.parent) !== componentKey(usage.parent)
          )
            continue;
          const gate = candidate.controls
            ?.flatMap((c) => c.visible)
            .find((g) => g.stateKey && states.has(g.stateKey));
          if (gate) {
            add(candidate.mount);
            expand(gate.source);
          }
        }
      }
  }
  const role = roleGuard(control);
  if (role) {
    const routes = result.components.flatMap((c) =>
      c.usages.flatMap((u) => (!u.private && u.routeGuard?.role === role ? [u.routeGuard] : [])),
    );
    for (const menu of result.components)
      for (const link of menu.controls ?? []) {
        if (link.action?.target !== 'NavLink' || roleGuard(link) !== role) continue;
        const matches = routes.filter((route) =>
          link.action?.effects.some(
            (e) => e.type === 'navigation' && e.text === '/' + route.path.replace(/^\//, ''),
          ),
        );
        const match = matches[0];
        if (matches.length !== 1 || !match) continue;
        add(match.route);
        add(match.guard);
        add(link.source);
        for (const gate of link.visible) add(gate.source);
      }
  }
  for (const effect of effects) {
    expand(effect.source);
    for (const derived of effect.derived ?? []) add(derived.source);
  }
  return { ranges: [...ranges.values()], mount: usage?.mount };
}
