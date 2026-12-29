import ts from 'typescript';
import type { ComponentApi, ComponentReference, ComponentStep } from '@devanalyst/core';
import type { ComponentInfo, SemanticModel } from './semantic.js';
import { forwardsMutation, queryMutation } from './forwarding.js';
import { requestOf } from './extract.js';
import { bindArguments, constantOf, objectOf, type Bindings } from './request-address.js';
import { RequestReader } from './request-reader.js';
import { clip, codeOf, isFunction, literal, property, sourceOf, textOf, unwrap } from './syntax.js';
import { ContextReducers } from './context-reducer.js';
import { attributeName, isPrivateElement, privateAncestor } from './component-text.js';

type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
/** One JSX place that renders a component, with the props it passes. */
export interface Usage {
  readonly component: ComponentInfo;
  readonly parent: ComponentInfo;
  readonly element: Opening;
  readonly props: ReadonlyMap<string, { expression: ts.Expression; attribute: ts.JsxAttribute }>;
}
/**
 * JSX places kept for one component. A shared button or field is mounted in many places; reaching the
 * limit means some of them are unknown.
 */
export const maxUsages = 64;
interface StateInfo {
  readonly name: string;
  readonly declaration: ts.VariableDeclaration;
  readonly initial: ts.Expression | undefined;
  readonly setter: ts.Symbol | null;
  readonly owner: ComponentInfo | null;
}
export interface Filter {
  readonly target: string;
  readonly expression: ts.Node;
}
export interface Trace {
  readonly steps: ComponentStep[];
  readonly apis: ComponentApi[];
  readonly updates: ComponentStep[];
  readonly filters: Filter[];
}
const emptyTrace = (): Trace => ({ steps: [], apis: [], updates: [], filters: [] });
const itemMethods = new Set([
  'map',
  'flatMap',
  'forEach',
  'filter',
  'find',
  'findLast',
  'some',
  'every',
  'sort',
  'toSorted',
]);
const eventValue = /\b(?:e|ev|evt|event)\.(?:currentTarget|target|nativeEvent|key)\b/;
const inertGlobals = new Set([
  'Object',
  'Array',
  'Math',
  'Number',
  'String',
  'Boolean',
  'JSON',
  'Date',
  'Set',
  'Map',
  'Promise',
  'Intl',
  'parseInt',
  'parseFloat',
  'console',
  'Error',
  'Symbol',
  'structuredClone',
  'AbortController',
  'URL',
  'Blob',
]);

