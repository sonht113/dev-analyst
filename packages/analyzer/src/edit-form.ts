import ts from 'typescript';
import { hasSyntaxErrors } from './instrumentation.js';

function componentInitializer(node: ts.Expression): boolean {
  return (
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node) ||
    (ts.isCallExpression(node) &&
      /^(?:React\.)?(?:memo|forwardRef)$/.test(node.expression.getText()) &&
      !!node.arguments[0] &&
      componentInitializer(node.arguments[0]))
  );
}

// Mapping records a function declaration or the variable declarator without "const".
function isComponent(statement: ts.Statement): boolean {
  if (ts.isFunctionDeclaration(statement))
    return (
      !!statement.body &&
      (statement.name
        ? /^[A-Z]/.test(statement.name.text)
        : !!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword))
    );
  if (ts.isExportAssignment(statement)) return componentInitializer(statement.expression);
  if (!ts.isExpressionStatement(statement)) return false;
  const expr = statement.expression;
  return (
    ts.isBinaryExpression(expr) &&
    expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isIdentifier(expr.left) &&
    /^[A-Z]/.test(expr.left.text) &&
    componentInitializer(expr.right)
  );
}

const commonAttributes = new Set([
  'key',
  'id',
  'className',
  'aria-label',
  'aria-describedby',
  'placeholder',
  'onChange',
  'onInput',
  'disabled',
  'required',
  'readOnly',
  'min',
  'max',
  'step',
  'minLength',
  'maxLength',
  'rows',
  'cols',
]);

function safeControl(node: ts.JsxOpeningLikeElement, tag: string): boolean {
  if (
    ts.isJsxOpeningElement(node) &&
    (tag === 'input' || (tag === 'textarea' && node.parent.children.length > 0))
  )
    return false;
  const seen = new Set<string>();
  let type = 'text';
  for (const attr of node.attributes.properties) {
    if (!ts.isJsxAttribute(attr)) return false;
    const name = attr.name.getText();
    if (seen.has(name)) return false;
    seen.add(name);
    const init = attr.initializer;
    const expression = init && ts.isJsxExpression(init) ? init.expression : undefined;
    if (name === 'type') {
      const literal = expression ?? init;
      if (
        tag !== 'input' ||
        !literal ||
        !ts.isStringLiteral(literal) ||
        !/^(text|search|number|checkbox|radio)$/.test(literal.text)
      )
        return false;
      type = literal.text;
    } else if (name === 'value') {
      if (tag === 'option' && init && ts.isStringLiteral(init)) continue;
      if (!expression || !ts.isIdentifier(expression)) return false;
    } else if (name === 'checked') {
      if (
        !expression ||
        !(
          ts.isIdentifier(expression) ||
          ts.isPropertyAccessExpression(expression) ||
          ts.isBinaryExpression(expression) ||
          ts.isCallExpression(expression) ||
          ts.isPrefixUnaryExpression(expression)
        )
      )
        return false;
    } else if (!commonAttributes.has(name)) return false;
  }
  return !seen.has('checked') || type === 'checkbox' || type === 'radio';
}

// Inspect only static JSX. Bindings are never evaluated or resolved to live form values.
export function isEditableFormWrapper(
  fragment: string,
  scope: 'target' | 'component' = 'target',
): boolean {
  if (fragment.length > 8192) return false;
  const file = ts.createSourceFile('edit.tsx', fragment, ts.ScriptTarget.Latest, true);
  const statement = file.statements[0];
  if (file.statements.length !== 1 || !statement || hasSyntaxErrors(file)) return false;
  const root =
    ts.isExpressionStatement(statement) && ts.isJsxElement(statement.expression)
      ? statement.expression.openingElement
      : undefined;
  if (root ? scope !== 'target' : !isComponent(statement)) return false;
  const controls = new Set<number>();
  function visit(node: ts.Node): boolean {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(file);
      if (/^(input|select|option|textarea)$/.test(tag)) {
        if (node === root || !safeControl(node, tag)) return false;
        controls.add(node.getStart(file));
      }
    }
    return !ts.forEachChild(node, (child) => !visit(child));
  }
  if (!visit(statement) || !controls.size) return false;
  // A tag inside a string, comment or unsupported JSX construct is not a verified control.
  for (const match of fragment.matchAll(/<\s*(?:input|select|option|textarea|script)\b/gi))
    if (!controls.has(match.index)) return false;
  return true;
}
