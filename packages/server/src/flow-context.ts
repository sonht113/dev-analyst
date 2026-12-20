import { createHash } from 'node:crypto';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import { isSafeCacheContent } from '@devanalyst/cache';
import type {
  ComponentItem,
  ComponentRequest,
  ComponentUpdate,
  ScreenAnalysisResult,
  SourceReference,
} from '@devanalyst/core';

type Step = NonNullable<ComponentRequest['step']>;
type Snippets = NonNullable<ComponentUpdate['snippets']>;

function anchors(item: ComponentItem | undefined, step: Step): SourceReference[] {
  if (!item || (item.kind !== 'action' && item.kind !== 'control')) return [];
  if (item.kind === 'control' && item.related) return [];
  const action = item.kind === 'action' ? item : item.action;
  if (!action) return [];
  if (step.group === 'action') {
    if (step.index !== 0) return [];
    return [
      action.source,
      ...action.effects.flatMap((effect) => [
        ...(effect.via ?? []).map((hop) => hop.source),
        effect.source,
      ]),
    ];
  }
  if (step.group === 'effect') {
    const effect = action.effects[step.index];
    return effect ? [effect.source, ...(effect.via ?? []).map((hop) => hop.source).reverse()] : [];
  }
  const gate = item.kind === 'control' && item[step.group][step.index];
  return gate ? [gate.source] : [];
}

function safeBlock(lines: string[], range: SourceReference) {
  const { start, end } = range;
  if (!start || !end) return;
  const block = lines.slice(start.line - 1, end.line);
  const last = block.at(-1);
  if (last === undefined) return;
  block[block.length - 1] = last.slice(0, end.column - 1);
  block[0] = (block[0] ?? '').slice(start.column - 1);
  // Check the entire enclosing block before taking a window inside a long handler.
  const code = block.join('\n');
  if (
    !isSafeCacheContent(code) ||
    /\bcontentEditable\b|\btype\s*=\s*\{?\s*['"]password['"]/i.test(code) ||
    (/<\s*(?:input|textarea|select|option)\b/i.test(code) &&
      /\b(?:defaultValue|value)\s*=\s*\{?\s*['"\x60]/i.test(code))
  )
    return;
  return { block, source: range, code };
}

/** Only read worker-selected ranges belonging to the step in this client's current diagram. */
export async function flowContext(
  workspace: Pick<WorkspaceAccess, 'readSource'>,
  result: Pick<ScreenAnalysisResult, 'flowRanges' | 'hashes'>,
  items: readonly ComponentItem[],
  step: Step,
  budget: number,
): Promise<Snippets> {
  const snippets: Snippets = [];
  const files = new Map<string, string[]>();
  const visited = new Set<string>();
  const refs = anchors(items[step.item], step);
  for (const ref of refs) {
    if (snippets.length === 3 || visited.size >= 6) break;
    if (ref !== refs[0] && !snippets.length) break;
    const ranges = result.flowRanges?.[JSON.stringify(ref)];
    const range = ranges?.scope;
    if (!range?.start || !range.end || !ref.start || range.file !== ref.file) continue;
    const key = JSON.stringify(range);
    if (visited.has(key)) continue;
    visited.add(key);
    const { file, start, end } = range;
    if (!result.hashes[file]) continue;
    let lines = files.get(file);
    if (!lines) {
      if (files.size >= 3) break;
      const text = await workspace.readSource(file);
      if (createHash('sha256').update(text).digest('hex') !== result.hashes[file]) return [];
      lines = text.split(/\r\n?|\n|\u2028|\u2029/);
      files.set(file, lines);
    }
    const excerpt = safeBlock(lines, range);
    if (!excerpt) continue;
    const { block } = excerpt;
    const handler = ranges?.handler;
    const outer = handler?.file === file ? safeBlock(lines, handler) : undefined;
    const full = outer && (outer.block.length > 32 || outer.code.length > 4096) ? outer : excerpt;
    let from = Math.max(0, Math.min(ref.start.line - start.line - 14, block.length - 32));
    let to = Math.min(block.length, from + 32);
    while (from < to) {
      let code = block.slice(from, to).join('\n');
      const source = {
        file,
        start: from ? { line: start.line + from, column: 1 } : start,
        end:
          to === block.length
            ? end
            : { line: start.line + to - 1, column: (block[to - 1]?.length ?? 0) + 1 },
      };
      // A single generated line can exceed even the character limit on its own.
      if (from + 1 === to && code.length > 4096) {
        const offset = Math.max(
          0,
          Math.min(ref.start.column - source.start.column - 512, code.length - 1024),
        );
        const startColumn = source.start.column + offset;
        code = code.slice(offset, offset + 1024);
        source.start = { line: source.start.line, column: startColumn };
        source.end = { line: source.start.line, column: startColumn + code.length };
      }
      const clipped = code.length < full.code.length;
      const snippet = { code, source, ...(clipped ? { totalLines: full.block.length } : {}) };
      const size = Buffer.byteLength(JSON.stringify(snippet)) + 1;
      if (code && code.length <= 4096 && size <= budget) {
        // Reconstruct the same visible order, including skips for privacy and frame size.
        if (step.expand === snippets.length)
          return clipped ? [{ source: full.source, code: full.code }] : [];
        snippets.push(snippet);
        budget -= size;
        break;
      }
      const focus = ref.start.line - start.line;
      if (focus - from > to - focus - 1) from++;
      else to--;
    }
  }
  return step.expand === undefined ? snippets : [];
}

/** A full block may span several bridge messages. Keep every fragment within both limits. */
export function* snippetFrames({ source, code }: Snippets[number], budget: number) {
  const available = budget - Buffer.byteLength(JSON.stringify({ source, code: '' })) - 1;
  for (let offset = 0; offset < code.length;) {
    let length = Math.min(4096, available, code.length - offset);
    while (
      length > 0 &&
      Buffer.byteLength(JSON.stringify(code.slice(offset, offset + length))) - 2 > available
    )
      length = Math.floor(length / 2);
    if (length > 0 && /[\uD800-\uDBFF]/.test(code.charAt(offset + length - 1))) length--;
    if (length <= 0) throw new Error('Source frame too small');
    const part = code.slice(offset, offset + length);
    yield {
      snippet: { source, code: part },
      reset: offset === 0,
      last: offset + length === code.length,
    };
    offset += length;
  }
}
