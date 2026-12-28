import ts from 'typescript';
import type { FormTemplate, TestShape, TestTarget } from '@devanalyst/core';
import type { AnalysisBudget } from './analysis-options.js';
import type { StaticProject } from './project.js';
import {
  mainShape,
  safeName,
  safeText,
  shapeReader,
  utilityName,
  type Data,
} from './scenario-values.js';
import {
  Closure,
  contentOf,
  External,
  fromJson,
  Spy,
  StaticReader,
  truthy,
  unknown,
  type Env,
  type Value,
} from './static-values.js';
import { sourceOf, unwrap, virtualRoot } from './syntax.js';

type Component = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;
type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
type Copy = FormTemplate['submit']['copies'][number];
type Control = FormTemplate['fields'][number]['control'];
export interface FormSubject {
  readonly name: ts.Identifier;
  readonly fn: Component;
  readonly entry: FormTemplate['entry'];
}
export interface FormField {
  readonly name: string;
  readonly controller: Opening;
  /** Missing when the test cannot fill in this control. */
  readonly template?: FormTemplate['fields'][number];
  readonly element?: Opening;
  /** The component displays the message of this field. */
  readonly shown: boolean;
}
export interface FormProp {
  readonly name: string;
  readonly optional: boolean;
  readonly shape: TestShape;
}
const library = 'react-hook-form';
const opened = /^(?:is)?(?:open|opened|visible)$/i;
const antd: Readonly<Record<string, Control>> = {
  Input: 'text',
  'Input.TextArea': 'text',
  TextArea: 'text',
  InputNumber: 'number',
  Select: 'select',
  DatePicker: 'date',
  'Radio.Group': 'radio',
  Checkbox: 'check',
  Switch: 'switch',
};

function attribute(node: Opening, name: string): ts.Expression | undefined {
  for (const item of node.attributes.properties)
    if (ts.isJsxAttribute(item) && item.name.getText() === name) {
      const { initializer } = item;
      if (!initializer) return;
      return ts.isJsxExpression(initializer) ? initializer.expression : initializer;
    }
}
function some(root: ts.Node, test: (node: ts.Node) => boolean): boolean {
  return test(root) || !!ts.forEachChild(root, (child) => some(child, test) || undefined);
}
function openings(root: ts.Node): Opening[] {
  const found: Opening[] = [];
  some(root, (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) found.push(node);
    return false;
  });
  return found;
}
function modifier(node: ts.Statement, kind: ts.SyntaxKind) {
  return ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some((item) => item.kind === kind);
}
/** How a module exports a top-level name. */
function exported(file: ts.SourceFile, statement: ts.Statement, name: string) {
  if (modifier(statement, ts.SyntaxKind.ExportKeyword))
    return modifier(statement, ts.SyntaxKind.DefaultKeyword) ? 'default' : 'named';
  let entry: FormTemplate['entry'] | undefined;
  for (const item of file.statements) {
    if (ts.isExportAssignment(item) && !item.isExportEquals) {
      const value = unwrap(item.expression);
      const target =
        ts.isCallExpression(value) && /^(?:React\.)?memo$/.test(value.expression.getText())
          ? value.arguments[0]
          : value;
      if (target && ts.isIdentifier(target) && target.text === name) entry ??= 'default';
    }
    if (
      ts.isExportDeclaration(item) &&
      !item.moduleSpecifier &&
      item.exportClause &&
      ts.isNamedExports(item.exportClause)
    )
      for (const binding of item.exportClause.elements)
        if ((binding.propertyName ?? binding.name).text === name) {
          if (binding.name.text === name) entry = 'named';
          else if (binding.name.text === 'default') entry ??= 'default';
        }
  }
  return entry;
}
/** Screen discovery and the on-demand worker must agree on the exported component. */
export function formSubject(node: ts.Node): FormSubject | undefined {
  const statement =
    ts.isVariableDeclaration(node) && ts.isVariableDeclarationList(node.parent)
      ? node.parent.parent
      : node;
  if (
    !(ts.isFunctionDeclaration(statement) || ts.isVariableStatement(statement)) ||
    !ts.isSourceFile(statement.parent)
  )
    return;
  const variable = ts.isVariableDeclaration(node) ? node : undefined;
  if (variable && !(variable.parent.flags & ts.NodeFlags.Const)) return;
  const fn = ts.isFunctionDeclaration(statement)
    ? statement
    : variable?.initializer && unwrap(variable.initializer);
  if (
    !fn ||
    !(ts.isFunctionDeclaration(fn) || ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) ||
    !fn.body ||
    !ts.isBlock(fn.body) ||
    fn.asteriskToken ||
    fn.modifiers?.some((item) => item.kind === ts.SyntaxKind.AsyncKeyword)
  )
    return;
  const name = variable?.name ?? fn.name;
  if (!name || !ts.isIdentifier(name) || !/^[A-Z][\w$]{0,63}$/.test(name.text)) return;
  const entry = exported(statement.parent, statement, name.text);
  if (!entry) return;
  const found = { form: false, submit: false, controller: false };
  some(fn.body, (item) => {
    if (ts.isIdentifier(item)) {
      if (item.text === 'handleSubmit') found.submit = true;
      if (item.text === 'Controller' && !ts.isPropertyAccessExpression(item.parent))
        found.controller = true;
      if (item.text === 'useForm' && ts.isCallExpression(item.parent)) found.form = true;
    }
    return found.form && found.submit && found.controller;
  });
  return found.form && found.submit && found.controller ? { name, fn, entry } : undefined;
}

