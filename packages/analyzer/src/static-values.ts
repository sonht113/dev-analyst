import ts from 'typescript';
import type { AnalysisBudget } from './analysis-options.js';
import { unwrap } from './syntax.js';

/** A value that source alone does not determine. Every operation on it stays unknown. */
export const unknown: unique symbol = Symbol('unknown');
/** A function together with the bindings around it. */
export class Closure {
  constructor(
    readonly fn: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
    readonly env: Env,
  ) {}
}
/** A name from a package or a built-in object. Its implementation is never read. */
export class External {
  constructor(
    readonly module: string,
    readonly name: string,
  ) {}
}
/** A yup schema as the list of methods called on it. */
export class Rules {
  constructor(
    readonly kind: string,
    readonly steps: readonly { readonly name: string; readonly args: readonly Value[] }[] = [],
  ) {}
}
/** A JSX element. The component behind the tag is not rendered. */
export class Markup {
  constructor(
    readonly tag: string,
    readonly attributes: ReadonlyMap<string, Value>,
    readonly children: readonly Value[],
  ) {}
}
/** Stands for a callback prop. Calls are recorded, never executed. */
export class Spy {
  constructor(readonly name: string) {}
}
export type Value =
  | string
  | number
  | boolean
  | null
  | undefined
  | typeof unknown
  | RegExp
  | Closure
  | External
  | Rules
  | Markup
  | Spy
  | Value[]
  | Map<string, Value>;
export type Env = ReadonlyMap<ts.Symbol, Value>;
export interface Effects {
  calls: { name: string; args: Value[] }[];
  /** A skipped statement or an unknown condition could change which calls happen. */
  uncertain: boolean;
}

type Scalar = string | number | boolean | null | undefined;
const maxSteps = 20_000;
const maxDepth = 24;
const maxItems = 200;
const maxText = 4096;

function scalar(value: Value): value is Scalar {
  return value === null || ['string', 'number', 'boolean', 'undefined'].includes(typeof value);
}
export function truthy(value: Value): boolean | typeof unknown {
  return value === unknown ? unknown : !!value;
}
/** Repetition around a group that itself repeats or has alternatives can take exponential time. */
function backtracks(source: string): boolean {
  const groups = [false];
  // Escapes and character classes never contain a group.
  const text = source.replace(/\\[^]|\[(?:\\[^]|[^\]\\])*\]/g, 'x');
  for (let index = 0; index < text.length; index++) {
    const character = text.charAt(index);
    if (character === '(') groups.push(false);
    else if (character === ')') {
      const inner = groups.pop() ?? false;
      const repeated = /^(?:[+*]|\{\d+,)/.test(text.slice(index + 1));
      if (inner && repeated) return true;
      groups.push((groups.pop() ?? false) || inner || repeated);
    } else if ('+*{|'.includes(character)) {
      groups.pop();
      groups.push(true);
    }
  }
  return false;
}
/** Short inputs and simple patterns, so a pattern from source cannot block the worker. */
export function matches(pattern: RegExp, text: string): boolean | typeof unknown {
  if (text.length > 40 || pattern.source.length > 400 || backtracks(pattern.source)) return unknown;
  return new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, '')).test(text);
}
export function fromJson(value: unknown): Value {
  if (Array.isArray(value)) return value.map(fromJson);
  if (value && typeof value === 'object')
    return new Map(Object.entries(value).map(([key, item]) => [key, fromJson(item)]));
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? value
    : null;
}
/** Marks a part of a result that source does not determine. The generated test accepts any value. */
export const anything = '(any)';
/** Undefined fields disappear, as they do in the generated test. */
export function toJson(value: Value, depth = 0): unknown {
  if (depth > 8) return anything;
  if (Array.isArray(value)) return value.map((item) => toJson(item, depth + 1) ?? null);
  if (value instanceof Map)
    return Object.fromEntries(
      [...value].flatMap(([key, item]) => {
        const json = toJson(item, depth + 1);
        return json === undefined ? [] : [[key, json]];
      }),
    );
  return scalar(value) ? value : anything;
}
/** The text of a rendered value. Unknown parts make the whole text unknown. */
export function contentOf(value: Value, depth = 0): string | typeof unknown {
  if (depth > 12) return unknown;
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  const parts: readonly Value[] =
    value instanceof Markup ? value.children : Array.isArray(value) ? value : [unknown];
  let text = '';
  for (const part of parts) {
    const content = part === unknown ? unknown : contentOf(part, depth + 1);
    if (content === unknown) return unknown;
    text += content;
  }
  return text;
}
/** JSX removes the line breaks and indentation around text. */
function jsxText(text: string): string {
  const lines = text.split(/\r?\n/);
  return lines
    .map((line, index) => {
      const start = index ? line.trimStart() : line;
      return index < lines.length - 1 ? start.trimEnd() : start;
    })
    .filter(Boolean)
    .join(' ');
}

