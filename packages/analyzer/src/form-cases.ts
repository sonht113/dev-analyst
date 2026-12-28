import ts from 'typescript';
import type { TestPlan, TestShape } from '@devanalyst/core';
import { checkFieldRules, checkRules, type Check } from './form-rules.js';
import { sampleOf, type FormField, type FormModel } from './form-template.js';
import { mainShape, safeText, type Data } from './scenario-values.js';
import {
  Closure,
  contentOf,
  fromJson,
  Markup,
  Rules,
  toJson,
  truthy,
  unknown,
  type Effects,
  type Env,
  type Value,
} from './static-values.js';
import { property, unwrap } from './syntax.js';

type Case = TestPlan['cases'][number];
type Inputs = Readonly<Record<string, Data>>;
interface Outcome {
  /** Missing when source does not determine the result. */
  readonly expected?: { submitted: boolean | Data[]; errors: string[] };
  readonly checks: ReadonlyMap<string, Check>;
  readonly values: ReadonlyMap<string, Value>;
  readonly blocked: boolean;
}
/** The generated test fixes its clock at 2026-01-15, so this day is close and in the future. */
const day = '2026-01-20';
const texts = [
  'Sample',
  'サンプル',
  '1',
  '10',
  '1.0.0',
  '192.168.0.1',
  '#FF5722',
  '2026-01-20',
  '090-1234-5678',
  '123-4567',
  'ABC123',
  'sample@example.com',
  'https://example.com',
  '',
];
const wrongTexts = ['', 'Sample', '12', '-1', '1.5', '999999999', 'サンプル', 'Sample 😀'];
const blank = (value: Value) =>
  value === '' || value === null || value === undefined || value === false;

function data(value: Value): Data {
  const parsed: Data = JSON.parse(JSON.stringify(toJson(value) ?? null));
  return parsed;
}
function safe(value: Data): boolean {
  if (typeof value === 'string') return safeText(value);
  return value === null || typeof value !== 'object' || Object.values(value).every(safe);
}