export class FormModel {
  readonly reader: StaticReader;
  readonly callbacks: string[] = [];
  readonly props: FormProp[] = [];
  readonly fields: FormField[] = [];
  issue: TestTarget['formIssue'];
  template: FormTemplate | undefined;
  /** The attribute that submits the form. */
  trigger: ts.Expression | undefined;
  config: ts.Expression | undefined;
  private form: ts.VariableDeclaration | undefined;
  private readonly checker: ts.TypeChecker;

  constructor(
    private readonly project: StaticProject,
    readonly subject: FormSubject,
    readonly budget: AnalysisBudget,
  ) {
    this.checker = project.checker;
    this.reader = new StaticReader(project.checker, budget);
    this.issue = this.read();
  }
  private read(): TestTarget['formIssue'] {
    if (!this.readProps() || !this.callbacks.length) return 'props';
    const { body } = this.subject.fn;
    const forms: ts.VariableDeclaration[] = [];
    if (body)
      some(body, (node) => {
        if (!ts.isVariableDeclaration(node) || !node.initializer) return false;
        const call = unwrap(node.initializer);
        if (ts.isCallExpression(call) && this.isExternal(call.expression, library, 'useForm')) {
          forms.push(node);
          this.config = call.arguments[0];
        }
        return false;
      });
    this.form = forms[0];
    if (!body || !this.form || forms.length !== 1) return 'submit';
    const env = this.environment(this.baseProps());
    const submit = this.readSubmit(body, env);
    if (!submit) return 'submit';
    this.readFields(body, env);
    const fields = this.fields.flatMap((field) => (field.template ? [field.template] : []));
    if (!fields.length || fields.length > 15) return 'fields';
    const providers = this.readProviders();
    if (!providers) return 'store';
    this.template = {
      entry: this.subject.entry,
      callbacks: this.callbacks,
      submit,
      fields,
      providers,
    };
    return;
  }
  private isExternal(node: ts.Node, module: string, name: string) {
    const found = this.reader.declaration(node);
    return found instanceof External && found.module === module && found.name === name;
  }

