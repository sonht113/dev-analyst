import ts from 'typescript';
import type { RequestNote } from '@devanalyst/core';
import { pathOf } from './forwarding.js';
import type { SemanticModel } from './semantic.js';
import { codeOf, isFunction, literal, property, sourceOf, textOf, unwrap } from './syntax.js';

/** Arguments of the call that is being followed. `omitted` parameters received no argument. */
export interface Bindings {
  readonly values: ReadonlyMap<ts.Symbol, ts.Node>;
  readonly omitted: ReadonlySet<ts.Symbol>;
}
export interface Address {
  /** Text from source, with `${…}` for every part that source does not hold. */
  readonly text: string;
  /** Some literal text is known. Otherwise `text` is only the expression. */
  readonly anchored: boolean;
  /** A part is only known when the code runs. */
  readonly open: boolean;
  /** The value arrives through an argument or an object that other code could change. */
  readonly inferred: boolean;
  readonly notes: readonly RequestNote[];
}
/** Source node of each note, for callers that offer a preview of it. */
export const noteNodes = new WeakMap<RequestNote, ts.Node>();
export function note(kind: RequestNote['kind'], node: ts.Node): RequestNote {
  const found = { kind, source: sourceOf(node) };
  noteNodes.set(found, node);
  return found;
}
const environment = /^(?:import\.meta|process)\.env\b/;

/** Initializer of a `const` that nothing reassigns, through imports. */
export function constantOf(model: SemanticModel, node: ts.Node): ts.Node | undefined {
  const local = ts.isIdentifier(node) ? model.valueSymbol(node) : undefined;
  if (!local || model.mutated.has(local)) return;
  const symbol = model.canonical(local);
  if (model.mutated.has(symbol)) return;
  const declaration = symbol.valueDeclaration;
  if (!declaration) return;
  if (ts.isEnumMember(declaration)) return declaration.initializer;
  if (ts.isVariableDeclaration(declaration) && model.constant(declaration))
    return declaration.initializer && unwrap(declaration.initializer);
}
function boundTo(model: SemanticModel, node: ts.Node, bindings?: Bindings): ts.Node | undefined {
  const symbol = ts.isIdentifier(node) ? model.valueSymbol(node) : undefined;
  return symbol && !model.mutated.has(symbol) ? bindings?.values.get(symbol) : undefined;
}
/** Object literal behind an expression: written in place, an argument, or an unchanged constant. */
export function objectOf(
  model: SemanticModel,
  expression: ts.Node,
  bindings?: Bindings,
  depth = 0,
): ts.ObjectLiteralExpression | undefined {
  const node = unwrap(expression);
  if (ts.isObjectLiteralExpression(node)) return node;
  if (depth > 6) return;
  if (ts.isPropertyAccessExpression(node)) {
    const key = model.symbol(node);
    if (key && model.mutated.has(key)) return;
    const value = property(objectOf(model, node.expression, bindings, depth + 1), node.name.text);
    return value && objectOf(model, value, bindings, depth + 1);
  }
  const value = boundTo(model, node, bindings) ?? constantOf(model, node);
  return value && objectOf(model, value, bindings, depth + 1);
}
export type Entry =
  | { readonly state: 'absent' | 'unread' }
  | {
      readonly state: 'value';
      readonly node: ts.Expression;
      /** Set when the object lives elsewhere, where other code could still change it. */
      readonly notes: readonly RequestNote[];
    };
