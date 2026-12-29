import ts from 'typescript';
import { controlTemplate } from './control-template.js';
import { formPlan } from './form-cases.js';
import { FormModel, formSubject } from './form-template.js';
import { posix, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type {
  CaseComparison,
  ReviewedCases,
  SourceReference,
  TestTarget,
  TestPlan,
} from '@devanalyst/core';
import { compareCases } from './case-comparison.js';
import { suggestCases } from './test-scenarios.js';
import { AnalysisBudget, AnalysisStop, type ResolvedAnalyzerOptions } from './analysis-options.js';
import { loadProject, type StaticProject } from './project.js';
import { sourceOf, unwrap } from './syntax.js';
import { createWorkspaceAccess } from './workspace.js';
import { classifyTarget } from './testability.js';

type Target = Omit<TestTarget, 'id' | 'via' | 'preview'>;
export interface TargetAnalysis {
  targets: Target[];
  plan?: TestPlan;
  comparison?: Omit<CaseComparison, 'target'>;
  limited: boolean;
  hashes: Readonly<Record<string, string>>;
  missing: readonly string[];
  aliases: Readonly<Record<string, string>>;
}

type Runner = 'vitest' | 'jest';
function runner(specifier: string): Runner | undefined {
  if (specifier === 'vitest') return 'vitest';
  if (specifier === 'jest' || specifier === '@jest/globals') return 'jest';
}

function declaredRunners(text: string): Runner[] {
  const manifest: unknown = JSON.parse(text);
  const found = new Set<Runner>();
  if (manifest && typeof manifest === 'object') {
    for (const [field, dependencies] of Object.entries(manifest)) {
      if (
        !['dependencies', 'devDependencies', 'peerDependencies'].includes(field) ||
        !dependencies ||
        typeof dependencies !== 'object'
      )
        continue;
      for (const [name, version] of Object.entries(dependencies)) {
        const key = runner(name);
        if (key && typeof version === 'string') found.add(key);
      }
    }
  }
  return [...found];
}

function neighbors(file: string) {
  const stem = file.replace(/\.[cm]?[jt]sx?$/, '');
  const ext = /\.jsx?$/.test(file) ? 'js' : 'ts';
  return ['test', 'spec'].flatMap((kind) => [
    stem + '.' + kind + '.' + ext,
    stem + '.' + kind + '.' + ext + 'x',
  ]);
}

function testEvidence(
  project: StaticProject,
  file: string,
  symbol: ts.Symbol,
  budget: AnalysisBudget,
): Target['tests'][number] | undefined {
  const sf = project.files.get(file);
  if (!sf) return;
  const runners = new Set<Runner>();
  const bindings = new Set<ts.Symbol>();
  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const clause = statement.importClause;
    if (!clause || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
    const key = runner(statement.moduleSpecifier.text);
    if (key) runners.add(key);
    const named = clause.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    for (const specifier of named.elements) {
      if (specifier.isTypeOnly) continue;
      const imported = project.checker.getSymbolAtLocation(specifier.name);
      if (
        imported &&
        imported.flags & ts.SymbolFlags.Alias &&
        project.checker.getAliasedSymbol(imported) === symbol
      )
        bindings.add(imported);
    }
  }
  function calls(node: ts.Node): boolean {
    budget.check();
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const callee = project.checker.getSymbolAtLocation(node.expression);
      if (callee && bindings.has(callee)) return true;
    }
    return !!ts.forEachChild(node, (child) => calls(child) || undefined);
  }
  return {
    file,
    runners: [...runners],
    reference: bindings.size ? (calls(sf) ? 'call' : 'import') : 'file',
  };
}