  // Props -------------------------------------------------------------------
  private declarationOf(node: ts.Node) {
    const found = this.reader.declaration(node);
    return found instanceof External ? undefined : found;
  }
  private isCallback(node: ts.TypeNode | undefined, depth = 0): boolean {
    if (!node || depth > 4) return false;
    if (ts.isFunctionTypeNode(node)) return true;
    if (ts.isParenthesizedTypeNode(node)) return this.isCallback(node.type, depth + 1);
    if (ts.isUnionTypeNode(node))
      return node.types.some((type) => this.isCallback(type, depth + 1));
    if (!ts.isTypeReferenceNode(node)) return false;
    if (/(?:EventHandler|Dispatch)$/.test(node.typeName.getText())) return true;
    const found = this.declarationOf(node.typeName);
    return !!found && ts.isTypeAliasDeclaration(found) && this.isCallback(found.type, depth + 1);
  }
  /** Members declared in the workspace. Those inherited from a package stay unknown. */
  private members(
    node: ts.TypeNode | undefined,
    depth = 0,
  ): (ts.PropertySignature | ts.MethodSignature)[] {
    this.budget.check();
    if (!node || depth > 6) return [];
    const next = (type: ts.TypeNode | undefined) => this.members(type, depth + 1);
    if (ts.isParenthesizedTypeNode(node)) return next(node.type);
    if (ts.isIntersectionTypeNode(node)) return node.types.flatMap(next);
    const own = (list: readonly ts.TypeElement[]) =>
      list.filter((item) => ts.isPropertySignature(item) || ts.isMethodSignature(item));
    if (ts.isTypeLiteralNode(node)) return own(node.members);
    if (!ts.isTypeReferenceNode(node)) return [];
    const utility = utilityName(this.checker, node) ?? node.typeName.getText();
    const [subject, keys] = node.typeArguments ?? [];
    if (/^(?:React\.)?PropsWithChildren$|^Readonly$/.test(utility)) return next(subject);
    if ((utility === 'Omit' || utility === 'Pick') && keys) {
      const listed = new Set<string>();
      for (const key of ts.isUnionTypeNode(keys) ? keys.types : [keys])
        if (ts.isLiteralTypeNode(key) && ts.isStringLiteral(key.literal))
          listed.add(key.literal.text);
      return next(subject).filter(
        (item) => listed.has(item.name.getText()) === (utility === 'Pick'),
      );
    }
    const found = this.declarationOf(node.typeName);
    if (!found) return [];
    if (ts.isTypeAliasDeclaration(found)) return next(found.type);
    if (!ts.isInterfaceDeclaration(found)) return [];
    const inherited = (found.heritageClauses ?? []).flatMap((clause) =>
      clause.types.flatMap((base) => {
        const parent = this.declarationOf(base.expression);
        return parent && ts.isInterfaceDeclaration(parent) ? own(parent.members) : [];
      }),
    );
    return [...inherited, ...own(found.members)];
  }
  private readProps(): boolean {
    const { fn, name } = this.subject;
    const holder = ts.isVariableDeclaration(name.parent) ? name.parent.type : undefined;
    const type =
      fn.parameters[0]?.type ??
      (holder && ts.isTypeReferenceNode(holder) ? holder.typeArguments?.[0] : undefined);
    const shapeOf = shapeReader(this.checker, this.budget);
    const members = new Map(this.members(type).map((item) => [item.name.getText(), item]));
    for (const [key, item] of members) {
      const optional = !!item.questionToken;
      if (ts.isMethodSignature(item) || this.isCallback(item.type)) {
        if (!safeName(key)) return false;
        this.callbacks.push(key);
        continue;
      }
      const shape =
        item.type && /^(?:React\.)?ReactNode$/.test(item.type.getText())
          ? ({ kind: 'string' } as const)
          : safeName(key)
            ? shapeOf(item.type)
            : undefined;
      if (shape) this.props.push({ name: key, optional, shape });
      // A required value of an unknown type cannot be invented.
      else if (!optional) return false;
    }
    return this.callbacks.length <= 12 && this.props.length <= 40;
  }
  /** Synthetic props: enough to open the component, without the optional ones. */
  baseProps(): Record<string, Data> {
    const props: Record<string, Data> = {};
    for (const { name, optional, shape } of this.props)
      if (opened.test(name) && mainShape(shape).kind === 'boolean') props[name] = true;
      else if (!optional) props[name] = sampleOf(shape, name);
    return props;
  }
  /** Bindings of the component for these props. Callback props record their calls. */
  environment(props: Readonly<Record<string, Data>>): Map<ts.Symbol, Value> {
    const env = new Map<ts.Symbol, Value>();
    const bag = new Map<string, Value>(
      Object.entries(props).map(([name, value]) => [name, fromJson(value)]),
    );
    for (const name of this.callbacks) bag.set(name, new Spy(name));
    const [parameter] = this.subject.fn.parameters;
    if (parameter) this.reader.bind(parameter.name, bag, env);
    const api = new Map<string, Value>(
      ['handleSubmit', 'reset', 'resetField', 'setValue', 'setError', 'clearErrors', 'trigger'].map(
        (name) => [name, new Spy('#' + name)],
      ),
    );
    api.set('watch', new External(library, 'watch'));
    for (const name of ['control', 'formState', 'getValues', 'register', 'setFocus'])
      api.set(name, unknown);
    if (this.form) this.reader.bind(this.form.name, api, env);
    return env;
  }

