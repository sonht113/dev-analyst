import ts from 'typescript';

export interface Mutant {
  id: string;
  line: number;
  before: string;
  after: string;
  /** The complete changed module. It is only ever held in memory. */
  code: string;
}
export interface MutationPlan {
  mutants: Mutant[];
  omitted: number;
}

const maxMutants = 12;
const operators = new Map<ts.SyntaxKind, string>([
  [ts.SyntaxKind.EqualsEqualsEqualsToken, '!=='],
  [ts.SyntaxKind.ExclamationEqualsEqualsToken, '==='],
  [ts.SyntaxKind.EqualsEqualsToken, '!='],
  [ts.SyntaxKind.ExclamationEqualsToken, '=='],
  [ts.SyntaxKind.LessThanToken, '<='],
  [ts.SyntaxKind.LessThanEqualsToken, '<'],
  [ts.SyntaxKind.GreaterThanToken, '>='],
  [ts.SyntaxKind.GreaterThanEqualsToken, '>'],
  [ts.SyntaxKind.AmpersandAmpersandToken, '||'],
  [ts.SyntaxKind.BarBarToken, '&&'],
  [ts.SyntaxKind.PlusToken, '-'],
  [ts.SyntaxKind.MinusToken, '+'],
  [ts.SyntaxKind.AsteriskToken, '/'],
  [ts.SyntaxKind.SlashToken, '*'],
]);
const predicates = new Set(['filter', 'some', 'every', 'find']);

function isText(node: ts.Expression): boolean {
  return (
    ts.isStringLiteralLike(node) ||
    ts.isTemplateExpression(node) ||
    (ts.isBinaryExpression(node) && (isText(node.left) || isText(node.right)))
  );
}
function clip(text: string) {
  const line = text.replace(/\s+/g, ' ');
  return line.length > 100 ? line.slice(0, 99) + '…' : line;
}
function parses(code: string, fileName: string) {
  return !ts.transpileModule(code, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).diagnostics?.length;
}

/** Plan small faults in one exported function and the same-file helpers it uses. */
export function planMutants(source: string, file: string, name: string): MutationPlan {
  const ast = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const declarations = new Map<string, ts.Node>();
  for (const statement of ast.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body)
      declarations.set(statement.name.text, statement.body);
    if (ts.isVariableStatement(statement))
      for (const { name: id, initializer } of statement.declarationList.declarations)
        if (
          ts.isIdentifier(id) &&
          initializer &&
          (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
        )
          declarations.set(id.text, initializer.body);
  }
  const mutants: Mutant[] = [];
  let omitted = 0;
  const queue = [name];
  function propose(at: ts.Node, start: number, end: number, text: string, context: ts.Node) {
    const code = source.slice(0, start) + text + source.slice(end);
    if (!parses(code, file)) return;
    if (mutants.length >= maxMutants) {
      omitted++;
      return;
    }
    const from = context.getStart(ast);
    mutants.push({
      id: 'X' + (mutants.length + 1),
      line: ast.getLineAndCharacterOfPosition(at.getStart(ast)).line + 1,
      before: clip(context.getText(ast)),
      after: clip(source.slice(from, start) + text + source.slice(end, context.end)),
      code,
    });
  }
  function replace(node: ts.Node, text: string, context: ts.Node = node) {
    propose(node, node.getStart(ast), node.end, text, context);
  }
  function visit(node: ts.Node) {
    if (ts.isTypeNode(node)) return;
    if (ts.isBinaryExpression(node)) {
      const { kind } = node.operatorToken;
      const next = operators.get(kind);
      // Subtracting text always fails. That says nothing about the test.
      if (next && !(kind === ts.SyntaxKind.PlusToken && isText(node)))
        replace(node.operatorToken, next, node);
    } else if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === ts.SyntaxKind.ExclamationToken
    ) {
      replace(node, node.operand.getText(ast));
    } else if (ts.isIfStatement(node)) {
      replace(node.expression, 'false');
    } else if (
      node.kind === ts.SyntaxKind.TrueKeyword ||
      node.kind === ts.SyntaxKind.FalseKeyword
    ) {
      replace(node, node.kind === ts.SyntaxKind.TrueKeyword ? 'false' : 'true');
    } else if (ts.isCallExpression(node)) {
      const [callback] = node.arguments;
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        predicates.has(node.expression.name.text) &&
        callback &&
        ts.isArrowFunction(callback) &&
        !ts.isBlock(callback.body) &&
        callback.body.kind !== ts.SyntaxKind.TrueKeyword
      )
        replace(callback.body, 'true', callback);
      for (const used of [node.expression, ...node.arguments])
        if (ts.isIdentifier(used) && declarations.has(used.text) && !queue.includes(used.text))
          queue.push(used.text);
    }
    ts.forEachChild(node, visit);
  }
  for (const item of queue) {
    const body = declarations.get(item);
    if (body) visit(body);
  }
  return { mutants, omitted };
}