export class FormSimulation {
  private readonly effects: readonly ts.Expression[];
  constructor(private readonly model: FormModel) {
    const effects: ts.Expression[] = [];
    const { body } = model.subject.fn;
    if (body && ts.isBlock(body))
      for (const statement of body.statements) {
        const call = ts.isExpressionStatement(statement) && unwrap(statement.expression);
        const [callback] = call && ts.isCallExpression(call) ? call.arguments : [];
        if (
          call &&
          ts.isCallExpression(call) &&
          callback &&
          /^(?:React\.)?use(?:Layout)?Effect$/.test(call.expression.getText())
        )
          effects.push(callback);
      }
    this.effects = effects;
  }
  /** Apply the reset and setValue calls of the effects. False means that they are not certain. */
  private settle(env: Env, values: Map<string, Value>, defaults: Value, first: boolean): boolean {
    const { reader } = this.model;
    let certain = true;
    for (const node of this.effects) {
      const { calls, uncertain } = reader.observe(() => reader.call(reader.read(node, env), []));
      if (uncertain && /\b(?:reset|setValue|resetField)\b/.test(node.getText())) certain = false;
      for (const { name, args } of calls) {
        const [target, value] = args;
        if (name === '#setValue' && typeof target === 'string') values.set(target, value);
        else if (name === '#reset' && first) {
          const next = target === undefined ? defaults : target;
          values.clear();
          if (next instanceof Map) for (const [key, item] of next) values.set(key, item);
          else certain = false;
        } else if (name === '#resetField') certain = false;
      }
    }
    return certain;
  }
  /** The options of a select or a radio group, by visible text. */
  options(field: FormField, env: Env, current: Value = undefined): ReadonlyMap<string, Value> {
    const options = new Map<string, Value>();
    if (!field.element) return options;
    const scope = this.model.renderScope(field.controller, env, current);
    const node = field.element.parent;
    const markup = this.model.reader.read(
      ts.isJsxElement(node) && node.openingElement === field.element ? node : field.element,
      scope,
    );
    if (!(markup instanceof Markup)) return options;
    const add = (label: Value, value: Value) => {
      const text = contentOf(label);
      if (typeof text === 'string' && text.trim() && value !== unknown && safeText(text))
        options.set(text.trim(), value);
    };
    const listed = markup.attributes.get('options');
    if (Array.isArray(listed))
      for (const item of listed) {
        if (typeof item === 'string' || typeof item === 'number') add(item, item);
        else if (item instanceof Map && !item.get('disabled'))
          add(item.get('label') ?? item.get('value'), item.get('value'));
      }
    const visit = (value: Value): void => {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value instanceof Markup) {
        const text = contentOf([...value.children]);
        if (value.attributes.has('value')) {
          if (!value.attributes.get('disabled')) add(text, value.attributes.get('value'));
        } else value.children.forEach(visit);
      }
    };
    if (!options.size) markup.children.forEach(visit);
    return options;
  }
  /** Options after these inputs. Without inputs, only options that never change are listed. */
  choices(field: FormField, props: Inputs, inputs?: Inputs): string[] {
    if (inputs) {
      const state = this.apply(props, inputs);
      return state ? [...this.options(field, state.env, state.values.get(field.name)).keys()] : [];
    }
    this.model.reader.watched = undefined;
    return [...this.options(field, this.model.environment(props)).keys()];
  }
  private change(field: FormField, input: Data, env: Env, values: Map<string, Value>) {
    const { reader } = this.model;
    const element = field.element;
    const control = field.template?.control;
    if (!element || !control || !field.template) return false;
    const scope = this.model.renderScope(field.controller, env, values.get(field.name));
    if (this.model.visible(field.controller, env) !== true) return false;
    if (this.model.visible(element, scope) !== true) return false;
    for (const name of ['disabled', 'readOnly']) {
      const node = this.model.attribute(element, name);
      if (node && truthy(reader.read(node, scope)) !== false) return false;
      const flag = element.attributes.properties.some(
        (item) => ts.isJsxAttribute(item) && item.name.getText() === name && !item.initializer,
      );
      if (flag) return false;
    }
    let value: Value = fromJson(input);
    if (control === 'select' || control === 'radio') {
      const options = this.options(field, env, values.get(field.name));
      const pick = (label: Value): Value =>
        typeof label === 'string' && options.has(label) ? options.get(label) : unknown;
      value = Array.isArray(value) ? value.map(pick) : pick(value);
      if (value === unknown || (Array.isArray(value) && value.includes(unknown))) return false;
    }
    const handler = this.model.attribute(element, 'onChange');
    if (!handler) {
      values.set(field.name, value);
      return true;
    }
    const apply = (argument: Value): { calls: Effects['calls']; found: boolean; value: Value } => {
      const { calls } = reader.observe(() => reader.call(reader.read(handler, scope), [argument]));
      const last = calls.filter((call) => call.name === '#change').at(-1)?.args[0];
      const target = last instanceof Map ? last.get('target') : undefined;
      return {
        calls,
        found: calls.some((call) => call.name === '#change'),
        value: target instanceof Map ? target.get('value') : last,
      };
    };
    // Wrappers pass a plain value. Native elements and some antd controls pass an event.
    let result = apply(value);
    if (!result.found || result.value === unknown) {
      const target = new Map<string, Value>([
        ['value', value],
        ['checked', value],
      ]);
      const event = apply(
        new Map<string, Value>([
          ['target', target],
          ['currentTarget', target],
        ]),
      );
      if (event.found && event.value !== unknown) result = event;
    }
    if (!result.found) return false;
    values.set(field.name, result.value);
    for (const { name, args } of result.calls)
      if (name === '#setValue' && typeof args[0] === 'string') values.set(args[0], args[1]);
    return true;
  }
  private schema(env: Env): { fields: ReadonlyMap<string, Value>; certain: boolean } | undefined {
    const { reader, config } = this.model;
    const resolver = property(config, 'resolver');
    if (!resolver) return;
    const none = { fields: new Map<string, Value>(), certain: false };
    const call = unwrap(resolver);
    if (
      !ts.isCallExpression(call) ||
      call.arguments.length !== 1 ||
      !/^yupResolver$/.test(call.expression.getText()) ||
      !call.arguments[0]
    )
      return none;
    const rules = reader.read(call.arguments[0], env);
    if (!(rules instanceof Rules) || rules.kind !== 'object') return none;
    const fields = new Map<string, Value>();
    let certain = true;
    for (const { name, args } of rules.steps) {
      const [shape] = args;
      if ((name === 'create' || name === 'shape') && shape instanceof Map)
        for (const [key, value] of shape) fields.set(key, value);
      else if (!['required', 'defined', 'label', 'strict'].includes(name)) certain = false;
    }
    return { fields, certain };
  }
  /** Undefined when a listed control cannot be filled in with these props. */
  private apply(props: Inputs, inputs: Inputs) {
    const { model } = this;
    const { reader } = model;
    reader.watched = undefined;
    const env = model.environment(props);
    const node = property(model.config, 'defaultValues');
    const defaults = node ? reader.read(node, env) : new Map<string, Value>();
    const values = new Map<string, Value>(defaults instanceof Map ? defaults : []);
    reader.watched = values;
    let certain = this.settle(env, values, defaults, true) && defaults instanceof Map;
    for (const field of model.fields) {
      const input = inputs[field.name];
      if (input === undefined) continue;
      if (!this.change(field, input, env, values)) return;
      certain = this.settle(env, values, defaults, false) && certain;
    }
    return { env, values, certain };
  }
  run(props: Inputs, inputs: Inputs): Outcome | undefined {
    const { model } = this;
    const { reader } = model;
    const state = this.apply(props, inputs);
    if (!state) return;
    const { env, values } = state;
    let { certain } = state;
    const checks = new Map<string, Check>();
    const schema = this.schema(env);
    if (schema)
      for (const [name, rules] of schema.fields)
        checks.set(name, checkRules(rules, values.get(name), values, reader));
    else
      for (const { name, controller } of model.fields) {
        const rules = model.attribute(controller, 'rules');
        checks.set(
          name,
          checkFieldRules(rules && reader.read(rules, env), values.get(name), reader),
        );
      }
    if (schema && !schema.certain) certain = false;
    const failed = [...checks].filter(([, check]) => check.ok === false);
    const outcome = { checks, values, blocked: failed.length > 0 };
    if (failed.length) {
      const errors: string[] = [];
      for (const [name, check] of failed) {
        if (!model.fields.some((field) => field.name === name && field.shown)) continue;
        if (check.message === undefined || !safeText(check.message)) return outcome;
        if (!errors.includes(check.message)) errors.push(check.message);
      }
      return errors.length <= 12 ? { ...outcome, expected: { submitted: false, errors } } : outcome;
    }
    if (!certain || [...checks.values()].some((check) => check.ok === unknown)) return outcome;
    const cast = new Map(values);
    for (const [name, check] of checks) if (cast.has(name)) cast.set(name, check.value);
    // The picker decides the format, so only the presence of a chosen day is known.
    for (const { name, template } of model.fields)
      if (template?.control === 'date' && inputs[name] !== undefined) cast.set(name, unknown);
    const handler = model.handler(env);
    const { calls, uncertain } = reader.observe(() => reader.call(handler, [cast]));
    const props_ = calls.filter((call) => !call.name.startsWith('#'));
    const target = props_.filter((call) => call.name === model.template?.submit.callback);
    if (uncertain) return outcome;
    if (!target.length) return { ...outcome, expected: { submitted: false, errors: [] } };
    if (target.length > 1) return outcome;
    const payload: Data[] = [];
    for (const argument of target[0]?.args ?? []) {
      // The test compares the arguments before the first function.
      if (argument instanceof Closure) break;
      payload.push(data(argument));
    }
    const fits = safe(payload) && JSON.stringify(payload).length <= 800;
    return { ...outcome, expected: { submitted: fits ? payload : true, errors: [] } };
  }
}