  // Visible text --------------------------------------------------------------
  /** The prop behind an expression such as `title` or `props.title`. */
  private propName(node: ts.Node): string | undefined {
    const [parameter] = this.subject.fn.parameters;
    if (!parameter) return;
    if (ts.isIdentifier(node)) {
      const found = this.declarationOf(node);
      return found && ts.isBindingElement(found) && found.parent === parameter.name
        ? (found.propertyName ?? found.name).getText()
        : undefined;
    }
    return ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      this.declarationOf(node.expression) === parameter
      ? node.name.text
      : undefined;
  }
  /** Every text that an expression can show, so that a changed prop still finds the element. */
  private copies(input: ts.Expression, env: Env, depth = 0): Copy[] {
    const node = unwrap(input);
    if (ts.isConditionalExpression(node) && depth < 3)
      return [
        ...this.copies(node.whenTrue, env, depth + 1),
        ...this.copies(node.whenFalse, env, depth + 1),
      ];
    const content = contentOf(this.reader.read(node, env));
    const text =
      typeof content === 'string' && content.trim() && content.length <= 160 && safeText(content)
        ? content.trim()
        : undefined;
    const prop = this.propName(node);
    if (prop && this.props.some((item) => item.name === prop))
      return [{ prop, ...(text ? { text } : {}) }];
    return text ? [{ text }] : [];
  }
  private childCopies(opening: Opening, env: Env): Copy[] {
    const element = opening.parent;
    if (!ts.isJsxElement(element)) return [];
    const children = element.children.filter(
      (child) =>
        !(ts.isJsxText(child) && !child.text.trim()) &&
        !(ts.isJsxExpression(child) && !child.expression),
    );
    const [only] = children;
    if (children.length === 1 && only && ts.isJsxExpression(only) && only.expression)
      return this.copies(only.expression, env);
    return this.copies(element, env);
  }

