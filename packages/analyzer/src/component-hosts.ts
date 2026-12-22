import ts from 'typescript';
import type { ComponentReference } from '@devanalyst/core';
import type { ComponentInfo, SemanticModel } from './semantic.js';
import { maxUsages, type ComponentTracer, type Usage } from './component-trace.js';
import { attributeName } from './component-text.js';
import { isFunction, textOf } from './syntax.js';

type Opening = Usage['element'];
/** A JSX place to continue from once the component it was handed to renders no element around it. */
interface Frame {
  readonly element: Opening;
  readonly parent: ComponentInfo;
}
interface Found {
  readonly components: Set<ComponentInfo>;
  open: boolean;
  reordered: boolean;
  work: number;
}
const inline = /(?:^|\.)(?:Fragment|StrictMode|Suspense|Profiler|Provider)$/;
const selfOf = (opening: Opening): ts.Node =>
  ts.isJsxOpeningElement(opening) ? opening.parent : opening;

/**
 * Finds whose element directly surrounds a mounted component in the document. The component that
 * writes `<Header><Button /></Header>` is not the one around the button: `Header` is. Following where
 * `Header` puts its children lets the document's own ancestors identify the JSX place. A path that
 * leaves the analyzed source is reported as open instead of being completed by assumption.
 */
export class HostResolver {
  private readonly around = new Map<ComponentInfo, Found>();
  constructor(
    private readonly model: SemanticModel,
    private readonly tracer: ComponentTracer,
  ) {}
  of(usage: Usage): {
    readonly components: readonly ComponentReference[];
    readonly open: boolean;
    readonly reordered: boolean;
  } {
    const found = this.empty();
    this.climb(selfOf(usage.element), usage.parent, [], found);
    const components = [...found.components];
    return {
      components: components.slice(0, 24).map((item) => this.tracer.referenceOf(item)),
      open: found.open || components.length > 24,
      reordered: found.reordered,
    };
  }
  private empty(): Found {
    return { components: new Set(), open: false, reordered: false, work: 0 };
  }
  /** Elements around the root of a component, through every analyzed place that mounts it. */
  private surrounding(component: ComponentInfo): Found {
    const known = this.around.get(component);
    if (known) return known;
    const found = this.empty();
    // A component that mounts itself adds nothing new, so the unfinished entry is safe to read.
    this.around.set(component, found);
    const usages = this.tracer.usages.get(component) ?? [];
    if (!usages.length || usages.length >= maxUsages) found.open = true;
    for (const usage of usages) this.climb(selfOf(usage.element), usage.parent, [], found);
    return found;
  }
  private climb(
    from: ts.Node,
    component: ComponentInfo,
    outer: readonly Frame[],
    found: Found,
  ): void {
    this.model.budget.check();
    if (++found.work > 256 || outer.length > 12) {
      found.open = true;
      return;
    }
    let child = from;
    for (let node = from.parent; node; child = node, node = node.parent) {
      if (node === component.node || node === component.fn) {
        const next = outer.at(-1);
        if (next) this.climb(selfOf(next.element), next.parent, outer.slice(0, -1), found);
        else {
          const rest = this.surrounding(component);
          for (const item of rest.components) found.components.add(item);
          found.open ||= rest.open;
        }
        return;
      }
      if (ts.isJsxElement(node)) {
        if (/^[a-z][\w-]*$/.test(textOf(node.openingElement.tagName)))
          found.components.add(component);
        else this.enter(node.openingElement, 'children', component, outer, found);
        return;
      }
      if (ts.isJsxAttribute(node)) {
        const name = attributeName(node);
        // The receiver decides where this goes, so source order no longer tells the mounted order.
        if (name !== 'children') found.reordered = true;
        this.enter(node.parent.parent, name, component, outer, found);
        return;
      }
      if (
        (ts.isCallExpression(node) && !this.iteration(node, child)) ||
        (isFunction(node) && !this.rendered(node)) ||
        ts.isVariableDeclaration(node) ||
        ts.isPropertyAssignment(node) ||
        ts.isShorthandPropertyAssignment(node) ||
        ts.isExpressionStatement(node)
      )
        break;
    }
    // Portals, stored elements and unknown calls can place the element anywhere.
    found.open = true;
  }
  /** Continues where the receiving component shows what it was handed under `name`. */
  private enter(
    opening: Opening,
    name: string,
    component: ComponentInfo,
    outer: readonly Frame[],
    found: Found,
  ): void {
    const receiver = this.model.componentFor(opening.tagName);
    if (!receiver) {
      // Library output is not mapped, so the document shows the next mapped component around it.
      if (!inline.test(textOf(opening.tagName))) found.open = true;
      this.climb(selfOf(opening), component, outer, found);
      return;
    }
    const frames = [...outer, { element: opening, parent: component }];
    let shown = 0;
    const visit = (node: ts.Node): void => {
      this.model.budget.check();
      if (node !== receiver.node && (this.model.components.get(node) ?? receiver) !== receiver)
        return;
      if (ts.isJsxAttribute(node) && /^on[A-Z]/.test(attributeName(node))) return;
      if (ts.isBindingElement(node)) {
        if (node.initializer) visit(node.initializer);
        return;
      }
      if (ts.isJsxSpreadAttribute(node) && this.tracer.spreads(node.expression, receiver, name)) {
        shown++;
        const target = node.parent.parent;
        if (/^[a-z][\w-]*$/.test(textOf(target.tagName))) {
          if (name === 'children') found.components.add(receiver);
          else found.open = true;
        } else this.enter(target, name, receiver, frames, found);
        return;
      }
      if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
        const prop = this.tracer.propOf(node);
        if (prop?.component === receiver && prop.name === name) {
          shown++;
          this.climb(node, receiver, frames, found);
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(receiver.node);
    if (!shown) found.open = true;
  }
  private iteration(call: ts.CallExpression, child: ts.Node): boolean {
    // `children(value)` renders its result here; `items.map(render)` renders each result here.
    if (child === call.expression) return true;
    return (
      ts.isPropertyAccessExpression(call.expression) &&
      ['map', 'flatMap'].includes(call.expression.name.text)
    );
  }
  private rendered(fn: ts.Node): boolean {
    let holder = fn.parent;
    while (ts.isParenthesizedExpression(holder)) holder = holder.parent;
    return (
      ts.isCallExpression(holder) ||
      ts.isJsxExpression(holder) ||
      (ts.isMethodDeclaration(fn) && textOf(fn.name) === 'render')
    );
  }
}
