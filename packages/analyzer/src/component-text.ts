import ts from 'typescript';
import { createHash } from 'node:crypto';
import { isFunction, textOf, unwrap } from './syntax.js';

/** Kana or ideographs. Decorative full-width punctuation alone is not Japanese text. */
const japanese = /[぀-ヿ㐀-䶿一-鿿ｦ-ﾟ]/;
export const isJapanese = (text: string): boolean => japanese.test(text);
export const textDigest = (text: string): string => createHash('sha256').update(text).digest('hex');

export interface SourceText {
  readonly text: string;
  readonly node: ts.Node;
}
function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, name: string) => {
    const known: Record<string, string> = {
      amp: '&',
      lt: '<',
      gt: '>',
      quot: '"',
      apos: "'",
      nbsp: ' ',
    };
    if (!name.startsWith('#')) return known[name.toLowerCase()] ?? all;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code >= 32 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code)
      : '';
  });
}
/** JSX drops line breaks and the indentation around them, but keeps spaces within one line. */
function jsxText(node: ts.JsxText): string {
  const lines = decode(node.text).split(/\r?\n/);
  return lines
    .map((line, index) =>
      line
        .replace(/[ \t]+/g, ' ')
        .replace(index ? /^ +/ : /^$/, '')
        .replace(index < lines.length - 1 ? / +$/ : /^$/, ''),
    )
    .filter(Boolean)
    .join(' ');
}
/** A runtime value inside a text keeps only its source name, never a value. */
export function placeholder(expression: ts.Node): string {
  let node = unwrap(expression);
  while (ts.isCallExpression(node) && node.arguments[0]) node = unwrap(node.arguments[0]);
  const name = ts.isIdentifier(node)
    ? node.text
    : ts.isPropertyAccessExpression(node)
      ? node.name.text
      : '…';
  return `{${name.length <= 24 ? name : '…'}}`;
}
const isString = (node: ts.Node): node is ts.StringLiteralLike => ts.isStringLiteralLike(node);

/** `'注文: ' + order.id` reads as one text for a person, so it stays one text here. */
function concatenation(node: ts.Node): string | null {
  const parts: string[] = [];
  let literal = false;
  const add = (value: ts.Node): void => {
    value = unwrap(value);
    if (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      add(value.left);
      add(value.right);
    } else if (isString(value)) {
      literal = true;
      parts.push(value.text);
    } else parts.push(placeholder(value));
  };
  add(node);
  return literal ? parts.join('') : null;
}
function template(node: ts.TemplateExpression): string {
  return (
    node.head.text +
    node.templateSpans.map((span) => placeholder(span.expression) + span.literal.text).join('')
  );
}
export function attributeName(attribute: ts.JsxAttribute): string {
  return attribute.name.getText(attribute.getSourceFile());
}
export function isPrivateElement(node: ts.Node): boolean {
  const opening = ts.isJsxElement(node) ? node.openingElement : node;
  if (!ts.isJsxOpeningElement(opening) && !ts.isJsxSelfClosingElement(opening)) return false;
  return opening.attributes.properties.some((attribute) => {
    if (!ts.isJsxAttribute(attribute)) return false;
    const name = attributeName(attribute);
    return (
      ['data-private', 'data-devanalyst-private', 'contentEditable'].includes(name) ||
      (name === 'type' &&
        !!attribute.initializer &&
        isString(attribute.initializer) &&
        attribute.initializer.text === 'password')
    );
  });
}
function hasJsx(node: ts.Node): boolean {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node))
    return true;
  return ts.forEachChild(node, (child) => hasJsx(child) || undefined) ?? false;
}
/** Texts of one JSX parent: adjacent text and simple expressions form one readable run. */
function runs(children: readonly ts.JsxChild[], owner: ts.Node): SourceText[] {
  const result: SourceText[] = [];
  let text = '',
    anchor: ts.Node | null = null;
  const flush = () => {
    const value = text.replace(/\s+/g, ' ').trim();
    if (value) result.push({ text: value, node: anchor ?? owner });
    text = '';
    anchor = null;
  };
  for (const child of children) {
    if (ts.isJsxText(child)) {
      const value = jsxText(child);
      if (value.trim()) anchor ??= child;
      text += value;
    } else if (ts.isJsxExpression(child)) {
      if (!child.expression) continue;
      const expression = unwrap(child.expression);
      if (isString(expression)) text += expression.text;
      else if (hasJsx(expression)) flush();
      else text += placeholder(expression);
    } else flush();
  }
  flush();
  return result;
}
const equality = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);
function displayable(node: ts.Node): boolean {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isBinaryExpression(parent) && equality.has(parent.operatorToken.kind)) return false;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return false;
  if (ts.isElementAccessExpression(parent) || ts.isCaseClause(parent)) return false;
  if (ts.isJsxAttribute(parent))
    return !/^(?:key|id|href|src|className|name|type|data-.*)$/.test(attributeName(parent));
  return true;
}
/**
 * Japanese texts written in source below `root`. `skip` stops at nested components, and functions
 * are entered only when `functions` allows it, so data builders are never read as UI text.
 */