function fieldShape(field: FormField, choices: readonly string[]): TestShape {
  switch (field.template?.control) {
    case 'number':
      return { kind: 'number' };
    case 'check':
    case 'switch':
      return { kind: 'boolean' };
    case 'select':
    case 'radio':
      return choices.length && choices.length <= 16
        ? { kind: 'enum', values: [...choices] }
        : { kind: 'string' };
    default:
      return { kind: 'string' };
  }
}

function sizeOf(shape: TestShape): number {
  const parts =
    shape.kind === 'array' || shape.kind === 'map'
      ? [shape.item]
      : shape.kind === 'union'
        ? shape.options
        : shape.kind === 'record'
          ? Object.values(shape.fields)
          : [];
  return parts.reduce((total, part) => total + sizeOf(part), 1);
}
/** The browser accepts a limited number of nested shapes. Large props stay editable as JSON. */
function propShapes(
  props: FormModel['props'],
  budget: number,
): Extract<TestShape, { kind: 'record' }> {
  const fields: Record<string, TestShape> = {};
  const optional: string[] = [];
  let left = budget - props.filter((prop) => !prop.optional).length;
  for (const prop of [...props].sort((a, b) => Number(a.optional) - Number(b.optional))) {
    const extra = sizeOf(prop.shape) - (prop.optional ? 0 : 1);
    if (prop.optional && left < 1) continue;
    fields[prop.name] = extra <= left ? prop.shape : { kind: 'json' };
    left -= extra <= left ? extra : prop.optional ? 1 : 0;
    if (prop.optional) optional.push(prop.name);
  }
  return { kind: 'record', fields, ...(optional.length ? { optional } : {}) };
}

