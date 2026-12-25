import { safe } from './test-review.js';

export type Requirement = {
  id: string;
  version: number;
  // An exported name, optionally qualified as "src/file.ts#name".
  target: string;
  rule: string;
  // Canonical JSON. A blank expectation means the specification left it open.
  examples: { input: string; expected: string }[];
};
export type RequirementIssue = {
  code:
    | 'format'
    | 'limit'
    | 'empty'
    | 'id'
    | 'version'
    | 'target'
    | 'rule'
    | 'example'
    | 'duplicate'
    | 'conflict';
  at: string;
};
type Draft = {
  at: string;
  id: unknown;
  version: unknown;
  target: unknown;
  rule: unknown;
  examples: { input: unknown; expected?: unknown }[];
};

export const maxSpecification = 65536;
const maxRules = 64;
const maxExamples = 12;
const broken = Symbol('unreadable cell');

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function only(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).every((key) => keys.includes(key));
}
// JSON.stringify would silently turn an overflowing number into null.
function finite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(finite);
  return !record(value) || Object.values(value).every(finite);
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (record(value))
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + stable(value[key]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}

function fromJson(raw: string, issues: RequirementIssue[]): Draft[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    issues.push({ code: 'format', at: 'JSON' });
    return [];
  }
  if (
    !record(data) ||
    !only(data, ['schema', 'requirements']) ||
    data['schema'] !== 1 ||
    !Array.isArray(data['requirements'])
  ) {
    issues.push({ code: 'format', at: 'schema' });
    return [];
  }
  const drafts: Draft[] = [];
  for (const [index, item] of data['requirements'].entries()) {
    const at = 'requirements[' + index + ']';
    if (!record(item) || !only(item, ['id', 'version', 'target', 'rule', 'examples'])) {
      issues.push({ code: 'format', at });
      continue;
    }
    const examples: Draft['examples'] = [];
    const listed: unknown = item['examples'] ?? [];
    if (!Array.isArray(listed)) issues.push({ code: 'example', at });
    else
      for (const [row, example] of listed.entries()) {
        // A misspelled key must not pass for an open expectation.
        if (!record(example) || !only(example, ['input', 'expected']))
          issues.push({ code: 'example', at: at + '.examples[' + row + ']' });
        else
          examples.push({
            input: example['input'],
            ...(Object.hasOwn(example, 'expected') ? { expected: example['expected'] } : {}),
          });
      }
    drafts.push({
      at,
      id: item['id'],
      version: item['version'],
      target: item['target'],
      rule: item['rule'],
      examples,
    });
  }
  return drafts;
}