  // Submit --------------------------------------------------------------------
  /** Read a handler and, when it is a function, run it once. */
  private submits(node: ts.Expression, env: Env): Value[] {
    const { calls } = this.reader.observe(() => {
      const value = this.reader.read(node, env);
      return value instanceof Closure ? this.reader.call(value, [unknown]) : value;
    });
    return calls.filter((call) => call.name === '#handleSubmit').map((call) => call.args[0]);
  }
  /** The function passed to handleSubmit for these bindings. */
  handler(env: Env): Value {
    return this.trigger ? this.submits(this.trigger, env)[0] : unknown;
  }
  private readSubmit(body: ts.Node, env: Env): FormTemplate['submit'] | undefined {
    const found: { opening: Opening; event: string; node: ts.Expression }[] = [];
    for (const opening of openings(body))
      for (const event of ['onOk', 'onClick', 'onSubmit']) {
        const node = attribute(opening, event);
        if (node && this.submits(node, env).length) found.push({ opening, event, node });
      }
    const [only] = found;
    if (!only || found.length !== 1) return;
    this.trigger = only.node;
    const callback = this.callbackOf(this.handler(env));
    if (!callback) return;
    const copies =
      only.event === 'onOk'
        ? this.okCopies(only.opening, env)
        : only.event === 'onClick'
          ? this.childCopies(only.opening, env)
          : openings(only.opening.parent)
              .filter((item) =>
                ['type', 'htmlType'].some((name) => {
                  const type = attribute(item, name);
                  return type && this.reader.read(type, env) === 'submit';
                }),
              )
              .flatMap((item) => this.childCopies(item, env));
    return copies.length ? { callback, copies: copies.slice(0, 4) } : undefined;
  }
  /** The only callback prop that the submit handler can reach. */
  private callbackOf(handler: Value): string | undefined {
    if (handler instanceof Spy) return handler.name.startsWith('#') ? undefined : handler.name;
    if (!(handler instanceof Closure)) return;
    const { fn, env } = handler;
    const names = new Set<string>();
    some(fn, (node) => {
      if (ts.isCallExpression(node)) {
        const value = this.reader.read(node.expression, env);
        if (value instanceof Spy && !value.name.startsWith('#')) names.add(value.name);
      }
      return false;
    });
    const [name] = names;
    return names.size === 1 ? name : undefined;
  }
  private okCopies(opening: Opening, env: Env): Copy[] {
    for (const name of ['okText', 'confirmText', 'submitText']) {
      const node = attribute(opening, name);
      if (node) return this.copies(node, env);
    }
    const wrapper = this.reader.read(opening.tagName, env);
    if (wrapper instanceof Closure) {
      const pattern = wrapper.fn.parameters[0]?.name;
      if (pattern && ts.isObjectBindingPattern(pattern))
        for (const element of pattern.elements)
          if ((element.propertyName ?? element.name).getText() === 'okText' && element.initializer)
            return this.copies(element.initializer, wrapper.env);
    }
    return [{ text: 'OK' }];
  }

