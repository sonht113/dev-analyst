import { inspectJSXText, type JSXInspectionOrigin } from './jsx-text.js';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import MagicString from 'magic-string';
import {
  workspacePathSchema,
  type ComponentIdentity,
  type MappingSite,
  type SourceModuleManifest,
  type SourceReference,
} from '@devanalyst/core';

export interface MappingDiagnostic {
  readonly code:
    | 'SERVER_BOUNDARY'
    | 'UNSUPPORTED_SFC'
    | 'EXISTING_REF'
    | 'SPREAD_PROPS'
    | 'CUSTOM_ELEMENT'
    | 'DYNAMIC_ELEMENT_REWRITE'
    | 'PARSE_ERROR'
    | 'LIMIT_EXCEEDED'
    | 'NON_REACT_JSX';
  readonly source: SourceReference | null;
}
export interface InstrumentationResult {
  readonly code: string;
  readonly map: {
    readonly version: 3;
    readonly sources: string[];
    readonly sourcesContent: (string | null)[];
    readonly names: string[];
    readonly mappings: string;
  } | null;
  readonly manifest: SourceModuleManifest;
  readonly inspections: readonly JSXInspectionOrigin[];
  readonly diagnostics: readonly MappingDiagnostic[];
}
function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Add ref-only provenance to original, authorized React JSX. No source I/O or application evaluation. */
export function instrumentReactSource(
  code: string,
  file: string,
  runtimeUrl: string,
): InstrumentationResult {
  const path = workspacePathSchema.parse(file);
  if (path !== file || file.includes('\\'))
    throw new Error('Expected a normalized relative source file');
  if (!/^\/[\w/.-]+\/mapping-runtime\.js$/.test(runtimeUrl))
    throw new Error('Invalid development runtime URL');
  const manifest: SourceModuleManifest = {
    version: 1,
    moduleId: hash(file),
    revision: hash(code),
    sites: [],
  };
  const diagnostics: MappingDiagnostic[] = [];
  const sites: MappingSite[] = [];
  const inspections: JSXInspectionOrigin[] = [];
  const result = (
    text = code,
    map: InstrumentationResult['map'] = null,
  ): InstrumentationResult => ({
    code: text,
    map,
    manifest: { ...manifest, sites },
    inspections,
    diagnostics,
  });
  if (code.length > 256 * 1024) {
    diagnostics.push({ code: 'LIMIT_EXCEEDED', source: null });
    return result();
  }
  const ast = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.TSX,
  );
  if (hasSyntaxErrors(ast)) {
    diagnostics.push({ code: 'PARSE_ERROR', source: null });
    return result();
  }
  if (/@jsxImportSource\s+(?!react\b)\S+|@jsxRuntime\s+classic|@jsx\s+[^\s*]+/.test(code)) {
    diagnostics.push({ code: 'NON_REACT_JSX', source: null });
    return result();
  }
  let dynamicRewrite = false;
  function inspect(node: ts.Node): void {
    if (ts.isIdentifier(node) && ['cloneElement', 'createElement'].includes(node.text))
      dynamicRewrite = true;
    ts.forEachChild(node, inspect);
  }
  inspect(ast);
  if (dynamicRewrite) {
    diagnostics.push({ code: 'DYNAMIC_ELEMENT_REWRITE', source: null });
    return result();
  }
  function source(node: ts.Node): SourceReference {
    const start = ast.getLineAndCharacterOfPosition(node.getStart(ast));
    const end = ast.getLineAndCharacterOfPosition(node.end);
    return {
      file,
      start: { line: start.line + 1, column: start.character + 1 },
      end: { line: end.line + 1, column: end.character + 1 },
    };
  }
  const componentOwners = new Map<ts.Node, ComponentIdentity>();
  const componentOrdinals = new Map<string, number>();
  function owner(node: ts.Node): ComponentIdentity | null {
    for (
      let current: ts.Node | undefined = node.parent;
      current && current !== ast;
      current = current.parent
    ) {
      let name: string | undefined;
      if (
        ts.isFunctionDeclaration(current) ||
        ts.isFunctionExpression(current) ||
        ts.isClassDeclaration(current) ||
        ts.isClassExpression(current)
      )
        name = current.name?.text;
      if (
        ts.isVariableDeclaration(current) &&
        ts.isIdentifier(current.name) &&
        current.initializer &&
        (ts.isArrowFunction(current.initializer) ||
          ts.isFunctionExpression(current.initializer) ||
          (ts.isCallExpression(current.initializer) &&
            /(?:^|\.)(?:memo|forwardRef)$/.test(current.initializer.expression.getText(ast))))
      )
        name = current.name.text;
      if (name && /^[A-Z]/.test(name)) {
        const parents: string[] = [];
        for (let parent = current.parent; parent && parent !== ast; parent = parent.parent) {
          if ((ts.isFunctionDeclaration(parent) || ts.isClassDeclaration(parent)) && parent.name)
            parents.unshift(parent.name.text);
        }
        const qualified = [...parents, name].join('.');
        const existing = componentOwners.get(current);
        if (existing) return existing;
        const ordinal = componentOrdinals.get(qualified) ?? 0;
        componentOrdinals.set(qualified, ordinal + 1);
        const identity = {
          id: hash(`${file}\0component\0${qualified}\0${ordinal}`),
          name: qualified,
          source: source(current),
        };
        componentOwners.set(current, identity);
        return identity;
      }
      if (ts.isExportAssignment(current))
        return {
          id: hash(`${file}\0component\0default`),
          name: 'default',
          source: source(current),
        };
      if (
        ts.isFunctionDeclaration(current) &&
        !current.name &&
        current.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)
      )
        return {
          id: hash(`${file}\0component\0default`),
          name: 'default',
          source: source(current),
        };
    }
    return null;
  }
  const editor = new MagicString(code);
  // Ant Design's Button forwards a native ref. Its Select returns a handle whose
  // `nativeElement` is the root div. Only trust a direct, unshadowed value import.
  // The runtime still requires a matching live DOM tag.
  const library = new Map<string, 'button' | 'div'>();
  for (const statement of ast.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const clause = statement.importClause;
    if (!clause || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
    const from = statement.moduleSpecifier.text;
    if (from === 'antd' && clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      for (const item of clause.namedBindings.elements)
        if (!item.isTypeOnly) {
          const imported = (item.propertyName ?? item.name).text;
          if (imported === 'Button') library.set(item.name.text, 'button');
          if (imported === 'Select') library.set(item.name.text, 'div');
        }
    }
    const direct = /^antd\/(?:es|lib)\/(button|select)$/.exec(from)?.[1];
    if (clause.name && direct)
      library.set(clause.name.text, direct === 'button' ? 'button' : 'div');
  }
  const identifierNames = new Set<string>();
  function names(node: ts.Node): void {
    if (ts.isIdentifier(node)) {
      identifierNames.add(node.text);
      const parent = node.parent;
      if (
        library.has(node.text) &&
        (ts.isVariableDeclaration(parent) ||
          ts.isParameter(parent) ||
          ts.isBindingElement(parent) ||
          ts.isFunctionDeclaration(parent) ||
          ts.isFunctionExpression(parent) ||
          ts.isClassDeclaration(parent) ||
          ts.isClassExpression(parent) ||
          ts.isEnumDeclaration(parent) ||
          ts.isModuleDeclaration(parent) ||
          ts.isImportEqualsDeclaration(parent)) &&
        parent.name === node
      )
        library.delete(node.text);
    }
    ts.forEachChild(node, names);
  }
  names(ast);
  function fresh(base: string): string {
    let name = base;
    while (identifierNames.has(name)) name += '_';
    identifierNames.add(name);
    return name;
  }
  const register = fresh('__devanalystRegister');
  const binding = fresh('__devanalystBinding');
  const ordinals = new Map<string, number>();
  let limitExceeded = false;
  function visit(node: ts.Node): void {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText(ast);
      const control = /^[A-Z]/.test(name) ? library.get(name) : undefined;
      if (
        control === 'button' &&
        node.attributes.properties.some(
          (attr) => ts.isJsxAttribute(attr) && attr.name.getText(ast) === 'href',
        )
      ) {
        ts.forEachChild(node, visit);
        return;
      }
      const tag = control ?? name;
      if (/^[a-z][a-zA-Z0-9-]*$/.test(tag)) {
        const component = owner(node);
        const scope = `${component?.id ?? 'module'}:${tag}`;
        const ordinal = ordinals.get(scope) ?? 0;
        ordinals.set(scope, ordinal + 1);
        const location = source(ts.isJsxOpeningElement(node) ? node.parent : node);
        const properties = node.attributes.properties;
        const spreads = properties.filter(ts.isJsxSpreadAttribute);
        const refs = properties.filter(
          (property): property is ts.JsxAttribute =>
            ts.isJsxAttribute(property) && property.name.getText(ast) === 'ref',
        );
        const explicit = refs[0];
        // An existing `ref={expression}` is composed, so the application's own ref still receives
        // the node. If a later spread carries its own `ref`, that one wins exactly as before and
        // the element is simply not mapped. A string ref or a second ref cannot be composed.
        const composable =
          refs.length === 1 &&
          explicit?.initializer !== undefined &&
          ts.isJsxExpression(explicit.initializer) &&
          explicit.initializer.expression !== undefined;
        const reason = tag.includes('-')
          ? 'CUSTOM_ELEMENT'
          : refs.length > 0 && !composable
            ? 'EXISTING_REF'
            : null;
        if (reason) {
          if (diagnostics.length < 100) diagnostics.push({ code: reason, source: location });
          else limitExceeded = true;
        } else if (sites.length >= 2048) limitExceeded = true;
        else {
          const site: MappingSite = {
            id: hash(`${file}\0${scope}\0${ordinal}`),
            tag,
            source: location,
            component,
          };
          sites.push(site);
          inspections.push(inspectJSXText(node, ast, site.id, source));
          const index = sites.length - 1;
          const expression =
            explicit?.initializer && ts.isJsxExpression(explicit.initializer)
              ? explicit.initializer.expression
              : undefined;
          if (composable && expression) {
            editor.appendLeft(expression.getStart(ast), `${binding}.ref(${index}, (`);
            editor.appendLeft(expression.end, '))');
          } else if (spreads.length > 0) {
            // A spread may carry a `ref` (React 19 passes it as a prop). Remember it, and add the
            // mapping ref after every attribute so it composes with that ref instead of hiding it.
            spreads.forEach((spread, position) => {
              editor.appendLeft(spread.expression.getStart(ast), `${binding}.keep(`);
              // The first spread of a site clears whatever an earlier site left behind.
              editor.appendLeft(spread.expression.end, position === 0 ? ', true)' : ')');
            });
            editor.appendLeft(
              node.attributes.end,
              ` ref={${binding}.ref(${index}, ${binding}.take())}`,
            );
          } else {
            // `<Select<string> />`: type arguments belong to the tag, so attributes start after them.
            editor.appendLeft(node.attributes.pos, ` ref={${binding}.ref(${index})}`);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (limitExceeded) {
    sites.length = 0;
    inspections.length = 0;
    diagnostics.length = 0;
    diagnostics.push({ code: 'LIMIT_EXCEEDED', source: null });
    return result();
  }
  if (!sites.length) return result();
  // Preserve directive prologues and every original byte; never reprint JSX/expressions.
  let insertion = code.startsWith('#!') ? code.indexOf('\n') + 1 : 0;
  for (const statement of ast.statements) {
    if (ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression))
      insertion = statement.end;
    else break;
  }
  const payload = JSON.stringify({ ...manifest, sites })
    .replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
  editor.appendLeft(
    insertion,
    `\nimport {registerSourceModule as ${register}} from ${JSON.stringify(runtimeUrl)};\nconst ${binding}=${register}(${payload});\nif(import.meta.hot){import.meta.hot.on("devanalyst:source-invalidated",${binding}.invalidateSource);import.meta.hot.dispose(()=>{${binding}.invalidate();import.meta.hot.off("devanalyst:source-invalidated",${binding}.invalidateSource);});import.meta.hot.prune(${binding}.invalidate);}\n`,
  );
  const map = editor.generateMap({ source: file, includeContent: true, hires: true });
  return result(editor.toString(), {
    version: 3,
    sources: map.sources,
    sourcesContent: map.sourcesContent ?? [code],
    names: map.names,
    mappings: map.mappings,
  });
}
export function validSourceSyntax(file: string, code: string): boolean {
  const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  return !hasSyntaxErrors(ast);
}
/**
 * Syntactic diagnostics (including malformed JSX) for an already parsed file, through the public
 * program API. The single-file host serves the existing AST, so nothing is parsed twice, bound,
 * type-checked or emitted. `ts.transpileModule` reported the same diagnostics but re-parsed and
 * emitted the whole module, which was about two thirds of the instrumentation time.
 */
export function hasSyntaxErrors(ast: ts.SourceFile): boolean {
  const host: ts.CompilerHost = {
    getSourceFile: (name) => (name === ast.fileName ? ast : undefined),
    getDefaultLibFileName: () => 'lib.d.ts',
    writeFile: () => undefined,
    getCurrentDirectory: () => '',
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (name) => name === ast.fileName,
    readFile: () => undefined,
  };
  const program = ts.createProgram(
    [ast.fileName],
    {
      jsx: ts.JsxEmit.Preserve,
      target: ts.ScriptTarget.ES2022,
      noLib: true,
      allowJs: true,
      noResolve: true,
      isolatedModules: true,
      types: [],
    },
    host,
  );
  return program
    .getSyntacticDiagnostics(ast)
    .some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
}
