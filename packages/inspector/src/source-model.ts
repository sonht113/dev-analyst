import type {
  ComponentRequest,
  ComponentUpdate,
  InspectorItem,
  SourceLink,
  SourceReference,
} from '@devanalyst/core';
import { businessFlows, within } from './business-flow.js';
import type { ComponentSnapshot } from './component-client.js';
import {
  label,
  findingTitle,
  confidenceText,
  sourceDescription,
  type DisplayLanguage,
} from './inspection-strings.js';
import { doubtOf, words } from './qa-cases.js';
import { noteText, togetherText } from './request-trace.js';

const phases = {
  start: 'momentStart',
  after: 'momentAfter',
  error: 'momentError',
  always: 'momentAlways',
} as const;
export type SourceBlock = NonNullable<ComponentUpdate['snippets']>[number];
type Step = NonNullable<ComponentRequest['step']>;
export interface SourceRow {
  kind: string;
  title: string;
  name: string;
  source: SourceReference;
  detail?: string;
  step?: Step;
  code?: string;
  opening?: { canViewFile: boolean; item: number; snapshot: string; links: SourceBlock['links'] };
  group?: string;
  /** Why the position is not resolved, shown next to its code. */
  note?: string;
}

// Two calls can reach the same source range through different effect ordinals.
// Key the position by the issued request, without retaining a preview's text.
export function locationKey(row: SourceRow) {
  const step = row.step;
  return JSON.stringify([
    row.source,
    row.kind,
    step?.snapshot,
    step?.item,
    step?.group,
    step?.index,
    step?.via,
    step?.note,
  ]);
}

// Only reuse ordinals issued for this excerpt. Verify the token again at
// its absolute UTF-16 position before making it interactive in the file.
export function fileLinks(excerpt: SourceBlock, full: SourceBlock) {
  const start = excerpt.source.start;
  if (!start || excerpt.source.file !== full.source.file || !excerpt.links?.length) return [];
  const lines = full.code.split(/\r\n?|\n|\u2028|\u2029/);
  const local = excerpt.code.split(/\r\n?|\n|\u2028|\u2029/);
  return excerpt.links.flatMap((link) => {
    const row = start.line - 1 + link.row;
    const column = link.column + (link.row === 0 ? start.column - 1 : 0);
    const token = local[link.row]?.slice(link.column, link.column + link.length);
    return token?.length === link.length &&
      lines[row]?.slice(column, column + link.length) === token
      ? [{ ...link, row, column }]
      : [];
  });
}

/** The link at the same position of the file, in another block of that file. */
export function linkAt(from: SourceBlock, link: SourceLink, to: SourceBlock) {
  const place = ({ source: { file, start } }: SourceBlock, { row, column, length }: SourceLink) =>
    start && [file, start.line + row, column + (row === 0 ? start.column : 1), length].join(':');
  const wanted = place(from, link);
  return wanted ? to.links?.find((item) => place(to, item) === wanted) : undefined;
}

/**
 * Newer facts for positions that are already on screen. The reader and its history hold on to row
 * objects, so a known position keeps its object. The first row is always the selected element.
 */
export function updateRows(known: readonly SourceRow[], fresh: readonly SourceRow[]) {
  const unused = new Map(known.slice(1).map((row) => [locationKey(row), row]));
  return fresh.map((row, index) => {
    const key = locationKey(row);
    const old = index ? unused.get(key) : known[0];
    if (!old) return row;
    unused.delete(key);
    delete old.note;
    return Object.assign(old, row);
  });
}

function samePoint(a: SourceReference, b: SourceReference) {
  return (
    !!a.start &&
    a.file === b.file &&
    a.start.line === b.start?.line &&
    a.start.column === b.start.column
  );
}

// A call-path hop isn't a step. Only a returned range containing the original
// coordinate can be used, and expansion needs its ordinal before filtering.
export function matchingBlock(blocks: readonly SourceBlock[], ref: SourceReference) {
  const ordinal = blocks.findIndex((block) => within(block.source, ref));
  const block = blocks[ordinal];
  return block ? { block, ordinal } : undefined;
}

/** The smallest range with an issued edit target around this position. Ranges that hold the
 * selected element itself are left out, because the element already has its own target. */
export function editTargetAt(
  findings: readonly InspectorItem[],
  source: SourceReference,
  jsx: SourceReference,
) {
  const ranges = findings.flatMap((item) => [
    ...(item.evidence ? [{ id: item.id, source: item.evidence.source }] : []),
    ...item.trace.map((range, index) => ({ id: item.id + '-' + index, source: range })),
  ]);
  const size = ({ start, end }: SourceReference) =>
    start && end ? (end.line - start.line) * 1e6 + end.column - start.column : Infinity;
  return (
    ranges
      .filter((range) => within(range.source, source) && !within(range.source, jsx))
      .sort((a, b) => size(a.source) - size(b.source))[0] ?? null
  );
}

