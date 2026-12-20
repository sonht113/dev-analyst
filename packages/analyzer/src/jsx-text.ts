import ts from 'typescript';
import type { SourceReference } from '@devanalyst/core';
import type { SourceInspectionOrigin } from './source-inspection.js';
/** Compatibility alias for the React JSX extractor. */
export type JSXInspectionOrigin = SourceInspectionOrigin;
const maxVariants = 8;
/** Static text only, including conditionals whose branches are all literals. Other expressions, custom components, controls and private ancestors fail closed. */
export function inspectJSXText(
  node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  ast: ts.SourceFile,
  siteId: string,
  source: (node: ts.Node) => SourceReference,
): JSXInspectionOrigin {
  function excluded(opening: ts.JsxOpeningLikeElement): boolean {
    const tag = opening.tagName.getText(ast);
    return (
      /^(?:input|textarea|select|option|script|style|template|noscript)$/.test(tag) ||
      opening.attributes.properties.some(
        (property) =>
          ts.isJsxAttribute(property) &&
          ['data-private', 'data-devanalyst-private', 'contentEditable'].includes(
            property.name.getText(ast),
          ),
      )
    );
  }
  for (let parent: ts.Node | undefined = node; parent; parent = parent.parent) {
    if (
      ((ts.isJsxOpeningElement(parent) || ts.isJsxSelfClosingElement(parent)) &&
        excluded(parent)) ||
      (ts.isJsxElement(parent) && excluded(parent.openingElement))
    )
      return { siteId, private: true, literal: null };
  }
  /** Alternative fragment lists: one per combination of conditional branches. */
  let alternatives: string[][] = [[]];
  let count = 0,
    valid = true;
  function append(choices: readonly string[]): void {
    const unique = [...new Set(choices)];
    if (alternatives.length * unique.length > maxVariants) {
      valid = false;
      return;
    }
    alternatives = alternatives.flatMap((fragments) =>
      unique.map((choice) => [...fragments, choice]),
    );
  }
  /** Texts an expression can render when every branch is a literal; otherwise null. */
  function choicesOf(expression: ts.Expression): string[] | null {
    if (++count > 100) return null;
    if (ts.isParenthesizedExpression(expression)) return choicesOf(expression.expression);
    if (ts.isStringLiteralLike(expression)) return [expression.text];
    if (
      expression.kind === ts.SyntaxKind.NullKeyword ||
      (ts.isIdentifier(expression) && expression.text === 'undefined')
    )
      return [''];
    if (ts.isConditionalExpression(expression)) {
      const whenTrue = choicesOf(expression.whenTrue),
        whenFalse = choicesOf(expression.whenFalse);
      return whenTrue && whenFalse ? [...whenTrue, ...whenFalse] : null;
    }
    if (
      ts.isBinaryExpression(expression) &&
      expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
    ) {
      // A falsy left side renders nothing or a runtime value, which never matches a source text.
      const right = choicesOf(expression.right);
      return right ? ['', ...right] : null;
    }
    return null;
  }
  function decode(text: string): string {
    return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_all, name: string) => {
      const known: Record<string, string> = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'",
        nbsp: ' ',
      };
      if (!name.startsWith('#')) return known[name.toLowerCase()] ?? '';
      const code = name.toLowerCase().startsWith('#x')
        ? parseInt(name.slice(2), 16)
        : parseInt(name.slice(1), 10);
      return code >= 32 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : '';
    });
  }
  function visit(child: ts.Node): void {
    if (++count > 100) {
      valid = false;
      return;
    }
    if (ts.isJsxText(child)) {
      append([decode(child.getText(ast))]);
      return;
    }
    if (ts.isJsxExpression(child)) {
      if (!child.expression) return;
      const choices = choicesOf(child.expression);
      if (choices) append(choices);
      else valid = false;
      return;
    }
    if (ts.isJsxElement(child)) {
      if (
        excluded(child.openingElement) ||
        !/^[a-z][a-zA-Z0-9]*$/.test(child.openingElement.tagName.getText(ast))
      ) {
        valid = false;
        return;
      }
      child.children.forEach(visit);
      return;
    }
    if (ts.isJsxSelfClosingElement(child)) {
      valid = false;
      return;
    }
    valid = false;
  }
  const subject = ts.isJsxOpeningElement(node) ? node.parent : node;
  if (ts.isJsxElement(subject)) subject.children.forEach(visit);
  const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
  let texts = [
    ...new Set(alternatives.map((fragments) => fragments.map(normalize).filter(Boolean).join(' '))),
  ];
  if (texts.every((text) => !text))
    for (const name of ['aria-label', 'alt', 'title']) {
      const property = node.attributes.properties.find(
        (property) => ts.isJsxAttribute(property) && property.name.getText(ast) === name,
      );
      if (
        property &&
        ts.isJsxAttribute(property) &&
        property.initializer &&
        ts.isStringLiteral(property.initializer)
      ) {
        texts = [normalize(property.initializer.text)];
        break;
      }
    }
  texts = texts.filter((text) => text.length > 0 && text.length <= 500);
  const code = subject.getText(ast);
  const usable = valid && texts.length > 0 && code.length <= 2048;
  const [only] = texts;
  return {
    siteId,
    private: false,
    literal:
      usable && alternatives.length === 1 && only
        ? { text: only, evidence: { source: source(subject), code } }
        : null,
    ...(usable && alternatives.length > 1
      ? { variants: { texts, evidence: { source: source(subject), code } } }
      : {}),
  };
}