/** The caller supplies only declaration coordinates from the active screen graph. */
export async function analyzeTestTargets(
  options: ResolvedAnalyzerOptions,
  sources: readonly SourceReference[],
  scenarios = false,
  cases?: ReviewedCases,
): Promise<TargetAnalysis> {
  if (sources.length > (scenarios ? 1 : 8)) throw new AnalysisStop('TARGET_LIMIT');
  try {
    return await inspectSources(options, sources, scenarios, cases);
  } catch (error) {
    if (!(error instanceof AnalysisStop)) throw error;
    return { targets: [], hashes: {}, missing: [], aliases: {}, limited: true };
  }
}
async function inspectSources(
  options: ResolvedAnalyzerOptions,
  sources: readonly SourceReference[],
  scenarios: boolean,
  cases: ReviewedCases | undefined,
): Promise<TargetAnalysis> {
  const budget = new AnalysisBudget(options.limits);
  const files = [...new Set(sources.map((s) => s.file))];
  const roots = [
    ...sources,
    ...files.flatMap(neighbors).map((file) => ({ file, start: null, end: null })),
  ];
  let limited = false;
  const project = await loadProject(
    options,
    roots,
    budget,
    (diagnostic) => {
      if (
        diagnostic.code.endsWith('LIMIT') ||
        diagnostic.code.endsWith('PARSE_ERROR') ||
        diagnostic.code === 'CONFIG_CYCLE'
      )
        limited = true;
    },
    { selectedExports: true, partial: true, strictNullChecks: true },
  );
  const access = await createWorkspaceAccess(options.workspaceRoot, options.source);
  const hashes = { ...project.dependencyHashes };
  const missing = new Set(project.missingDependencies);
  const checked = new Map<string, Runner[] | null>();
  async function manifests(file: string) {
    const results: Target['manifests'] = [];
    let directory = posix.dirname(file);
    for (let depth = 0; depth < 12; depth++) {
      budget.check();
      const path = posix.join(directory, 'package.json');
      if (!checked.has(path)) {
        checked.set(path, null);
        const absolute = resolve(options.workspaceRoot, path);
        if (await access.sourcePath(absolute)) {
          try {
            const text = await access.readSource(path);
            hashes[path] = createHash('sha256').update(text).digest('hex');
            checked.set(path, declaredRunners(text));
          } catch {
            limited = true;
          }
        } else if (await access.sourcePath(absolute, true)) missing.add(path);
      }
      const runners = checked.get(path);
      if (runners) results.push({ file: path, runners });
      if (directory === '.') break;
      directory = runners ? '.' : posix.dirname(directory);
    }
    return results;
  }
  const targets: Target[] = [];
  let plan: TestPlan | undefined;
  let comparison: TargetAnalysis['comparison'];
  for (const source of sources) {
    const sf = project.files.get(source.file);
    const revision = project.hashes[source.file];
    if (!sf || !source.start || !revision) {
      limited = true;
      continue;
    }
    const offset = sf.getPositionOfLineAndCharacter(source.start.line - 1, source.start.column - 1);
    function at(node: ts.Node): ts.Identifier | undefined {
      if (node.pos > offset || node.end <= offset) return;
      if (ts.isIdentifier(node) && node.getStart() === offset) return node;
      return ts.forEachChild(node, at);
    }
    const name = at(sf);
    if (!name || name.text.length > 160) continue;
    const declaration = name.parent;
    if (
      !(
        ts.isFunctionDeclaration(declaration) ||
        ts.isVariableDeclaration(declaration) ||
        ts.isBindingElement(declaration)
      ) ||
      declaration.name !== name
    )
      continue;
    const symbol = project.checker.getSymbolAtLocation(name);
    if (!symbol) continue;
    const value =
      ts.isVariableDeclaration(declaration) && declaration.initializer
        ? unwrap(declaration.initializer)
        : declaration;
    const template = controlTemplate(declaration);
    const subject = template ? undefined : formSubject(declaration);
    const form = subject && new FormModel(project, subject, budget);
    const type = form
      ? form.template
        ? { kind: 'component' as const, reason: 'standalone' as const, renderForm: form.template }
        : {
            kind: 'component' as const,
            reason: 'local' as const,
            ...(form.issue ? { formIssue: form.issue } : {}),
          }
      : template
        ? {
            kind: 'component' as const,
            reason: 'standalone' as const,
            ...(template.kind === 'button'
              ? { renderButton: true as const }
              : { renderControl: template.kind }),
          }
        : classifyTarget(project, symbol, value, budget);
    if (scenarios && form?.template) plan = formPlan(form);
    else if (scenarios && template) {
      plan = {
        parameters: [{ name: 'disabled', shape: { kind: 'boolean' } }],
        returns: ['boolean'],
        cases: [
          { kind: 'base', input: '[false]', rule: 0, expected: true },
          { kind: 'branch', input: '[true]', rule: 0, expected: false },
        ],
        rules: [
          {
            source: sourceOf(name),
            text:
              'disabled → ' +
              (template.kind === 'button'
                ? 'onClick'
                : template.kind === 'submit'
                  ? 'onSubmit'
                  : 'onChange'),
          },
        ],
        omitted: 0,
        partial: false,
      };
    } else if (scenarios && (type.kind === 'unit' || type.kind === 'component'))
      plan = suggestCases(project, value, type.kind, budget);
    if (cases && type.kind === 'unit')
      comparison = compareCases(project.checker, value, cases, project.hashes, budget);
    const tests: Target['tests'] = [];
    for (const candidate of neighbors(source.file)) {
      const evidence = testEvidence(project, candidate, symbol, budget);
      if (evidence) tests.push(evidence);
    }
    targets.push({
      name: name.text,
      source: sourceOf(name),
      revision,
      ...type,
      manifests: await manifests(source.file),
      tests,
    });
  }
  return {
    targets,
    hashes,
    missing: [...missing],
    aliases: project.sourceAliases,
    limited,
    ...(plan ? { plan } : {}),
    ...(comparison ? { comparison } : {}),
  };
}