/** Interaction cases for a form whose template is known. */
export function formPlan(model: FormModel): TestPlan {
  const { reader, template } = model;
  const simulation = new FormSimulation(model);
  const fields = model.fields.filter((field) => field.template);
  let props: Record<string, Data> = model.baseProps();
  const run = (inputs: Inputs, extra: Inputs = {}) =>
    simulation.run({ ...props, ...extra }, inputs);
  const choices = new Map(fields.map((field) => [field.name, simulation.choices(field, props)]));
  const env = model.environment(props);
  const limit = (field: FormField, name: string) => {
    const node = field.element && model.attribute(field.element, name);
    const value = node ? reader.read(node, env) : undefined;
    return typeof value === 'number' ? value : undefined;
  };
  const multiple = (field: FormField) => {
    const node = field.element && model.attribute(field.element, 'mode');
    return !!node && reader.read(node, env) === 'multiple';
  };
  function candidates(field: FormField, inputs: Inputs): Data[] {
    switch (field.template?.control) {
      case 'number':
        return [1, 10, 100, 1000, 0];
      case 'date':
        return [day];
      case 'check':
      case 'switch':
        return [true, false];
      case 'select':
      case 'radio': {
        const names = simulation.choices(field, props, inputs);
        return multiple(field) ? names.map((name) => [name]) : names;
      }
      default: {
        const maximum = limit(field, 'maxLength') ?? Infinity;
        const examples = (field.template?.placeholders ?? []).flatMap(({ text }) => {
          const example = text && /^(?:例|ex|e\.g\.)\s*[:：.]?\s*(.+)$/i.exec(text)?.[1];
          return example && safeText(example) ? [example] : [];
        });
        return [...examples, ...texts].filter((text) => text.length <= maximum);
      }
    }
  }
  const acceptable = (field: FormField, outcome: Outcome | undefined) =>
    outcome && outcome.checks.get(field.name)?.ok !== false;

  // Fill in every control. A second pass handles rules that depend on another field.
  function fill(only: (field: FormField) => boolean): Record<string, Data> {
    const inputs: Record<string, Data> = {};
    for (let pass = 0; pass < 2; pass++)
      for (const field of fields) {
        if (!only(field)) continue;
        if (field.name in inputs && acceptable(field, run(inputs))) continue;
        delete inputs[field.name];
        for (const candidate of candidates(field, inputs)) {
          const next = { ...inputs, [field.name]: candidate };
          const outcome = run(next);
          if (!acceptable(field, outcome)) continue;
          const shown = outcome?.values.get(field.name);
          // Skip text that the control removes.
          if (candidate !== '' && candidate !== false && blank(shown ?? '')) continue;
          inputs[field.name] = candidate;
          break;
        }
      }
    return inputs;
  }
  const toggles = (field: FormField) =>
    ['check', 'switch', 'radio'].includes(field.template?.control ?? '');
  const start = run({});
  const rejected = (outcome: Outcome | undefined) =>
    [...(outcome?.checks ?? [])].filter(([, check]) => check.ok === false).map(([name]) => name);
  const needed = (field: FormField) => rejected(start).includes(field.name);
  const plain = props;
  let base = fill((field) => !toggles(field) || needed(field));
  if (run(base)?.blocked) {
    // A control that the test cannot use can still receive its value from a prop.
    for (const { name, optional, shape } of model.props) {
      const record = mainShape(shape);
      if (!optional || record.kind !== 'record') continue;
      const value = Object.fromEntries(
        Object.entries(record.fields).map(([key, item]) => [key, sampleOf(mainShape(item), key)]),
      );
      if (run(base, { [name]: value })?.blocked !== false) continue;
      props = { ...props, [name]: value };
      base = fill((field) => !toggles(field) || needed(field));
      break;
    }
  }

  const rules: TestPlan['rules'] = [];
  const copy = (item: { prop?: string | undefined; text?: string | undefined } | undefined) =>
    item?.text ?? item?.prop;
  const submit = template?.submit;
  const trigger = model.trigger;
  if (trigger)
    rules.push({
      source: model.sourceOf(trigger),
      text: (copy(submit?.copies[0]) ?? '') + ' → ' + (submit?.callback ?? ''),
    });
  for (const field of fields) {
    const label = copy(field.template?.labels[0]) ?? copy(field.template?.placeholders[0]);
    rules.push({
      source: model.sourceOf(field.controller.tagName),
      text: (label ? label + ' → ' : '') + field.name,
    });
  }
  const ruleOf = (field: FormField | undefined) => (field ? fields.indexOf(field) + 1 : 0);

  const cases: Case[] = [];
  const inputsSeen = new Set<string>();
  let omitted = 0;
  function add(
    kind: Case['kind'],
    rule: number,
    inputs: Inputs,
    extra: Inputs = {},
    from: Inputs = props,
  ) {
    const input = JSON.stringify([inputs, { ...from, ...extra }]);
    const outcome = simulation.run({ ...from, ...extra }, inputs);
    if (!outcome || inputsSeen.has(input) || input.length > 4096) return false;
    if (cases.length >= 12) {
      omitted++;
      return false;
    }
    inputsSeen.add(input);
    const expected = outcome.expected && JSON.stringify(outcome.expected);
    cases.push({
      kind,
      rule,
      input,
      ...(expected && expected.length <= 1024 ? { expectedJson: expected } : {}),
    });
    return true;
  }
  const complete = run(base)?.blocked === false;
  if (complete) add('base', 0, base);
  add('empty', 0, {}, {}, plain);

  // One wrong value per rule, with every other field valid.
  const messages = new Set<string>();
  const key = (field: FormField, outcome: Outcome) =>
    field.name + ':' + (outcome.checks.get(field.name)?.message ?? '');
  if (start) for (const field of fields) if (needed(field)) messages.add(key(field, start));
  for (const field of complete ? fields : []) {
    const control = field.template?.control;
    if (control !== 'text' && control !== 'number') continue;
    const maximum = limit(field, control === 'text' ? 'maxLength' : 'max') ?? Infinity;
    const wrong: Data[] =
      control === 'text'
        ? [...wrongTexts, ...[51, 101].map((size) => 'x'.repeat(size))].filter(
            (text) => text.length <= maximum,
          )
        : [0, 2, 1000, 1_000_000].filter(
            (value) => value <= maximum && value >= (limit(field, 'min') ?? 0),
          );
    let found = 0;
    for (const value of wrong) {
      const outcome = run({ ...base, [field.name]: value });
      if (!outcome || found >= 2) continue;
      const others = rejected(outcome);
      if (others.length !== 1 || others[0] !== field.name) continue;
      if (value !== '' && blank(outcome.values.get(field.name) ?? '')) continue;
      if (messages.has(key(field, outcome))) continue;
      messages.add(key(field, outcome));
      if (add('boundary', ruleOf(field), { ...base, [field.name]: value })) found++;
    }
  }

  // Choices and optional props that make another field required.
  const minimal = complete
    ? Object.fromEntries(Object.entries(base).filter(([name]) => rejected(start).includes(name)))
    : {};
  const variants: Record<string, Data>[] = [
    {},
    ...model.props.flatMap(({ name, optional, shape }) => {
      const kind = mainShape(shape).kind;
      if (!optional || (kind !== 'string' && kind !== 'boolean')) return [];
      return [{ [name]: kind === 'boolean' ? true : sampleOf(mainShape(shape), name) }];
    }),
  ].slice(0, 16);
  let dependent = 0;
  for (const field of complete ? fields : [])
    for (const choice of field.template?.control === 'select' || toggles(field)
      ? candidates(field, minimal).slice(0, 12)
      : [])
      for (const extra of variants) {
        if (dependent >= 2) break;
        const inputs = { ...minimal, [field.name]: choice };
        const outcome = run(inputs, extra);
        const other = rejected(outcome).find((name) => name !== field.name);
        const target = fields.find((item) => item.name === other);
        if (!outcome || !target || messages.has(key(target, outcome))) continue;
        messages.add(key(target, outcome));
        if (add('branch', ruleOf(target), inputs, extra)) dependent++;
      }

  // The other state of each toggle still submits.
  let changed = 0;
  const initial = run(base);
  for (const field of complete ? fields : []) {
    if (!toggles(field) || changed >= 3) continue;
    for (const choice of candidates(field, base)) {
      const outcome = run({ ...base, [field.name]: choice });
      if (
        !outcome ||
        outcome.blocked ||
        outcome.values.get(field.name) === initial?.values.get(field.name)
      )
        continue;
      if (add('branch', ruleOf(field), { ...base, [field.name]: choice })) changed++;
      break;
    }
  }

  const fieldShapes = Object.fromEntries(
    fields.map((field) => {
      const shape = fieldShape(field, choices.get(field.name) ?? []);
      return [
        field.name,
        multiple(field) ? ({ kind: 'array', item: shape } satisfies TestShape) : shape,
      ];
    }),
  );
  return {
    parameters: [
      {
        name: 'fields',
        shape: { kind: 'record', fields: fieldShapes, optional: Object.keys(fieldShapes) },
      },
      // The result shape and the two parameters also count.
      {
        name: 'props',
        shape: propShapes(model.props, 72 - 2 * fields.length),
      },
    ],
    returns: ['record'],
    resultShape: {
      kind: 'record',
      fields: {
        submitted: {
          kind: 'union',
          options: [{ kind: 'boolean' }, { kind: 'array', item: { kind: 'json' } }],
        },
        errors: { kind: 'array', item: { kind: 'string' } },
      },
    },
    rules,
    cases,
    omitted,
    partial: !complete || cases.some((item) => item.expectedJson === undefined),
  };
}
