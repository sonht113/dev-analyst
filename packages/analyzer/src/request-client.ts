import ts from 'typescript';
import type { RequestNote } from '@devanalyst/core';
import { bindArguments, note, type Bindings } from './request-address.js';
import type { SemanticModel } from './semantic.js';
import { isFunction, literal, property, textOf, unwrap } from './syntax.js';

/** The default Axios export, or the declaration that holds one created instance. */
export type ClientKey = ts.Symbol | 'default';
export interface AxiosClient {
  /** Every name of the same instance, such as a constant and the class field that keeps it. */
  readonly keys: readonly ClientKey[];
  /** Options passed to `axios.create`. */
  readonly options: ts.Node | undefined;
  /** Arguments of the local function that created the instance. */
  readonly bindings?: Bindings;
}
export interface ClientChange {
  readonly note: RequestNote;
  /** Address that replaces the base for every later request, when it is set once while loading. */
  readonly base?: ts.Expression;
}
type Effect = 'none' | 'rewrite' | 'unread';
const addressKeys = new Set(['url', 'baseURL', 'method', 'allowAbsoluteUrls']);
const worse = (a: Effect, b: Effect): Effect =>
  a === 'rewrite' || b === 'rewrite'
    ? 'rewrite'
    : a === 'unread' || b === 'unread'
      ? 'unread'
      : 'none';

/** `const api = createClient()` for a local function whose last statement returns the instance. */
function createdBy(
  model: SemanticModel,
  call: ts.CallExpression,
  seen: Set<ts.Symbol>,
): AxiosClient | null {
  const fn = model.target(call.expression)?.fn;
  if (!fn?.body || seen.size > 8) return null;
  const last = ts.isBlock(fn.body) ? fn.body.statements.at(-1) : undefined;
  const value = ts.isBlock(fn.body)
    ? last && ts.isReturnStatement(last)
      ? last.expression
      : undefined
    : fn.body;
  if (!value) return null;
  const made = unwrap(value);
  const bindings = bindArguments(model, fn, call);
  if (ts.isCallExpression(made)) {
    const factory = model.external(made.expression);
    return factory?.module === 'axios' && factory.name === 'default' && factory.member === 'create'
      ? { keys: [], options: made.arguments[0], bindings }
      : null;
  }
  const client = axiosClientOf(model, made, seen);
  return client && !client.keys.includes('default') ? { bindings, ...client } : null;
}
/** Follows constants and imports to the default export or to one `axios.create` call. */
export function axiosClientOf(
  model: SemanticModel,
  expression: ts.Node,
  seen = new Set<ts.Symbol>(),
): AxiosClient | null {
  const node = unwrap(expression);
  const origin = model.external(node);
  if (
    origin?.module === 'axios' &&
    ((origin.name === 'default' && (!origin.member || origin.member === 'default')) ||
      (origin.name === '*' && origin.member === 'default'))
  )
    return { keys: ['default'], options: undefined };
  const local = model.symbol(node);
  if (!local || seen.has(local) || seen.size > 8 || model.mutated.has(local)) return null;
  seen.add(local);
  const symbol = model.canonical(local);
  if (symbol !== local) {
    if (seen.has(symbol) || model.mutated.has(symbol)) return null;
    seen.add(symbol);
  }
  for (const declaration of symbol.declarations ?? []) {
    const initializer =
      ts.isVariableDeclaration(declaration) && model.constant(declaration)
        ? declaration.initializer
        : ts.isExportAssignment(declaration) && !declaration.isExportEquals
          ? declaration.expression
          : undefined;
    if (!initializer) continue;
    const init = unwrap(initializer);
    if (ts.isCallExpression(init)) {
      const factory = model.external(init.expression);
      if (factory?.module === 'axios' && factory.name === 'default' && factory.member === 'create')
        return { keys: [symbol], options: init.arguments[0] };
      const made = createdBy(model, init, seen);
      return made && { ...made, keys: [...made.keys, symbol] };
    }
    const next = axiosClientOf(model, init, seen);
    return (
      next && { ...next, keys: next.keys.includes('default') ? next.keys : [...next.keys, symbol] }
    );
  }
  return null;
}

/**
 * Source that can change the address of an Axios client after a call is written: interceptors,
 * `defaults`, and libraries that receive the client. Only files read for this screen are covered.
 */
