import ts from 'typescript';
import type { TestShape } from '@devanalyst/core';
import type { AnalysisBudget } from './analysis-options.js';
import { unwrap } from './syntax.js';

export type Scalar = number | string | boolean | null;
export type Data = Scalar | Data[] | { [key: string]: Data };
export function safeName(name: string) {
  return (
    /^[a-zA-Z_$][\w$]{0,63}$/.test(name) &&
    !/password|passwd|secret|token|authorization|credential|api_?key|private_?key|__proto__|^constructor$|^prototype$/i.test(
      name,
    )
  );
}
export function safeText(text: string) {
  return (
    text.length <= 160 &&
    !/\p{Cc}|@|:\/\/|bearer\s|password|passwd|secret|token|credential|[A-Za-z0-9+/=_-]{32,}/iu.test(
      text,
    )
  );
}
export function declaration(checker: ts.TypeChecker, node: ts.Node) {
  const ref = checker.getSymbolAtLocation(node);
  const symbol = ref && ref.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(ref) : ref;
  const decl = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
  return decl && ts.isVariableDeclaration(decl) && decl.initializer
    ? unwrap(decl.initializer)
    : decl;
}
export function literal(node: ts.Node): Scalar | undefined {
  if (ts.isStringLiteralLike(node) && safeText(node.text)) return node.text;
  if (ts.isNumericLiteral(node) && Number.isFinite(Number(node.text))) return Number(node.text);
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  )
    return -Number(node.operand.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
}
export function shapeReader(checker: ts.TypeChecker, budget: AnalysisBudget) {
  let count = 0;
  function read(node: ts.TypeNode | undefined, depth = 0): TestShape | undefined {
    budget.check();
    if (!node || depth > 8 || ++count > 80) return;
    if (ts.isTypeOperatorNode(node) || ts.isParenthesizedTypeNode(node))
      return read(node.type, depth + 1);
    if (ts.isArrayTypeNode(node)) {
      const item = read(node.elementType, depth + 1);
      return item ? { kind: 'array', item } : undefined;
    }
    if (node.kind === ts.SyntaxKind.NumberKeyword) return { kind: 'number' };
    if (node.kind === ts.SyntaxKind.BooleanKeyword) return { kind: 'boolean' };
    if (node.kind === ts.SyntaxKind.StringKeyword) return { kind: 'string' };
    if (ts.isLiteralTypeNode(node) || ts.isUnionTypeNode(node)) {
      const values: Scalar[] = [];
      for (const part of ts.isUnionTypeNode(node) ? node.types : [node]) {
        const value = ts.isLiteralTypeNode(part) ? literal(part.literal) : undefined;
        if (value === undefined || values.length >= 16) return;
        values.push(value);
      }
      return { kind: 'enum', values };
    }
    const decl = ts.isTypeReferenceNode(node) ? declaration(checker, node.typeName) : node;
    if (!decl) return;
    if (ts.isTypeAliasDeclaration(decl)) return read(decl.type, depth + 1);
    if (!ts.isInterfaceDeclaration(decl) && !ts.isTypeLiteralNode(decl)) return;
    const fields: Record<string, TestShape> = {};
    for (const field of decl.members) {
      if (
        !ts.isPropertySignature(field) ||
        !ts.isIdentifier(field.name) ||
        !safeName(field.name.text)
      )
        return;
      const shape = read(field.type, depth + 1);
      if (!shape) return;
      fields[field.name.text] = shape;
    }
    return { kind: 'record', fields };
  }
  return read;
}

export function callable(
  node: ts.Node,
): node is ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression {
  return (
    ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)
  );
}
function operation(op: string, a: Data, b: Data): Scalar | undefined {
  // JSON fixtures preserve values, never object identity.
  if ((a !== null && typeof a === 'object') || (b !== null && typeof b === 'object')) return;
  if (op === '===') return a === b;
  if (op === '!==') return a !== b;
  if (typeof a === 'string' && typeof b === 'string' && op === '+' && safeText(a + b)) return a + b;
  if (typeof a !== 'number' || typeof b !== 'number') return;
  switch (op) {
    case '>':
      return a > b;
    case '>=':
      return a >= b;
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return a / b;
    case '%':
      return a % b;
  }
}

