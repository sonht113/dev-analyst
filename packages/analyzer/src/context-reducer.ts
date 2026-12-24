import ts from 'typescript';
import type { SemanticModel } from './semantic.js';
import { isFunction, literal, property, unwrap } from './syntax.js';

type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

/** A single candidate in the loaded graph cannot establish the mounted React provider. */
export class ContextReducers {
  private readonly providers = new Map<ts.Symbol, Opening | null>();
  constructor(private readonly model: SemanticModel) {}

  collect(node: Opening) {
    const tag = node.tagName;
    const ref =
      ts.isPropertyAccessExpression(tag) && tag.name.text === 'Provider' ? tag.expression : tag;
    const key = this.context(ref);
    if (key) this.providers.set(key, this.providers.has(key) ? null : node);
  }
  private context(ref: ts.Node) {
    if (!ts.isIdentifier(ref)) return;
    const symbol = this.model.symbol(ref);
    if (!symbol) return;
    const key = this.model.canonical(symbol);
    const decl = key.declarations?.find(ts.isVariableDeclaration);
    if (
      decl &&
      this.model.constant(decl) &&
      decl.initializer &&
      ts.isCallExpression(decl.initializer) &&
      this.model.reactCall(decl.initializer) === 'createContext'
    )
      return key;
  }
  private initializer(value: ts.Node) {
    const node = unwrap(value);
    if (!ts.isIdentifier(node)) return node;
    const decl = this.model.valueSymbol(node)?.declarations?.find(ts.isVariableDeclaration);
    return decl && this.model.constant(decl) && decl.initializer ? unwrap(decl.initializer) : null;
  }
  resolve(
    binding: ts.BindingElement,
    returned: (fn: ts.FunctionLikeDeclaration) => ts.Expression | null,
  ) {
    const decl = binding.parent.parent;
    if (
      !ts.isObjectBindingPattern(binding.parent) ||
      !ts.isVariableDeclaration(decl) ||
      !this.model.constant(decl) ||
      !decl.initializer ||
      binding.initializer ||
      binding.dotDotDotToken
    )
      return;
    const hook = unwrap(decl.initializer);
    if (!ts.isCallExpression(hook)) return;
    const target = this.model.target(hook.expression);
    const output = target?.confidence === 'VERIFIED' ? returned(target.fn) : hook;
    const read = output && this.initializer(output);
    if (
      !read ||
      !ts.isCallExpression(read) ||
      this.model.reactCall(read) !== 'useContext' ||
      !read.arguments[0]
    )
      return;
    const key = this.context(read.arguments[0]);
    const provider = key && this.providers.get(key);
    if (!provider) return;
    const attrs = provider.attributes.properties;
    if (attrs.some(ts.isJsxSpreadAttribute)) return;
    const values = attrs.filter(ts.isJsxAttribute).filter((a) => a.name.getText() === 'value');
    const init = values[0]?.initializer;
    if (values.length !== 1 || !init || !ts.isJsxExpression(init) || !init.expression) return;
    let object = this.initializer(init.expression);
    if (object && ts.isCallExpression(object) && this.model.reactCall(object) === 'useMemo') {
      const fn = object.arguments[0];
      object = fn && isFunction(fn) ? returned(fn) : null;
    }
    const name = binding.propertyName ?? binding.name;
    if (!ts.isIdentifier(name)) return;
    if (!object || !ts.isObjectLiteralExpression(unwrap(object))) return;
    const member = property(object, name.text);
    const fn = member && this.model.target(member);
    if (!fn || fn.confidence !== 'VERIFIED' || !fn.fn.body) return;
    const path = [hook.expression, read, provider.tagName];
    const keyNode = ts.isPropertyAssignment(member.parent) ? member.parent.name : member;
    const callback = { kind: 'callback' as const, fn: fn.fn, path: [...path, keyNode] };
    const body = fn.fn.body;
    const statement =
      ts.isBlock(body) && body.statements.length === 1 ? body.statements[0] : undefined;
    const dispatch =
      statement && (ts.isExpressionStatement(statement) || ts.isReturnStatement(statement))
        ? statement.expression
        : body;
    if (!dispatch || !ts.isCallExpression(dispatch) || !ts.isIdentifier(dispatch.expression))
      return callback;
    const pair = this.model.symbol(dispatch.expression)?.declarations?.find(ts.isBindingElement);
    if (!pair || !ts.isArrayBindingPattern(pair.parent) || pair.parent.elements[1] !== pair)
      return callback;
    const state = pair.parent.parent;
    if (
      !ts.isVariableDeclaration(state) ||
      !this.model.constant(state) ||
      !state.initializer ||
      !ts.isCallExpression(state.initializer) ||
      this.model.reactCall(state.initializer) !== 'useReducer'
    )
      return;
    const reducer = state.initializer.arguments[0];
    const kind = literal(property(dispatch.arguments[0], 'type'));
    if (!reducer || kind === null) return;
    const handler = this.model.target(reducer);
    if (!handler || handler.confidence !== 'VERIFIED') return;
    const param = handler.fn.parameters[1]?.name;
    const block = handler.fn.body;
    if (!param || !ts.isIdentifier(param) || !block || !ts.isBlock(block)) return;
    const branch = block.statements[0];
    if (
      !branch ||
      !ts.isSwitchStatement(branch) ||
      !ts.isPropertyAccessExpression(branch.expression) ||
      branch.expression.name.text !== 'type' ||
      !ts.isIdentifier(branch.expression.expression) ||
      this.model.symbol(param) !== this.model.symbol(branch.expression.expression)
    )
      return;
    for (const clause of branch.caseBlock.clauses) {
      this.model.budget.check();
      if (!ts.isCaseClause(clause)) continue;
      const value = literal(clause.expression);
      if (value === null) return;
      if (value === kind)
        return { kind: 'reducer' as const, path: [...path, dispatch, reducer], clause };
    }
  }
}