export class ClientChanges {
  private readonly found = new Map<ClientKey | 'any', ClientChange[]>();
  constructor(
    private readonly model: SemanticModel,
    private readonly callsOf: (fn: ts.FunctionLikeDeclaration) => readonly ts.CallExpression[],
  ) {
    for (const file of model.project.files.values())
      if (/\binterceptors\b|\bdefaults\b/.test(file.text)) this.read(file);
    for (const call of model.calls) this.handed(call);
  }
  of(client: AxiosClient): readonly ClientChange[] {
    return [...new Set([...client.keys, 'any' as const])].flatMap(
      (key) => this.found.get(key) ?? [],
    );
  }
  private add(keys: readonly (ClientKey | 'any')[], change: ClientChange) {
    for (const key of keys) this.found.set(key, [...(this.found.get(key) ?? []), change]);
  }
  private readonly parameters = new Map<ts.Symbol, readonly ClientKey[] | null>();
  /** Clients that an expression can hold, including a parameter's arguments. */
  private receivers(expression: ts.Node, depth = 0): readonly ClientKey[] | null {
    const node = unwrap(expression);
    const client = axiosClientOf(this.model, node);
    if (client) return client.keys;
    const symbol = this.model.symbol(node);
    if (!symbol) return null;
    if (ts.isPropertyAccessExpression(node))
      return node.expression.kind === ts.SyntaxKind.ThisKeyword ? [symbol] : null;
    const param = symbol.valueDeclaration;
    if (depth > 3 || !param || !ts.isParameter(param) || !isFunction(param.parent)) return null;
    const known = this.parameters.get(symbol);
    if (known !== undefined) return known;
    this.parameters.set(symbol, null);
    const index = param.parent.parameters.indexOf(param);
    const keys = this.callsOf(param.parent).flatMap((call) => {
      const argument = call.arguments[index];
      return argument ? (this.receivers(argument, depth + 1) ?? []) : [];
    });
    const result = keys.length ? keys : null;
    this.parameters.set(symbol, result);
    return result;
  }
  private read(file: ts.SourceFile) {
    const visit = (node: ts.Node): void => {
      this.model.budget.check();
      if (ts.isCallExpression(node)) {
        const use = unwrap(node.expression);
        const list =
          ts.isPropertyAccessExpression(use) && use.name.text === 'use' && use.expression;
        const root =
          list &&
          ts.isPropertyAccessExpression(list) &&
          list.name.text === 'request' &&
          list.expression;
        const first = node.arguments[0];
        if (
          root &&
          ts.isPropertyAccessExpression(root) &&
          root.name.text === 'interceptors' &&
          first
        ) {
          const effect = this.effectOf(first);
          if (effect !== 'none')
            this.add(this.receivers(root.expression) ?? ['any'], {
              note: note(effect === 'rewrite' ? 'rewrite' : 'interceptor', node),
            });
        }
        if (textOf(node.expression) === 'Object.assign' && first) this.assigned(first, node);
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
      )
        this.assigned(node.left, node);
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  /** `api.defaults.baseURL = …` and writes to the whole `defaults` object. */
  private assigned(target: ts.Node, node: ts.BinaryExpression | ts.CallExpression) {
    const left = unwrap(target);
    if (!ts.isPropertyAccessExpression(left)) return;
    const whole = left.name.text === 'defaults';
    const holder = whole ? left : unwrap(left.expression);
    if (
      !ts.isPropertyAccessExpression(holder) ||
      holder.name.text !== 'defaults' ||
      (!whole && !addressKeys.has(left.name.text))
    )
      return;
    const keys = this.receivers(holder.expression);
    if (!keys) return;
    if (whole && ts.isCallExpression(node)) {
      const effect = node.arguments
        .slice(1)
        .map((item) => this.entries(item, new Set()))
        .reduce(worse, 'none');
      if (effect === 'none') return;
    }
    let loading = ts.isExpressionStatement(node.parent) && ts.isSourceFile(node.parent.parent);
    if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.EqualsToken)
      loading = false;
    this.add(keys, {
      note: note('defaults', node),
      ...(loading && ts.isBinaryExpression(node) && !whole && left.name.text === 'baseURL'
        ? { base: node.right }
        : {}),
    });
  }
  /** A library that receives the client can add its own interceptors. */
  private handed(call: ts.CallExpression) {
    this.model.budget.check();
    const names = call.arguments.map(unwrap).filter(ts.isIdentifier);
    const library = names.length ? this.model.external(call.expression)?.module : undefined;
    if (!library || /^(?:axios|react|react-dom)$/.test(library)) return;
    for (const name of names) {
      const keys = this.receivers(name);
      if (keys) this.add(keys, { note: note('client', call) });
    }
  }
  /** What a request interceptor can do to the address, judged from every use of its argument. */
  private effectOf(handler: ts.Expression, depth = 0): Effect {
    const node = unwrap(handler);
    if (node.kind === ts.SyntaxKind.NullKeyword || textOf(node) === 'undefined') return 'none';
    const fn = this.model.target(node)?.fn;
    const param = fn?.parameters[0];
    if (!fn?.body || depth > 3) return 'unread';
    // Without the argument the handler can still return a new configuration.
    if (!param) return 'unread';
    if (!ts.isIdentifier(param.name)) return 'unread';
    const symbol = this.model.symbol(param.name);
    if (!symbol) return 'unread';
    return this.usesOf(fn, new Set([symbol]), depth);
  }
  private usesOf(fn: ts.FunctionLikeDeclaration, tracked: Set<ts.Symbol>, depth: number): Effect {
    let effect: Effect = 'none';
    const isTracked = (value: ts.Node) => {
      const node = unwrap(value);
      const symbol = ts.isIdentifier(node) ? this.model.valueSymbol(node) : undefined;
      return !!symbol && tracked.has(symbol);
    };
    /** A returned or kept configuration must be the argument, or a copy with readable changes. */
    const value = (expression: ts.Node): Effect => {
      const node = unwrap(expression);
      if (ts.isAwaitExpression(node)) return value(node.expression);
      if (isTracked(node)) return 'none';
      if (ts.isObjectLiteralExpression(node)) {
        const copies = node.properties.some(
          (item) => ts.isSpreadAssignment(item) && isTracked(item.expression),
        );
        return copies ? this.entries(node, tracked) : 'unread';
      }
      if (ts.isConditionalExpression(node))
        return worse(value(node.whenTrue), value(node.whenFalse));
      if (ts.isCallExpression(node)) {
        const name = textOf(node.expression);
        const [first, ...rest] = node.arguments;
        // `getToken().then((token) => config)` continues with what its callbacks return.
        const step = unwrap(node.expression);
        if (
          ts.isPropertyAccessExpression(step) &&
          /^(?:then|catch|finally)$/.test(step.name.text) &&
          first
        ) {
          const callbacks = node.arguments.map(unwrap);
          return callbacks.every((item) => isFunction(item))
            ? callbacks
                .flatMap((item) => this.returnsOf(item))
                .map(value)
                .reduce(worse, 'none')
            : 'unread';
        }
        if (name === 'Promise.resolve' && first) return value(first);
        // An error stops the request, so it has no address to report.
        if (name === 'Promise.reject') return 'none';
        if (name === 'Object.assign' && first)
          return rest
            .map((item) => (isTracked(item) ? 'none' : this.entries(item, tracked)))
            .reduce(worse, isTracked(first) ? 'none' : value(first));
        return first && isTracked(first) ? this.effectOf(node.expression, depth + 1) : 'unread';
      }
      return 'unread';
    };
    const body = fn.body;
    if (!body) return 'unread';
    // `const next = { ...config }` keeps carrying the request.
    const aliases = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const init = unwrap(node.initializer);
        const carries =
          isTracked(init) ||
          (ts.isObjectLiteralExpression(init) &&
            init.properties.some(
              (item) => ts.isSpreadAssignment(item) && isTracked(item.expression),
            ));
        const symbol = this.model.symbol(node.name);
        if (carries && symbol) {
          tracked.add(symbol);
          effect = worse(effect, value(init));
        }
      }
      ts.forEachChild(node, aliases);
    };
    aliases(body);
    const visit = (node: ts.Node): void => {
      this.model.budget.check();
      if (ts.isReturnStatement(node) && !this.nested(node, fn))
        effect = worse(effect, node.expression ? value(node.expression) : 'none');
      // `config = { ...config, headers }` replaces the argument itself.
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        isTracked(node.left)
      )
        effect = worse(effect, value(node.right));
      if (ts.isIdentifier(node) && isTracked(node))
        effect = worse(effect, this.use(node, tracked, depth));
      ts.forEachChild(node, visit);
    };
    if (ts.isBlock(body)) visit(body);
    else {
      effect = worse(effect, value(body));
      visit(body);
    }
    return effect;
  }
  private returnsOf(fn: ts.Node): readonly ts.Node[] {
    if (!isFunction(fn) || !fn.body) return [];
    if (!ts.isBlock(fn.body)) return [fn.body];
    const found: ts.Node[] = [];
    const visit = (node: ts.Node): void => {
      if (isFunction(node)) return;
      if (ts.isReturnStatement(node) && node.expression) found.push(node.expression);
      ts.forEachChild(node, visit);
    };
    visit(fn.body);
    return found;
  }
  private nested(node: ts.Node, fn: ts.FunctionLikeDeclaration): boolean {
    for (
      let parent: ts.Node | undefined = node.parent;
      parent && parent !== fn;
      parent = parent.parent
    )
      if (isFunction(parent)) return true;
    return false;
  }
  /** One mention of the request configuration. */
  private use(node: ts.Identifier, tracked: Set<ts.Symbol>, depth: number): Effect {
    let outer: ts.Node = node;
    while (outer.parent && unwrap(outer.parent) === node) outer = outer.parent;
    const parent = outer.parent;
    if (ts.isPropertyAccessExpression(parent) && parent.expression === outer) {
      let field: ts.Node = parent;
      while (field.parent && unwrap(field.parent) === unwrap(field)) field = field.parent;
      const written =
        (ts.isBinaryExpression(field.parent) &&
          field.parent.left === field &&
          field.parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          field.parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
        ts.isDeleteExpression(field.parent);
      return written && addressKeys.has(parent.name.text) ? 'rewrite' : 'none';
    }
    if (ts.isElementAccessExpression(parent) && parent.expression === outer) {
      const key = literal(parent.argumentExpression);
      const written = ts.isBinaryExpression(parent.parent) && parent.parent.left === parent;
      return !written
        ? 'none'
        : key === null
          ? 'unread'
          : addressKeys.has(key)
            ? 'rewrite'
            : 'none';
    }
    if (ts.isCallExpression(parent) && parent.expression !== outer) {
      const name = textOf(parent.expression);
      if (
        /^(?:console\.\w+|JSON\.stringify|Promise\.(?:resolve|reject)|Object\.(?:keys|entries|values))$/.test(
          name,
        )
      )
        return 'none';
      if (name === 'Object.assign')
        return parent.arguments[0] === outer
          ? parent.arguments
              .slice(1)
              .map((item) => this.entries(item, tracked))
              .reduce(worse, 'none')
          : 'none';
      if (parent.arguments[0] !== outer) return 'unread';
      return this.effectOf(parent.expression, depth + 1);
    }
    if (
      ts.isReturnStatement(parent) ||
      ts.isSpreadAssignment(parent) ||
      ts.isArrowFunction(parent) ||
      ts.isAwaitExpression(parent) ||
      ts.isParameter(parent) ||
      ts.isConditionalExpression(parent) ||
      ts.isIfStatement(parent) ||
      ts.isTypeOfExpression(parent)
    )
      return 'none';
    // Comparing or testing the configuration changes nothing, and a new value was read above.
    if (ts.isBinaryExpression(parent)) {
      const { kind } = parent.operatorToken;
      const writes = kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
      return !writes || (kind === ts.SyntaxKind.EqualsToken && parent.left === outer)
        ? 'none'
        : 'unread';
    }
    if (ts.isPrefixUnaryExpression(parent)) return 'none';
    // `const { headers } = config` reads fields; `const next = config` was followed above.
    if (ts.isVariableDeclaration(parent)) return 'none';
    return 'unread';
  }
  /** Whether an object that is merged into the configuration holds an address. */
  private entries(expression: ts.Node, tracked: Set<ts.Symbol>): Effect {
    const node = unwrap(expression);
    if (!ts.isObjectLiteralExpression(node)) return 'unread';
    let effect: Effect = 'none';
    for (const item of node.properties) {
      if (ts.isSpreadAssignment(item)) {
        const inner = unwrap(item.expression);
        const symbol = ts.isIdentifier(inner) ? this.model.valueSymbol(inner) : undefined;
        if (!symbol || !tracked.has(symbol)) effect = worse(effect, this.entries(inner, tracked));
        continue;
      }
      if (!item.name || ts.isComputedPropertyName(item.name)) {
        effect = worse(effect, 'unread');
        continue;
      }
      const name = textOf(item.name).replace(/^['"]|['"]$/g, '');
      // `{ url: config.url }` keeps the value.
      const kept = property(node, name);
      const same =
        kept &&
        ts.isPropertyAccessExpression(unwrap(kept)) &&
        textOf(kept).endsWith('.' + name) &&
        [...tracked].some((symbol) => textOf(kept) === symbol.name + '.' + name);
      if (addressKeys.has(name) && !same) effect = worse(effect, 'rewrite');
    }
    return effect;
  }
}
