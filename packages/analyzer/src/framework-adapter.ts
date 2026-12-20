import ts from 'typescript';
import type { FrameworkCapabilities, FrameworkId } from '@devanalyst/core';
import { instrumentReactSource, type InstrumentationResult } from './instrumentation.js';

/** Pure source mapping contract. No DOM/runtime traversal, source I/O, or application evaluation. */
export interface FrameworkAdapter extends FrameworkCapabilities {
  accepts(file: string): boolean;
  instrument(code: string, file: string, runtimeUrl: string): InstrumentationResult;
}
const pagesDataExports = new Set([
  'getServerSideProps',
  'getStaticProps',
  'getStaticPaths',
  'getInitialProps',
]);
/**
 * Second check behind the bundler's browser graph: syntax that only server modules can contain.
 * Absence of these markers does not prove that a module is client code.
 */
function serverSource(ast: ts.SourceFile): boolean {
  const modifier = (node: ts.Node, kind: ts.SyntaxKind) =>
    ts.canHaveModifiers(node) &&
    !!ts.getModifiers(node)?.some((candidate) => candidate.kind === kind);
  const component = (name: ts.Node | undefined) =>
    !!name && ts.isIdentifier(name) && /^[A-Z]/.test(name.text);
  const asyncFunction = (node: ts.Node | undefined) =>
    !!node &&
    (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    modifier(node, ts.SyntaxKind.AsyncKeyword);
  return ast.statements.some((statement) => {
    if (ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression))
      return statement.expression.text === 'use server';
    if (ts.isImportDeclaration(statement))
      return (
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === 'server-only'
      );
    if (ts.isExportAssignment(statement)) return asyncFunction(statement.expression);
    if (ts.isFunctionDeclaration(statement)) {
      if (statement.name && pagesDataExports.has(statement.name.text)) return true;
      return (
        modifier(statement, ts.SyntaxKind.AsyncKeyword) &&
        (component(statement.name) || modifier(statement, ts.SyntaxKind.DefaultKeyword))
      );
    }
    if (ts.isVariableStatement(statement))
      return statement.declarationList.declarations.some(
        (declaration) =>
          (ts.isIdentifier(declaration.name) && pagesDataExports.has(declaration.name.text)) ||
          (component(declaration.name) && asyncFunction(declaration.initializer)),
      );
    return false;
  });
}
/** For Next, callers must pass only modules that the bundler compiles for the browser. */
export function createFrameworkAdapter(id: FrameworkId): FrameworkAdapter {
  return {
    id,
    source: 'jsx',
    strategy: 'compile-time-ref-v1',
    browserBoundary: 'client',
    accepts: (file) => /\.[jt]sx$/.test(file),
    instrument(code, file, runtime) {
      if (id === 'next-react') {
        const ast = ts.createSourceFile(
          file,
          code,
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TSX,
        );
        if (serverSource(ast))
          return {
            code,
            map: null,
            manifest: { version: 1, moduleId: '0'.repeat(64), revision: '0'.repeat(64), sites: [] },
            inspections: [],
            diagnostics: [{ code: 'SERVER_BOUNDARY', source: null }],
          };
      }
      const result = instrumentReactSource(code, file, runtime);
      return {
        ...result,
        manifest: { ...result.manifest, framework: id, strategy: 'compile-time-ref-v1' },
      };
    },
  };
}