/** Property that wins in an options object. A spread or computed key can hide it. */
export function entryOf(
  model: SemanticModel,
  options: ts.Node | undefined,
  name: string,
  bindings?: Bindings,
  depth = 0,
): Entry {
  if (!options) return { state: 'absent' };
  const node = unwrap(options);
  if (depth > 6) return { state: 'unread' };
  if (node.kind === ts.SyntaxKind.NullKeyword || textOf(node) === 'undefined')
    return { state: 'absent' };
  if (ts.isConditionalExpression(node)) {
    const both = [node.whenTrue, node.whenFalse].map((branch) =>
      entryOf(model, branch, name, bindings, depth + 1),
    );
    return { state: both.every((item) => item.state === 'absent') ? 'absent' : 'unread' };
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
  ) {
    const { state } = entryOf(model, node.right, name, bindings, depth + 1);
    return { state: state === 'absent' ? 'absent' : 'unread' };
  }
  if (!ts.isObjectLiteralExpression(node)) {
    const symbol = ts.isIdentifier(node) ? model.valueSymbol(node) : undefined;
    if (symbol && bindings?.omitted.has(symbol)) return { state: 'absent' };
    const value = objectOf(model, node, bindings);
    if (!value || model.changed(value, name)) return { state: 'unread' };
    const found = entryOf(model, value, name, bindings, depth + 1);
    if (found.state !== 'value') return found;
    const kind = boundTo(model, node, bindings) ? 'argument' : 'options';
    return { ...found, notes: [...found.notes, note(kind, value)] };
  }
  for (const item of [...node.properties].reverse()) {
    if (ts.isSpreadAssignment(item)) {
      const inner = entryOf(model, item.expression, name, bindings, depth + 1);
      if (inner.state !== 'absent') return inner;
      continue;
    }
    if (!item.name || ts.isComputedPropertyName(item.name)) return { state: 'unread' };
    if (textOf(item.name).replace(/^['"]|['"]$/g, '') !== name) continue;
    if (ts.isPropertyAssignment(item)) return { state: 'value', node: item.initializer, notes: [] };
    if (ts.isShorthandPropertyAssignment(item))
      return { state: 'value', node: item.name, notes: [] };
    return { state: 'unread' };
  }
  return { state: 'absent' };
}

const slot = (part: Address) => (part.anchored ? part.text : '${' + part.text + '}');
export function join(parts: readonly Address[]): Address {
  return {
    text: parts.map(slot).join(''),
    anchored: parts.some((part) => part.anchored && part.text !== ''),
    open: parts.some((part) => part.open),
    inferred: parts.some((part) => part.inferred),
    notes: parts.flatMap((part) => part.notes),
  };
}
const known = (text: string): Address => ({
  text,
  anchored: true,
  open: false,
  inferred: false,
  notes: [],
});
const unknown = (node: ts.Node, notes: readonly RequestNote[] = []): Address => ({
  text: codeOf(node, 200),
  anchored: false,
  open: true,
  inferred: false,
  notes,
});
/**
 * Reads an address without evaluating code. Constants and arguments of the followed call are
 * replaced by their source text. Everything else stays visible as `${expression}`.
 */
export function addressOf(
  model: SemanticModel,
  expression: ts.Node,
  bindings?: Bindings,
  depth = 0,
): Address {
  model.budget.check();
  const node = unwrap(expression);
  if (depth > 8) return unknown(node);
  const follow = (value: ts.Node) => addressOf(model, value, bindings, depth + 1);
  const text = literal(node);
  if (text !== null) return known(text);
  if (ts.isNumericLiteral(node)) return known(node.text);
  if (ts.isTemplateExpression(node))
    return join([
      known(node.head.text),
      ...node.templateSpans.flatMap((span) => [follow(span.expression), known(span.literal.text)]),
    ]);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const sides = [node.left, node.right];
    // Without any text this can be arithmetic, which must not be joined.
    const parts = sides.map(follow);
    const words = (value: ts.Node): boolean => {
      const side = unwrap(value);
      return (
        literal(side) !== null ||
        ts.isTemplateExpression(side) ||
        (ts.isBinaryExpression(side) && [side.left, side.right].some(words)) ||
        (ts.isIdentifier(side) && follow(side).anchored && !/^\d+$/.test(follow(side).text))
      );
    };
    return sides.some(words) ? join(parts) : unknown(node);
  }
  if (environment.test(textOf(node))) return unknown(node, [note('environment', node)]);
  if (ts.isIdentifier(node)) {
    const argument = boundTo(model, node, bindings);
    if (argument) {
      const value = follow(argument);
      // An argument that is itself computed says less than the parameter's name.
      return value.anchored
        ? { ...value, inferred: true, notes: [...value.notes, note('argument', argument)] }
        : unknown(node, value.notes);
    }
    const value = constantOf(model, node);
    if (!value) return unknown(node);
    if (environment.test(textOf(value))) return unknown(value, [note('environment', value)]);
    const resolved = follow(value);
    return resolved.anchored ? resolved : unknown(node, resolved.notes);
  }
  if (ts.isPropertyAccessExpression(node)) {
    const key = model.symbol(node);
    if (key && model.mutated.has(key)) return unknown(node);
    const member = key && model.canonical(key).valueDeclaration;
    const value =
      member && ts.isEnumMember(member)
        ? member.initializer
        : property(objectOf(model, node.expression, bindings), node.name.text);
    if (!value) return unknown(node);
    if (environment.test(textOf(value))) return unknown(value, [note('environment', value)]);
    const resolved = follow(value);
    return resolved.anchored ? { ...resolved, inferred: true } : unknown(node, resolved.notes);
  }
  if (ts.isCallExpression(node)) {
    const path = pathOf(model, node);
    if (path) return { ...known(path), open: path.includes('${'), inferred: true };
  }
  return unknown(node);
}
const absolute = /^(?:[a-z][a-z\d+.-]*:)?\/\//i;
/** Axios joins a base with every address that is not absolute. */
export function withBase(base: Address | null, path: Address): Address {
  if (!base || (path.anchored && absolute.test(path.text))) return path;
  if (!path.anchored) return path;
  const joined = join([base, path]);
  const prefix = slot(base).replace(/\/+$/, '');
  const rest = path.text.replace(/^\/+/, '');
  return { ...joined, text: rest ? prefix + '/' + rest : slot(base) };
}
/** Values that `call` hands to the parameters of `fn`, on top of those already known. */
export function bindArguments(
  model: SemanticModel,
  fn: ts.FunctionLikeDeclaration,
  call: ts.CallExpression,
  outer?: Bindings,
): Bindings {
  const values = new Map(outer?.values),
    omitted = new Set(outer?.omitted);
  const set = (name: ts.Identifier, argument: ts.Node | undefined, fallback?: ts.Expression) => {
    const symbol = model.symbol(name);
    if (!symbol) return;
    values.delete(symbol);
    omitted.delete(symbol);
    const raw = argument && unwrap(argument);
    const source = raw && ts.isIdentifier(raw) ? model.valueSymbol(raw) : undefined;
    if (!raw || (source && outer?.omitted.has(source))) {
      if (fallback) values.set(symbol, unwrap(fallback));
      else omitted.add(symbol);
      return;
    }
    const value = boundTo(model, raw, outer) ?? raw;
    if (
      isFunction(value) ||
      ts.isIdentifier(value) ||
      ts.isObjectLiteralExpression(value) ||
      ts.isTemplateExpression(value) ||
      ts.isBinaryExpression(value) ||
      ts.isNumericLiteral(value) ||
      literal(value) !== null
    )
      values.set(symbol, value);
  };
  for (const [index, param] of fn.parameters.entries()) {
    const argument = call.arguments[index];
    if (index >= 16 || param.dotDotDotToken || textOf(param.name) === 'this') break;
    if (argument && ts.isSpreadElement(argument)) break;
    if (ts.isIdentifier(param.name)) {
      set(param.name, argument, param.initializer);
      continue;
    }
    if (!ts.isObjectBindingPattern(param.name)) continue;
    // `request(path, { method = 'GET' } = {})` reads single options.
    const options = argument ?? param.initializer;
    for (const element of param.name.elements) {
      if (element.dotDotDotToken || !ts.isIdentifier(element.name)) continue;
      const key = element.propertyName ?? element.name;
      if (!ts.isIdentifier(key)) continue;
      const entry = entryOf(model, options, key.text, outer);
      if (entry.state === 'value') set(element.name, entry.node, element.initializer);
      else if (entry.state === 'absent') set(element.name, undefined, element.initializer);
    }
  }
  return { values, omitted };
}
