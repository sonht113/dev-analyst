/** Syntax colors for short source excerpts. Text is only split into spans, never changed. */
export type TokenKind =
  | 'comment'
  | 'string'
  | 'tag'
  | 'number'
  | 'keyword'
  | 'constant'
  | 'function'
  | 'type'
  | 'property'
  | 'variable'
  | 'operator'
  | 'plain';
export interface Token {
  readonly kind: TokenKind;
  readonly text: string;
}
const keywords = new Set(
  'as async await break case catch class const continue declare default delete do else enum export extends finally for function if implements import in instanceof interface let new of readonly return satisfies static switch throw try type typeof var void while yield'.split(
    ' ',
  ),
);
const primitives = new Set([
  'boolean',
  'bigint',
  'number',
  'string',
  'symbol',
  'never',
  'unknown',
  'any',
  'object',
]);
const constants = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'this']);
/** Excerpts may start or end anywhere, so an unclosed quote stays plain instead of running on. */
const pattern =
  /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<string>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(?<template>`(?:[^`\\]|\\[\s\S])*`)|(?<tag>(?<![\w$)\]])<\/?[A-Za-z][\w.]*|\/>)|(?<number>\b\d[\d_.]*\b)|(?<word>[A-Za-z_$][\w$]*)|(?<operator>>(?=<)|\.{3}|\?\.|[-+*/%&|^~!?:=<>]+)/g;

function wordKind(word: string, before: string, after: string): TokenKind {
  const called = /^\s*\(|^<[\w$]/.test(after),
    member = before.endsWith('.') && !before.endsWith('...');
  // `promise.catch()` and `map.delete()` are calls, not keywords.
  if (member) return called ? 'function' : 'property';
  // Attribute names such as type and default can also be language keywords.
  if (/^=[{"']/.test(after)) return 'property';
  if (keywords.has(word)) return 'keyword';
  if (constants.has(word)) return 'constant';
  if (called) return 'function';
  if (primitives.has(word)) return 'type';
  return /^[A-Z]/.test(word) ? 'type' : 'variable';
}
export function tokenize(code: string): Token[] {
  const tokens: Token[] = [];
  const add = (kind: TokenKind, text: string): void => {
    const last = tokens.at(-1);
    if (!text) return;
    if (last?.kind === kind) tokens[tokens.length - 1] = { kind, text: last.text + text };
    else tokens.push({ kind, text });
  };
  let end = 0;
  for (const match of code.matchAll(pattern)) {
    const text = match[0],
      groups = match.groups ?? {};
    add('plain', code.slice(end, match.index));
    end = match.index + text.length;
    if (groups['comment']) add('comment', text);
    else if (groups['string']) add('string', text);
    else if (groups['template'])
      // Values inside a template read as code; nested templates stay part of the string.
      for (const part of text.split(/(\$\{[^{}`]*\})/))
        if (part.startsWith('${') && part.endsWith('}')) {
          add('plain', '${');
          for (const inner of tokenize(part.slice(2, -1))) add(inner.kind, inner.text);
          add('plain', '}');
        } else add('string', part);
    else if (groups['tag']) add('tag', text);
    else if (groups['number']) add('number', text);
    else if (groups['operator']) add('operator', text);
    else
      add(
        wordKind(
          text,
          code.slice(Math.max(0, match.index - 3), match.index),
          code.slice(end, end + 8),
        ),
        text,
      );
  }
  add('plain', code.slice(end));
  return tokens;
}
