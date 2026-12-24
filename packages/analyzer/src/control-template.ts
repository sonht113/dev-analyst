import ts from 'typescript';
import { unwrap } from './syntax.js';
import { isPrivateElement } from './component-text.js';

type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
function attr(node: Opening, name: string) {
  return node.attributes.properties.find(
    (a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === name,
  );
}
function staticType(node: Opening) {
  const type = attr(node, 'type');
  if (!type) return '';
  return type.initializer && ts.isStringLiteral(type.initializer)
    ? type.initializer.text
    : undefined;
}
// Both screen discovery and the on-demand worker must agree on the exported subject.
export function controlTemplate(node: ts.Node) {
  const statement =
    ts.isVariableDeclaration(node) && ts.isVariableDeclarationList(node.parent)
      ? node.parent.parent
      : node;
  if (
    !(ts.isFunctionDeclaration(statement) || ts.isVariableStatement(statement)) ||
    !ts.isSourceFile(statement.parent) ||
    !statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ||
    statement.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
  )
    return;
  const decl =
    ts.isVariableStatement(statement) &&
    statement.declarationList.declarations.length === 1 &&
    statement.declarationList.flags & ts.NodeFlags.Const
      ? statement.declarationList.declarations[0]
      : undefined;
  const fn = ts.isFunctionDeclaration(statement)
    ? statement
    : decl?.initializer && unwrap(decl.initializer);
  if (
    !fn ||
    !(ts.isFunctionDeclaration(fn) || ts.isArrowFunction(fn)) ||
    !fn.body ||
    fn.asteriskToken ||
    fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
  )
    return;
  const name = decl?.name ?? fn.name;
  if (!name || !ts.isIdentifier(name) || !/^[A-Z]/.test(name.text)) return;
  const returns = ts.isBlock(fn.body) ? fn.body.statements.filter(ts.isReturnStatement) : [];
  const exp = ts.isBlock(fn.body)
    ? returns.length === 1
      ? returns[0]?.expression
      : undefined
    : fn.body;
  if (!exp) return;
  const jsx = unwrap(exp);
  if (!ts.isJsxElement(jsx) || isPrivateElement(jsx)) return;
  const root = jsx.openingElement,
    tag = root.tagName.getText();
  if (
    tag === 'button' &&
    attr(root, 'disabled') &&
    (attr(root, 'onClick') || root.attributes.properties.some(ts.isJsxSpreadAttribute))
  ) {
    return { name, kind: 'button' as const };
  }
  if (tag !== 'form' && tag !== 'label') return;
  const children = jsx.children.filter(
    (child) => !ts.isJsxText(child) && !ts.isJsxExpression(child),
  );
  const first = children[0];
  if (children.length !== 1 || !first || isPrivateElement(first)) return;
  const control = ts.isJsxElement(first) ? first.openingElement : first;
  if (!ts.isJsxOpeningElement(control) && !ts.isJsxSelfClosingElement(control)) return;
  if ([root, control].some((el) => el.attributes.properties.some(ts.isJsxSpreadAttribute))) return;
  const param = fn.parameters[0]?.name;
  function forwarded(el: Opening, key: string) {
    const init = attr(el, key)?.initializer;
    if (!param || !init || !ts.isJsxExpression(init) || !init.expression) return false;
    const val = unwrap(init.expression);
    if (ts.isIdentifier(param))
      return (
        ts.isPropertyAccessExpression(val) &&
        ts.isIdentifier(val.expression) &&
        val.expression.text === param.text &&
        val.name.text === key
      );
    return (
      ts.isObjectBindingPattern(param) &&
      ts.isIdentifier(val) &&
      param.elements.some(
        (e) =>
          !e.dotDotDotToken &&
          ts.isIdentifier(e.name) &&
          e.name.text === val.text &&
          (e.propertyName ?? e.name).getText() === key,
      )
    );
  }
  if (!forwarded(control, 'disabled')) return;
  const type = staticType(control);
  if (
    tag === 'form' &&
    control.tagName.getText() === 'button' &&
    (type === '' || type === 'submit') &&
    forwarded(root, 'onSubmit') &&
    !attr(root, 'action') &&
    !attr(control, 'formAction')
  )
    return { name, kind: 'submit' as const };
  if (tag === 'label' && control.tagName.getText() === 'input' && forwarded(control, 'onChange')) {
    if (type === 'checkbox') return { name, kind: 'checkbox' as const };
    if (type === '' || type === 'text') return { name, kind: 'text' as const };
  }
  return;
}