type StringMethod = (text: string, args: readonly Value[]) => Value;
const stringMethods = new Map<string, StringMethod>([
  ['trim', (text) => text.trim()],
  ['trimStart', (text) => text.trimStart()],
  ['trimEnd', (text) => text.trimEnd()],
  ['toLowerCase', (text) => text.toLowerCase()],
  ['toUpperCase', (text) => text.toUpperCase()],
  ['toString', (text) => text],
  ['normalize', (text, [form]) => (form === undefined ? text.normalize() : unknown)],
  ['includes', (text, [part]) => (typeof part === 'string' ? text.includes(part) : unknown)],
  ['startsWith', (text, [part]) => (typeof part === 'string' ? text.startsWith(part) : unknown)],
  ['endsWith', (text, [part]) => (typeof part === 'string' ? text.endsWith(part) : unknown)],
  [
    'slice',
    (text, [from, to]) =>
      (from === undefined || typeof from === 'number') &&
      (to === undefined || typeof to === 'number')
        ? text.slice(from, to)
        : unknown,
  ],
  ['split', (text, [part]) => (typeof part === 'string' ? text.split(part) : unknown)],
  ['replace', (text, [from, to]) => replaced(text, from, to, false)],
  ['replaceAll', (text, [from, to]) => replaced(text, from, to, true)],
]);
function replaced(text: string, from: Value, to: Value, all: boolean): Value {
  if (typeof to !== 'string') return unknown;
  if (typeof from === 'string') return all ? text.replaceAll(from, to) : text.replace(from, to);
  // The same bounds as for matching apply to a replacement.
  return from instanceof RegExp && matches(from, text) !== unknown
    ? text.replace(from, to)
    : unknown;
}

/** A value through which a function can reach a callback. */
function carries(value: Value, depth = 0): boolean {
  if (value instanceof Spy || value instanceof Closure || depth > 6) return true;
  const parts = value instanceof Map ? [...value.values()] : Array.isArray(value) ? value : [];
  return parts.some((part) => carries(part, depth + 1));
}
function invokes(node: ts.Node): boolean {
  return (
    ts.isCallExpression(node) || !!ts.forEachChild(node, (child) => invokes(child) || undefined)
  );
}

export class StaticReader {
  private steps = 0;
  private readonly modules = new Map<ts.Node, Value>();
  effects: Effects = { calls: [], uncertain: false };
  /** Current form values, for `watch` and `useWatch`. */
  watched: ReadonlyMap<string, Value> | undefined;
  constructor(
    private readonly checker: ts.TypeChecker,
    private readonly budget: AnalysisBudget,
  ) {}

