import ts from 'typescript';
import type { SemanticModel } from './semantic.js';
import { literal, property, unwrap } from './syntax.js';

function constant(model: SemanticModel, node: ts.Node) {
  if (!ts.isIdentifier(node)) return;
  const symbol = model.symbol(node);
  if (!symbol || model.mutated.has(symbol)) return;
  const target = model.canonical(symbol);
  const decl = target.valueDeclaration;
  if (
    !decl ||
    !ts.isVariableDeclaration(decl) ||
    !model.constant(decl) ||
    model.mutated.has(target)
  )
    return;
  return decl.initializer && unwrap(decl.initializer);
}

/** Resolve a local path constant or a simple builder. Preserve placeholders from the
 * declaration. Never substitute the argument, execute a builder or guess a base URL. */
export function pathOf(model: SemanticModel, arg: ts.Expression) {
  const node = unwrap(arg);
  const callee = ts.isCallExpression(node) ? node.expression : node;
  let value: ts.Node | undefined = callee;
  if (ts.isPropertyAccessExpression(callee)) {
    const map = constant(model, callee.expression);
    const key = model.symbol(callee);
    if (!map || !key || model.mutated.has(key)) return;
    value = property(map, callee.name.text);
  } else if (ts.isIdentifier(callee)) value = constant(model, callee);
  if (!value) return;
  if (!ts.isCallExpression(node)) {
    const path = literal(value);
    return path && /^\/(?!\/)[\w./-]{1,319}$/.test(path) ? path : undefined;
  }
  if (
    !ts.isArrowFunction(value) ||
    !ts.isTemplateExpression(value.body) ||
    value.modifiers?.length ||
    value.parameters.length !== node.arguments.length ||
    value.parameters.length > 6 ||
    node.arguments.some(ts.isSpreadElement)
  )
    return;
  const params = new Set<ts.Symbol>();
  for (const param of value.parameters) {
    if (!ts.isIdentifier(param.name) || param.initializer || param.dotDotDotToken) return;
    const symbol = model.symbol(param.name);
    if (!symbol) return;
    params.add(symbol);
  }
  let result = value.body.head.text;
  if (!/^\/(?!\/)[\w./-]*$/.test(result) || value.body.templateSpans.length > 6) return;
  for (const span of value.body.templateSpans) {
    const id = span.expression;
    if (
      !ts.isIdentifier(id) ||
      !/^[A-Za-z_]\w{0,63}$/.test(id.text) ||
      !/^[\w./-]*$/.test(span.literal.text)
    )
      return;
    const symbol = model.symbol(id);
    if (!symbol || !params.has(symbol)) return;
    result += '$' + '{' + id.text + '}' + span.literal.text;
  }
  return result.length <= 320 ? result : undefined;
}

/** A named handler saved from react-hook-form, including destructuring aliases. */
export function savedSubmit(model: SemanticModel, handler: ts.Node) {
  const init = constant(model, handler);
  if (!init || !ts.isCallExpression(init)) return;
  const callee = init.expression;
  let form: ts.Node | undefined;
  if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'handleSubmit')
    form = constant(model, callee.expression);
  else if (ts.isIdentifier(callee)) {
    const symbol = model.symbol(callee);
    const binding = symbol?.valueDeclaration;
    if (
      !symbol ||
      model.mutated.has(symbol) ||
      !binding ||
      !ts.isBindingElement(binding) ||
      !ts.isObjectBindingPattern(binding.parent) ||
      (binding.propertyName ?? binding.name).getText() !== 'handleSubmit'
    )
      return;
    const decl = binding.parent.parent;
    if (ts.isVariableDeclaration(decl) && model.constant(decl)) form = decl.initializer;
  }
  if (!form || !ts.isCallExpression(form)) return;
  const origin = model.external(form.expression);
  if (origin?.module === 'react-hook-form' && (origin.member ?? origin.name) === 'useForm')
    return init.arguments[0];
}