const inputNames = ['input', 'đầu vào', '入力'];
const expectedNames = ['expected', 'kỳ vọng', '期待値'];
function cellsOf(line: string) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => {
      const text = cell.trim().replaceAll('\\|', '|');
      return /^`[^`]*`$/.test(text) ? text.slice(1, -1).trim() : text;
    });
}
function cellValue(cell: string): unknown {
  try {
    return JSON.parse(cell);
  } catch {
    return broken;
  }
}

function fromMarkdown(raw: string, issues: RequirementIssue[]): Draft[] {
  const drafts: Draft[] = [];
  let current: (Draft & { text: string[]; explicit: boolean }) | undefined;
  let table: 'none' | 'divider' | 'rows' | 'skipped' = 'none';
  let fence: string | undefined;
  function finish() {
    // Headings without rule syntax or examples are ordinary prose.
    if (current?.explicit) drafts.push({ ...current, rule: current.text.join(' ') });
    current = undefined;
    table = 'none';
  }
  for (const [index, line] of raw.split(/\r\n?|\n/).entries()) {
    const at = 'L' + (index + 1);
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence)) fence = undefined;
      continue;
    }
    if (mark) {
      fence = mark;
      continue;
    }
    const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line)?.[1];
    if (heading) {
      finish();
      const parts = heading.split(/\s*[·|]\s*/);
      const version = /^v([1-9]\d*)$/i.exec(parts[1] ?? '')?.[1];
      current = {
        at,
        id: parts[0],
        version: version ? Number(version) : undefined,
        target: parts.length > 3 ? undefined : parts[2]?.replace(/^`(.*)`$/, '$1'),
        rule: '',
        examples: [],
        text: [],
        explicit: parts.length > 2 || !!version || /^[A-Za-z][A-Za-z0-9]*-\d+\b/.test(heading),
      };
      continue;
    }
    if (!/^\s*\|/.test(line)) {
      table = 'none';
      if (current && line.trim()) current.text.push(line.trim());
      continue;
    }
    const cells = cellsOf(line);
    if (table === 'none') {
      const [input = '', expected = ''] = cells.map((cell) => cell.normalize('NFC').toLowerCase());
      const example = inputNames.includes(input) || expectedNames.includes(expected);
      table = example ? 'divider' : 'skipped';
      if (!example) continue;
      if (
        !current ||
        cells.length !== 2 ||
        !inputNames.includes(input) ||
        !expectedNames.includes(expected)
      ) {
        issues.push({ code: 'example', at });
        table = 'skipped';
      }
      if (current) current.explicit = true;
    } else if (table === 'divider') {
      table = 'rows';
      if (cells.length !== 2 || !cells.every((cell) => /^:?-+:?$/.test(cell))) {
        issues.push({ code: 'example', at });
        table = 'skipped';
      }
    } else if (table === 'rows' && current) {
      const [input = '', expected = ''] = cells;
      const value = cellValue(input);
      const result = expected ? cellValue(expected) : undefined;
      if (cells.length !== 2 || value === broken || result === broken)
        issues.push({ code: 'example', at });
      else current.examples.push({ input: value, ...(expected ? { expected: result } : {}) });
    }
  }
  finish();
  if (fence) issues.push({ code: 'format', at: fence });
  return drafts;
}

/** Read a complete specification or report why it is unusable. Never import part of one. */
export function readRequirements(source: string): {
  requirements: Requirement[];
  issues: RequirementIssue[];
} {
  if (source.length > maxSpecification)
    return { requirements: [], issues: [{ code: 'limit', at: String(maxSpecification) }] };
  const raw = source.replace(/^\uFEFF/, '').trim();
  const issues: RequirementIssue[] = [];
  const drafts = /^[[{]/.test(raw) ? fromJson(raw, issues) : fromMarkdown(raw, issues);
  if (!drafts.length && !issues.length) issues.push({ code: 'empty', at: '' });
  if (drafts.length > maxRules) issues.push({ code: 'limit', at: String(maxRules) });
  const requirements: Requirement[] = [];
  const ids = new Set<string>();
  const answers = new Map<string, { id: string; expected: string }>();
  for (const draft of drafts.slice(0, maxRules)) {
    const { id, version, target, rule } = draft;
    const validId = typeof id === 'string' && /^[A-Za-z][A-Za-z0-9._-]{0,23}$/.test(id) && safe(id);
    const at = validId ? id + ' · ' + draft.at : draft.at;
    const before = issues.length;
    if (!validId) issues.push({ code: 'id', at });
    else if (ids.has(id.toLowerCase())) issues.push({ code: 'duplicate', at });
    else ids.add(id.toLowerCase());
    const validVersion =
      typeof version === 'number' && Number.isInteger(version) && version > 0 && version < 100000;
    if (!validVersion) issues.push({ code: 'version', at });
    const validTarget =
      typeof target === 'string' && /^(?:[^#\s]{1,240}#)?[A-Za-z_$][\w$]{0,159}$/.test(target);
    if (!validTarget) issues.push({ code: 'target', at });
    const text = typeof rule === 'string' ? rule.replace(/\p{Cc}+/gu, ' ').trim() : '';
    if (!text || text.length > 800) issues.push({ code: 'rule', at });
    if (draft.examples.length > maxExamples) issues.push({ code: 'limit', at });
    const examples: Requirement['examples'] = [];
    for (const [index, example] of draft.examples.slice(0, maxExamples).entries()) {
      const place = at + ' · #' + (index + 1);
      const open = !Object.hasOwn(example, 'expected');
      if (!Array.isArray(example.input) || !finite(example.input) || !finite(example.expected)) {
        issues.push({ code: 'example', at: place });
        continue;
      }
      const expected = open ? '' : JSON.stringify(example.expected);
      examples.push({ input: JSON.stringify(example.input), expected });
      if (open || !validTarget || !validId) continue;
      const key = target + ' ' + stable(example.input);
      const answer = stable(example.expected);
      const prior = answers.get(key);
      if (!prior) answers.set(key, { id, expected: answer });
      else if (prior.expected !== answer)
        issues.push({ code: 'conflict', at: prior.id + ' ↔ ' + place });
    }
    if (issues.length === before && validId && validVersion && validTarget)
      requirements.push({ id, version, target, rule: text, examples });
  }
  return issues.length ? { requirements: [], issues } : { requirements, issues };
}

export function appliesTo(requirement: Requirement, file: string, name: string) {
  return requirement.target === name || requirement.target === file + '#' + name;
}
export const requirementLabel = (requirement: Requirement) =>
  requirement.id + ' v' + requirement.version;