export function sourceTexts(
  root: ts.Node,
  options: {
    readonly check: () => void;
    readonly skip?: (node: ts.Node) => boolean;
    readonly functions?: boolean;
    readonly limit?: number;
  },
): SourceText[] {
  const found = new Map<string, SourceText>();
  const limit = options.limit ?? 200;
  const add = (text: string, node: ts.Node) => {
    const value = text.replace(/\s+/g, ' ').trim();
    if (isJapanese(value) && value.length <= 500 && found.size < limit && !found.has(value))
      found.set(value, { text: value, node });
  };
  const visit = (node: ts.Node): void => {
    options.check();
    if (found.size >= limit || ts.isTypeNode(node) || isPrivateElement(node)) return;
    if (node !== root && options.skip?.(node)) return;
    if (node !== root && options.functions === false && isFunction(node)) return;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isCallExpression(node) && /^console\./.test(textOf(node.expression))) return;
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      if (ts.isJsxElement(node)) visit(node.openingElement);
      for (const run of runs(node.children, node)) add(run.text, run.node);
      for (const child of node.children) {
        if (ts.isJsxText(child)) continue;
        // A lone string literal was already part of the surrounding run.
        if (ts.isJsxExpression(child) && child.expression && isString(unwrap(child.expression)))
          continue;
        visit(child);
      }
      return;
    }
    if (isString(node)) {
      if (displayable(node)) add(node.text, node);
      return;
    }
    if (ts.isTemplateExpression(node)) {
      if (displayable(node)) add(template(node), node);
      for (const span of node.templateSpans) visit(span.expression);
      return;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const text = concatenation(node);
      if (text !== null && isJapanese(text)) {
        if (displayable(node)) add(text, node);
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return [...found.values()];
}
/** Short human label of one JSX element: its accessible label or its first own text. */
export function elementLabel(
  opening: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
): string | null {
  if (isPrivateElement(opening)) return null;
  const named = (name: string): string | null => {
    for (const attribute of opening.attributes.properties) {
      if (!ts.isJsxAttribute(attribute) || attributeName(attribute) !== name) continue;
      const value =
        attribute.initializer && ts.isJsxExpression(attribute.initializer)
          ? attribute.initializer.expression
          : attribute.initializer;
      if (!value) return null;
      const node = unwrap(value);
      if (isString(node)) return node.text;
      if (ts.isTemplateExpression(node)) return template(node);
      return concatenation(node);
    }
    return null;
  };
  const own = (node: ts.JsxChild | ts.JsxElement, depth: number): string | null => {
    if (!ts.isJsxElement(node) || depth > 3 || isPrivateElement(node)) return null;
    const run = runs(node.children, node).find((item) =>
      /[\p{L}\p{N}]/u.test(item.text.replace(/\{[^}]*\}/g, '')),
    );
    if (run) return run.text;
    for (const child of node.children) {
      const text = own(child, depth + 1);
      if (text) return text;
    }
    return null;
  };
  // Conditional strings such as `busy ? '保存中' : '保存'` still name the control.
  const conditional = (node: ts.JsxElement): string | null => {
    for (const child of node.children) {
      if (!ts.isJsxExpression(child) || !child.expression) continue;
      const expression = unwrap(child.expression);
      if (!ts.isConditionalExpression(expression)) continue;
      const value = [expression.whenFalse, expression.whenTrue].map(unwrap).find(isString);
      if (value) return value.text;
    }
    return null;
  };
  const tag = opening.tagName.getText(opening.getSourceFile());
  // Containers hold many texts; naming one after its first text would mislead.
  const container =
    /^(?:div|form|section|main|aside|article|nav|header|footer|ul|ol|table|tbody|tr|fieldset|dialog)$/.test(
      tag,
    );
  const element = ts.isJsxOpeningElement(opening) && !container ? opening.parent : null;
  let field: ts.Node | undefined = /^(?:input|select|textarea)$/.test(tag)
    ? opening.parent
    : undefined;
  while (field && !(ts.isJsxElement(field) && field.openingElement.tagName.getText() === 'label'))
    field = isFunction(field) ? undefined : field.parent;
  const text =
    named('aria-label') ??
    (element ? (conditional(element) ?? own(element, 0)) : null) ??
    (field && ts.isJsxElement(field) ? own(field, 0) : null) ??
    named('placeholder') ??
    named('title') ??
    named('alt');
  const value = text?.replace(/\s+/g, ' ').trim();
  return value ? (value.length > 80 ? value.slice(0, 79) + '…' : value) : null;
}
