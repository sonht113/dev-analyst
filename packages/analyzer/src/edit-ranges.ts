import { createHash } from 'node:crypto';
import ts from 'typescript';
import { z } from 'zod';
import type { EditOption, SourceReference } from '@devanalyst/core';
import { AnalysisBudget, type ResolvedAnalyzerOptions } from './analysis-options.js';
import { isPrivateElement } from './component-text.js';
import { ComponentTracer, type Usage } from './component-trace.js';
import { loadProject } from './project.js';
import { SemanticModel } from './semantic.js';
import { literal, sourceOf, textOf } from './syntax.js';

export const lookupSchema = z.strictObject({
  digest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
  instance: z
    .strictObject({
      index: z.number().int().min(0).max(999),
      total: z.number().int().min(1).max(1000),
    })
    .optional(),
});
export type EditLookup = z.infer<typeof lookupSchema>;
export interface EditRanges {
  options: Omit<EditOption, 'id'>[];
  hashes: Readonly<Record<string, string>>;
}

function siteAt(model: SemanticModel, source: SourceReference) {
  const file = model.project.files.get(source.file);
  if (!file || !source.start || !source.end) return;
  function visit(node: ts.Node): ts.JsxElement | ts.JsxSelfClosingElement | undefined {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const ref = sourceOf(node);
      if (
        ref.start?.line === source.start?.line &&
        ref.start?.column === source.start?.column &&
        ref.end?.line === source.end?.line &&
        ref.end?.column === source.end?.column
      )
        return node;
    }
    return ts.forEachChild(node, visit);
  }
  return visit(file);
}

function privateAncestor(node: ts.Node) {
  for (let current: ts.Node | undefined = node; current; current = current.parent) {
    if (isPrivateElement(current)) return true;
  }
  return false;
}
function attribute(usage: Usage, name: string) {
  const attrs = usage.element.attributes.properties;
  if (
    attrs.some(ts.isJsxSpreadAttribute) ||
    attrs.filter((item) => ts.isJsxAttribute(item) && textOf(item.name) === name).length !== 1
  )
    return;
  return usage.props.get(name);
}

// Never choose the first of several possible callers. A digest or sibling position is
// supporting evidence only, even when the JSX declarations themselves are unambiguous.
function chooseUsage(usages: Usage[], names: Set<string>, lookup: EditLookup) {
  if (usages.length === 1) return usages[0];
  if (usages.length >= 32) return;
  const { instance, digest } = lookup;
  const direct = usages.map(({ element }) =>
    ts.isJsxOpeningElement(element) ? element.parent : element,
  );
  const sibling =
    instance &&
    instance.total === direct.length &&
    direct.every((node) => ts.isJsxElement(node.parent) && node.parent === direct[0]?.parent)
      ? usages[instance.index]
      : undefined;
  if (digest && names.size === 1) {
    const matches = usages.filter((usage) =>
      [...names].some((name) => {
        const value = literal(attribute(usage, name)?.expression);
        return (
          value &&
          createHash('sha256').update(value.replace(/\s+/g, ' ').trim()).digest('hex') === digest
        );
      }),
    );
    if (matches.length === 1) return sibling && matches[0] !== sibling ? undefined : matches[0];
    if (matches.length > 1) return;
  }
  return sibling;
}

/** Only the two server-resolved JSX sites can introduce an enclosing component and caller. */
export async function editRanges(
  options: ResolvedAnalyzerOptions,
  sources: readonly SourceReference[],
  lookup: EditLookup,
): Promise<EditRanges> {
  const budget = new AnalysisBudget(options.limits);
  const project = await loadProject(options, sources, budget, () => {}, { partial: true });
  const model = new SemanticModel(project, budget, []);
  model.index();
  const result: EditRanges = { options: [], hashes: project.hashes };
  const site = sources[0] && siteAt(model, sources[0]);
  const owner = site && model.owner(site);
  if (!site || !owner || privateAncestor(site)) return result;
  const tracer = new ComponentTracer(model);
  const names = new Set<string>();
  function add(kind: EditOption['kind'], name: string, node: ts.Node, inferred = false) {
    if (result.options.length < 10 && name.length <= 160)
      result.options.push({ kind, name, source: sourceOf(node), inferred });
  }
  const opening = ts.isJsxElement(site) ? site.openingElement : site;
  for (const attr of opening.attributes.properties) {
    if (
      !ts.isJsxAttribute(attr) ||
      !attr.initializer ||
      !ts.isJsxExpression(attr.initializer) ||
      !attr.initializer.expression
    )
      continue;
    const name = textOf(attr.name);
    if (!/^on[A-Z]/.test(name)) continue;
    const handler = model.target(attr.initializer.expression);
    if (handler?.fn.body && !privateAncestor(handler.fn))
      add('handler', name, handler.fn, handler.confidence !== 'VERIFIED');
  }
  function collect(node: ts.Node) {
    if (names.size >= 8 || isPrivateElement(node) || model.owner(node) !== owner) return;
    if (ts.isJsxExpression(node) && node.expression && ts.isJsxElement(node.parent)) {
      const prop = tracer.propOf(node.expression);
      if (prop?.component === owner) names.add(prop.name);
    }
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) node.children.forEach(collect);
  }
  collect(site);
  if (ts.isJsxElement(site) && site.children.length === 1) {
    const child = site.children[0];
    if (child && ts.isJsxText(child) && child.text.trim()) add('text', '', child);
  }
  const parent = sources[1] && siteAt(model, sources[1]);
  if (parent) {
    const callers = (tracer.usages.get(owner) ?? []).filter(
      ({ element, parent: caller }) =>
        caller === model.owner(parent) &&
        element.getSourceFile() === parent.getSourceFile() &&
        element.pos >= parent.pos &&
        element.end <= parent.end,
    );
    const usage = chooseUsage(callers, names, lookup);
    if (usage && !privateAncestor(usage.element)) {
      for (const name of names) {
        const value = attribute(usage, name);
        if (value && literal(value.expression) !== null) add('prop', name, value.attribute, true);
      }
      add(
        'usage',
        owner.name,
        ts.isJsxOpeningElement(usage.element) ? usage.element.parent : usage.element,
        true,
      );
    }
  }
  budget.check();
  return result;
}
