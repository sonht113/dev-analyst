import ts from 'typescript';
import { controlTemplate } from './control-template.js';
import { formSubject } from './form-template.js';
import { savedSubmit } from './forwarding.js';
import { collectDefinitions } from './source-definitions.js';
import type {
  ComponentAction,
  ComponentControl,
  ComponentCondition,
  ComponentData,
  ComponentEffect,
  ComponentFlow,
  ComponentReference,
  ComponentRelation,
  ComponentText,
  ScreenAnalysisResult,
  SourceReference,
} from '@devanalyst/core';
import {
  AnalysisBudget,
  AnalysisStop,
  analysisSourcesSchema,
  analyzerOptionsSchema,
  type StaticAnalyzerOptions,
} from './analysis-options.js';
import { loadProject } from './project.js';
import { SemanticModel, type ComponentInfo } from './semantic.js';
import { navigationOf } from './extract.js';
import { bindArguments, noteNodes, type Bindings } from './request-address.js';
import {
  clip,
  codeOf,
  conditionsOf,
  isFunction,
  literal,
  property,
  sourceOf,
  terminates,
  textOf,
  unwrap,
} from './syntax.js';
import {
  attributeName,
  elementLabel,
  isJapanese,
  isPrivateElement,
  privateAncestor,
  sourceTexts,
  textDigest,
  type SourceText,
} from './component-text.js';
import { HostResolver } from './component-hosts.js';
import { ComponentTracer, maxUsages, type Usage } from './component-trace.js';

/** One screen reads more files than one element, so it has its own larger, still bounded, limits. */
export const screenLimits = {
  maxFiles: 128,
  maxBytes: 4 * 1024 * 1024,
  maxAstNodes: 200_000,
  maxGraphNodes: 4096,
  maxGraphEdges: 8192,
  maxFindings: 2000,
  maxDepth: 16,
  maxResolutionAttempts: 4096,
  timeoutMs: 8000,
} as const;
const maxComponents = 200;

/** Path that a navigation call or link goes to; dynamic parts become `:_`. */
function pathOf(value: ts.Node | undefined): string | null {
  if (!value) return null;
  let node = unwrap(value);
  if (ts.isObjectLiteralExpression(node)) {
    const inner = property(node, 'pathname') ?? property(node, 'to');
    if (!inner) return null;
    node = unwrap(inner);
  }
  if (ts.isStringLiteralLike(node)) return node.text.startsWith('/') ? node.text : null;
  if (ts.isTemplateExpression(node)) {
    const text =
      node.head.text + node.templateSpans.map((span) => `:_${span.literal.text}`).join('');
    return text.startsWith('/') ? text : null;
  }
  return null;
}

export const componentKey = (reference: ComponentReference): string =>
  `${reference.file}:${reference.start.line}:${reference.start.column}`;

interface Guard {
  readonly branch: 'when' | 'unless' | 'each';
  readonly expression: ts.Node | null;
  readonly text: string;
  readonly source: SourceReference;
}
type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

/** A guard as a person would read it: simple comparisons are inverted instead of wrapped in `!()`. */
function guardText(expression: string, negative: boolean): string {
  const text = clip(expression.replace(/\s+/g, ' ').trim(), 120);
  const compound = /&&|\|\||\?/.test(text);
  if (!negative) return /\|\||\?/.test(text) ? `(${text})` : text;
  if (!compound) {
    if (/^![\w.]+$/.test(text)) return text.slice(1);
    if (/^[\w.]+$/.test(text)) return `!${text}`;
    const comparison = /^([^=!<>]+?) (===|!==|==|!=) ([^=!<>]+)$/.exec(text);
    if (comparison && !text.startsWith('!'))
      return `${comparison[1]} ${comparison[2]?.startsWith('!') ? '=' + comparison[2].slice(1) : '!' + comparison[2]?.slice(1)} ${comparison[3]}`;
  }
  return `!(${text})`;
}