  // Fields --------------------------------------------------------------------
  private kindOf(tag: ts.Node, opening: Opening, env: Env, depth = 0): Control | undefined {
    this.budget.check();
    if (ts.isIdentifier(tag) && /^[a-z]/.test(tag.text)) {
      if (tag.text === 'textarea') return 'text';
      if (tag.text === 'select') return 'select';
      if (tag.text !== 'input') return;
      const node = attribute(opening, 'type');
      const type = node ? this.reader.read(node, env) : 'text';
      if (type === 'checkbox') return 'check';
      return typeof type === 'string' && ['text', 'email', 'tel', 'url', 'search'].includes(type)
        ? 'text'
        : undefined;
    }
    const value = this.reader.read(tag, env);
    if (value instanceof External) {
      if (!/^antd(?:\/|$)/.test(value.module)) return;
      const name = value.name === 'default' ? (value.module.split('/').at(-1) ?? '') : value.name;
      const mode = name === 'Select' ? attribute(opening, 'mode') : undefined;
      if (mode && this.reader.read(mode, env) === 'tags') return;
      return antd[name];
    }
    if (!(value instanceof Closure) || depth > 3) return;
    // The wrapper forwards its change handler either by name or with the remaining props.
    const inner = openings(value.fn);
    const named = inner.filter((item) => attribute(item, 'onChange'));
    const spread = inner.filter((item) => item.attributes.properties.some(ts.isJsxSpreadAttribute));
    for (const item of [...named, ...spread]) {
      const kind = this.kindOf(item.tagName, item, value.env, depth + 1);
      if (kind) return kind;
    }
    return;
  }
  /** Bindings inside the `render` prop of a Controller. */
  renderScope(controller: Opening, env: Env, value: Value): Env {
    const render = attribute(controller, 'render');
    const fn = render && unwrap(render);
    const scope = new Map(env);
    if (!fn || !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) return scope;
    const [parameter] = fn.parameters;
    const field = new Map<string, Value>([
      ['name', unknown],
      ['value', value],
      ['onChange', new Spy('#change')],
      ['onBlur', new Spy('#blur')],
      ['ref', unknown],
      ['disabled', undefined],
    ]);
    const state = new Map<string, Value>([
      ['error', undefined],
      ['invalid', false],
    ]);
    if (parameter)
      this.reader.bind(
        parameter.name,
        new Map<string, Value>([
          ['field', field],
          ['fieldState', state],
          ['formState', unknown],
        ]),
        scope,
      );
    return scope;
  }
  private labels(element: Opening, controller: Opening, env: Env): Copy[] {
    const own = attribute(element, 'label');
    if (own) return this.copies(own, env);
    const { body } = this.subject.fn;
    for (
      let node: ts.Node = element.parent;
      node !== body && node !== this.subject.fn;
      node = node.parent
    ) {
      if (!ts.isJsxElement(node) && !ts.isJsxFragment(node)) continue;
      const inside = openings(node);
      const controllers = inside.filter((item) => item.tagName.getText() === 'Controller');
      if (controllers.some((item) => item !== controller)) break;
      for (const item of inside) {
        const label = attribute(item, 'label');
        const copies = label
          ? this.copies(label, env)
          : item.tagName.getText() === 'label'
            ? this.childCopies(item, env)
            : [];
        if (copies.length) return copies;
      }
    }
    return this.childCopies(element, env);
  }
  private readFields(body: ts.Node, env: Env) {
    for (const controller of openings(body)) {
      if (!this.isExternal(controller.tagName, library, 'Controller')) continue;
      const attr = attribute(controller, 'name');
      const name = attr ? this.reader.read(attr, env) : unknown;
      const render = attribute(controller, 'render');
      if (typeof name !== 'string' || !render) continue;
      const scope = this.renderScope(controller, env, unknown);
      const inside = openings(render);
      let element: Opening | undefined;
      let control: Control | undefined;
      for (const item of inside) {
        const spread = item.attributes.properties.some(
          (entry) =>
            ts.isJsxSpreadAttribute(entry) && this.reader.read(entry.expression, scope) !== unknown,
        );
        if (!attribute(item, 'onChange') && !spread) continue;
        control = this.kindOf(item.tagName, item, scope);
        element = item;
        if (control) break;
      }
      const text = render.getText();
      const shown =
        /\bfieldState\b[^;]*\berror\b|\berror\b[^;]*\bmessage\b/.test(text) ||
        new RegExp('errors\\??\\.(?:' + name.replace(/\W/g, '\\$&') + ')\\b').test(text);
      const labels = element ? this.labels(element, controller, scope).slice(0, 4) : [];
      const hint = element && attribute(element, 'placeholder');
      const placeholders = hint ? this.copies(hint, scope).slice(0, 4) : [];
      const usable =
        control &&
        element &&
        /^[A-Za-z_$][\w$]{0,63}$/.test(name) &&
        safeName(name) &&
        (labels.length || placeholders.length || attribute(element, 'name'));
      this.fields.push({
        name,
        controller,
        shown,
        ...(element ? { element } : {}),
        ...(usable && control ? { template: { name, control, labels, placeholders } } : {}),
      });
    }
  }

