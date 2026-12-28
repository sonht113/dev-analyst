import { matches, Rules, truthy, unknown, type StaticReader, type Value } from './static-values.js';

/** `ok` is false only when a rule in source definitely rejects the value. */
export interface Check {
  readonly ok: boolean | typeof unknown;
  /** The value after the casts and transforms that the schema applies. */
  readonly value: Value;
  /** Present when source determines which message the form shows. */
  readonly message?: string;
}
const neutral = new Set([
  'create',
  'default',
  'defined',
  'label',
  'meta',
  'notRequired',
  'nullable',
  'optional',
  'trim',
  'typeError',
]);
const text = (value: Value) => (typeof value === 'string' ? value : undefined);

/** Expand `when` for the current values. Undefined means that the branch is not known. */
function applicable(
  rules: Rules,
  siblings: ReadonlyMap<string, Value>,
  reader: StaticReader,
  depth = 0,
): Rules | undefined {
  // Conditions apply to the complete schema, so rules after `when` also belong to it.
  let result = new Rules(
    rules.kind,
    rules.steps.filter((step) => step.name !== 'when'),
  );
  for (const { name, args } of rules.steps) {
    if (name !== 'when') continue;
    const [keys, options] = args;
    const names = Array.isArray(keys) ? keys : [keys];
    if (depth > 4 || !(options instanceof Map)) return;
    const values = names.map((key) => (typeof key === 'string' ? siblings.get(key) : unknown));
    const is = options.get('is');
    if (is === unknown || values.includes(unknown)) return;
    const primitive = is === null || typeof is !== 'object';
    const test = primitive
      ? values.every((value) => value === is)
      : truthy(reader.call(is, [...values]));
    if (test === unknown) return;
    const branch = options.get(test ? 'then' : 'otherwise');
    if (branch === undefined) continue;
    // A function returns the complete schema. A plain schema adds its rules.
    const next =
      branch instanceof Rules
        ? new Rules(result.kind, [...result.steps, ...branch.steps])
        : reader.call(branch, [result]);
    const nested = next instanceof Rules && applicable(next, siblings, reader, depth + 1);
    if (!nested) return;
    result = nested;
  }
  return result;
}

export function checkRules(
  schema: Value,
  input: Value,
  siblings: ReadonlyMap<string, Value>,
  reader: StaticReader,
): Check {
  if (!(schema instanceof Rules)) return { ok: unknown, value: input };
  const rules = applicable(schema, siblings, reader);
  if (!rules || input === unknown) return { ok: unknown, value: input };
  const has = (name: string) => rules.steps.some((step) => step.name === name);
  const messageOf = (name: string) =>
    text(rules.steps.filter((step) => step.name === name).at(-1)?.args[0]);
  let value = input;
  if (rules.kind === 'string' && typeof value === 'string' && has('trim')) value = value.trim();
  if (rules.kind === 'number' && typeof value === 'string') {
    const number = value.trim() === '' ? NaN : Number(value);
    if (Number.isNaN(number)) return failed(input, messageOf('typeError'));
    value = number;
  }
  const missing = value === undefined || value === null;
  if (has('required') && missing) return failed(value, messageOf('required'));
  if (value === null && !has('nullable')) return failed(value, messageOf('typeError'));
  if (value === undefined) return { ok: !has('defined'), value };
  if (value === null) return { ok: true, value };
  if (!['string', 'number', 'boolean', 'bool', 'mixed'].includes(rules.kind))
    return { ok: unknown, value };
  let uncertain = false;
  let failure: Check | undefined;
  for (const { name, args } of rules.steps) {
    const [first, second, third] = args;
    let ok: boolean | typeof unknown = true;
    let message = text(second);
    const size = typeof value === 'string' ? value.length : value;
    if (name === 'required') {
      ok = value !== '' || rules.kind !== 'string';
      message = text(first);
    } else if (name === 'min' || name === 'max')
      ok =
        typeof first === 'number' && typeof size === 'number'
          ? name === 'min'
            ? size >= first
            : size <= first
          : unknown;
    else if (name === 'length') ok = typeof first === 'number' ? size === first : unknown;
    else if (name === 'integer') {
      ok = Number.isInteger(value);
      message = text(first);
    } else if (name === 'positive') {
      ok = typeof value === 'number' && value > 0;
      message = text(first);
    } else if (name === 'oneOf')
      ok = Array.isArray(first) && !first.includes(unknown) ? first.includes(value) : unknown;
    else if (name === 'matches') {
      const options = second instanceof Map ? second : undefined;
      if (options) message = text(options.get('message'));
      ok =
        first instanceof RegExp && typeof value === 'string'
          ? (options?.get('excludeEmptyString') === true && value === '') || matches(first, value)
          : unknown;
    } else if (name === 'test') {
      const options = first instanceof Map ? first : undefined;
      message = text(options ? options.get('message') : second);
      const fn = options ? options.get('test') : (third ?? second);
      ok = truthy(reader.call(fn ?? unknown, [value]));
    } else if (!neutral.has(name)) ok = unknown;
    if (ok === unknown) uncertain = true;
    // The form shows the first failing rule. An earlier rule without a result could replace it.
    else if (!ok) failure ??= uncertain ? { ok: false, value } : failed(value, message);
  }
  return failure ?? { ok: uncertain ? unknown : true, value };
}
function failed(value: Value, message: string | undefined): Check {
  return { ok: false, value, ...(message ? { message } : {}) };
}

const order = ['required', 'min', 'max', 'maxLength', 'minLength', 'pattern', 'validate'];
/** The `rules` prop of a Controller, used when the form has no resolver. */
export function checkFieldRules(rules: Value, value: Value, reader: StaticReader): Check {
  if (rules === undefined) return { ok: true, value };
  if (!(rules instanceof Map) || value === unknown) return { ok: unknown, value };
  let uncertain = [...rules.keys()].some((name) => !order.includes(name) && name !== 'deps');
  const missing = value === undefined || value === null || value === '' || value === false;
  for (const name of order) {
    const rule = rules.get(name);
    // React Hook Form runs only `validate` for an optional empty value.
    if (rule === undefined || (missing && name !== 'required' && name !== 'validate')) continue;
    const nested = rule instanceof Map;
    const limit = nested ? rule.get('value') : rule;
    let message = nested ? text(rule.get('message')) : undefined;
    let ok: boolean | typeof unknown = unknown;
    if (name === 'required') {
      if (limit !== unknown) ok = !(limit && missing);
      message ??= text(limit);
    } else if (name === 'maxLength' || name === 'minLength') {
      if (typeof value !== 'string') ok = true;
      else if (typeof limit === 'number')
        ok = name === 'maxLength' ? value.length <= limit : value.length >= limit;
    } else if (name === 'max' || name === 'min') {
      if (typeof value === 'number' && typeof limit === 'number')
        ok = name === 'max' ? value <= limit : value >= limit;
    } else if (name === 'pattern') {
      if (typeof value === 'string' && limit instanceof RegExp) ok = matches(limit, value);
    } else if (!nested) {
      const result = reader.call(rule, [value]);
      if (result !== unknown) ok = result === undefined || result === true;
      message = text(result);
    }
    if (ok === unknown) uncertain = true;
    // React Hook Form stops at the first failure.
    else if (!ok) return uncertain ? { ok: false, value } : failed(value, message);
  }
  return { ok: uncertain ? unknown : true, value };
}