  /** Run an expression or a call and collect the callback props that it reaches. */
  observe(run: () => Value): Effects & { value: Value } {
    const outer = this.effects;
    this.effects = { calls: [], uncertain: false };
    try {
      const value = run();
      return { ...this.effects, value };
    } finally {
      this.effects = outer;
    }
  }
  symbol(node: ts.Node): ts.Symbol | undefined {
    const symbol =
      ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
        ? this.checker.getShorthandAssignmentValueSymbol(node.parent)
        : this.checker.getSymbolAtLocation(node);
    return symbol;
  }
  /** The declaration behind a name, following imports inside the workspace. */
  declaration(node: ts.Node): ts.Declaration | External | undefined {
    const symbol = this.symbol(node);
    if (!symbol) return ts.isIdentifier(node) ? new External('', node.text) : undefined;
    if (!(symbol.flags & ts.SymbolFlags.Alias))
      return symbol.valueDeclaration ?? symbol.declarations?.[0];
    const target = this.checker.getAliasedSymbol(symbol);
    const found = target.valueDeclaration ?? target.declarations?.[0];
    if (found) return found;
    const link = symbol.declarations?.[0];
    let statement: ts.Node | undefined = link;
    while (statement && !ts.isImportDeclaration(statement)) statement = statement.parent;
    if (!link || !statement || !ts.isStringLiteral(statement.moduleSpecifier)) return;
    const name = ts.isImportSpecifier(link)
      ? (link.propertyName ?? link.name).text
      : ts.isNamespaceImport(link)
        ? '*'
        : 'default';
    return new External(statement.moduleSpecifier.text, name);
  }
  bind(name: ts.BindingName, value: Value, env: Map<ts.Symbol, Value>, depth = 0): void {
    if (ts.isIdentifier(name)) {
      const symbol = this.checker.getSymbolAtLocation(name);
      if (symbol) env.set(symbol, value);
      return;
    }
    name.elements.forEach((element, index) => {
      if (ts.isOmittedExpression(element)) return;
      let item: Value = unknown;
      const key = element.propertyName ?? element.name;
      if (element.dotDotDotToken) item = unknown;
      else if (value instanceof External && ts.isObjectBindingPattern(name) && ts.isIdentifier(key))
        item = member(value, key.text);
      else if (ts.isArrayBindingPattern(name)) item = Array.isArray(value) ? value[index] : unknown;
      else if (value instanceof Map && (ts.isIdentifier(key) || ts.isStringLiteral(key)))
        item = value.get(key.text);
      if (item === undefined && element.initializer)
        item = this.read(element.initializer, env, depth + 1);
      this.bind(element.name, item, env, depth + 1);
    });
  }
  private variable(declaration: ts.Declaration, symbol: ts.Symbol, env: Env, depth: number): Value {
    if (ts.isFunctionDeclaration(declaration))
      return new Closure(declaration, ts.isSourceFile(declaration.parent) ? new Map() : env);
    if (ts.isEnumDeclaration(declaration)) {
      const members = declaration.members.map(
        (member) =>
          [
            member.name.getText().replace(/^['"]|['"]$/g, ''),
            this.checker.getConstantValue(member) ?? unknown,
          ] as const,
      );
      // A numeric enum object also maps each value back to its name, before the names.
      const reversed = members.flatMap(([name, value]) =>
        typeof value === 'number' ? [[value, name] as const] : [],
      );
      return new Map<string, Value>([
        ...reversed
          .sort(([a], [b]) => a - b)
          .map(([value, name]) => [String(value), name] as const),
        ...members,
      ]);
    }
    let root: ts.Node = declaration;
    while (ts.isBindingElement(root)) root = root.parent.parent;
    if (
      !ts.isVariableDeclaration(root) ||
      !root.initializer ||
      !ts.isVariableDeclarationList(root.parent) ||
      !(root.parent.flags & ts.NodeFlags.Const)
    )
      return unknown;
    const top = ts.isVariableStatement(root.parent.parent)
      ? ts.isSourceFile(root.parent.parent.parent)
      : false;
    const known = this.modules.get(declaration);
    if (top && this.modules.has(declaration)) return known;
    const scope: Env = top ? new Map() : env;
    const value = this.read(root.initializer, scope, depth + 1);
    let result = value;
    if (!ts.isIdentifier(root.name)) {
      const bound = new Map(scope);
      this.bind(root.name, value, bound, depth + 1);
      result = bound.has(symbol) ? bound.get(symbol) : unknown;
    }
    if (top) this.modules.set(declaration, result);
    return result;
  }
  call(callee: Value, args: Value[], depth = 0): Value {
    if (callee instanceof Spy) {
      this.effects.calls.push({ name: callee.name, args });
      return undefined;
    }
    if (callee instanceof Closure) return this.invoke(callee, args, depth);
    if (callee instanceof External) return this.external(callee, args, depth);
    // An unknown function can call a callback that it receives.
    if (args.some((arg) => arg instanceof Spy || arg instanceof Closure))
      this.effects.uncertain = true;
    return unknown;
  }
  private invoke({ fn, env }: Closure, args: readonly Value[], depth: number): Value {
    if (depth > maxDepth || !fn.body || fn.asteriskToken) return unknown;
    const scope = new Map(env);
    fn.parameters.forEach((parameter, index) => {
      let value: Value = parameter.dotDotDotToken ? args.slice(index) : args[index];
      if (value === undefined && parameter.initializer)
        value = this.read(parameter.initializer, scope, depth + 1);
      this.bind(parameter.name, value, scope, depth + 1);
    });
    const { uncertain } = this.effects;
    const value = ts.isBlock(fn.body)
      ? this.run(fn.body, scope, depth + 1)?.value
      : this.read(fn.body, scope, depth + 1);
    // Skipped code matters only when the function could reach a callback.
    if (!env.size && !args.some((arg) => carries(arg))) this.effects.uncertain = uncertain;
    return value;
  }
  /** Returns a box once the function has returned. */
  private run(
    node: ts.Statement,
    env: Map<ts.Symbol, Value>,
    depth: number,
  ): { value: Value } | undefined {
    if (ts.isReturnStatement(node))
      return { value: node.expression ? this.read(node.expression, env, depth) : undefined };
    if (ts.isBlock(node)) {
      for (const child of node.statements) {
        const result = this.run(child, env, depth);
        if (result) return result;
      }
      return;
    }
    if (ts.isIfStatement(node)) {
      const test = truthy(this.read(node.expression, env, depth));
      if (test === unknown) {
        this.effects.uncertain = true;
        return { value: unknown };
      }
      const branch = test ? node.thenStatement : node.elseStatement;
      return branch ? this.run(branch, env, depth) : undefined;
    }
    if (ts.isVariableStatement(node)) {
      for (const item of node.declarationList.declarations)
        this.bind(
          item.name,
          item.initializer && node.declarationList.flags & ts.NodeFlags.Const
            ? this.read(item.initializer, env, depth)
            : unknown,
          env,
          depth,
        );
      return;
    }
    if (ts.isExpressionStatement(node)) {
      this.read(node.expression, env, depth);
      return;
    }
    if (ts.isFunctionDeclaration(node) || ts.isEmptyStatement(node)) return;
    this.effects.uncertain = true;
    return { value: unknown };
  }
  private external(callee: External, args: Value[], depth: number): Value {
    const { module, name } = callee;
    const [first] = args;
    if (module === 'yup') return new Rules(name, args.length ? [{ name: 'create', args }] : []);
    if (module === 'react') {
      if (name === 'useMemo') return this.call(first, [], depth + 1);
      if (['useCallback', 'forwardRef', 'memo'].includes(name)) return first;
      if (name === 'useState')
        return [first instanceof Closure ? this.call(first, [], depth + 1) : first, unknown];
      return unknown;
    }
    if (module === 'react-hook-form' && (name === 'useWatch' || name === 'watch')) {
      const names = first instanceof Map ? first.get('name') : first;
      const watched = this.watched;
      if (!watched) return unknown;
      if (Array.isArray(names))
        return names.map((item) => (typeof item === 'string' ? watched.get(item) : unknown));
      return typeof names === 'string' ? watched.get(names) : unknown;
    }
    if (module) return this.call(unknown, args);
    if (name === 'String') return scalar(first) ? String(first) : unknown;
    if (name === 'Number') return scalar(first) ? Number(first) : unknown;
    if (name === 'Boolean') return truthy(first);
    if (first instanceof Map) {
      if (name === 'Object.keys') return [...first.keys()];
      if (name === 'Object.values') return [...first.values()];
      if (name === 'Object.entries') return [...first].map(([key, value]) => [key, value]);
    }
    if (name === 'Array.isArray' && first !== unknown) return Array.isArray(first);
    return this.call(unknown, args);
  }
  private method(target: Value, name: string, args: Value[], depth: number): Value {
    if (target instanceof Rules)
      return new Rules(target.kind, [...target.steps, { name, args: [...args] }]);
    if (target instanceof External) return this.call(member(target, name), args, depth);
    if (target instanceof RegExp && name === 'test')
      return typeof args[0] === 'string' ? matches(target, args[0]) : unknown;
    if (typeof target === 'string') return stringMethods.get(name)?.(target, args) ?? unknown;
    if (typeof target === 'number') {
      if (name === 'toString' && !args.length) return String(target);
      const [locale] = args;
      // Without a locale the separators depend on the machine.
      if (name === 'toLocaleString' && args.length <= 1 && Number.isInteger(target))
        return Math.abs(target) < 1000
          ? String(target)
          : locale === 'ja-JP' || locale === 'en-US'
            ? target.toLocaleString(locale)
            : unknown;
      return unknown;
    }
    if (Array.isArray(target)) return this.list(target, name, args, depth);
    if (target instanceof Map) return this.call(target.get(name), args, depth);
    return this.call(unknown, args);
  }
  private list(items: Value[], name: string, args: Value[], depth: number): Value {
    const [first] = args;
    const each = (item: Value, index: number) => this.call(first, [item, index], depth + 1);
    if (name === 'map') return items.map(each);
    if (['filter', 'find', 'some', 'every'].includes(name)) {
      const tests = items.map((item, index) => truthy(each(item, index)));
      if (tests.includes(unknown)) return unknown;
      if (name === 'filter') return items.filter((_, index) => tests[index]);
      if (name === 'find') return items[tests.indexOf(true)];
      return name === 'some' ? tests.includes(true) : !tests.includes(false);
    }
    if (name === 'join' && items.every(scalar))
      return first === undefined || typeof first === 'string' ? items.join(first) : unknown;
    if (name === 'includes' && scalar(first) && items.every(scalar)) return items.includes(first);
    if (name === 'concat') return args.reduce<Value[]>((all, arg) => all.concat(arg), items);
    return this.call(unknown, args);
  }
  read(input: ts.Node, env: Env = new Map(), depth = 0): Value {
    if (!depth) this.steps = 0;
    if (++this.steps > maxSteps || depth > maxDepth) return unknown;
    this.budget.check();
    const node = unwrap(input);
    const value = this.expression(node, env, depth);
    if (typeof value === 'string' && value.length > maxText) return unknown;
    return Array.isArray(value) && value.length > maxItems ? unknown : value;
  }
  private expression(node: ts.Node, env: Env, depth: number): Value {
    const sub = (child: ts.Node) => this.read(child, env, depth + 1);
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isRegularExpressionLiteral(node)) {
      const end = node.text.lastIndexOf('/');
      try {
        return new RegExp(node.text.slice(1, end), node.text.slice(end + 1));
      } catch {
        return unknown;
      }
    }
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return new Closure(node, env);
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node))
      return this.markup(node, env, depth);
    if (ts.isTemplateExpression(node)) {
      let text = node.head.text;
      for (const span of node.templateSpans) {
        const part = sub(span.expression);
        if (!scalar(part)) return unknown;
        text += String(part) + span.literal.text;
      }
      return text;
    }
    if (ts.isIdentifier(node)) {
      if (node.text === 'undefined') return undefined;
      const symbol = this.symbol(node);
      if (symbol && env.has(symbol)) return env.get(symbol);
      const found = this.declaration(node);
      if (found instanceof External) return found;
      if (!found || !symbol) return unknown;
      const target =
        symbol.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(symbol) : symbol;
      return this.variable(found, target, env, depth);
    }
    if (ts.isArrayLiteralExpression(node)) {
      const items: Value[] = [];
      for (const element of node.elements) {
        if (!ts.isSpreadElement(element)) items.push(sub(element));
        else {
          const spread = sub(element.expression);
          if (!Array.isArray(spread)) return unknown;
          items.push(...spread);
        }
      }
      return items;
    }
    if (ts.isObjectLiteralExpression(node)) return this.record(node, env, depth);
    if (ts.isPrefixUnaryExpression(node)) {
      const operand = sub(node.operand);
      if (node.operator === ts.SyntaxKind.ExclamationToken) {
        const test = truthy(operand);
        return test === unknown ? unknown : !test;
      }
      if (typeof operand !== 'number') return unknown;
      return node.operator === ts.SyntaxKind.MinusToken ? -operand : unknown;
    }
    if (ts.isTypeOfExpression(node)) {
      const operand = sub(node.expression);
      if (operand === unknown || operand instanceof External) return unknown;
      return operand instanceof Closure || operand instanceof Spy ? 'function' : typeof operand;
    }
    if (ts.isAwaitExpression(node)) return sub(node.expression);
    if (ts.isVoidExpression(node)) {
      sub(node.expression);
      return undefined;
    }
    if (ts.isConditionalExpression(node)) {
      const test = truthy(sub(node.condition));
      if (test !== unknown) return sub(test ? node.whenTrue : node.whenFalse);
      if (invokes(node.whenTrue) || invokes(node.whenFalse)) this.effects.uncertain = true;
      return unknown;
    }
    if (ts.isBinaryExpression(node)) return this.binary(node, env, depth);
    if (ts.isPropertyAccessExpression(node)) return member(sub(node.expression), node.name.text);
    if (ts.isElementAccessExpression(node)) {
      const key = sub(node.argumentExpression);
      return typeof key === 'string' || typeof key === 'number'
        ? member(sub(node.expression), String(key))
        : unknown;
    }
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression);
      const args = node.arguments.map((argument) =>
        ts.isSpreadElement(argument) ? unknown : sub(argument),
      );
      if (ts.isPropertyAccessExpression(callee)) {
        const target = sub(callee.expression);
        const optional = callee.questionDotToken ?? node.questionDotToken;
        if (optional && (target === undefined || target === null)) return undefined;
        return this.method(target, callee.name.text, args, depth + 1);
      }
      const fn = sub(callee);
      if (node.questionDotToken && (fn === undefined || fn === null)) return undefined;
      return this.call(fn, args, depth + 1);
    }
    return unknown;
  }
  private markup(
    node: ts.JsxElement | ts.JsxSelfClosingElement | ts.JsxFragment,
    env: Env,
    depth: number,
  ): Markup {
    const opening = ts.isJsxElement(node) ? node.openingElement : node;
    const attributes = new Map<string, Value>();
    if (!ts.isJsxFragment(opening))
      for (const item of opening.attributes.properties) {
        if (ts.isJsxSpreadAttribute(item)) {
          const spread = this.read(item.expression, env, depth + 1);
          if (spread instanceof Map) for (const [key, value] of spread) attributes.set(key, value);
          continue;
        }
        const { initializer } = item;
        const expression =
          initializer && ts.isJsxExpression(initializer) ? initializer.expression : initializer;
        attributes.set(
          item.name.getText(),
          expression ? this.read(expression, env, depth + 1) : !initializer || unknown,
        );
      }
    const children: Value[] = [];
    if (!ts.isJsxSelfClosingElement(node))
      for (const child of node.children) {
        if (ts.isJsxText(child)) children.push(jsxText(child.text));
        else if (!ts.isJsxExpression(child)) children.push(this.read(child, env, depth + 1));
        else if (child.expression) children.push(this.read(child.expression, env, depth + 1));
      }
    return new Markup(
      ts.isJsxFragment(opening) ? '' : opening.tagName.getText(),
      attributes,
      children,
    );
  }
  private record(node: ts.ObjectLiteralExpression, env: Env, depth: number): Value {
    const result = new Map<string, Value>();
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) {
        const spread = this.read(property.expression, env, depth + 1);
        if (spread === undefined || spread === null) continue;
        if (!(spread instanceof Map)) return unknown;
        for (const [key, value] of spread) result.set(key, value);
        continue;
      }
      if (ts.isAccessor(property)) return unknown;
      const { name } = property;
      const key = ts.isComputedPropertyName(name)
        ? this.read(name.expression, env, depth + 1)
        : ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)
          ? name.text
          : unknown;
      if (typeof key !== 'string' && typeof key !== 'number') return unknown;
      result.set(
        String(key),
        ts.isPropertyAssignment(property)
          ? this.read(property.initializer, env, depth + 1)
          : ts.isShorthandPropertyAssignment(property)
            ? this.read(property.name, env, depth + 1)
            : unknown,
      );
    }
    return result;
  }
  private binary(node: ts.BinaryExpression, env: Env, depth: number): Value {
    const kind = node.operatorToken.kind;
    const left = this.read(node.left, env, depth + 1);
    const right = () => this.read(node.right, env, depth + 1);
    if (
      kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      kind === ts.SyntaxKind.BarBarToken ||
      kind === ts.SyntaxKind.QuestionQuestionToken
    ) {
      if (left === unknown) {
        if (invokes(node.right)) this.effects.uncertain = true;
        return unknown;
      }
      if (kind === ts.SyntaxKind.AmpersandAmpersandToken) return left ? right() : left;
      if (kind === ts.SyntaxKind.BarBarToken) return left ? left : right();
      return left === null || left === undefined ? right() : left;
    }
    const other = right();
    const equal =
      kind === ts.SyntaxKind.EqualsEqualsEqualsToken || kind === ts.SyntaxKind.EqualsEqualsToken;
    const different =
      kind === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
      kind === ts.SyntaxKind.ExclamationEqualsToken;
    if (equal || different) {
      if (left === unknown || other === unknown) return unknown;
      const loose =
        kind === ts.SyntaxKind.EqualsEqualsToken || kind === ts.SyntaxKind.ExclamationEqualsToken;
      // Only the usual null check is modelled for the loose operators.
      if (loose && left !== null && other !== null && left !== undefined && other !== undefined)
        return unknown;
      const same = loose ? (left ?? null) === (other ?? null) : left === other;
      return equal ? same : !same;
    }
    if (kind === ts.SyntaxKind.PlusToken && scalar(left) && scalar(other))
      return typeof left === 'number' && typeof other === 'number'
        ? left + other
        : typeof left === 'string' || typeof other === 'string'
          ? String(left) + String(other)
          : unknown;
    if (typeof left !== 'number' || typeof other !== 'number') return unknown;
    switch (kind) {
      case ts.SyntaxKind.MinusToken:
        return left - other;
      case ts.SyntaxKind.AsteriskToken:
        return left * other;
      case ts.SyntaxKind.SlashToken:
        return left / other;
      case ts.SyntaxKind.LessThanToken:
        return left < other;
      case ts.SyntaxKind.LessThanEqualsToken:
        return left <= other;
      case ts.SyntaxKind.GreaterThanToken:
        return left > other;
      case ts.SyntaxKind.GreaterThanEqualsToken:
        return left >= other;
      default:
        return unknown;
    }
  }
}
function member(target: Value, name: string): Value {
  if (target instanceof External)
    return new External(
      target.module,
      target.name === '*' || (target.module && target.name === 'default')
        ? name
        : target.name + '.' + name,
    );
  if (target instanceof Map) return target.get(name);
  if (name === 'length' && (typeof target === 'string' || Array.isArray(target)))
    return target.length;
  if (Array.isArray(target) && /^\d+$/.test(name)) return target[Number(name)];
  return target === undefined || target === null ? undefined : unknown;
}