  // Providers -----------------------------------------------------------------
  private readProviders(): FormTemplate['providers'] | undefined {
    const needs = { query: false, redux: false };
    let router: FormTemplate['providers']['router'];
    const queue: ts.Node[] = [this.subject.fn];
    const visited = new Set<ts.Node>(queue);
    let nodes = 0;
    const visit = (node: ts.Node): void => {
      if (++nodes > 60_000 || ts.isTypeNode(node)) return;
      this.budget.check();
      if (
        ts.isIdentifier(node) &&
        !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) &&
        !ts.isJsxAttribute(node.parent) &&
        !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)
      ) {
        const found = this.reader.declaration(node);
        if (found instanceof External) {
          const { module, name } = found;
          if (module === 'react-redux' && /^use[A-Z]|^connect$/.test(name)) needs.redux = true;
          if (module === '@tanstack/react-query' && /^use[A-Z]/.test(name)) needs.query = true;
          if (
            (module === 'react-router' || module === 'react-router-dom') &&
            /^use[A-Z]|^[A-Z]/.test(name)
          )
            router ??= module;
        } else if (
          found &&
          (ts.isFunctionDeclaration(found) || ts.isVariableDeclaration(found)) &&
          !visited.has(found)
        ) {
          visited.add(found);
          queue.push(found);
        }
      }
      ts.forEachChild(node, visit);
    };
    for (const node of queue) ts.forEachChild(node, visit);
    const store = needs.redux ? this.store() : undefined;
    if (needs.redux && !store) return;
    return {
      ...(needs.query ? { query: true as const } : {}),
      ...(router ? { router } : {}),
      ...(store ? { redux: store } : {}),
    };
  }
  private store(): FormTemplate['providers']['redux'] {
    for (const file of this.project.files.values())
      for (const statement of file.statements) {
        if (!ts.isVariableStatement(statement) || !modifier(statement, ts.SyntaxKind.ExportKeyword))
          continue;
        for (const { name, initializer } of statement.declarationList.declarations) {
          const call = initializer && unwrap(initializer);
          if (!ts.isIdentifier(name) || !call || !ts.isCallExpression(call)) continue;
          const found = this.reader.declaration(call.expression);
          if (
            found instanceof External &&
            /^(?:@reduxjs\/toolkit|redux)$/.test(found.module) &&
            /^(?:configureStore|createStore|legacy_createStore)$/.test(found.name)
          )
            return { file: file.fileName.slice(virtualRoot.length), name: name.text };
        }
      }
    return;
  }

  // Evaluation helpers ----------------------------------------------------------
  /** Whether the conditions around a node let it render. */
  visible(node: ts.Node, env: Env): boolean | typeof unknown {
    let result: boolean | typeof unknown = true;
    const { fn } = this.subject;
    for (
      let child = node, parent = node.parent;
      child !== fn;
      child = parent, parent = parent.parent
    ) {
      let test: boolean | typeof unknown = true;
      if (ts.isConditionalExpression(parent) && child !== parent.condition) {
        const value = truthy(this.reader.read(parent.condition, env));
        test = value === unknown ? unknown : value === (child === parent.whenTrue);
      } else if (
        ts.isBinaryExpression(parent) &&
        parent.right === child &&
        parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      )
        test = truthy(this.reader.read(parent.left, env));
      if (test === false) return false;
      if (test === unknown) result = unknown;
    }
    return result;
  }
  attribute(node: Opening, name: string) {
    return attribute(node, name);
  }
  sourceOf(node: ts.Node) {
    return sourceOf(node);
  }
}

/** A readable value for a prop. Different props get different text. */
export function sampleOf(shape: TestShape, name: string): Data {
  if (shape.kind === 'union') {
    const record = shape.options.find((option) => option.kind === 'record');
    // A nullable record usually decides whether the component opens at all.
    if (record) return sampleOf(record, name);
    return shape.options.some((option) => option.kind === 'null')
      ? null
      : sampleOf(mainShape(shape), name);
  }
  switch (shape.kind) {
    case 'number':
      return 1;
    case 'boolean':
      return false;
    case 'string':
      return /(?:date|At|On)$/.test(name) ? '2026-01-15' : 'Sample ' + name;
    case 'enum':
      return shape.values.includes(null) ? null : (shape.values[0] ?? null);
    case 'array':
      return [sampleOf(shape.item, name)];
    case 'record':
      return Object.fromEntries(
        Object.entries(shape.fields)
          .filter(([key]) => !shape.optional?.includes(key))
          .map(([key, item]) => [key, sampleOf(item, key)]),
      );
    default:
      return shape.kind === 'map' ? {} : null;
  }
}