/** Descriptions can start with the traced path. The position already shows that. */
function reason(language: DisplayLanguage, item: InspectorItem) {
  const text = sourceDescription(language, item);
  const lines = text.split('\n');
  return (item.description.startsWith('Source path: ') ? lines.slice(1) : lines)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const behavior = {
  handler: 'action',
  api: 'api',
  navigation: 'navigation',
  state: 'state',
  effect: 'side-effect',
} as const;

/** What the file analysis adds to the rows of the component analysis: where the content comes
 * from and what stays unresolved. Conditions and handlers are listed only when the component
 * analysis has none, because it follows them further. */
function factRows(
  language: DisplayLanguage,
  findings: readonly InspectorItem[],
  known: readonly SourceRow[],
  settled: boolean,
) {
  const { t } = words(language);
  const has = (...kinds: string[]) => known.some((row) => kinds.includes(row.kind));
  const values: SourceRow[] = [];
  const rules: SourceRow[] = [];
  const unknowns: SourceRow[] = [];
  for (const item of findings) {
    const { evidence, group } = item;
    if (!evidence?.source.start || item.cacheStatus === 'stale') continue;
    if (known.some((row) => row.kind !== 'jsx' && samePoint(row.source, evidence.source))) continue;
    const unknown = item.confidence === 'UNKNOWN';
    const traced = group === 'call' || group in behavior;
    if (traced && (!settled || has('action'))) continue;
    // Plain props are readable in the opening tag. Resolved calls belong to their handler.
    if (!unknown && (group === 'purpose' || group === 'call' || group === 'limitation')) continue;
    const note = reason(language, item);
    const title = findingTitle(language, item);
    const row: SourceRow = { kind: group, title: label(language, group), name: title, ...evidence };
    if (group === 'value') row.title = t('Nội dung', 'Content', '表示内容');
    else if (group === 'visibility') {
      const guard = /^(.+) guard$/.exec(item.title);
      if (guard)
        row.name = findingTitle(language, { group, title: guard[1] + ': ' + item.description });
      row.kind = 'visible';
    } else if (group === 'handler') {
      const colon = title.indexOf(': ');
      if (colon > 0) {
        row.title = title.slice(0, colon);
        row.name = title.slice(colon + 2);
      }
    } else if (group === 'purpose') row.name = evidence.code.split('\n')[0]?.trim() || title;
    if (traced && group !== 'call') row.kind = behavior[group as keyof typeof behavior];
    row.detail = note;
    if (unknown) {
      row.detail = [row.title, note].filter(Boolean).join(' · ');
      row.kind = 'unknown';
      row.title = label(language, 'unknown');
      row.note = note;
      unknowns.push(row);
      continue;
    }
    if (
      (group === 'visibility' || group === 'disabled') &&
      (!settled || has(group === 'disabled' ? 'disabled' : 'visible'))
    )
      continue;
    if (item.confidence === 'INFERRED') {
      row.detail = [row.title, note].filter(Boolean).join(' · ');
      row.title = label(language, 'inferred');
    }
    (group === 'value' ? values : rules).push(row);
  }
  // A few open points stay visible. A long list would hide the positions that are known.
  if (unknowns.length > 4) for (const row of unknowns) row.group = label(language, 'unknown');
  return { values, rules, unknowns };
}

export function sourceRows(
  language: DisplayLanguage,
  jsx: SourceReference,
  tag: string,
  findings: readonly InspectorItem[],
  snapshot: ComponentSnapshot | null,
) {
  const { t } = words(language);
  const evidence = findings.flatMap((item) =>
    item.evidence && item.cacheStatus !== 'stale' && item.confidence !== 'UNKNOWN'
      ? [item.evidence]
      : [],
  );
  const base = evidence.find((e) => samePoint(jsx, e.source) && e.code.trimStart().startsWith('<'));
  const rows: SourceRow[] = [
    {
      kind: 'jsx',
      title: t('Phần tử', 'Element', '要素'),
      name: '<' + tag + '>',
      source: base?.source ?? jsx,
      ...(base ? { code: base.code } : {}),
    },
  ];
  // Some elements have no opening-tag excerpt. Only offer direct evidence
  // from this selection, never a sibling or an arbitrary location in the file.
  if (!base) {
    const direct = findings.find(
      (item) =>
        item.cacheStatus !== 'stale' &&
        item.confidence !== 'UNKNOWN' &&
        item.evidence?.code &&
        within(jsx, item.evidence.source),
    );
    if (direct?.evidence)
      rows.push({
        kind: 'local',
        name: findingTitle(language, direct),
        title: confidenceText(language, direct.confidence),
        ...direct.evidence,
      });
  }
  const warnings: string[] = [];
  const first = rows.length;
  const complete = (settled: boolean) => {
    const facts = factRows(language, findings, rows, settled);
    rows.splice(first, 0, ...facts.values, ...facts.rules);
    rows.push(...facts.unknowns);
    return rows;
  };
  if (!snapshot || snapshot.state !== 'READY')
    return { rows: complete(snapshot?.state === 'FAILED'), warnings };
  const item = snapshot.items.findIndex(
    (entry) => entry.kind === 'control' && !entry.related && samePoint(entry.source, jsx),
  );
  const control = snapshot.items[item];
  if (rows[0] && control?.kind === 'control' && (control.links?.length || control.canViewFile))
    rows[0].opening = {
      canViewFile: !!control.canViewFile,
      item,
      snapshot: snapshot.requestId,
      links: control.links,
    };
  const scope = snapshot.items.find((item) => item.kind === 'scope');
  const provenance = scope
    ? [
        label(language, scope.reused ? 'fresh' : 'miss'),
        new Date(scope.observedAt).toLocaleTimeString(language),
      ].join(' · ')
    : '';
  const flows = businessFlows(snapshot.items, jsx, false);
  if (snapshot.candidates > 1)
    warnings.push(
      label(language, 'ambiguousPlace').replace('{count}', String(snapshot.candidates)),
    );
  if (snapshot.limited || snapshot.completion === 'partial')
    warnings.push(label(language, snapshot.reason ?? 'partialAnalysis'));
  for (const { control, action } of flows) {
    if (!control) continue;
    const item = snapshot.items.indexOf(control);
    const step = (group: Step['group'], index: number) => ({
      snapshot: snapshot.requestId,
      item,
      group,
      index,
    });
    for (const kind of ['visible', 'disabled'] as const) {
      const title =
        kind === 'visible'
          ? t('Hiển thị khi', 'Shown when', '表示条件')
          : t('Bị khóa khi', 'Disabled when', '無効条件');
      for (const [index, gate] of control[kind].entries()) {
        rows.push({
          kind,
          title,
          name: gate.expression,
          source: gate.source,
          detail: gate.notes.join(' · '),
          step: step(kind, index),
        });
      }
    }
    rows.push({
      kind: 'action',
      title: action.event,
      name: action.handler,
      detail: [control.owner.name, action.when].filter(Boolean).join(' · '),
      source: action.source,
      step: step('action', 0),
    });
    // Preserve the original effect index even when setup and error paths are folded.
    const seen = new Set<string>();
    for (const [index, effect] of action.effects.entries()) {
      const request = step('effect', index);
      for (const [via, hop] of (effect.via ?? []).entries()) {
        const id = JSON.stringify([hop.name, hop.source]);
        if (!seen.has(id))
          rows.push({
            kind: 'hop',
            title: t('Lời gọi', 'Call', '呼び出し'),
            name: hop.name,
            source: hop.source,
            step: { ...request, via },
          });
        seen.add(id);
      }
      const phase = label(language, phases[effect.moment]);
      const uncertain = doubtOf(effect, language);
      const title =
        uncertain ||
        (effect.type === 'api'
          ? 'API'
          : effect.type === 'navigation'
            ? t('Điều hướng', 'Navigate', '遷移')
            : phase);
      const group =
        effect.type === 'state' && effect.moment !== 'error' && !uncertain ? phase : undefined;
      rows.push({
        kind: effect.type,
        title,
        name: effect.text,
        source: effect.source,
        step: request,
        detail: [
          phase !== title ? phase : null,
          togetherText(effect, action.effects, language),
          effect.when,
          effect.payload,
          ...effect.affects,
        ]
          .filter(Boolean)
          .join(' · '),
        ...(group ? { group } : {}),
        ...(effect.code ? { code: effect.code } : {}),
      });
      for (const [note, { kind, source }] of (effect.notes ?? []).entries()) {
        const id = JSON.stringify([kind, source]);
        // The request itself already shows an address that is only known at runtime.
        if (kind === 'dynamic' || seen.has(id)) continue;
        seen.add(id);
        rows.push({
          kind: 'note',
          title: t('Địa chỉ', 'Address', 'アドレス'),
          name: noteText(kind, language),
          source,
          step: { ...request, note },
        });
      }
      for (const derived of effect.derived ?? [])
        rows.push({
          kind: 'derived',
          title: t('Phụ thuộc', 'Depends on', '依存関係'),
          name: derived.name,
          source: derived.source,
          ...(group ? { group } : {}),
        });
    }
    if (!action.effects.length || action.limited)
      warnings.push(label(language, 'unknown') + ' · ' + label(language, 'partialAnalysis'));
  }
  return { rows: complete(true), warnings: [...new Set(warnings)], provenance };
}