/** Resolves where values and callbacks come from across components. Source relations only. */
export class ComponentTracer {
  readonly components: readonly ComponentInfo[];
  readonly usages = new Map<ComponentInfo, Usage[]>();
  readonly states = new Map<ts.Symbol, StateInfo>();
  private readonly setterCalls = new Map<ts.Symbol, ts.CallExpression[]>();
  private readonly allSetterCalls = new Map<ts.Symbol, readonly ts.CallExpression[]>();
  private readonly calls = new Map<ts.FunctionLikeDeclaration, ts.CallExpression[]>();
  private readonly handlers = new Map<ts.FunctionLikeDeclaration, ts.JsxAttribute[]>();
  private readonly requests = new Map<ts.Node, ComponentApi[]>();
  private work = 0;
  private readonly reducers: ContextReducers;
  private readonly memoUsers = new Map<ts.Symbol, ts.VariableDeclaration[]>();
  constructor(readonly model: SemanticModel) {
    this.reducers = new ContextReducers(model);
    this.reader = new RequestReader(model, (fn) => this.calls.get(fn) ?? []);
    this.components = [...new Set(model.components.values())];
    for (const file of model.project.files.values()) this.collect(file);
    for (const call of model.calls) {
      if (model.reactCall(call) === 'useMemo' && ts.isVariableDeclaration(call.parent)) {
        const deps = call.arguments[1];
        if (deps && ts.isArrayLiteralExpression(deps))
          for (const dep of deps.elements) {
            const key = ts.isIdentifier(dep) && model.symbol(dep);
            if (!key) continue;
            const uses = this.memoUsers.get(key) ?? [];
            if (uses.length < 3) uses.push(call.parent);
            this.memoUsers.set(key, uses);
          }
      }
      const symbol = ts.isIdentifier(call.expression) ? model.symbol(call.expression) : undefined;
      if (symbol && this.states.has(symbol)) {
        const list = this.setterCalls.get(symbol) ?? [];
        list.push(call);
        this.setterCalls.set(symbol, list);
        continue;
      }
      const target = model.target(call.expression);
      if (!target) continue;
      const list = this.calls.get(target.fn) ?? [];
      if (list.length < 8) list.push(call);
      this.calls.set(target.fn, list);
    }
  }
  private collect(file: ts.SourceFile): void {
    const { model } = this;
    const visit = (node: ts.Node): void => {
      model.budget.check();
      if (
        ts.isVariableDeclaration(node) &&
        ts.isArrayBindingPattern(node.name) &&
        node.initializer &&
        ts.isCallExpression(node.initializer) &&
        ['useState', 'useReducer'].includes(model.reactCall(node.initializer) ?? '')
      ) {
        const [value, setter] = node.name.elements;
        const call = node.initializer;
        const state: StateInfo = {
          name: value && ts.isBindingElement(value) ? textOf(value.name) : textOf(node.name),
          declaration: node,
          initial: call.arguments[model.reactCall(call) === 'useReducer' ? 1 : 0],
          setter:
            setter && ts.isBindingElement(setter) ? (model.symbol(setter.name) ?? null) : null,
          owner: model.owner(node),
        };
        if (value && ts.isBindingElement(value)) {
          const symbol = model.symbol(value.name);
          if (symbol) this.states.set(symbol, state);
        }
        if (state.setter) this.states.set(state.setter, state);
      }
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        this.reducers.collect(node);
        const component = /^[A-Z]/.test(textOf(node.tagName))
          ? model.componentFor(node.tagName)
          : null;
        const parent = model.owner(node);
        const props = new Map<string, { expression: ts.Expression; attribute: ts.JsxAttribute }>();
        for (const attribute of node.attributes.properties) {
          if (ts.isJsxSpreadAttribute(attribute)) {
            props.clear();
            continue;
          }
          if (!attribute.initializer) {
            props.delete(attributeName(attribute));
            continue;
          }
          const expression = ts.isJsxExpression(attribute.initializer)
            ? attribute.initializer.expression
            : attribute.initializer;
          if (!expression) continue;
          props.set(attributeName(attribute), { expression, attribute });
          if (/^on[A-Z]/.test(attributeName(attribute))) {
            const target = model.target(expression);
            if (target) {
              const list = this.handlers.get(target.fn) ?? [];
              if (list.length < 8) list.push(attribute);
              this.handlers.set(target.fn, list);
            }
          }
        }
        if (component && parent) {
          const list = this.usages.get(component) ?? [];
          if (list.length < maxUsages) list.push({ component, parent, element: node, props });
          this.usages.set(component, list);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  nameOf(component: ComponentInfo): string {
    if (component.name !== 'default') return component.name;
    const file = component.node.getSourceFile().fileName;
    return (
      file
        .split('/')
        .at(-1)
        ?.replace(/\.[^.]+$/, '') ?? component.name
    );
  }
  referenceOf(component: ComponentInfo): ComponentReference {
    // Mapping names `const Name = () => …` by its variable declaration.
    const parent = component.node.parent;
    const node =
      isFunction(component.node) &&
      parent &&
      ts.isVariableDeclaration(parent) &&
      parent.initializer === component.node
        ? parent
        : component.node;
    const source = sourceOf(node);
    return {
      name: clip(this.nameOf(component), 160),
      file: source.file,
      start: source.start ?? { line: 1, column: 1 },
    };
  }
  /** Nearest named function or component around a node, used as "where" in explanations. */
  placeOf(node: ts.Node): string | null {
    for (let parent: ts.Node | undefined = node.parent; parent; parent = parent.parent) {
      const component = this.model.components.get(parent);
      if (component) return clip(this.nameOf(component), 160);
      if (isFunction(parent)) {
        const name = this.model.functionName(parent);
        if (name !== '<anonymous>') return clip(name, 160);
      }
    }
    return null;
  }
  step(
    type: ComponentStep['type'],
    name: string,
    node: ts.Node | null,
    code = node ? codeOf(node) : null,
  ): ComponentStep {
    return {
      type,
      name: clip(name, 160),
      owner: node ? this.placeOf(node) : null,
      code,
      source: node ? sourceOf(node) : null,
    };
  }
  /** Prop name when an expression reads a component prop, destructured or through `props.x`. */
  propOf(expression: ts.Node): { component: ComponentInfo; name: string } | null {
    const node = unwrap(expression);
    if (ts.isPropertyAccessExpression(node)) {
      const root = unwrap(node.expression);
      const parameter = ts.isIdentifier(root)
        ? this.model.symbol(root)?.declarations?.find(ts.isParameter)
        : undefined;
      const component = parameter ? this.parameterOwner(parameter) : null;
      return component ? { component, name: node.name.text } : null;
    }
    if (!ts.isIdentifier(node)) return null;
    const binding = this.model.symbol(node)?.declarations?.find(ts.isBindingElement);
    if (!binding || binding.dotDotDotToken) return null;
    let holder: ts.Node = binding.parent.parent;
    // `const { title } = props;` reads the same prop as a destructured parameter.
    if (
      ts.isVariableDeclaration(holder) &&
      ts.isObjectBindingPattern(binding.parent) &&
      holder.initializer &&
      this.model.constant(holder)
    ) {
      const source = unwrap(holder.initializer);
      const parameter = ts.isIdentifier(source)
        ? this.model.symbol(source)?.declarations?.find(ts.isParameter)
        : undefined;
      if (parameter && ts.isIdentifier(parameter.name)) holder = parameter;
    }
    if (!ts.isParameter(holder)) return null;
    const component = this.parameterOwner(holder);
    return component ? { component, name: textOf(binding.propertyName ?? binding.name) } : null;
  }
  /** Default that applies when a caller leaves the prop out, unless it is `false` like no default. */
  defaultOf(expression: ts.Node): ts.Expression | null {
    const node = unwrap(expression);
    const binding = ts.isIdentifier(node)
      ? this.model.symbol(node)?.declarations?.find(ts.isBindingElement)
      : undefined;
    const value = binding?.initializer;
    return value && unwrap(value).kind !== ts.SyntaxKind.FalseKeyword ? value : null;
  }
  private parameterOwner(parameter: ts.ParameterDeclaration): ComponentInfo | null {
    const fn = parameter.parent;
    if (!isFunction(fn) || fn.parameters[0] !== parameter) return null;
    return this.model.components.get(fn) ?? null;
  }
  /** Component whose remaining props an expression holds: `...rest`, `props`, or `rest` taken from it. */
  restOf(
    expression: ts.Expression,
  ): { readonly component: ComponentInfo; readonly taken: ReadonlySet<string> } | null {
    const node = unwrap(expression);
    const symbol = ts.isIdentifier(node) ? this.model.symbol(node) : undefined;
    const declaration = symbol?.declarations?.[0];
    if (!symbol || !declaration || this.model.mutated.has(symbol)) return null;
    if (ts.isParameter(declaration)) {
      const component = ts.isIdentifier(declaration.name) ? this.parameterOwner(declaration) : null;
      return component ? { component, taken: new Set() } : null;
    }
    if (!ts.isBindingElement(declaration) || !declaration.dotDotDotToken) return null;
    const pattern = declaration.parent;
    const holder = pattern.parent;
    if (!ts.isObjectBindingPattern(pattern)) return null;
    const outer = ts.isParameter(holder)
      ? { component: this.parameterOwner(holder), taken: new Set<string>() }
      : ts.isVariableDeclaration(holder) && holder.initializer && this.model.constant(holder)
        ? this.restOf(holder.initializer)
        : null;
    if (!outer?.component) return null;
    const taken = new Set(outer.taken);
    for (const element of pattern.elements)
      if (element !== declaration) taken.add(textOf(element.propertyName ?? element.name));
    return { component: outer.component, taken };
  }
  /** Whether spreading an expression hands on this prop of the component. */
  spreads(expression: ts.Expression, component: ComponentInfo, name: string): boolean {
    const rest = this.restOf(expression);
    return rest?.component === component && !rest.taken.has(name);
  }
  /**
   * Attributes that reach a JSX element, in the order React applies them. `{...rest}` of the
   * component's own props continues with the place that mounts it, so a shared button shows what its
   * caller passed. An unknown spread, a private caller or several possible callers add nothing.
   */
  attributesOf(
    opening: Opening,
    selected: Usage | null,
    depth = 0,
  ): ReadonlyMap<string, { readonly attribute: ts.JsxAttribute; readonly site: Usage | null }> {
    const found = new Map<string, { attribute: ts.JsxAttribute; site: Usage | null }>();
    for (const item of opening.attributes.properties) {
      if (ts.isJsxAttribute(item)) {
        const name = attributeName(item);
        found.delete(name);
        found.set(name, { attribute: item, site: null });
        continue;
      }
      const rest = depth < 4 ? this.restOf(item.expression) : null;
      const site = rest ? this.usageOf(rest.component, selected) : null;
      if (!rest || !site) {
        // What a caller wrote before its own unknown spread may never arrive.
        if (depth) found.clear();
        continue;
      }
      if (privateAncestor(site.element)) continue;
      const passed = this.attributesOf(site.element, this.usageOf(site.parent, null), depth + 1);
      for (const [name, value] of passed) {
        if (rest.taken.has(name) || name === 'key' || name === 'ref') continue;
        found.delete(name);
        found.set(name, { attribute: value.attribute, site: value.site ?? site });
      }
    }
    return found;
  }
  /** The place whose JSX children an element shows through `{children}` or a spread of its props. */
  childrenOf(opening: Opening, selected: Usage | null): Usage | null {
    const { parent } = opening;
    let component: ComponentInfo | null = null;
    const visit = (node: ts.JsxChild, depth: number): void => {
      if (component || depth > 3) return;
      if (ts.isJsxExpression(node) && node.expression) {
        const prop = this.propOf(node.expression);
        if (prop?.name === 'children') component = prop.component;
      } else if ((ts.isJsxElement(node) && !isPrivateElement(node)) || ts.isJsxFragment(node))
        for (const child of node.children) visit(child, depth + 1);
    };
    if (ts.isJsxOpeningElement(opening) && ts.isJsxElement(parent))
      for (const child of parent.children) visit(child, 0);
    else
      for (const item of opening.attributes.properties) {
        const rest = ts.isJsxSpreadAttribute(item) ? this.restOf(item.expression) : null;
        if (rest && !rest.taken.has('children')) component = rest.component;
      }
    const site = component ? this.usageOf(component, selected) : null;
    return site && !privateAncestor(site.element) ? site : null;
  }
  usageOf(component: ComponentInfo, selected: Usage | null): Usage | null {
    if (selected?.component === component) return selected;
    const sites = this.usages.get(component);
    return sites?.length === 1 ? (sites[0] ?? null) : null;
  }
  /** Member of an object returned by a local hook, for `const { orders } = useOrders()`. */
  private hookMember(binding: ts.BindingElement): ts.Expression | null {
    const declaration = binding.parent.parent;
    if (
      !ts.isObjectBindingPattern(binding.parent) ||
      !ts.isVariableDeclaration(declaration) ||
      !declaration.initializer
    )
      return null;
    const call = unwrap(declaration.initializer);
    if (!ts.isCallExpression(call)) return null;
    return this.memberOf(call, textOf(binding.propertyName ?? binding.name));
  }
  /** Member of the object that a local function returns, also when `useMemo` keeps the object. */
  private memberOf(call: ts.CallExpression, name: string): ts.Expression | null {
    const target = this.model.target(call.expression);
    let value = target && this.returned(target.fn);
    const made = value && unwrap(value);
    if (made && ts.isCallExpression(made) && this.model.reactCall(made) === 'useMemo') {
      const factory = made.arguments[0] && unwrap(made.arguments[0]);
      value = factory && isFunction(factory) ? this.returned(factory) : null;
    }
    const object = value && objectOf(this.model, value);
    return property(object ?? undefined, name) ?? null;
  }
  /** `orders.approve` for `const orders = useOrders()`, with the call that made the object. */
  private hookCallMember(node: ts.PropertyAccessExpression) {
    const holder = unwrap(node.expression);
    const made = ts.isCallExpression(holder) ? holder : constantOf(this.model, holder);
    if (!made || !ts.isCallExpression(made)) return null;
    const value = this.memberOf(made, node.name.text);
    return value && { value, made };
  }
  private readonly returnedCache = new WeakMap<ts.FunctionLikeDeclaration, ts.Expression | null>();
  private returned(fn: ts.FunctionLikeDeclaration): ts.Expression | null {
    const cached = this.returnedCache.get(fn);
    if (cached !== undefined) return cached;
    const value = this.computeReturned(fn);
    this.returnedCache.set(fn, value);
    return value;
  }
  private computeReturned(fn: ts.FunctionLikeDeclaration): ts.Expression | null {
    if (!fn.body) return null;
    if (!ts.isBlock(fn.body)) return fn.body;
    let found: ts.Expression | null = null;
    let returns = 0;
    const visit = (node: ts.Node): void => {
      this.model.budget.check();
      if (isFunction(node) || returns > 1) return;
      if (ts.isReturnStatement(node)) {
        returns++;
        found = node.expression ?? null;
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(fn.body);
    return returns === 1 ? found : null;
  }
  memoDependencies(state: StateInfo) {
    const name = state.declaration.name;
    const binding = ts.isArrayBindingPattern(name) && name.elements[0];
    const key = binding && ts.isBindingElement(binding) && this.model.symbol(binding.name);
    return key ? this.memoUsers.get(key) : undefined;
  }
  /** Function behind a callback expression, following props through the parent that passes them. */
  callable(
    expression: ts.Node,
    selected: Usage | null,
    depth = 0,
    trail: ts.Node[] = [],
  ):
    | { readonly kind: 'function'; readonly fn: ts.FunctionLikeDeclaration; readonly node: ts.Node }
    | {
        readonly kind: 'context';
        readonly match: NonNullable<ReturnType<ContextReducers['resolve']>>;
      }
    | { readonly kind: 'setter'; readonly state: StateInfo; readonly name: string }
    | null {
    if (depth > 8) return null;
    const node = unwrap(expression);
    if (ts.isIdentifier(node)) {
      const symbol = this.model.valueSymbol(node);
      const state = symbol ? this.states.get(symbol) : undefined;
      if (state?.setter === symbol && state) return { kind: 'setter', state, name: node.text };
      const binding = symbol?.declarations?.find(ts.isBindingElement);
      const member = binding ? this.hookMember(binding) : null;
      if (member && binding) {
        const declaration = binding.parent.parent;
        if (
          ts.isVariableDeclaration(declaration) &&
          declaration.initializer &&
          ts.isCallExpression(declaration.initializer)
        )
          trail.push(declaration.initializer.expression);
        return this.callable(member, selected, depth + 1, trail);
      }
      const match = binding && this.reducers.resolve(binding, (fn) => this.returned(fn));
      if (match) return { kind: 'context', match };
    }
    const target = this.model.target(node);
    if (target) return { kind: 'function', fn: target.fn, node };
    const made = ts.isPropertyAccessExpression(node) ? this.hookCallMember(node) : null;
    if (made) {
      trail.push(made.made.expression);
      return this.callable(made.value, selected, depth + 1, trail);
    }
    const prop = this.propOf(node);
    const usage = prop ? this.usageOf(prop.component, selected) : null;
    const value = prop ? usage?.props.get(prop.name) : undefined;
    if (!value) return null;
    trail.push(value.attribute.name);
    return this.callable(value.expression, selected, depth + 1, trail);
  }
  stateForValue(expression: ts.Node, selected: Usage | null, depth = 0): StateInfo | null {
    if (depth > 8) return null;
    const node = unwrap(expression);
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken)
      return this.stateForValue(node.operand, selected, depth + 1);
    if (
      ts.isBinaryExpression(node) &&
      ['===', '!==', '==', '!=', '<', '>', '<=', '>='].includes(node.operatorToken.getText())
    )
      return this.stateForValue(node.left, selected, depth + 1);
    if (ts.isIdentifier(node)) {
      const symbol = this.model.valueSymbol(node);
      const state = symbol ? this.states.get(symbol) : null;
      if (state && state.setter !== symbol) return state;
      const binding = symbol?.declarations?.find(ts.isBindingElement);
      const member = binding ? this.hookMember(binding) : null;
      if (member) return this.stateForValue(member, selected, depth + 1);
    }
    const prop = this.propOf(node);
    const value = prop
      ? this.usageOf(prop.component, selected)?.props.get(prop.name)?.expression
      : undefined;
    return value ? this.stateForValue(value, selected, depth + 1) : null;
  }
  stateOf(setter: ts.Node): StateInfo | null {
    const node = unwrap(setter);
    const symbol = ts.isIdentifier(node) ? this.model.valueSymbol(node) : undefined;
    const state = symbol ? this.states.get(symbol) : undefined;
    return state && state.setter === symbol ? state : null;
  }
  /** Direct setter calls, then calls made by children that receive the setter as a prop. */
  settersOf(state: StateInfo): readonly ts.CallExpression[] {
    if (!state.setter) return [];
    const known = this.allSetterCalls.get(state.setter);
    if (known) return known;
    const result = [...(this.setterCalls.get(state.setter) ?? [])];
    const usages = [...this.usages.values()].flat();
    const queue: { component: ComponentInfo; name: string }[] = [];
    const queued = new Set<string>();
    const push = (component: ComponentInfo, name: string) => {
      const key = `${component.id}:${name}`;
      if (queued.has(key) || queue.length >= 16) return;
      queued.add(key);
      queue.push({ component, name });
    };
    for (const usage of usages)
      for (const [name, { expression }] of usage.props)
        if (this.stateOf(expression) === state) push(usage.component, name);
    for (const item of queue) {
      result.push(...this.propCalls(item.component, item.name));
      for (const usage of usages)
        if (usage.parent === item.component)
          for (const [name, { expression }] of usage.props) {
            const prop = this.propOf(expression);
            if (prop?.component === item.component && prop.name === item.name)
              push(usage.component, name);
          }
    }
    this.allSetterCalls.set(state.setter, result);
    return result;
  }

  /** Source of what a request sends: its body, query parameters or `data`. */
  payloadOf(call: ts.CallExpression): string | null {
    const payload = requestOf(this.model, call)?.payload;
    return payload ? clip(payload, 320) : null;
  }
  /**
   * `mutate`, `mutateAsync` and `trigger` of a mutation hook (react-query, SWR) declared in the
   * same component, with the options object and the function that performs the request.
   */
  mutationOf(callee: ts.Node): {
    readonly options: ts.Expression | undefined;
    readonly request: ts.Node | undefined;
    readonly inferred: boolean;
  } | null {
    const node = unwrap(callee);
    let declaration: ts.Node | undefined,
      member = '';
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
      const receiver = this.model.valueSymbol(node.expression);
      if (!receiver || this.model.mutated.has(receiver)) return null;
      member = node.name.text;
      declaration = receiver.declarations?.find(ts.isVariableDeclaration);
    } else if (ts.isIdentifier(node)) {
      const symbol = this.model.valueSymbol(node);
      if (!symbol || this.model.mutated.has(symbol)) return null;
      const binding = symbol.declarations?.find(ts.isBindingElement);
      if (binding && ts.isObjectBindingPattern(binding.parent)) {
        member = textOf(binding.propertyName ?? binding.name);
        declaration = binding.parent.parent;
      }
    }
    if (!['mutate', 'mutateAsync', 'trigger'].includes(member)) return null;
    const initializer =
      declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer : undefined;
    const call = initializer ? unwrap(initializer) : undefined;
    if (!call || !ts.isCallExpression(call)) return null;
    // A custom hook can own the options object instead of forwarding
    // options supplied by its caller. Follow only a unique direct return.
    let hook = call;
    for (
      let depth = 0;
      depth < 4 && member !== 'trigger' && !queryMutation(this.model, hook);
      depth++
    ) {
      const target = this.model.target(hook.expression);
      if (
        !target ||
        target.confidence !== 'VERIFIED' ||
        target.fn.asteriskToken ||
        target.fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
      )
        break;
      const result = this.returned(target.fn);
      if (!result) break;
      const value = unwrap(result);
      if (!ts.isCallExpression(value)) break;
      if (hook.arguments.length && forwardsMutation(this.model, hook)) break;
      const options = value.arguments[0];
      if (
        options &&
        ts.isObjectLiteralExpression(options) &&
        options.properties.some(ts.isSpreadAssignment)
      )
        break;
      if (!queryMutation(this.model, value) && !this.model.target(value.expression)) break;
      hook = value;
    }
    const origin = this.model.external(hook.expression);
    const [first, second, third] = hook.arguments;
    let options: ts.Expression | undefined, request: ts.Expression | undefined;
    let inferred = hook !== call;
    if (queryMutation(this.model, hook)) {
      // `useMutation({ mutationFn, onSuccess })` and the older `useMutation(fn, options)`.
      const object = first && unwrap(first);
      if (object && ts.isObjectLiteralExpression(object)) {
        options = object;
        request = property(object, 'mutationFn');
      } else {
        request = first;
        options = second;
      }
    } else if (origin && origin.module === 'swr/mutation') {
      request = second;
      options = third;
    } else if (first && member !== 'trigger' && forwardsMutation(this.model, hook)) {
      request = property(first, 'mutationFn');
      if (!request) return null;
      inferred = true;
    } else return null;
    const target = request ? unwrap(request) : undefined;
    const fn = target && (isFunction(target) ? target : this.model.target(target)?.fn);
    return { options, request: fn ?? undefined, inferred };
  }
  /** Requests reachable from a function body through statically resolved calls. */
  requestsIn(
    root: ts.Node,
    depth = 0,
    seen = new Set<ts.Node>(),
    bindings?: Bindings,
  ): ComponentApi[] {
    const known = bindings ? undefined : this.requests.get(root);
    if (known) return known;
    if (depth > 5 || seen.has(root)) return [];
    seen.add(root);
    const found: ComponentApi[] = [];
    const visit = (node: ts.Node): void => {
      this.model.budget.check();
      if (found.length >= 4) return;
      if (ts.isCallExpression(node)) {
        const request = this.request(node, bindings);
        if (request) found.push(request);
        else {
          const target = this.model.target(node.expression);
          if (target && target.fn !== root)
            for (const api of this.requestsFrom(node, target.fn, depth + 1, seen, bindings))
              found.push(api);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(isFunction(root) ? (root.body ?? root) : root);
    const declared = isFunction(root) ? this.responseOf(root.type) : null;
    const unique = new Map<string, ComponentApi>();
    for (const api of found)
      unique.set(`${api.method} ${api.endpoint} ${api.source.file}:${api.source.start?.line}`, {
        ...api,
        response: api.response ?? declared,
      });
    const result = [...unique.values()].slice(0, 4);
    if (depth === 0 && !bindings) this.requests.set(root, result);
    return result;
  }
  private requestsFrom(
    call: ts.CallExpression,
    fn: ts.FunctionLikeDeclaration,
    depth = 0,
    seen = new Set<ts.Node>(),
    outer?: Bindings,
  ): ComponentApi[] {
    if (!fn.parameters.length) return this.requestsIn(fn, depth, seen, outer);
    return this.requestsIn(fn, depth, seen, bindArguments(this.model, fn, call, outer));
  }
  private readonly requestCache = new WeakMap<ts.CallExpression, ComponentApi | null>();
  /** The request of one call. Bindings add what the followed handler passed to its function. */
  request(call: ts.CallExpression, bindings?: Bindings): ComponentApi | null {
    if (bindings) return this.computeRequest(call, bindings);
    const cached = this.requestCache.get(call);
    if (cached !== undefined) return cached;
    const value = this.computeRequest(call);
    this.requestCache.set(call, value);
    return value;
  }
  private readonly reader: RequestReader;
  private computeRequest(call: ts.CallExpression, bindings?: Bindings): ComponentApi | null {
    const found = this.reader.read(call, bindings);
    if (!found) return null;
    return {
      ...(found.status === 'INFERRED' ? { inferred: true as const } : {}),
      status: found.status,
      ...(found.notes.length ? { notes: [...found.notes] } : {}),
      method: found.method,
      endpoint: found.endpoint,
      response: this.responseOf(call.typeArguments?.[0]) ?? this.decodedResponse(call),
      source: sourceOf(call),
    };
  }
  /** `(await response.json()) as Orders`, `const data: Orders = …` or `.then((data: Orders) => …)`. */
  private decodedResponse(call: ts.CallExpression): string | null {
    let scope: ts.Node = call;
    while (scope.parent && !isFunction(scope)) scope = scope.parent;
    let found: string | null = null;
    const visit = (node: ts.Node): void => {
      if (found) return;
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'json'
      ) {
        let value: ts.Node = node;
        while (
          value.parent &&
          (ts.isAwaitExpression(value.parent) || ts.isParenthesizedExpression(value.parent))
        )
          value = value.parent;
        const holder = value.parent;
        if (holder && ts.isAsExpression(holder)) found = this.responseOf(holder.type);
        else if (holder && ts.isReturnStatement(holder) && isFunction(scope))
          found = this.responseOf(scope.type);
        else if (holder && ts.isVariableDeclaration(holder)) found = this.responseOf(holder.type);
      }
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'then'
      ) {
        const callback = node.arguments[0];
        const parameter = callback && isFunction(callback) ? callback.parameters[0] : undefined;
        found ??= this.responseOf(parameter?.type);
      }
      ts.forEachChild(node, visit);
    };
    visit(scope);
    return found;
  }
  /** Declared type with its first level of fields, for example `Orders { orders: Order[] }`. */
  responseOf(type: ts.TypeNode | undefined): string | null {
    let node = type;
    for (let depth = 0; node && depth < 4; depth++) {
      if (
        ts.isTypeReferenceNode(node) &&
        /^(?:Promise|AxiosResponse|Awaited|Readonly)$/.test(textOf(node.typeName))
      )
        node = node.typeArguments?.[0];
      else break;
    }
    if (!node) return null;
    const name = codeOf(node, 120);
    if (/^(?:void|unknown|any|never|undefined|null|Response|object)$/.test(name)) return null;
    const array = ts.isArrayTypeNode(node) ? node.elementType : node;
    if (!ts.isTypeReferenceNode(array)) return clip(name, 320);
    const symbol = this.model.symbol(array.typeName);
    for (const declaration of symbol ? (this.model.canonical(symbol).declarations ?? []) : []) {
      const members = ts.isInterfaceDeclaration(declaration)
        ? declaration.members
        : ts.isTypeAliasDeclaration(declaration) && ts.isTypeLiteralNode(declaration.type)
          ? declaration.type.members
          : null;
      if (members?.length) {
        const fields = members.slice(0, 8).map((member) => codeOf(member, 60).replace(/[;,]$/, ''));
        return clip(`${name} { ${fields.join('; ')}${members.length > 8 ? '; …' : ''} }`, 320);
      }
    }
    return clip(name, 320);
  }

  /** Follows a value back to a request, a state, a prop nobody supplies, or an explicit UNKNOWN. */
  trace(
    expression: ts.Node,
    selected: Usage | null,
    seen: ReadonlySet<ts.Node> = new Set(),
  ): Trace {
    this.model.budget.check();
    const node = unwrap(expression);
    if (seen.has(node) || seen.size > 24 || ++this.work > 20_000) return emptyTrace();
    const next = new Set(seen).add(node);
    const follow = (value: ts.Node): Trace => this.trace(value, selected, next);
    if (ts.isAwaitExpression(node) || ts.isSpreadElement(node)) return follow(node.expression);
    if (ts.isIdentifier(node)) return this.identifier(node, selected, next);
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const prop = this.propOf(node);
      return prop ? this.prop(prop, node, selected, next) : follow(node.expression);
    }
    if (ts.isCallExpression(node)) return this.call(node, selected, next);
    if (isFunction(node)) {
      const value = this.returned(node);
      return value ? follow(value) : emptyTrace();
    }
    const operands: ts.Node[] = [];
    if (ts.isBinaryExpression(node)) operands.push(node.left, node.right);
    else if (ts.isConditionalExpression(node))
      operands.push(node.condition, node.whenTrue, node.whenFalse);
    else if (ts.isTemplateExpression(node))
      operands.push(...node.templateSpans.map((span) => span.expression));
    else if (ts.isPrefixUnaryExpression(node)) operands.push(node.operand);
    else if (ts.isArrayLiteralExpression(node)) operands.push(...node.elements);
    else if (ts.isNewExpression(node)) operands.push(...(node.arguments ?? []));
    else if (ts.isObjectLiteralExpression(node))
      for (const property of node.properties) {
        if (ts.isSpreadAssignment(property)) operands.push(property.expression);
        else if (ts.isPropertyAssignment(property)) operands.push(property.initializer);
        else if (ts.isShorthandPropertyAssignment(property)) operands.push(property.name);
      }
    return this.best(operands.slice(0, 6).map(follow));
  }
  private best(candidates: readonly Trace[]): Trace {
    const score = (trace: Trace) =>
      trace.apis.length
        ? 4
        : trace.steps.some((step) => ['state', 'prop', 'hook', 'context'].includes(step.type))
          ? 3
          : trace.steps.some((step) => step.type === 'input')
            ? 2
            : trace.steps.length
              ? 1
              : 0;
    return candidates.reduce(
      (found, candidate) => (score(candidate) > score(found) ? candidate : found),
      emptyTrace(),
    );
  }
  private prepend(step: ComponentStep, rest: Trace): Trace {
    return { ...rest, steps: [step, ...rest.steps] };
  }
  private prop(
    prop: { component: ComponentInfo; name: string },
    node: ts.Node,
    selected: Usage | null,
    seen: ReadonlySet<ts.Node>,
  ): Trace {
    const usage = this.usageOf(prop.component, selected);
    const value = usage?.props.get(prop.name);
    if (!usage || !value) {
      return {
        ...emptyTrace(),
        steps: [this.step('prop', prop.name, node, null)],
      };
    }
    return this.prepend(
      {
        ...this.step('prop', prop.name, value.attribute),
        owner: clip(this.nameOf(usage.parent), 160),
      },
      this.trace(value.expression, selected, seen),
    );
  }
  private identifier(
    node: ts.Identifier,
    selected: Usage | null,
    seen: ReadonlySet<ts.Node>,
  ): Trace {
    const symbol = this.model.valueSymbol(node);
    const prop = this.propOf(node);
    if (prop) return this.prop(prop, node, selected, seen);
    if (!symbol) return emptyTrace();
    const state = this.states.get(symbol);
    if (state) return this.state(state, selected, seen);
    const canonical = this.model.canonical(symbol);
    for (const declaration of canonical.declarations ?? []) {
      if (seen.has(declaration)) return emptyTrace();
      const next = new Set(seen).add(declaration);
      if (ts.isBindingElement(declaration)) {
        const member = this.hookMember(declaration);
        let holder: ts.Node = declaration;
        while (!ts.isVariableDeclaration(holder) && !ts.isParameter(holder) && holder.parent)
          holder = holder.parent;
        if (member && ts.isVariableDeclaration(holder))
          return this.prepend(
            this.step('hook', node.text, holder),
            this.trace(member, selected, next),
          );
        if (ts.isParameter(holder)) return this.parameter(holder, selected, next);
        if (ts.isVariableDeclaration(holder) && holder.initializer)
          return this.declared(node.text, holder, holder.initializer, selected, next);
      }
      if (ts.isParameter(declaration)) return this.parameter(declaration, selected, next);
      if (ts.isVariableDeclaration(declaration)) {
        if (!this.insideFunction(declaration))
          return { ...emptyTrace(), steps: [this.step('constant', node.text, declaration)] };
        if (declaration.initializer)
          return this.declared(node.text, declaration, declaration.initializer, selected, next);
        return { ...emptyTrace(), steps: [this.step('unknown', node.text, declaration)] };
      }
      if (ts.isFunctionDeclaration(declaration)) {
        const apis = this.requestsIn(declaration);
        return {
          ...emptyTrace(),
          apis,
          steps: [this.step('call', node.text, declaration, `${node.text}()`)],
        };
      }
      if (ts.isEnumDeclaration(declaration))
        return { ...emptyTrace(), steps: [this.step('constant', node.text, declaration)] };
      if (
        ts.isImportSpecifier(declaration) ||
        ts.isImportClause(declaration) ||
        ts.isNamespaceImport(declaration)
      )
        return { ...emptyTrace(), steps: [this.step('unknown', node.text, declaration.parent)] };
    }
    return emptyTrace();
  }
  private insideFunction(node: ts.Node): boolean {
    for (let parent = node.parent; parent; parent = parent.parent)
      if (isFunction(parent)) return true;
    return false;
  }
  private declared(
    name: string,
    declaration: ts.VariableDeclaration,
    initializer: ts.Expression,
    selected: Usage | null,
    seen: ReadonlySet<ts.Node>,
  ): Trace {
    const rest = this.trace(initializer, selected, seen);
    const value = unwrap(initializer);
    const call = ts.isAwaitExpression(value) ? unwrap(value.expression) : value;
    // A hook or request call already explains itself; do not repeat the same line as "derived".
    const hook =
      ts.isCallExpression(call) && ['hook', 'context'].includes(rest.steps[0]?.type ?? '');
    return hook
      ? { ...rest, steps: [this.step('hook', name, declaration), ...rest.steps.slice(1)] }
      : this.prepend(this.step('derived', name, declaration), rest);
  }
  private state(state: StateInfo, selected: Usage | null, seen: ReadonlySet<ts.Node>): Trace {
    if (seen.has(state.declaration)) return emptyTrace();
    const next = new Set(seen).add(state.declaration);
    const step = this.step('state', state.name, state.declaration);
    const apis: ComponentApi[] = [],
      updates: { step: ComponentStep; rank: number }[] = [];
    for (const call of this.settersOf(state).slice(0, 12)) {
      const argument = call.arguments[0];
      if (!argument) continue;
      const value = unwrap(argument);
      const from = this.trace(value, selected, next);
      // A value computed from another state is this state's update, not a new request result.
      if (from.apis.length && !from.steps.some((item) => item.type === 'state')) {
        for (const api of from.apis)
          if (
            apis.length < 4 &&
            !apis.some((item) => item.method === api.method && item.endpoint === api.endpoint)
          )
            apis.push(api);
        continue;
      }
      const input =
        eventValue.test(textOf(value)) || from.steps.some((item) => item.type === 'input');
      const constant =
        literal(value) !== null || /^(?:null|true|false|-?\d|\[\]|\{\})/.test(textOf(value));
      updates.push({
        step: this.step(input ? 'input' : 'call', state.name, call),
        rank: input ? 0 : constant ? 2 : 1,
      });
    }
    const initial = state.initial ? unwrap(state.initial) : null;
    const origin =
      initial && literal(initial) === null ? this.trace(initial, selected, next) : emptyTrace();
    const useful = origin.steps.some((item) =>
      ['prop', 'state', 'hook', 'item'].includes(item.type),
    );
    const distinct = new Map(
      updates.sort((a, b) => a.rank - b.rank).map((item) => [item.step.code, item.step]),
    );
    return {
      steps: useful
        ? [step, ...origin.steps]
        : initial &&
            (isFunction(initial) || ts.isIdentifier(initial) || ts.isCallExpression(initial))
          ? [step, this.step('initial', state.name, initial)]
          : [step],
      apis: apis.length ? apis : useful ? origin.apis : [],
      updates: [...distinct.values()].slice(0, 4),
      filters: origin.filters,
    };
  }
  private parameter(
    parameter: ts.ParameterDeclaration,
    selected: Usage | null,
    seen: ReadonlySet<ts.Node>,
  ): Trace {
    const fn = parameter.parent;
    if (!isFunction(fn)) return emptyTrace();
    const index = fn.parameters.indexOf(parameter);
    let outer: ts.Node = fn.parent;
    while (ts.isParenthesizedExpression(outer)) outer = outer.parent;
    if (ts.isCallExpression(outer) && ts.isPropertyAccessExpression(outer.expression)) {
      const method = outer.expression.name.text,
        receiver = outer.expression.expression;
      if (method === 'then') return this.trace(receiver, selected, seen);
      if (method === 'catch')
        return { ...emptyTrace(), steps: [this.step('unknown', textOf(parameter.name), outer)] };
      if (itemMethods.has(method) || (method === 'reduce' && index === 1))
        return this.prepend(
          this.step(
            'item',
            textOf(parameter.name),
            receiver,
            `${codeOf(receiver, 120)}.${method}(…)`,
          ),
          this.trace(receiver, selected, seen),
        );
    }
    // A state updater receives the previous state; it is not a new origin.
    if (ts.isCallExpression(outer) && this.stateOf(outer.expression)) return emptyTrace();
    const attributes = [
      ...(outer.parent && ts.isJsxExpression(outer) && ts.isJsxAttribute(outer.parent)
        ? [outer.parent]
        : []),
      ...(this.handlers.get(fn) ?? []),
    ];
    const candidates: Trace[] = [];
    for (const attribute of new Set(attributes)) {
      const opening = attribute.parent.parent;
      const component = /^[A-Z]/.test(textOf(opening.tagName))
        ? this.model.componentFor(opening.tagName)
        : null;
      if (!component) {
        candidates.push({
          ...emptyTrace(),
          steps: [this.step('input', attributeName(attribute), attribute)],
        });
        continue;
      }
      for (const call of this.propCalls(component, attributeName(attribute))) {
        const argument = call.arguments[index];
        if (!argument) continue;
        candidates.push(
          eventValue.test(textOf(argument))
            ? { ...emptyTrace(), steps: [this.step('input', attributeName(attribute), call)] }
            : this.trace(argument, selected, seen),
        );
      }
    }
    for (const call of (this.calls.get(fn) ?? []).slice(0, 4)) {
      const argument = call.arguments[index];
      if (argument) candidates.push(this.trace(argument, selected, seen));
    }
    return this.best(candidates);
  }
  /** Calls inside a component to one of its own callback props. */
  private propCalls(component: ComponentInfo, name: string): ts.CallExpression[] {
    const found: ts.CallExpression[] = [];
    const visit = (node: ts.Node): void => {
      if (found.length >= 4) return;
      if (ts.isCallExpression(node)) {
        const prop = this.propOf(node.expression);
        if (prop?.component === component && prop.name === name) found.push(node);
      }
      ts.forEachChild(node, visit);
    };
    visit(component.node);
    return found;
  }
  private call(node: ts.CallExpression, selected: Usage | null, seen: ReadonlySet<ts.Node>): Trace {
    const request = this.request(node);
    if (request) return { ...emptyTrace(), apis: [request] };
    const callee = unwrap(node.expression),
      react = this.model.reactCall(node);
    if (react === 'useMemo' || react === 'useDeferredValue')
      return node.arguments[0] ? this.trace(node.arguments[0], selected, seen) : emptyTrace();
    if (react === 'useContext' || react === 'use')
      return {
        ...emptyTrace(),
        steps: [this.step('context', node.arguments[0] ? textOf(node.arguments[0]) : react, node)],
      };
    const target = this.model.target(callee);
    if (target) {
      const name = this.model.functionName(target.fn),
        apis = this.requestsFrom(node, target.fn);
      const hook = /^use[A-Z]/.test(name);
      const rest = apis.length
        ? emptyTrace()
        : this.best(node.arguments.slice(0, 4).map((value) => this.trace(value, selected, seen)));
      return {
        ...rest,
        apis: apis.length ? apis : rest.apis,
        steps: [this.step(hook ? 'hook' : 'call', name, node), ...rest.steps],
      };
    }
    if (ts.isPropertyAccessExpression(callee)) {
      const receiver = unwrap(callee.expression);
      const root = this.rootOf(receiver);
      const global = root !== null && this.model.global(root);
      if (!global && !this.model.external(receiver)) {
        const rest = this.trace(receiver, selected, seen);
        const predicate = node.arguments[0];
        if (callee.name.text === 'filter' && predicate && isFunction(predicate) && predicate.body)
          return {
            ...rest,
            filters: [
              ...rest.filters,
              { target: codeOf(receiver, 80), expression: predicate.body },
            ],
          };
        return rest;
      }
      if (root && ts.isIdentifier(root) && inertGlobals.has(root.text))
        return this.best(
          node.arguments.slice(0, 3).map((value) => this.trace(value, selected, seen)),
        );
    }
    if (ts.isIdentifier(callee) && inertGlobals.has(callee.text) && this.model.global(callee))
      return this.best(
        node.arguments.slice(0, 3).map((value) => this.trace(value, selected, seen)),
      );
    const origin = this.model.external(callee),
      name = origin?.member ?? origin?.name ?? codeOf(callee, 80);
    // Library hooks such as useQuery receive the request as a callback.
    const apis = node.arguments.slice(0, 3).flatMap((value) => this.requestsIn(value, 1));
    return {
      ...emptyTrace(),
      apis: apis.slice(0, 4),
      steps: [this.step(/^use[A-Z]/.test(name) ? 'hook' : 'unknown', name, node)],
    };
  }
  rootOf(node: ts.Node): ts.Node | null {
    node = unwrap(node);
    while (
      ts.isPropertyAccessExpression(node) ||
      ts.isElementAccessExpression(node) ||
      ts.isCallExpression(node)
    )
      node = unwrap(node.expression);
    return node;
  }
  inert(node: ts.Node): boolean {
    const root = this.rootOf(node);
    return !!root && ts.isIdentifier(root) && inertGlobals.has(root.text);
  }
}