// Describe JSX expressions only. Never copy literal field values, option labels or defaults.
function fieldBindings(opening: Opening, tracer: ComponentTracer, usage: Usage | null) {
  const tag = textOf(opening.tagName);
  if (!['input', 'textarea', 'select'].includes(tag)) return [];
  const attributes = opening.attributes.properties;
  if (
    attributes.some(
      (a) =>
        ts.isJsxSpreadAttribute(a) ||
        (attributeName(a) === 'type' &&
          (!a.initializer ||
            !ts.isStringLiteral(a.initializer) ||
            /^(password|hidden|file)$/i.test(a.initializer.text))),
    )
  )
    return [];
  const bindings: NonNullable<ComponentControl['bindings']> = [];
  const add = (name: string, expression: ts.Node, code = codeOf(expression, 300)) => {
    if (bindings.length < 12)
      bindings.push({ name, expression: code, source: sourceOf(expression) });
  };
  for (const attribute of attributes) {
    if (!ts.isJsxAttribute(attribute)) continue;
    const name = attributeName(attribute);
    const init = attribute.initializer;
    const value = init && ts.isJsxExpression(init) ? init.expression : init;
    if (['value', 'checked', 'defaultValue', 'defaultChecked'].includes(name)) {
      if (
        value &&
        (ts.isIdentifier(value) ||
          ts.isPropertyAccessExpression(value) ||
          ts.isBinaryExpression(value)) &&
        !/['"`]/.test(value.getText())
      ) {
        add(name, value);
        if (ts.isIdentifier(value) && bindings.length < 12) {
          for (const step of tracer.trace(value, usage).steps.slice(0, 4)) {
            if (
              (step.type === 'state' || step.type === 'prop') &&
              step.source &&
              bindings.length < 12
            )
              bindings.push({ name: step.type, expression: step.name, source: step.source });
          }
        }
      }
    } else if (
      [
        'required',
        'pattern',
        'minLength',
        'maxLength',
        'min',
        'max',
        'step',
        'aria-invalid',
        'onInvalid',
      ].includes(name)
    ) {
      if (value) add(name, value);
      else add(name, attribute, 'true');
    }
  }
  if (tag === 'select' && ts.isJsxElement(opening.parent)) {
    let literalOptions = 0;
    for (const child of opening.parent.children) {
      if (ts.isJsxElement(child) && textOf(child.openingElement.tagName) === 'option')
        literalOptions++;
      if (!ts.isJsxExpression(child) || !child.expression) continue;
      const call = unwrap(child.expression);
      if (
        ts.isCallExpression(call) &&
        ts.isPropertyAccessExpression(call.expression) &&
        call.expression.name.text === 'map'
      ) {
        const source = call.expression.expression;
        if (!/['"`]/.test(source.getText())) add('options', source);
      }
    }
    if (literalOptions && bindings.length < 12)
      bindings.push({
        name: 'staticOptions',
        expression: String(literalOptions),
        source: sourceOf(opening),
      });
  }
  return bindings;
}

/** A narrowly supported React Router group with one literal child and a local guard. */
function guardedRoute(usage: Usage, component: ComponentInfo) {
  const element = usage.element;
  const role = element.attributes.properties.find(
    (attr) => ts.isJsxAttribute(attr) && attributeName(attr) === 'role',
  );
  if (
    !role ||
    !ts.isJsxAttribute(role) ||
    !role.initializer ||
    !ts.isStringLiteral(role.initializer) ||
    !component.fn ||
    element.attributes.properties.some(ts.isJsxSpreadAttribute)
  )
    return {};
  const expr = element.parent;
  if (
    !ts.isJsxExpression(expr) ||
    !ts.isJsxAttribute(expr.parent) ||
    attributeName(expr.parent) !== 'element'
  )
    return {};
  const group = expr.parent.parent.parent;
  if (
    !ts.isJsxOpeningElement(group) ||
    textOf(group.tagName) !== 'Route' ||
    group.attributes.properties.length !== 1
  )
    return {};
  const children = group.parent.children.filter(ts.isJsxSelfClosingElement);
  const child = children[0];
  if (
    children.length !== 1 ||
    !child ||
    textOf(child.tagName) !== 'Route' ||
    isPrivateElement(child)
  )
    return {};
  const path = child.attributes.properties.find(
    (attr) => ts.isJsxAttribute(attr) && attributeName(attr) === 'path',
  );
  if (
    !path ||
    !ts.isJsxAttribute(path) ||
    !path.initializer ||
    !ts.isStringLiteral(path.initializer)
  )
    return {};
  return {
    routeGuard: {
      role: role.initializer.text,
      path: path.initializer.text,
      route: sourceOf(group.parent),
      guard: sourceOf(component.fn),
    },
  };
}

class ScreenDescriber {
  private readonly tracer: ComponentTracer;
  private readonly hosts: HostResolver;
  private readonly guardCache = new Map<
    ts.Node,
    { owner: ComponentInfo; guards: readonly Guard[] }
  >();
  private readonly guardedChildren = new Map<ComponentInfo, Opening[]>();
  readonly excerpts: Record<string, SourceReference[]> = {};
  readonly flowRanges: Record<string, { scope: SourceReference; handler?: SourceReference }> = {};
  private readonly roots = new Set<ts.Node>();
  definitions() {
    // Controls and their previews keep priority within the shared budget.
    for (const component of this.tracer.components.slice(0, maxComponents))
      this.roots.add(component.node);
    return collectDefinitions(this.tracer, this.roots, privateAncestor);
  }
  readonly componentScopes: Record<
    string,
    {
      component: SourceReference;
      buttonExport?: SourceReference;
      readonly controlExport?: SourceReference;
      readonly formExport?: SourceReference;
      complete: boolean;
      elements: SourceReference[];
    }[]
  > = {};
  private scoped = 0;
  /** Coordinates only. A block holding a private element is never offered as a whole. */
  private scope(component: ComponentInfo): void {
    if (this.scoped >= 8192) return;
    let node: ts.Node = component.node;
    while (
      ts.isParenthesizedExpression(node.parent) ||
      ts.isAsExpression(node.parent) ||
      ts.isSatisfiesExpression(node.parent) ||
      ts.isCallExpression(node.parent)
    )
      node = node.parent;
    if (ts.isExportAssignment(node.parent)) node = node.parent;
    // A wrapped component, such as `const Row = memo(() => ...)`, is already its declaration.
    else if (ts.isVariableDeclaration(node.parent)) node = node.parent;
    if (
      ts.isVariableDeclaration(node) &&
      ts.isVariableDeclarationList(node.parent) &&
      node.parent.declarations.length === 1 &&
      ts.isVariableStatement(node.parent.parent)
    )
      node = node.parent.parent;
    if (privateAncestor(node)) return;
    const elements: SourceReference[] = [];
    const visit = (current: ts.Node): boolean => {
      this.model.budget.check();
      if (isPrivateElement(current)) return false;
      const at = elements.length;
      let clean = true;
      const element = ts.isJsxElement(current) || ts.isJsxSelfClosingElement(current);
      // Reserve the outer position before visiting the elements inside it.
      if (element) elements.push(sourceOf(current));
      ts.forEachChild(current, (child) => {
        if (!visit(child)) clean = false;
      });
      if (element && !clean) elements.splice(at, 1);
      return clean;
    };
    const complete = visit(node);
    this.scoped += elements.length + 1;
    const range = sourceOf(node);
    const template = complete ? controlTemplate(node) : undefined;
    const buttonExport =
      template?.kind === 'button' && elements.length === 1 ? sourceOf(template.name) : undefined;
    const controlExport =
      template && template.kind !== 'button' && elements.length === 2
        ? sourceOf(template.name)
        : undefined;
    const declaration = ts.isVariableStatement(node) ? node.declarationList.declarations[0] : node;
    const form = complete && declaration ? formSubject(declaration) : undefined;
    (this.componentScopes[range.file] ??= []).push({
      component: range,
      complete,
      elements,
      ...(buttonExport ? { buttonExport } : {}),
      ...(controlExport ? { controlExport } : {}),
      ...(form ? { formExport: sourceOf(form.name) } : {}),
    });
  }
  private readonly previewed = new Set<ts.Node>();
  private preview(anchor: ts.Node, kind: 'handler' | 'gate' | 'hook' | 'note' = 'handler'): void {
    if (this.previewed.size >= 2048 || this.previewed.has(anchor)) return;
    this.previewed.add(anchor);
    if (privateAncestor(anchor)) return;
    let scope = anchor;
    for (let node: ts.Node | undefined = anchor; kind !== 'hook' && node; node = node.parent) {
      if (ts.isCaseClause(node) || ts.isDefaultClause(node)) {
        scope = node;
        break;
      }
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        scope = ts.isJsxElement(node.parent) && node.parent.getWidth() <= 4096 ? node.parent : node;
        break;
      }
      if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) {
        scope = node;
        break;
      }
      if (ts.isIfStatement(node) && node.expression === anchor) {
        scope = node;
        break;
      }
      // A client and its interceptors are usually set up outside any function.
      if (kind === 'note' && ts.isSourceFile(node.parent)) {
        scope = node;
        break;
      }
      if (ts.isFunctionLike(node)) {
        if (kind === 'gate') break;
        const declaration = ts.isVariableDeclaration(node.parent) ? node.parent : undefined;
        const statement = declaration?.parent.parent;
        scope =
          statement &&
          ts.isVariableStatement(statement) &&
          statement.declarationList.declarations.length === 1
            ? statement
            : node;
        // Inline handlers are most useful with the event and target that invoke them.
        if (ts.isJsxExpression(node.parent) && ts.isJsxAttribute(node.parent.parent)) continue;
        break;
      }
      if (kind === 'gate' && (ts.isVariableDeclaration(node) || ts.isReturnStatement(node))) {
        scope = node;
        break;
      }
    }
    // Keep a case isolated in the preview but allow an explicit expansion to its handler.
    const handler =
      kind === 'handler' && (ts.isCaseClause(scope) || ts.isDefaultClause(scope))
        ? this.enclosingFunction(scope)
        : null;
    this.roots.add(scope);
    if (handler) this.roots.add(handler);
    this.flowRanges[JSON.stringify(sourceOf(anchor))] = {
      scope: sourceOf(scope),
      ...(handler ? { handler: sourceOf(handler) } : {}),
    };
  }
  private readonly linked = new Set<ts.Node>();
  /** Store coordinates only. Source is read again under provider policy on explicit selection. */
  private link(anchor: ts.Node, ...nodes: (ts.Node | undefined)[]): void {
    if (this.linked.size >= 2048 || this.linked.has(anchor)) return;
    this.linked.add(anchor);
    const ranges: SourceReference[] = [];
    for (const node of nodes) {
      if (!node || node.end - node.getStart() > 2048 || ranges.length >= 6) continue;
      if (!privateAncestor(node)) ranges.push(sourceOf(node));
    }
    if (ranges.length) this.excerpts[JSON.stringify(sourceOf(anchor))] = ranges;
  }
  constructor(private readonly model: SemanticModel) {
    this.tracer = new ComponentTracer(model);
    this.hosts = new HostResolver(model, this.tracer);
  }
  /** Emits components one by one, so a reached time limit keeps the ones already described. */
  describe(emit: (flow: ComponentFlow) => void): void {
    for (const component of this.tracer.components.slice(0, maxComponents)) {
      this.scope(component);
      const parameter = component.fn?.parameters[0]?.name;
      if (parameter && ts.isObjectBindingPattern(parameter)) {
        for (const site of (this.tracer.usages.get(component) ?? []).slice(0, maxUsages)) {
          if (
            site.parent.fn?.parameters[0]?.name &&
            ts.isObjectBindingPattern(site.parent.fn.parameters[0].name)
          ) {
            this.link(site.element, site.parent.fn.parameters[0].name);
          }
        }
      }
      const usages = this.tracer.usages.get(component) ?? [];
      const { children, routed } = this.children(component);
      emit({
        reference: this.tracer.referenceOf(component),
        ...(this.anchored(component) ? { anchored: true as const } : {}),
        texts: this.texts(component, usages),
        children,
        routed,
        ...this.facts(component, null),
        usages: usages.map((usage) => ({
          parent: this.tracer.referenceOf(usage.parent),
          mount: sourceOf(usage.element),
          ...(privateAncestor(usage.element) ? { private: true as const } : {}),
          ...guardedRoute(usage, component),
          hosts: this.hosts.of(usage),
          ...this.placement(usage),
          ...this.facts(component, usage),
        })),
      });
    }
  }
  private placement(usage: Usage) {
    const guards = this.guards(usage.element, usage.parent);
    if (!guards.length) return { single: true };
    const self = ts.isJsxOpeningElement(usage.element) ? usage.element.parent : usage.element;
    const parent = self.parent;
    if (
      !(ts.isJsxFragment(parent) || ts.isJsxElement(parent)) ||
      guards.some((g) => g.branch === 'each')
    )
      return { single: false };
    // A fragment can be conditionally rendered as one unit. Exclude nested
    // callbacks, which can place the same children zero or many times.
    for (let n: ts.Node = parent; n !== usage.parent.fn; n = n.parent) {
      if (ts.isSourceFile(n) || isFunction(n)) return { single: false };
    }
    return { single: false, siblingGroup: parent.getStart() };
  }
  private facts(component: ComponentInfo, usage: Usage | null) {
    const { data, filters } = this.data(component, usage);
    return {
      data,
      conditions: this.conditions(component, usage, filters),
      ...this.actions(component, usage),
    };
  }
  /** False whenever a component could be mounted without leaving a trace in the document. */
  private anchored(component: ComponentInfo): boolean {
    const element = (value: ts.Node): boolean => {
      const node = unwrap(value);
      if (ts.isConditionalExpression(node))
        return element(node.whenTrue) && element(node.whenFalse);
      if (ts.isJsxFragment(node)) return node.children.some(element);
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      if (!ts.isJsxOpeningElement(opening) && !ts.isJsxSelfClosingElement(opening)) return false;
      return /^[a-z][\w-]*$/.test(textOf(opening.tagName));
    };
    const body = component.fn?.body;
    if (!body) return false;
    if (!ts.isBlock(body)) return element(body);
    const returned: boolean[] = [];
    const visit = (node: ts.Node): void => {
      if (isFunction(node)) return;
      if (ts.isReturnStatement(node)) returned.push(!!node.expression && element(node.expression));
      else ts.forEachChild(node, visit);
    };
    visit(body);
    return returned.length > 0 && returned.every(Boolean);
  }
  /** Visits a component's own source, excluding components declared inside it. */
  private own(component: ComponentInfo, visit: (node: ts.Node) => boolean | void): void {
    const walk = (node: ts.Node): void => {
      this.model.budget.check();
      if (node !== component.node && this.model.components.get(node) !== undefined) {
        if (this.model.components.get(node) !== component) return;
      }
      if (visit(node) === false) return;
      ts.forEachChild(node, walk);
    };
    walk(component.node);
  }

  /** Conditions and iterations between a JSX node and its component, outermost last. */
  private guards(node: ts.Node, component: ComponentInfo): readonly Guard[] {
    const cached = this.guardCache.get(node);
    if (cached?.owner === component) return cached.guards;
    const result: Guard[] = [];
    let current = node;
    for (let depth = 0; depth < 8; depth++) {
      for (const condition of conditionsOf(current)) {
        const source = condition.evidence.source;
        result.push({
          branch:
            condition.branch === 'truthy' || condition.branch === 'non-nullish'
              ? 'when'
              : condition.branch === 'iteration'
                ? 'each'
                : 'unless',
          expression: this.nodeAt(source, condition.expression),
          text: clip(condition.expression.replace(/\s+/g, ' '), 320),
          source,
        });
      }
      let fn: ts.Node | undefined = current.parent;
      while (fn && !isFunction(fn)) fn = fn.parent;
      if (!fn || fn === component.fn || this.model.components.get(fn) === component) break;
      let call: ts.Node = fn.parent;
      while (ts.isParenthesizedExpression(call)) call = call.parent;
      if (!ts.isCallExpression(call)) break;
      const callee = call.expression;
      if (
        ts.isPropertyAccessExpression(callee) &&
        ['map', 'flatMap', 'forEach'].includes(callee.name.text)
      )
        result.push({
          branch: 'each',
          expression: callee.expression,
          text: codeOf(callee.expression, 160),
          source: sourceOf(callee.expression),
        });
      current = call;
    }
    this.guardCache.set(node, { owner: component, guards: result });
    return result;
  }
  private nodeAt(source: SourceReference, text: string): ts.Node | null {
    const file = this.model.project.files.get(source.file);
    if (!file || !source.start) return null;
    const start = file.getPositionOfLineAndCharacter(
      source.start.line - 1,
      source.start.column - 1,
    );
    let found: ts.Node | null = null;
    const visit = (node: ts.Node): void => {
      if (found || node.end <= start || node.getStart(file) > start) return;
      if (node.getStart(file) === start && textOf(node) === text) {
        found = node;
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    return found;
  }
  private relation(guards: readonly Guard[]): ComponentRelation {
    const guard = guards.find((item) => item.branch !== 'each') ?? guards[0];
    return guard
      ? { type: guard.branch, expression: guard.text }
      : { type: 'always', expression: null };
  }
  private children(component: ComponentInfo): {
    children: ComponentFlow['children'];
    routed: string[];
  } {
    const found = new Map<
      string,
      {
        -readonly [
          K in keyof ComponentFlow['children'][number]
        ]: ComponentFlow['children'][number][K];
      }
    >();
    const routed = new Set<string>();
    this.own(component, (node) => {
      if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return;
      const tag = codeOf(node.tagName, 160);
      if (!/^[A-Z]/.test(tag) || /(?:^|\.)(?:Fragment|StrictMode|Suspense|Profiler)$/.test(tag))
        return;
      const child = this.model.componentFor(node.tagName);
      const reference = child ? this.tracer.referenceOf(child) : null;
      const relation = this.relation(this.guards(node, component));
      if (reference && this.insideRoute(node)) routed.add(componentKey(reference));
      const key = JSON.stringify([reference ?? tag, relation]);
      const previous = found.get(key);
      if (previous) previous.count = Math.min(previous.count + 1, 999);
      else if (found.size < 40)
        found.set(key, {
          name: child ? this.tracer.nameOf(child).slice(0, 160) : tag,
          count: 1,
          relation,
          reference,
        });
    });
    return { children: [...found.values()], routed: [...routed] };
  }
  /** `<Route element={<Orders />} />` names another screen, not a part of this one. */
  private insideRoute(node: ts.Node): boolean {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (isFunction(parent)) return false;
      if (ts.isJsxSelfClosingElement(parent) || ts.isJsxOpeningElement(parent))
        return /(?:^|\.)Route$/.test(textOf(parent.tagName));
    }
    return false;
  }

  private texts(component: ComponentInfo, usages: readonly Usage[]): ComponentText[] {
    const found = new Map<string, SourceText>();
    const add = (items: readonly SourceText[]) => {
      for (const item of items)
        if (found.size < 160 && !found.has(item.text)) found.set(item.text, item);
    };
    const check = () => this.model.budget.check();
    const nested = (node: ts.Node) => {
      const other = this.model.components.get(node);
      return other !== undefined && other !== component;
    };
    add(sourceTexts(component.node, { check, skip: nested }));
    // Label tables and formatters used by the component hold its texts in another declaration.
    const referenced = new Set<ts.Node>();
    this.own(component, (node) => {
      if (isPrivateElement(node)) return false;
      if (ts.isIdentifier(node) && referenced.size < 32) {
        const declaration = this.literalDeclaration(node);
        if (declaration) referenced.add(declaration);
      }
      if (ts.isCallExpression(node) && this.insideMarkup(node, component)) {
        const target = this.model.target(node.expression);
        if (target && !this.model.components.has(target.fn) && referenced.size < 32)
          referenced.add(target.fn);
      }
      return undefined;
    });
    for (const declaration of referenced)
      add(sourceTexts(declaration, { check, functions: isFunction(declaration), limit: 40 }));
    // Texts handed in by parents are displayed here, so they belong to this component too.
    for (const usage of usages)
      for (const { expression } of usage.props.values()) add(this.passed(expression));
    const name = clip(this.tracer.nameOf(component), 160);
    return [...found.values()].map(({ text, node }) => ({
      kind: 'text',
      id: textDigest(text),
      text,
      component: name,
      source: sourceOf(node),
    }));
  }
  private insideMarkup(node: ts.Node, component: ComponentInfo): boolean {
    for (let parent = node.parent; parent && parent !== component.node; parent = parent.parent) {
      if (ts.isJsxAttribute(parent)) return !/^on[A-Z]/.test(attributeName(parent));
      if (ts.isJsxExpression(parent))
        return !ts.isJsxAttribute(parent.parent) || this.insideMarkup(parent, component);
    }
    return false;
  }
  /** Module-level literal tables only; functions that build data are never read as texts. */
  private literalDeclaration(node: ts.Identifier): ts.Expression | null {
    const symbol = this.model.symbol(node);
    if (!symbol) return null;
    for (const declaration of this.model.canonical(symbol).declarations ?? []) {
      if (
        !ts.isVariableDeclaration(declaration) ||
        !declaration.initializer ||
        !ts.isVariableStatement(declaration.parent.parent) ||
        !ts.isSourceFile(declaration.parent.parent.parent)
      )
        continue;
      const value = unwrap(declaration.initializer);
      if (
        ts.isObjectLiteralExpression(value) ||
        ts.isArrayLiteralExpression(value) ||
        ts.isStringLiteralLike(value)
      )
        return value;
    }
    return null;
  }
  private passed(expression: ts.Expression): SourceText[] {
    const check = () => this.model.budget.check();
    const value = unwrap(expression);
    if (ts.isJsxElement(value) || ts.isJsxSelfClosingElement(value) || isFunction(value)) return [];
    const result = sourceTexts(value, { check, functions: false, limit: 40 });
    if (!ts.isIdentifier(value)) return result;
    const table = this.literalDeclaration(value);
    if (table) return sourceTexts(table, { check, functions: false, limit: 40 });
    const symbol = this.model.symbol(value);
    const state = symbol ? this.tracer.states.get(symbol) : undefined;
    if (!state || state.setter === symbol) return result;
    if (state.initial && !ts.isIdentifier(unwrap(state.initial)))
      result.push(...sourceTexts(state.initial, { check, functions: false, limit: 20 }));
    for (const call of this.tracer.settersOf(state).slice(0, 12))
      for (const argument of call.arguments)
        result.push(...sourceTexts(argument, { check, functions: false, limit: 10 }));
    return result;
  }

  private data(
    component: ComponentInfo,
    usage: Usage | null,
  ): { data: ComponentData[]; filters: { target: string; expression: ts.Node }[] } {
    const data: ComponentData[] = [],
      filters: { target: string; expression: ts.Node }[] = [];
    const add = (name: string, expression: ts.Node) => {
      if (data.length >= 12 || data.some((item) => item.name === name)) return;
      const trace = this.tracer.trace(expression, usage);
      filters.push(...trace.filters);
      const steps = trace.steps.filter(
        (step, index, all) =>
          all.findIndex(
            (other) =>
              other.type === step.type && other.name === step.name && other.code === step.code,
          ) === index,
      );
      if (!steps.length && !trace.apis.length) return;
      data.push({
        kind: 'data',
        name: clip(name, 160),
        steps: steps.slice(0, 10),
        apis: trace.apis.slice(0, 4),
        updates: trace.updates.slice(0, 4),
      });
    };
    for (const name of component.props) {
      if (['children', 'className', 'style', 'key', 'ref', 'id'].includes(name)) continue;
      const passed = usage?.props.get(name)?.expression;
      if (/^(?:on|set|handle|render)[A-Z]/.test(name)) continue;
      if (passed && this.tracer.callable(passed, usage)) continue;
      if (passed && literal(passed) !== null) continue;
      const use = this.propUse(component, name);
      if (use) add(name, use);
    }
    this.own(component, (node) => {
      if (
        ts.isVariableDeclaration(node) &&
        node.initializer &&
        this.enclosingFunction(node) === component.fn
      ) {
        const value = unwrap(node.initializer);
        const call = ts.isAwaitExpression(value) ? unwrap(value.expression) : value;
        if (!ts.isCallExpression(call)) return;
        const react = this.model.reactCall(call);
        if (react === 'useRef' || react === 'useCallback' || react === 'useId') return;
        const hook = /^use[A-Z]/.test(codeOf(call.expression).split('.').at(-1) ?? '') || !!react;
        if (!hook && this.tracer.requestsIn(call).length === 0) return;
        if (react === 'useMemo') return;
        const navigation = /^use(?:Navigate|Router|History|Dispatch|Transition)$/.test(
          codeOf(call.expression),
        );
        if (navigation) return;
        if (ts.isIdentifier(node.name)) add(node.name.text, node.name);
        else if (ts.isArrayBindingPattern(node.name)) {
          const first = node.name.elements[0];
          if (first && ts.isBindingElement(first) && ts.isIdentifier(first.name))
            add(first.name.text, first.name);
        } else
          for (const element of node.name.elements.slice(0, 4))
            if (
              ts.isIdentifier(element.name) &&
              !/^(?:set|on|handle|refetch|mutate|reload)/.test(element.name.text) &&
              !this.tracer.callable(element.name, usage)
            )
              add(element.name.text, element.name);
      }
      return undefined;
    });
    // Requests and parent data explain the component best; flags that only toggle come last.
    const toggled = (item: ComponentData) =>
      item.updates.length > 0 &&
      item.updates.every((update) => /\((?:true|false)\)$/.test(update.code ?? ''));
    const weight = (item: ComponentData) =>
      item.apis.length ? 0 : toggled(item) ? 3 : item.steps[0]?.type === 'prop' ? 1 : 2;
    return { data: data.sort((a, b) => weight(a) - weight(b)), filters };
  }
  private enclosingFunction(node: ts.Node): ts.Node | null {
    let parent: ts.Node | undefined = node.parent;
    while (parent && !isFunction(parent)) parent = parent.parent;
    return parent ?? null;
  }
  /** First expression in the component that reads one of its props. */
  private propUse(component: ComponentInfo, name: string): ts.Node | null {
    let found: ts.Node | null = null;
    this.own(component, (node) => {
      if (found) return false;
      if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
        if (
          ts.isBindingElement(node.parent) ||
          (ts.isPropertyAssignment(node.parent) && node.parent.name === node)
        )
          return;
        const prop = this.tracer.propOf(node);
        if (prop?.component === component && prop.name === name) found = node;
      }
      return undefined;
    });
    return found;
  }

  private notes(expression: ts.Node | null, usage: Usage | null): string[] {
    const notes = new Set<string>();
    const visit = (node: ts.Node): void => {
      if (notes.size >= 3) return;
      if (ts.isPropertyAccessExpression(node)) {
        const prop = this.tracer.propOf(node);
        if (prop) this.propNote(prop, usage, notes);
        else visit(node.expression);
        return;
      }
      if (ts.isIdentifier(node)) {
        const prop = this.tracer.propOf(node);
        if (prop) {
          this.propNote(prop, usage, notes);
          return;
        }
        const symbol = this.model.symbol(node);
        for (const declaration of symbol?.declarations ?? []) {
          if (
            ts.isVariableDeclaration(declaration) &&
            declaration.initializer &&
            this.enclosingFunction(declaration)
          )
            notes.add(codeOf(declaration, 200));
          else if (ts.isBindingElement(declaration)) {
            const state = symbol ? this.tracer.states.get(symbol) : undefined;
            if (state) notes.add(codeOf(state.declaration, 200));
          }
        }
        return;
      }
      ts.forEachChild(node, visit);
    };
    if (expression) visit(expression);
    return [...notes];
  }
  private propNote(
    prop: { component: ComponentInfo; name: string },
    usage: Usage | null,
    notes: Set<string>,
  ): void {
    const passed = this.tracer.usageOf(prop.component, usage);
    const value = passed?.props.get(prop.name);
    if (!passed || !value) return;
    const code = codeOf(value.attribute, 200);
    // `busy={busy}` explains nothing; the declaration behind it does.
    const inner = unwrap(value.expression);
    if (ts.isIdentifier(inner) && inner.text === prop.name) {
      const symbol = this.model.symbol(inner);
      const state = symbol ? this.tracer.states.get(symbol) : undefined;
      const declaration = symbol?.declarations?.find(ts.isVariableDeclaration);
      if (state) notes.add(codeOf(state.declaration, 200));
      else if (declaration) notes.add(codeOf(declaration, 200));
      return;
    }
    notes.add(code);
  }
  /** The `&&` or `||` list behind a condition, so `!canApprove` can name what approval needs. */
  private parts(
    expression: ts.Node | null,
    usage: Usage | null,
    operands?: { node: ts.Node; site: Usage | null }[],
  ): ComponentCondition['parts'] {
    if (!expression) return null;
    let node = unwrap(expression),
      negated = false,
      scope = usage;
    for (let depth = 0; depth < 8; depth++) {
      if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
        negated = !negated;
        node = unwrap(node.operand);
        continue;
      }
      const prop = this.tracer.propOf(node);
      if (prop) {
        const passed = this.tracer.usageOf(prop.component, scope);
        const value = passed?.props.get(prop.name);
        if (!passed || !value) return null;
        scope = this.tracer.usageOf(passed.parent, null);
        node = unwrap(value.expression);
        continue;
      }
      const declaration = ts.isIdentifier(node)
        ? this.model.symbol(node)?.declarations?.find(ts.isVariableDeclaration)
        : undefined;
      if (
        declaration?.initializer &&
        ts.isIdentifier(declaration.name) &&
        ts.isVariableDeclarationList(declaration.parent) &&
        declaration.parent.flags & ts.NodeFlags.Const
      ) {
        node = unwrap(declaration.initializer);
        continue;
      }
      break;
    }
    if (!ts.isBinaryExpression(node)) return null;
    const operator = node.operatorToken.kind;
    if (
      operator !== ts.SyntaxKind.AmpersandAmpersandToken &&
      operator !== ts.SyntaxKind.BarBarToken
    )
      return null;
    const items: string[] = [];
    const flatten = (part: ts.Node): void => {
      const inner = unwrap(part);
      if (ts.isBinaryExpression(inner) && inner.operatorToken.kind === operator) {
        flatten(inner.left);
        flatten(inner.right);
      } else {
        operands?.push({ node: inner, site: scope });
        items.push(codeOf(inner, 320));
      }
    };
    flatten(node);
    // A shortened list would claim that the missing conditions do not matter.
    if (items.length > 8) return null;
    return {
      operator: operator === ts.SyntaxKind.AmpersandAmpersandToken ? 'all' : 'any',
      negated,
      items,
    };
  }
  private conditions(
    component: ComponentInfo,
    usage: Usage | null,
    filters: readonly { target: string; expression: ts.Node }[],
  ): ComponentCondition[] {
    const result: ComponentCondition[] = [];
    const add = (
      effect: ComponentCondition['effect'],
      target: string,
      branch: 'when' | 'unless',
      expression: ts.Node | null,
      text: string,
      source: SourceReference,
      owner: Usage | null,
      opening?: Opening,
    ) => {
      const item: ComponentCondition = {
        kind: 'condition',
        effect,
        target: clip(target, 160),
        ...(opening && target === `<${textOf(opening.tagName)}>`
          ? this.dynamicLabel(opening, owner)
          : {}),
        branch,
        expression: clip(text, 320),
        parts: this.parts(expression, owner),
        notes: this.notes(expression, owner),
        source,
      };
      const key = (value: ComponentCondition) =>
        JSON.stringify([
          value.effect,
          value.target,
          value.branch,
          value.expression,
          value.dynamicLabel?.start,
        ]);
      if (result.length < 24 && !result.some((other) => key(other) === key(item)))
        result.push(item);
    };
    if (usage)
      for (const guard of this.guards(usage.element, usage.parent))
        if (guard.branch !== 'each')
          add(
            'component',
            '',
            guard.branch,
            guard.expression,
            guard.text,
            guard.source,
            this.tracer.usageOf(usage.parent, null),
          );
    this.own(component, (node) => {
      if (isPrivateElement(node)) return false;
      const opening: Opening | null =
        ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node) ? node : null;
      if (opening) {
        const parent = this.parentElement(opening, component);
        const inherited = new Set(
          parent ? this.guards(parent, component).map((guard) => JSON.stringify(guard.source)) : [],
        );
        for (const guard of this.guards(opening, component))
          if (guard.branch !== 'each' && !inherited.has(JSON.stringify(guard.source)))
            add(
              'part',
              this.partName(opening, usage),
              guard.branch,
              guard.expression,
              guard.text,
              guard.source,
              usage,
              opening,
            );
        for (const [name, { attribute, site }] of this.tracer.attributesOf(opening, usage)) {
          // The condition belongs to the caller when the attribute arrived through a spread.
          const owner = site ? this.tracer.usageOf(site.parent, null) : usage;
          const value =
            attribute.initializer && ts.isJsxExpression(attribute.initializer)
              ? attribute.initializer.expression
              : undefined;
          if (!value || literal(value) !== null) continue;
          const child = /^[A-Z]/.test(textOf(opening.tagName))
            ? this.model.componentFor(opening.tagName)
            : null;
          // A flag handed to an analyzed child takes effect, and is explained, in that child.
          if (!child && ['disabled', 'aria-disabled', 'readOnly'].includes(name))
            add(
              'disabled',
              this.partName(opening, usage),
              'when',
              value,
              codeOf(value, 320),
              sourceOf(attribute),
              owner,
              opening,
            );
          if (name === 'hidden')
            add(
              'part',
              this.partName(opening, usage),
              'unless',
              value,
              codeOf(value, 320),
              sourceOf(attribute),
              owner,
              opening,
            );
        }
      }
      if (ts.isConditionalExpression(node)) {
        const text = [node.whenTrue, node.whenFalse].map((branch) => {
          const value = literal(branch);
          return value && isJapanese(value) ? value : null;
        });
        text.forEach((value, index) => {
          if (!value) return;
          // A nested choice is reachable only through its enclosing ternary branches.
          const guards: string[] = [];
          let current: ts.Node = node;
          while (
            ts.isConditionalExpression(current.parent) ||
            ts.isParenthesizedExpression(current.parent)
          ) {
            if (guards.length >= 8) return;
            const parent: ts.Node = current.parent;
            if (ts.isConditionalExpression(parent)) {
              if (parent.condition === current) break;
              guards.unshift(
                guardText(codeOf(parent.condition, 320), parent.whenFalse === current),
              );
            }
            current = parent;
          }
          const condition = codeOf(node.condition, 320);
          const nested = guards.length > 0;
          add(
            'text',
            value,
            !nested && index ? 'unless' : 'when',
            nested ? null : node.condition,
            nested ? [...guards, guardText(condition, index === 1)].join(' && ') : condition,
            sourceOf(nested ? current : node.condition),
            usage,
          );
        });
      }
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'filter' &&
        this.rendering(node, component)
      ) {
        const predicate = node.arguments[0];
        if (predicate && isFunction(predicate) && predicate.body)
          add(
            'filter',
            this.filterTarget(node) ?? codeOf(node.expression.expression, 80),
            'when',
            predicate.body,
            codeOf(predicate.body, 320),
            sourceOf(node),
            usage,
          );
      }
      return undefined;
    });
    for (const filter of filters)
      if (
        !result.some(
          (item) =>
            item.source.file === sourceOf(filter.expression).file &&
            item.effect === 'filter' &&
            item.expression === codeOf(filter.expression, 320),
        )
      )
        add(
          'filter',
          filter.target,
          'when',
          filter.expression,
          codeOf(filter.expression, 320),
          sourceOf(filter.expression),
          usage,
        );
    return result;
  }
  /** Filters run while rendering; the ones inside handlers belong to actions. */
  private rendering(node: ts.Node, component: ComponentInfo): boolean {
    for (let fn = this.enclosingFunction(node); fn && fn !== component.fn;) {
      let outer: ts.Node = fn.parent;
      while (ts.isParenthesizedExpression(outer)) outer = outer.parent;
      if (!ts.isCallExpression(outer)) return false;
      const react = this.model.reactCall(outer);
      if (react ? react !== 'useMemo' : !ts.isPropertyAccessExpression(outer.expression))
        return false;
      fn = this.enclosingFunction(outer);
    }
    return true;
  }
  private filterTarget(node: ts.Node): string | null {
    for (let parent = node.parent; parent && !isFunction(parent); parent = parent.parent)
      if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
    return null;
  }
  private parentElement(opening: Opening, component: ComponentInfo): Opening | null {
    const self: ts.Node = ts.isJsxOpeningElement(opening) ? opening.parent : opening;
    for (let parent = self.parent; parent && parent !== component.node; parent = parent.parent)
      if (ts.isJsxElement(parent)) return parent.openingElement;
    return null;
  }
  private partName(opening: Opening, usage: Usage | null): string {
    const tag = codeOf(opening.tagName, 60),
      label = this.labelOf(opening, usage);
    return label ? `<${tag}> ${label}` : `<${tag}>`;
  }
  /** Label written on the element, or by the caller whose attributes or children it shows. */
  private labelOf(opening: Opening, usage: Usage | null, depth = 0): string | null {
    if (depth > 4 || isPrivateElement(opening)) return null;
    const follow = (site: Usage | null | undefined) =>
      site ? this.labelOf(site.element, this.tracer.usageOf(site.parent, null), depth + 1) : null;
    return (
      follow(this.tracer.attributesOf(opening, usage).get('aria-label')?.site) ??
      elementLabel(opening) ??
      follow(this.tracer.childrenOf(opening, usage))
    );
  }

  /** Resolve only literal alternatives, including labels passed at this component's JSX site. */
  private dynamicLabel(
    opening: Opening,
    usage: Usage | null,
  ): Pick<ComponentAction, 'dynamicLabel'> {
    const choices = new Set<string>();
    const collect = (expression: ts.Node, depth: number, owner: Usage | null): void => {
      if (depth > 8 || choices.size >= 8) return;
      const node = unwrap(expression);
      if (ts.isConditionalExpression(node)) {
        collect(node.whenTrue, depth + 1, owner);
        collect(node.whenFalse, depth + 1, owner);
      } else if (ts.isStringLiteralLike(node)) {
        const text = node.text.replace(/\s+/g, ' ').trim();
        if (text && text.length <= 80) choices.add(text);
      } else if (owner) {
        const prop = this.tracer.propOf(node);
        const passed = prop && owner.component === prop.component && owner.props.get(prop.name);
        if (passed) collect(passed.expression, depth + 1, null);
      }
    };
    const gather = (target: Opening, owner: Usage | null) => {
      if (!ts.isJsxOpeningElement(target)) return;
      for (const child of target.parent.children)
        if (ts.isJsxExpression(child) && child.expression) collect(child.expression, 0, owner);
    };
    gather(opening, usage);
    const shown = choices.size ? null : this.tracer.childrenOf(opening, usage);
    if (shown) gather(shown.element, this.tracer.usageOf(shown.parent, null));
    const start = sourceOf(opening).start;
    return start && choices.size ? { dynamicLabel: { start, choices: [...choices] } } : {};
  }

  private gates(opening: Opening, component: ComponentInfo, usage: Usage | null) {
    const visible: ComponentControl['visible'] = [],
      disabled: ComponentControl['disabled'] = [];
    const dependency = (expr: ts.Node | null | undefined, site: Usage | null) => {
      const state = expr && this.tracer.stateForValue(expr, site);
      return state ? { stateKey: textDigest(JSON.stringify(sourceOf(state.declaration))) } : {};
    };
    /** The blocker as the caller wrote it; false when the caller leaves the flag off. */
    const passed = (node: ts.Node, site: Usage | null, depth: number): boolean => {
      const prop = this.tracer.propOf(node);
      const caller = prop ? this.tracer.usageOf(prop.component, site) : null;
      if (!prop || !caller || depth > 4 || privateAncestor(caller.element)) return false;
      const given = caller.props.get(prop.name);
      if (!given)
        return (
          !this.tracer.defaultOf(node) &&
          caller.element.attributes.properties.every(
            (item) => ts.isJsxAttribute(item) && attributeName(item) !== prop.name,
          )
        );
      const { expression, attribute } = given;
      if (unwrap(expression).kind === ts.SyntaxKind.FalseKeyword) return true;
      const above = this.tracer.usageOf(caller.parent, null);
      if (passed(expression, above, depth + 1) || blockers(expression, above, depth + 1))
        return true;
      this.preview(attribute, 'gate');
      disabled.push({
        expression: codeOf(expression, 300),
        source: sourceOf(attribute),
        notes: this.notes(expression, above),
        ...dependency(expression, above),
      });
      return true;
    };
    // A restriction of the form !canApprove, where canApprove = a && b, has two independently
    // testable blockers. Keep each declaration's own location.
    const blockers = (expr: ts.Node, site: Usage | null, depth: number): boolean => {
      const operands: { node: ts.Node; site: Usage | null }[] = [];
      const parts = this.parts(expr, site, operands);
      if (!parts || (parts.operator === 'all') !== parts.negated) return false;
      const value = codeOf(expr, 300);
      for (const operand of operands) {
        // `disabled || busy` of a shared button says nothing; what this caller passed does.
        if (!parts.negated && passed(operand.node, operand.site, depth)) continue;
        this.preview(operand.node, 'gate');
        const condition = codeOf(operand.node, 300);
        let parent = operand.node;
        while (ts.isBinaryExpression(parent.parent) || ts.isParenthesizedExpression(parent.parent))
          parent = parent.parent;
        if (ts.isVariableDeclaration(parent.parent)) this.link(operand.node, parent.parent);
        const notes = this.notes(operand.node, operand.site);
        if (!value.includes(condition)) notes.unshift(value);
        disabled.push({
          expression: parts.negated ? '!(' + condition + ')' : condition,
          source: sourceOf(operand.node),
          notes: notes.slice(0, 3),
          ...dependency(operand.node, operand.site),
        });
      }
      return true;
    };
    const collect = (node: Opening, owner: ComponentInfo, current: Usage | null) => {
      for (const guard of [...this.guards(node, owner)].reverse()) {
        if (guard.branch === 'each') continue;
        if (guard.expression) this.preview(guard.expression, 'gate');
        if (
          guard.expression &&
          ts.isIfStatement(guard.expression.parent) &&
          ts.isReturnStatement(guard.expression.parent.thenStatement) &&
          guard.expression.parent.getWidth() <= 512
        )
          this.link(guard.expression, guard.expression.parent);
        visible.push({
          expression: guardText(guard.text, guard.branch === 'unless'),
          source: guard.source,
          notes: this.notes(guard.expression, current),
          ...dependency(guard.expression, current),
        });
      }
      for (let parent: Opening | null = node; parent; parent = this.parentElement(parent, owner)) {
        const attributes = this.tracer.attributesOf(parent, parent === opening ? usage : null);
        for (const [name, { attribute: attr, site: caller }] of attributes) {
          // Only the selected element is known to show what its caller spread into it.
          if (caller && parent !== opening) continue;
          const site = caller ? this.tracer.usageOf(caller.parent, null) : current;
          const hidden = name === 'hidden';
          if (
            !hidden &&
            !(
              parent === node &&
              node === opening &&
              ['disabled', 'aria-disabled', 'readOnly'].includes(name)
            ) &&
            !(name === 'disabled' && textOf(parent.tagName) === 'fieldset')
          )
            continue;
          const expr =
            attr.initializer && ts.isJsxExpression(attr.initializer)
              ? attr.initializer.expression
              : undefined;
          const value = expr
            ? codeOf(expr, 300)
            : name === 'aria-disabled' && attr.initializer?.getText().slice(1, -1) === 'false'
              ? 'false'
              : 'true';
          if (!hidden && expr && blockers(expr, site, 0)) continue;
          this.preview(attr, 'gate');
          (hidden ? visible : disabled).push({
            expression: hidden ? guardText(value, true) : value,
            notes: this.notes(expr ?? null, site),
            ...dependency(expr, site),
            source: sourceOf(attr),
          });
        }
      }
    };
    const chain: Usage[] = [];
    let next = usage;
    while (next && !chain.includes(next) && chain.length < 6) {
      chain.push(next);
      const sites = this.tracer.usages.get(next.parent);
      next = sites?.length === 1 ? (sites[0] ?? null) : null;
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const mount = chain[i];
      if (mount) collect(mount.element, mount.parent, chain[i + 1] ?? null);
    }
    collect(opening, component, usage);
    return { visible, disabled };
  }
  private actions(component: ComponentInfo, usage: Usage | null) {
    const result: ComponentAction[] = [],
      controls: ComponentControl[] = [];
    let controlsLimited = false;
    const control = (opening: Opening, action?: ComponentAction) => {
      if (controls.length >= 32) {
        controlsLimited = true;
        return;
      }
      const { visible, disabled } = this.gates(opening, component, usage);
      const declarations: ts.Node[] = [];
      const lookup = (node: ts.Node): void => {
        if (declarations.length >= 4) return;
        if (ts.isIdentifier(node)) {
          const decl = this.model.symbol(node)?.declarations?.find(ts.isVariableDeclaration);
          if (decl && ts.isIdentifier(decl.name) && this.enclosingFunction(decl) === component.fn)
            declarations.push(decl);
        }
        ts.forEachChild(node, lookup);
      };
      lookup(opening.attributes);
      this.roots.add(opening);
      this.link(opening, component.fn?.parameters[0]?.name, ...declarations);
      if (visible.length > 12 || disabled.length > 8) controlsLimited = true;
      const bindings = fieldBindings(opening, this.tracer, usage);
      controls.push({
        kind: 'control',
        ...(bindings.length ? { bindings } : {}),
        owner: this.tracer.referenceOf(component),
        source: sourceOf(opening),
        label: clip(
          action?.label ??
            action?.dynamicLabel?.choices.join(' / ') ??
            this.partName(opening, usage),
          160,
        ),
        visible: visible.slice(0, 12),
        disabled: disabled.slice(0, 8),
        ...(action ? { action } : {}),
      });
    };
    const add = (item: ComponentAction, opening?: Opening) => {
      if (opening) {
        control(opening, item);
        if (
          item.event === 'onSubmit' &&
          item.target === 'form' &&
          !opening.attributes.properties.some(ts.isJsxSpreadAttribute)
        )
          forms.set(opening, item);
      }
      const key = (value: ComponentAction) =>
        JSON.stringify([
          value.event,
          value.target,
          value.label,
          value.handler,
          value.dynamicLabel?.start,
        ]);
      if (result.length < 24 && !result.some((other) => key(other) === key(item)))
        result.push(item);
    };
    const automatic: ComponentAction[] = [];
    const forms = new Map<Opening, ComponentAction>();
    this.own(component, (node) => {
      if (isPrivateElement(node)) return false;
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = codeOf(node.tagName, 120);
        const child = /^[A-Z]/.test(tag) ? this.model.componentFor(node.tagName) : null;
        // A callback handed to an analyzed child is that child's action.
        if (child) {
          if (this.guards(node, component).some((g) => g.branch !== 'each')) control(node);
          return;
        }
        const label = this.labelOf(node, usage);
        const dynamic = label ? {} : this.dynamicLabel(node, usage);
        const before = controls.length;
        let navigates = false;
        for (const [name, { attribute }] of this.tracer.attributesOf(node, usage)) {
          if (!attribute.initializer) continue;
          const value = ts.isJsxExpression(attribute.initializer)
            ? attribute.initializer.expression
            : attribute.initializer;
          if (!value) continue;
          if (
            !navigates &&
            ((name === 'href' && (tag === 'a' || tag === 'Link')) ||
              (name === 'to' && /^(?:Nav)?Link$/.test(tag)))
          ) {
            navigates = true;
            this.preview(attribute);
            add(
              {
                kind: 'action',
                event: 'onClick',
                target: tag,
                label,
                ...dynamic,
                handler: codeOf(attribute, 320),
                when: null,
                effects: [
                  {
                    type: 'navigation',
                    text: clip(literal(value) ?? codeOf(value), 320),
                    owner: null,
                    when: null,
                    moment: 'start',
                    response: null,
                    payload: null,
                    goesTo: this.screenFor(pathOf(value)),
                    affects: [],
                    code: codeOf(attribute, 320),
                    source: sourceOf(attribute),
                  },
                ],
                limited: false,
                source: sourceOf(attribute),
              },
              node,
            );
          }
          if (!/^on[A-Z]/.test(name)) continue;
          this.preview(attribute);
          const effects = this.effects(value, usage, component);
          add(
            {
              kind: 'action',
              event: name.slice(0, 160),
              target: tag,
              label,
              ...dynamic,
              handler: codeOf(value, 200),
              ...effects,
              source: sourceOf(attribute),
            },
            node,
          );
        }
        // Only a literal submit button with a lexical form owner shares that submit action.
        if (
          tag === 'button' &&
          controls.length === before &&
          !node.attributes.properties.some(
            (a) => ts.isJsxSpreadAttribute(a) || attributeName(a) === 'form',
          ) &&
          node.attributes.properties.some(
            (a) =>
              ts.isJsxAttribute(a) &&
              attributeName(a) === 'type' &&
              literal(a.initializer) === 'submit',
          )
        ) {
          const parent = this.parentElement(node, component);
          const submit = parent && forms.get(parent);
          if (submit) control(node, { ...submit, label, ...dynamic });
        }
        // A shared button takes `type="submit"` and its form from the place that mounts it.
        if (tag === 'button' && controls.length === before) {
          const submit = this.callerSubmit(node, component, usage);
          if (submit) add({ ...submit, label, ...dynamic }, node);
        }
        if (
          controls.length === before &&
          (/^(button|input|select|textarea)$/.test(tag) ||
            node.attributes.properties.some(
              (a) =>
                ts.isJsxAttribute(a) &&
                ['disabled', 'hidden', 'aria-disabled', 'readOnly'].includes(attributeName(a)),
            ))
        )
          control(node);
      }
      if (ts.isCallExpression(node)) {
        const hook = this.model.reactCall(node);
        const callback = node.arguments[0];
        if (
          callback &&
          ['useEffect', 'useLayoutEffect'].includes(hook ?? '') &&
          this.enclosingFunction(node) === component.fn
        ) {
          const effects = this.effects(callback, usage, component);
          this.preview(node, 'hook');
          const dependencies = node.arguments[1];
          if (effects.effects.length)
            automatic.push({
              kind: 'action',
              event: hook ?? 'useEffect',
              target: dependencies ? codeOf(dependencies, 160) : '',
              label: null,
              handler: codeOf(callback, 200),
              ...effects,
              source: sourceOf(node),
            });
          return false;
        }
      }
      return undefined;
    });
    for (const item of automatic.slice(0, 6)) add(item);
    return { actions: result, controls, controlsLimited };
  }
  private callerSubmit(
    opening: Opening,
    component: ComponentInfo,
    usage: Usage | null,
  ): Omit<ComponentAction, 'label'> | null {
    const site = this.tracer.usageOf(component, usage);
    const attributes = this.tracer.attributesOf(opening, usage);
    const type = attributes.get('type');
    if (!site || !type?.attribute.initializer || attributes.has('form')) return null;
    if (privateAncestor(site.element)) return null;
    const { initializer } = type.attribute;
    const value = ts.isJsxExpression(initializer) ? initializer.expression : initializer;
    const prop = value && !type.site ? this.tracer.propOf(value) : null;
    const passed = prop?.component === component ? site.props.get(prop.name)?.expression : value;
    if (!passed || literal(passed) !== 'submit') return null;
    const formAround = (start: Opening, owner: ComponentInfo) => {
      // An analyzed component in between could hold a form of its own.
      for (
        let node = this.parentElement(start, owner);
        node;
        node = this.parentElement(node, owner)
      ) {
        const tag = textOf(node.tagName);
        if (tag === 'form' || !/^[a-z]/.test(tag)) return node;
      }
      return null;
    };
    if (formAround(opening, component)) return null;
    const form = formAround(site.element, site.parent);
    if (!form || textOf(form.tagName) !== 'form') return null;
    if (form.attributes.properties.some(ts.isJsxSpreadAttribute)) return null;
    for (const attribute of form.attributes.properties) {
      if (!ts.isJsxAttribute(attribute) || attributeName(attribute) !== 'onSubmit') continue;
      const handler =
        attribute.initializer && ts.isJsxExpression(attribute.initializer)
          ? attribute.initializer.expression
          : undefined;
      if (!handler) return null;
      this.preview(attribute);
      return {
        kind: 'action',
        event: 'onSubmit',
        target: 'form',
        handler: codeOf(handler, 200),
        ...this.effects(handler, this.tracer.usageOf(site.parent, null), component),
        source: sourceOf(attribute),
      };
    }
    return null;
  }
  /** Ordered source effects of one handler, followed through local calls and parent callbacks. */
  private effects(
    handler: ts.Node,
    usage: Usage | null,
    component: ComponentInfo,
  ): Pick<ComponentAction, 'when' | 'effects' | 'limited'> {
    const result: (Omit<ComponentEffect, 'when'> & { readonly guards: readonly string[] })[] = [];
    /** When each request starts, and the calls that led to it, one list for each request. */
    const started = new Map<
      (typeof result)[number],
      { readonly wave: number; readonly paths: (readonly ts.Node[])[] }
    >();
    const home = clip(this.tracer.nameOf(component), 160);
    const add = (
      node: ts.Node,
      type: ComponentEffect['type'],
      text: string,
      context: Pick<Context, 'guards' | 'moment' | 'via' | 'inferred' | 'mutation' | 'path'>,
      extra: Partial<
        Pick<
          ComponentEffect,
          | 'response'
          | 'affects'
          | 'payload'
          | 'goesTo'
          | 'stateKey'
          | 'inferred'
          | 'derived'
          | 'status'
          | 'notes'
        >
      > = {},
    ) => {
      if (context.mutation && type !== 'api') return;
      const owner = this.tracer.placeOf(node);
      this.preview(node);
      for (const item of extra.notes ?? []) {
        const origin = noteNodes.get(item);
        if (origin) this.preview(origin, 'note');
      }
      const path = [...(context.path ?? []), node];
      const item: (typeof result)[number] = {
        type,
        text: clip(text, 320),
        ...(extra.status
          ? {
              status: extra.status === 'VERIFIED' && context.inferred ? 'INFERRED' : extra.status,
            }
          : {}),
        ...(extra.notes?.length ? { notes: extra.notes } : {}),
        code: codeOf(node, 320),
        owner: owner === home ? null : owner,
        guards: context.guards,
        ...(context.via?.length ? { via: context.via } : {}),
        ...(context.inferred || extra.inferred ? { inferred: true } : {}),
        ...(extra.derived?.length ? { derived: extra.derived } : {}),
        ...(extra.stateKey ? { stateKey: extra.stateKey } : {}),
        moment: context.moment ?? settled ?? 'start',
        response: extra.response ?? null,
        payload: context.mutation ? context.mutation.variables : (extra.payload ?? null),
        goesTo: extra.goesTo ?? null,
        affects: extra.affects ?? [],
        source: sourceOf(node),
      };
      const same = result.find(
        (other) =>
          other.type === item.type &&
          other.text === item.text &&
          other.payload === item.payload &&
          other.moment === item.moment &&
          (type !== 'api' || started.get(other)?.wave === wave) &&
          other.guards.length === item.guards.length &&
          other.guards.every((guard, index) => guard === item.guards[index]),
      );
      if (!same) {
        if (result.length < 24) result.push(item);
        started.set(item, { wave, paths: [path] });
        return;
      }
      // `save(1)` and `save(2)` can read alike and still send two requests.
      const paths = started.get(same)?.paths ?? [];
      if (
        type === 'api' &&
        paths.length < 24 &&
        !paths.some(
          (other) =>
            other.length === path.length && other.every((step, index) => step === path[index]),
        )
      )
        paths.push(path);
    };
    type Context = {
      via?: ComponentEffect['via'];
      inferred?: true;
      mutation?: { variables: string | null };
      bindings?: Bindings;
      path?: readonly ts.Node[];
      guards: readonly string[];
      /** Set inside error and finally branches, which outrank the position in the function. */
      moment: 'error' | 'always' | null;
      depth: number;
    };
    /** What the current function has waited for: a result, or a result or a handled error. */
    let settled: 'after' | 'always' | null = null,
      waits = 0;
    /** Requests of one wave start without waiting for each other. */
    let wave = 0,
      waves = 0;
    const guardsOf = (node: ts.Node, context: Context): Context => {
      const guards = [...context.guards];
      for (const condition of conditionsOf(node).reverse()) {
        if (condition.branch === 'iteration' || condition.branch === 'unknown') continue;
        const guard = guardText(condition.expression, condition.branch === 'falsy');
        if (!guards.includes(guard) && guards.length < 4) guards.push(guard);
      }
      let moment = context.moment;
      for (
        let child = node, parent = node.parent;
        !moment && parent && !isFunction(parent);
        child = parent, parent = parent.parent
      )
        if (ts.isCatchClause(parent)) moment = 'error';
        else if (ts.isTryStatement(parent) && parent.finallyBlock === child) moment = 'always';
      return { ...context, guards, moment };
    };
    /** `settled` at the end of the local function that was followed last. */
    let left: 'after' | 'always' | null = null;
    const seen = new Set<ts.Node>();
    const setter = (
      node: ts.Node,
      name: string,
      argument: string,
      state: NonNullable<ReturnType<ComponentTracer['stateOf']>>,
      context: Context,
    ) =>
      add(node, 'state', `${name}(${argument})`, context, {
        affects: this.affected(state, node),
        derived: this.tracer
          .memoDependencies(state)
          ?.map((decl) => ({ name: codeOf(decl), source: sourceOf(decl) })),
        stateKey: textDigest(JSON.stringify(sourceOf(state.declaration))),
      });
    let callsLeft = 64;
    // A parameter belongs to one call site. Do not combine arguments from sibling actions.
    const argumentOf = (node: ts.Node, context: Context) => {
      const symbol = ts.isIdentifier(node) && this.model.symbol(node);
      return symbol && !this.model.mutated.has(symbol)
        ? context.bindings?.values.get(symbol)
        : undefined;
    };
    const invoke = (
      expression: ts.Node,
      call: ts.CallExpression | null,
      context: Context,
    ): boolean => {
      const trail: ts.Node[] = [];
      const argument = argumentOf(expression, context);
      const resolved = this.tracer.callable(argument ?? expression, usage, 0, trail);
      if (argument) context = { ...context, inferred: true };
      for (const step of trail) {
        if (ts.isJsxAttribute(step.parent)) {
          this.link(step, step.parent);
          if (this.previewed.size < 2048 && !this.previewed.has(step) && !privateAncestor(step)) {
            this.previewed.add(step);
            this.flowRanges[JSON.stringify(sourceOf(step))] = { scope: sourceOf(step.parent) };
            this.roots.add(step.parent);
          }
        }
        if (ts.isCallExpression(step.parent) && ts.isVariableDeclaration(step.parent.parent))
          this.link(step, step.parent.parent);
      }
      const path = (steps: ts.Node[]) =>
        [
          ...(context.via ?? []),
          ...steps.map((step) => ({ name: codeOf(step), source: sourceOf(step) })),
        ].slice(-8);
      if (!resolved) return false;
      if (resolved.kind === 'setter') {
        setter(
          call ?? expression,
          resolved.name,
          call ? call.arguments.map((value) => codeOf(value, 120)).join(', ') : '…',
          resolved.state,
          trail.length ? { ...context, via: path(trail) } : context,
        );
        return true;
      }
      let fn: ts.FunctionLikeDeclaration;
      if (resolved.kind === 'context') {
        const { match } = resolved;
        for (const step of match.path) {
          let parent = step.parent;
          while (
            ts.isCallExpression(parent) ||
            ts.isArrowFunction(parent) ||
            ts.isPropertyAssignment(parent)
          ) {
            if (ts.isPropertyAssignment(parent)) break;
            parent = parent.parent;
          }
          if (
            ts.isVariableDeclaration(parent) ||
            ts.isPropertyAssignment(parent) ||
            ts.isJsxOpeningElement(parent)
          )
            this.link(step, parent);
        }
        if (match.kind === 'reducer') {
          this.link(match.clause.expression, match.clause);
          add(
            match.clause.expression,
            'call',
            codeOf(call ?? expression) +
              ' → ' +
              codeOf(match.path.at(-1) ?? expression) +
              ' · case ' +
              codeOf(match.clause.expression),
            { ...context, via: path([...trail, ...match.path]) },
            { inferred: true },
          );
          return true;
        }
        trail.push(...match.path);
        context = { ...context, inferred: true };
        fn = match.fn;
      } else fn = resolved.fn;
      if (trail.length) context = { ...context, via: path(trail) };
      if (seen.has(fn) || context.depth > 8 || callsLeft-- <= 0) {
        add(call ?? expression, 'unknown', codeOf(call ?? expression), context);
        return true;
      }
      seen.add(fn);
      if (fn.body) {
        const before = settled,
          begun = wave;
        const wrapper =
          ts.isCallExpression(fn.parent) && this.model.reactCall(fn.parent) === 'useCallback'
            ? fn.parent
            : fn;
        const name =
          fn.name ?? (ts.isVariableDeclaration(wrapper.parent) ? wrapper.parent.name : null);
        if (name) {
          this.preview(name);
          this.link(name, ts.isVariableDeclaration(wrapper.parent) ? wrapper.parent : fn);
        }
        const via = context.via ?? [];
        body(fn.body, {
          ...context,
          ...(call ? { bindings: bindArguments(this.model, fn, call, context.bindings) } : {}),
          path: [...(context.path ?? []), call ?? expression],
          depth: context.depth + 1,
          via:
            name && via.length < 8 ? [...via, { name: codeOf(name), source: sourceOf(name) }] : via,
        });
        // Only a caller that awaits this function also waits for what happened inside it.
        left = settled;
        settled = before;
        wave = begun;
      }
      seen.delete(fn);
      return true;
    };
    const body = (root: ts.Node, context: Context): void => {
      const visit = (node: ts.Node): void => {
        this.model.budget.check();
        if (result.length >= 24) return;
        // Functions run only when something calls them; callbacks are entered at their call below.
        if (isFunction(node) && node !== root) return;
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
          const left = codeOf(node.left, 160);
          if (/^(?:window\.)?location(?:\.(?:href|pathname))?$/.test(left))
            add(
              node,
              'navigation',
              literal(node.right) ?? codeOf(node.right),
              guardsOf(node, context),
            );
          else if (/^document\.title$|\.download$/.test(left))
            add(node, 'side-effect', codeOf(node), guardsOf(node, context));
        }
        if (ts.isCallExpression(node)) {
          call(node, context);
          return;
        }
        // Its address is set by later calls that are not followed, so only the use is reported.
        if (
          ts.isNewExpression(node) &&
          /^(?:(?:window|globalThis)\.)?XMLHttpRequest$/.test(textOf(node.expression)) &&
          this.model.global(node.expression)
        )
          add(node, 'unknown', codeOf(node), guardsOf(node, context));
        if (ts.isAwaitExpression(node)) {
          left = null;
          visit(node.expression);
          settled = left === 'always' ? 'always' : 'after';
          waits++;
          wave = ++waves;
          return;
        }
        if (ts.isIfStatement(node) && node.elseStatement) {
          // The alternative branch starts before any await in the first branch.
          visit(node.expression);
          const before = settled,
            begun = wave,
            waited = waits;
          visit(node.thenStatement);
          const then = settled;
          settled = before;
          wave = begun;
          visit(node.elseStatement);
          if (settled !== then) settled = before;
          wave = waits > waited ? ++waves : begun;
          return;
        }
        if (ts.isTryStatement(node)) {
          const before = waits;
          visit(node.tryBlock);
          const tried = wave;
          for (const block of [node.catchClause, node.finallyBlock])
            if (block) {
              wave = ++waves;
              visit(block);
            }
          wave = waits > before ? ++waves : tried;
          // Code after a handled error runs on both outcomes.
          if (waits > before && node.catchClause && !terminates(node.catchClause.block))
            settled = 'always';
          return;
        }
        ts.forEachChild(node, visit);
      };
      const call = (node: ts.CallExpression, outer: Context): void => {
        const context = guardsOf(node, outer),
          callee = unwrap(node.expression);
        const request = this.tracer.request(node, context.bindings);
        if (request) {
          add(node, 'api', `${request.method ?? '?'} ${request.endpoint}`, context, {
            ...(request.inferred ? { inferred: true } : {}),
            status: request.status,
            notes: request.notes,
            response: request.response,
            payload: this.tracer.payloadOf(node),
          });
          return;
        }
        const mutation = this.tracer.mutationOf(callee);
        if (mutation) {
          const variables = node.arguments[0] ? codeOf(node.arguments[0], 200) : null;
          // Follow the actual mutation function with the same branch guards and
          // cycle limits as other handlers. An uncalled nested function is not a request.
          const size = result.length;
          if (mutation.request && !context.mutation) {
            const before = settled,
              previousLeft = left,
              previousWaits = waits;
            invoke(mutation.request, null, {
              ...context,
              mutation: { variables },
              ...(mutation.inferred ? { inferred: true } : {}),
              via: [
                ...(context.via ?? []),
                { name: codeOf(callee), source: sourceOf(callee) },
              ].slice(-8),
            });
            settled = before;
            left = previousLeft;
            waits = previousWaits;
          }
          if (context.mutation) return;
          if (result.length === size)
            add(node, 'call', codeOf(node), context, { payload: variables });
          // Callbacks of the hook and of this call run after the request settles.
          const options = [mutation.options, node.arguments[1]].filter(
            (value): value is ts.Expression => value !== undefined,
          );
          for (const [name, moment] of [
            ['onSuccess', 'after'],
            ['onError', 'error'],
            ['onSettled', 'always'],
          ] as const)
            for (const object of options) {
              const callback = property(unwrap(object), name);
              if (!callback) continue;
              const before = settled,
                begun = wave;
              wave = ++waves;
              if (moment === 'after') settled = 'after';
              const next: Context = { ...context, moment: moment === 'after' ? null : moment };
              const fn = unwrap(callback);
              if (isFunction(fn)) {
                if (fn.body) body(fn.body, next);
              } else invoke(fn, null, next);
              settled = before;
              wave = begun;
            }
          return;
        }
        const state = this.tracer.stateOf(callee);
        if (state) {
          setter(
            node,
            codeOf(callee, 80),
            node.arguments.map((value) => codeOf(value, 160)).join(', '),
            state,
            context,
          );
          return;
        }
        const navigation = navigationOf(this.model, node);
        if (navigation) {
          add(
            node,
            'navigation',
            navigation.destination ?? navigation.expression.replace(/\s+/g, ' '),
            context,
            { goesTo: this.screenFor(pathOf(node.arguments[0])) },
          );
          return;
        }
        const name = codeOf(callee, 160);
        // `promise.then(callback)`: the receiver runs first, then its callbacks.
        if (ts.isPropertyAccessExpression(callee)) visit(callee.expression);
        if (
          /^(?:window\.|globalThis\.)?(?:alert|confirm|prompt|open|print)$|^(?:localStorage|sessionStorage)\.(?:setItem|removeItem|clear)$|^navigator\.clipboard\.writeText$|\.(?:focus|scrollIntoView|showModal|reset)$/.test(
            name,
          ) &&
          (!ts.isIdentifier(callee) || this.model.global(callee))
        ) {
          add(node, 'side-effect', codeOf(node), context);
          return;
        }
        if (/^(?:(?:window|globalThis)\.)?navigator\.sendBeacon$/.test(name)) {
          add(node, 'unknown', codeOf(node), context);
          return;
        }
        let known = invoke(callee, node, context);
        const method = ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
        // `form.handleSubmit(onSubmit)` and `debounce(fn)` return a handler that runs their argument.
        const wrapped = node.arguments[0] && unwrap(node.arguments[0]);
        if (!known && wrapped && /^(?:handleSubmit|debounce|throttle)$/.test(method || name)) {
          if (isFunction(wrapped)) {
            if (wrapped.body) body(wrapped.body, context);
            known = true;
          } else known = invoke(wrapped, null, context);
        }
        const listener = /^(?:addEventListener|removeEventListener)$/.test(method || name);
        const callback = (argument: ts.Node): Context => ({
          ...context,
          moment:
            context.moment ??
            (method === 'catch' || (method === 'then' && argument !== node.arguments[0])
              ? 'error'
              : method === 'finally'
                ? 'always'
                : null),
        });
        /** Promise and timer callbacks run later; other callbacks run where they are called. */
        const later = (argument: ts.Node, run: () => void): void => {
          const before = settled,
            begun = wave;
          if (/^(?:then|catch|finally)$/.test(method)) wave = ++waves;
          if (
            (method === 'then' && argument === node.arguments[0]) ||
            /^(?:window\.)?(?:setTimeout|setInterval|queueMicrotask|requestAnimationFrame)$/.test(
              name,
            )
          )
            settled = 'after';
          run();
          settled = before;
          wave = begun;
        };
        for (const argument of node.arguments) {
          const value = unwrap(argument);
          if (isFunction(value)) {
            if (known || listener || !value.body) continue;
            later(argument, () => {
              if (value.body) body(value.body, callback(argument));
            });
          } else if (
            !known &&
            ['then', 'catch', 'finally'].includes(method) &&
            ts.isIdentifier(value)
          )
            later(argument, () => invoke(value, null, callback(argument)));
          else visit(value);
        }
        if (known || this.tracer.inert(callee) || listener) return;
        const prop = this.tracer.propOf(callee);
        const root = this.tracer.rootOf(callee);
        const imported = this.model.external(callee);
        if (prop || imported || (ts.isIdentifier(callee) && !this.model.symbol(callee))) {
          if (!imported || !/^(?:react|react-dom)$/.test(imported.module))
            if (
              !/^(?:setTimeout|setInterval|clearTimeout|clearInterval|queueMicrotask|requestAnimationFrame)$/.test(
                name,
              )
            )
              add(node, prop ? 'unknown' : 'call', codeOf(node), context);
        } else if (root && ts.isIdentifier(root) && !method && !this.model.target(root))
          add(node, 'unknown', codeOf(node), context);
      };
      if (ts.isCallExpression(root)) call(root, context);
      else visit(root);
    };
    const start: Context = { guards: [], moment: null, depth: 0 };
    const original = unwrap(handler);
    const submit = savedSubmit(this.model, original);
    if (submit) start.inferred = true;
    const value = submit ? unwrap(submit) : original;
    if (isFunction(value)) {
      if (value.body) body(value.body, start);
    } else if (!invoke(value, null, start)) {
      if (ts.isConditionalExpression(value) || ts.isBinaryExpression(value)) {
        const branches = ts.isConditionalExpression(value)
          ? [value.whenTrue, value.whenFalse]
          : [value.right];
        for (const branch of branches) {
          const next = guardsOf(branch, start);
          const fn = unwrap(branch);
          if (isFunction(fn) && fn.body) body(fn.body, next);
          else invoke(fn, null, next);
        }
      } else if (ts.isCallExpression(value)) body(value, start);
      else if (this.tracer.propOf(value)) add(value, 'unknown', codeOf(value), start);
    }
    const shown = result.slice(0, 12);
    const batches = this.batches(
      shown.map((item) => ({ ...item, wave: started.get(item)?.wave ?? 0 })),
    );
    const times = shown.map((item) => started.get(item)?.paths.length ?? 1);
    const common = (shown[0]?.guards ?? []).filter((guard) =>
      shown.every((item) => item.guards.includes(guard)),
    );
    const join = (guards: readonly string[]) =>
      guards.length ? clip(guards.join(' && '), 320) : null;
    return {
      when: join(common),
      limited: result.length > shown.length,
      effects: shown.map(({ guards, ...item }, index) => ({
        ...item,
        ...(batches[index] === undefined ? {} : { batch: batches[index] }),
        ...((times[index] ?? 1) > 1 ? { times: times[index] } : {}),
        when: join(guards.filter((guard) => !common.includes(guard))),
      })),
    };
  }
  /** Numbers the requests that start together. Opposite branches never do. */
  private batches(
    items: readonly {
      type: string;
      wave: number;
      moment: string;
      guards: readonly string[];
    }[],
  ): readonly (number | undefined)[] {
    const groups: number[][] = [];
    const excludes = (a: number, b: number) =>
      [
        [a, b],
        [b, a],
      ].some(([x = 0, y = 0]) =>
        items[x]?.guards.some((guard) => items[y]?.guards.includes(guardText(guard, true))),
      );
    for (const [index, item] of items.entries()) {
      if (item.type !== 'api') continue;
      const group = groups.find(
        (members) =>
          items[members[0] ?? 0]?.wave === item.wave &&
          items[members[0] ?? 0]?.moment === item.moment &&
          !members.some((member) => excludes(member, index)),
      );
      if (group) group.push(index);
      else groups.push([index]);
    }
    const shared = groups.filter((group) => group.length > 1);
    return items.map((_, index) => {
      const batch = shared.findIndex((group) => group.includes(index));
      return batch < 0 ? undefined : batch;
    });
  }
  private routeTable: readonly { readonly pattern: RegExp; readonly screen: string }[] | null =
    null;
  /** Screen of the route that matches a navigation path, from `<Route>` and route objects. */
  private screenFor(path: string | null): string | null {
    if (!path) return null;
    this.routeTable ??= this.routes();
    const target = path.split(/[?#]/)[0] ?? path;
    const normal = target.length > 1 ? target.replace(/\/$/, '') : target;
    return this.routeTable.find((route) => route.pattern.test(normal))?.screen ?? null;
  }
  private routes(): { readonly pattern: RegExp; readonly screen: string }[] {
    const found: { pattern: RegExp; screen: string; order: number }[] = [];
    const join = (parts: readonly string[]): string => {
      const joined = parts
        .filter((part) => part !== '')
        .join('/')
        .replace(/\/{2,}/g, '/');
      const absolute = joined.startsWith('/') ? joined : `/${joined}`;
      return absolute.length > 1 ? absolute.replace(/\/$/, '') : absolute;
    };
    const pattern = (path: string): RegExp =>
      new RegExp(
        `^${path
          .split('/')
          .map((part) =>
            part === '*'
              ? '.*'
              : part.startsWith(':')
                ? '[^/]+'
                : part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'),
          )
          .join('/')}$`,
      );
    const screenOf = (value: ts.Node | undefined): string | null => {
      if (!value) return null;
      let node = unwrap(value);
      if (ts.isJsxExpression(node) && node.expression) node = unwrap(node.expression);
      if (ts.isJsxElement(node)) return clip(textOf(node.openingElement.tagName), 160);
      if (ts.isJsxSelfClosingElement(node)) return clip(textOf(node.tagName), 160);
      if (ts.isIdentifier(node)) return node.text;
      return null;
    };
    const jsxPath = (element: ts.Node): string | undefined => {
      const opening = ts.isJsxElement(element) ? element.openingElement : element;
      if (!ts.isJsxOpeningElement(opening) && !ts.isJsxSelfClosingElement(opening))
        return undefined;
      for (const attribute of opening.attributes.properties)
        if (ts.isJsxAttribute(attribute) && attributeName(attribute) === 'path')
          return attribute.initializer
            ? (literal(
                ts.isJsxExpression(attribute.initializer)
                  ? attribute.initializer.expression
                  : attribute.initializer,
              ) ?? undefined)
            : undefined;
      return undefined;
    };
    let order = 0;
    for (const file of this.model.project.files.values()) {
      const visit = (node: ts.Node): void => {
        this.model.budget.check();
        if (found.length >= 200) return;
        const opening =
          ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node) ? node : null;
        if (opening && /(?:^|\.)Route$/.test(textOf(opening.tagName))) {
          const own = jsxPath(ts.isJsxOpeningElement(opening) ? opening.parent : opening);
          let screen: string | null = null;
          for (const attribute of opening.attributes.properties)
            if (
              ts.isJsxAttribute(attribute) &&
              ['element', 'Component', 'component'].includes(attributeName(attribute))
            )
              screen = screenOf(attribute.initializer);
          const parts: string[] = own === undefined ? [] : [own];
          for (
            let parent = ts.isJsxOpeningElement(opening) ? opening.parent.parent : opening.parent;
            parent;
            parent = parent.parent
          )
            if (
              ts.isJsxElement(parent) &&
              /(?:^|\.)Route$/.test(textOf(parent.openingElement.tagName))
            )
              parts.unshift(jsxPath(parent) ?? '');
          if (screen) {
            const path = join(parts);
            found.push({ pattern: pattern(path), screen, order: order++ });
          }
        }
        if (ts.isObjectLiteralExpression(node)) {
          const own = literal(property(node, 'path'));
          const screen = screenOf(property(node, 'element') ?? property(node, 'Component'));
          if (screen && own !== null) {
            const parts = [own];
            for (let parent: ts.Node | undefined = node.parent; parent; parent = parent.parent)
              if (
                ts.isObjectLiteralExpression(parent) &&
                property(parent, 'children') &&
                parent !== node
              )
                parts.unshift(literal(property(parent, 'path')) ?? '');
            found.push({ pattern: pattern(join(parts)), screen, order: order++ });
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(file);
    }
    return found.sort((a, b) => a.order - b.order);
  }
  /** Components and parts shown or hidden by conditions that read this state. */
  private affected(
    state: NonNullable<ReturnType<ComponentTracer['stateOf']>>,
    anchor: ts.Node,
  ): string[] {
    const owner = state.owner;
    if (!owner) return [];
    const found = new Set<string>();
    const reads = (node: ts.Node, depth = 0): boolean => {
      if (ts.isIdentifier(node)) {
        const symbol = this.model.symbol(node);
        if (symbol && symbol !== state.setter && this.tracer.states.get(symbol) === state)
          return true;
        const declaration = symbol?.declarations?.find(ts.isVariableDeclaration);
        return (
          depth < 2 &&
          !!declaration?.initializer &&
          this.enclosingFunction(declaration) === owner.fn &&
          reads(declaration.initializer, depth + 1)
        );
      }
      return ts.forEachChild(node, (child) => reads(child, depth) || undefined) ?? false;
    };
    // A handler can update many states. Walk its owner's JSX once, but resolve
    // each state independently and keep the excerpt for each setter call.
    let children = this.guardedChildren.get(owner);
    if (!children) {
      const candidates: Opening[] = [];
      this.own(owner, (node) => {
        if (
          (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
          /^[A-Z]/.test(textOf(node.tagName)) &&
          this.guards(node, owner).some((guard) => guard.branch !== 'each' && guard.expression)
        )
          candidates.push(node);
      });
      this.guardedChildren.set(owner, candidates);
      children = candidates;
    }
    for (const node of children) {
      this.model.budget.check();
      if (found.size >= 4) break;
      for (const guard of this.guards(node, owner))
        if (guard.branch !== 'each' && guard.expression && reads(guard.expression)) {
          found.add(codeOf(node.tagName, 160));
          this.link(anchor, state.declaration, guard.expression, node);
        }
    }
    return [...found];
  }
}

/** Describes every component reachable from a screen's source files. Executes no application code. */
export async function analyzeScreen(
  input: StaticAnalyzerOptions,
  sources: readonly SourceReference[],
  signal?: AbortSignal,
): Promise<ScreenAnalysisResult> {
  const options = analyzerOptionsSchema.parse(input);
  const roots = analysisSourcesSchema.parse(sources);
  const budget = new AnalysisBudget(options.limits, signal);
  const diagnostics = new Set<string>();
  let completion: ScreenAnalysisResult['completion'] = 'complete';
  let hashes: Readonly<Record<string, string>> = {},
    missing: readonly string[] = [];
  const components: ComponentFlow[] = [];
  let excerpts: ScreenAnalysisResult['excerpts'],
    flowRanges: ScreenAnalysisResult['flowRanges'],
    definitions: ScreenAnalysisResult['definitions'],
    componentScopes: ScreenAnalysisResult['componentScopes'],
    sourceAliases: ScreenAnalysisResult['sourceAliases'];
  try {
    const project = await loadProject(
      options,
      roots,
      budget,
      (value) => {
        // Type-only, style and library gaps are normal; only exhausted limits shorten the result.
        if (/LIMIT$/.test(value.code)) completion = 'partial';
        if (diagnostics.size < 32) diagnostics.add(value.code);
      },
      { selectedExports: true, partial: true },
    );
    hashes = project.dependencyHashes;
    missing = project.missingDependencies;
    const model = new SemanticModel(project, budget, []);
    model.index();
    const describer = new ScreenDescriber(model);
    sourceAliases = project.sourceAliases;
    excerpts = describer.excerpts;
    flowRanges = describer.flowRanges;
    componentScopes = describer.componentScopes;
    describer.describe((flow) => components.push(flow));
    definitions = describer.definitions();
    if (new Set(model.components.values()).size > maxComponents) completion = 'partial';
  } catch (error: unknown) {
    if (!(error instanceof AnalysisStop)) throw error;
    completion = 'partial';
    diagnostics.add(error.code);
  }
  return {
    completion,
    components,
    ...(excerpts ? { excerpts } : {}),
    ...(flowRanges ? { flowRanges } : {}),
    ...(definitions ? { definitions } : {}),
    ...(componentScopes ? { componentScopes } : {}),
    ...(sourceAliases ? { sourceAliases } : {}),
    hashes,
    missing,
    diagnostics: [...diagnostics],
    durationMs: performance.now() - budget.started,
  };
}