// Only model the listed syntax over synthetic data. Unknown nodes stop inference.
export function inferValue(
  checker: ts.TypeChecker,
  root: ts.Node,
  args: Data[],
  budget: AnalysisBudget,
): Data | undefined {
  type Env = Map<string, Data>;
  let steps = 0;
  const stop = Symbol();
  function call(node: ts.Node, inputs: Data[], outer: Env, depth: number): Data {
    const fn = ts.isIdentifier(node) ? declaration(checker, node) : node;
    if (!fn || !callable(fn) || !fn.body || depth > 10) throw stop;
    const env = new Map(ts.isIdentifier(node) ? [] : outer);
    for (const [i, p] of fn.parameters.entries()) {
      const input = inputs[i];
      if (!ts.isIdentifier(p.name) || input === undefined) throw stop;
      env.set(p.name.text, input);
    }
    const expr = (n: ts.Node) => read(unwrap(n), env, depth);
    function statement(n: ts.Node): Data | undefined {
      if (ts.isReturnStatement(n) && n.expression) return expr(n.expression);
      if (ts.isIfStatement(n)) {
        const branch = expr(n.expression) ? n.thenStatement : n.elseStatement;
        return branch ? statement(branch) : undefined;
      }
      if (ts.isBlock(n)) {
        for (const s of n.statements) {
          const result = statement(s);
          if (result !== undefined) return result;
        }
        return;
      }
      if (ts.isVariableStatement(n) && n.declarationList.flags & ts.NodeFlags.Const) {
        for (const decl of n.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name) || !decl.initializer || env.has(decl.name.text))
            throw stop;
          env.set(decl.name.text, expr(decl.initializer));
        }
        return;
      }
      throw stop;
    }
    const result = ts.isBlock(fn.body) ? statement(fn.body) : expr(fn.body);
    if (result === undefined) throw stop;
    return result;
  }
  function read(node: ts.Node, env: Env, depth: number): Data {
    if (++steps > 2048) throw stop;
    budget.check();
    const sub = (n: ts.Node): Data => read(unwrap(n), env, depth);
    const value = literal(node);
    if (value !== undefined) return value;
    if (ts.isAwaitExpression(node)) return sub(node.expression);
    if (ts.isArrayLiteralExpression(node) && node.elements.length <= 32)
      return node.elements.map(sub);
    if (ts.isObjectLiteralExpression(node) && node.properties.length <= 32) {
      const result: Record<string, Data> = {};
      for (const prop of node.properties) {
        if (
          !(ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) ||
          !ts.isIdentifier(prop.name) ||
          !safeName(prop.name.text) ||
          Object.hasOwn(result, prop.name.text)
        )
          throw stop;
        result[prop.name.text] = sub(ts.isPropertyAssignment(prop) ? prop.initializer : prop.name);
      }
      return result;
    }
    if (ts.isIdentifier(node)) {
      const item = env.get(node.text);
      if (item !== undefined) return item;
    }
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken)
      return !sub(node.operand);
    if (ts.isConditionalExpression(node))
      return sub(node.condition) ? sub(node.whenTrue) : sub(node.whenFalse);
    if (ts.isPropertyAccessExpression(node)) {
      const item = sub(node.expression),
        key = node.name.text;
      if (key === 'length' && (typeof item === 'string' || Array.isArray(item))) return item.length;
      if (item && typeof item === 'object' && !Array.isArray(item) && Object.hasOwn(item, key)) {
        const field = item[key];
        if (field !== undefined) return field;
      }
    }
    if (ts.isBinaryExpression(node)) {
      const a = sub(node.left),
        op = node.operatorToken.getText();
      if (op === '&&') return a && sub(node.right);
      if (op === '||') return a || sub(node.right);
      const result = operation(op, a, sub(node.right));
      if (result !== undefined && (typeof result !== 'number' || Number.isFinite(result)))
        return result;
    }
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression))
        return call(node.expression, node.arguments.map(sub), env, depth + 1);
      const fn = node.expression,
        callback = node.arguments[0];
      if (!ts.isPropertyAccessExpression(fn) || !callback) throw stop;
      const array = sub(fn.expression);
      if (!Array.isArray(array)) throw stop;
      const apply = (...values: Data[]) => call(callback, values, env, depth + 1);
      switch (fn.name.text) {
        case 'map':
          return array.map((v, i) => apply(v, i));
        case 'filter':
          return array.filter((v, i) => apply(v, i));
        case 'every':
          return array.every((v, i) => apply(v, i));
        case 'reduce':
          if (node.arguments[1])
            return array.reduce<Data>((acc, v, i) => apply(acc, v, i), sub(node.arguments[1]));
      }
    }
    throw stop;
  }
  try {
    const result = call(root, args, new Map(), 0);
    // Bound expansion before JSON serialization, including reused nested values.
    let left = 128;
    function bounded(v: Data, depth: number): boolean {
      return (
        --left >= 0 &&
        depth <= 8 &&
        (!v || typeof v !== 'object' || Object.values(v).every((item) => bounded(item, depth + 1)))
      );
    }
    if (bounded(result, 0) && JSON.stringify(result).length <= 1024) return result;
  } catch (error) {
    if (error !== stop) throw error;
  }
}