/** A class instance forwarding the original path to a constructor-created Axios client. */
export function forwardedAxios(model: SemanticModel, call: ts.CallExpression) {
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee) || !call.arguments[0]) return;
  const verb = callee.name.text;
  if (!/^(get|post|put|patch|delete|head|options)$/.test(verb)) return;
  const methodSymbol = model.symbol(callee);
  if (!methodSymbol || model.mutated.has(methodSymbol)) return;
  const instance = constant(model, callee.expression);
  if (!instance || !ts.isNewExpression(instance)) return;
  const symbol = model.symbol(instance.expression);
  const cls = symbol && model.canonical(symbol).valueDeclaration;
  if (!cls || !ts.isClassDeclaration(cls) || cls.heritageClauses || cls.members.length > 64) return;
  const method = cls.members.find(
    (m) => ts.isMethodDeclaration(m) && ts.isIdentifier(m.name) && m.name.text === verb,
  );
  if (
    !method ||
    !ts.isMethodDeclaration(method) ||
    method.body?.statements.length !== 1 ||
    method.modifiers?.length ||
    methodSymbol.valueDeclaration !== method
  )
    return;
  const first = method.parameters[0];
  const statement = method.body.statements[0];
  if (
    !first ||
    first.dotDotDotToken ||
    !ts.isIdentifier(first.name) ||
    !statement ||
    !ts.isReturnStatement(statement)
  )
    return;
  const inner = statement.expression;
  if (
    !inner ||
    !ts.isCallExpression(inner) ||
    !ts.isPropertyAccessExpression(inner.expression) ||
    inner.expression.name.text !== verb
  )
    return;
  const path = inner.arguments[0],
    field = inner.expression.expression;
  if (
    !path ||
    !ts.isIdentifier(path) ||
    !model.symbol(first.name) ||
    model.symbol(first.name) !== model.symbol(path) ||
    !ts.isPropertyAccessExpression(field) ||
    field.expression.kind !== ts.SyntaxKind.ThisKeyword
  )
    return;
  const ctor = cls.members.find(ts.isConstructorDeclaration);
  if (!ctor?.body || ctor.body.statements.length > 64) return;
  const last = ctor.body.statements.at(-1);
  if (!last || !ts.isExpressionStatement(last)) return;
  const assign = last.expression;
  if (
    !ts.isBinaryExpression(assign) ||
    assign.operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
    !ts.isPropertyAccessExpression(assign.left) ||
    assign.left.expression.kind !== ts.SyntaxKind.ThisKeyword ||
    assign.left.name.text !== field.name.text
  )
    return;
  const fieldSymbol = model.symbol(field);
  if (!fieldSymbol || model.soleAssignment.get(fieldSymbol) !== assign) return;
  const init = constant(model, assign.right);
  if (!init || !ts.isCallExpression(init)) return;
  const factory = model.external(init.expression);
  if (factory?.module !== 'axios' || factory.name !== 'default' || factory.member !== 'create')
    return;
  const source = model.symbol(unwrap(assign.right));
  return {
    path: call.arguments[0],
    method: verb.toUpperCase(),
    keys: [...(source ? [model.canonical(source)] : []), fieldSymbol],
    options: init.arguments[0],
  };
}

export function queryMutation(model: SemanticModel, call: ts.CallExpression) {
  const origin = model.external(call.expression);
  return (
    !!origin &&
    (origin.member ?? origin.name) === 'useMutation' &&
    /^(?:@tanstack\/react-query|react-query)$/.test(origin.module)
  );
}

/** Follow up to four unambiguous local wrapper layers. Only mutationFn survives the forwarding proof.
 * Success and error callbacks may be intercepted by the wrapper. */
export function forwardsMutation(
  model: SemanticModel,
  call: ts.CallExpression,
  depth = 0,
): boolean {
  if (depth >= 4) return false;
  model.budget.check();
  const target = model.target(call.expression);
  if (target?.confidence !== 'VERIFIED') return false;
  const fn = target.fn,
    param = fn.parameters[0];
  if (
    !param ||
    !ts.isIdentifier(param.name) ||
    param.dotDotDotToken ||
    !fn.body ||
    fn.asteriskToken ||
    fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
  )
    return false;
  const single = ts.isBlock(fn.body)
    ? fn.body.statements.length === 1 && fn.body.statements[0]
    : null;
  const resultCall = single && ts.isReturnStatement(single) ? single.expression : fn.body;
  if (resultCall && ts.isCallExpression(resultCall)) {
    const first = resultCall.arguments[0];
    return (
      !!first &&
      ts.isIdentifier(first) &&
      !!model.symbol(param.name) &&
      model.symbol(first) === model.symbol(param.name) &&
      (queryMutation(model, resultCall) || forwardsMutation(model, resultCall, depth + 1))
    );
  }
  if (!ts.isBlock(fn.body)) return false;
  const statements = fn.body.statements;
  if (statements.length !== 2) return false;
  const [setup, result] = statements;
  if (
    !setup ||
    !ts.isVariableStatement(setup) ||
    setup.declarationList.declarations.length !== 1 ||
    !result ||
    !ts.isReturnStatement(result) ||
    !result.expression ||
    !ts.isCallExpression(result.expression) ||
    !(
      queryMutation(model, result.expression) ||
      forwardsMutation(model, result.expression, depth + 1)
    )
  )
    return false;
  const decl = setup.declarationList.declarations[0];
  if (
    !decl ||
    !model.constant(decl) ||
    !decl.initializer ||
    !ts.isIdentifier(decl.initializer) ||
    !model.symbol(param.name) ||
    model.symbol(decl.initializer) !== model.symbol(param.name) ||
    !ts.isObjectBindingPattern(decl.name) ||
    decl.name.elements.length > 32
  )
    return false;
  const rest = decl.name.elements.at(-1);
  if (!rest?.dotDotDotToken || !ts.isIdentifier(rest.name) || !model.symbol(rest.name))
    return false;
  for (const binding of decl.name.elements) {
    const name = binding.propertyName ?? binding.name;
    if (!ts.isIdentifier(name) || name.text === 'mutationFn') return false;
  }
  const options = result.expression.arguments[0];
  if (!options || !ts.isObjectLiteralExpression(options) || options.properties.length > 32)
    return false;
  const [spread, ...overrides] = options.properties;
  return (
    !!spread &&
    ts.isSpreadAssignment(spread) &&
    ts.isIdentifier(spread.expression) &&
    model.symbol(spread.expression) === model.symbol(rest.name) &&
    overrides.every(
      (p) => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text !== 'mutationFn',
    )
  );
}
