import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { workspaceTarget, type ProjectPaths } from '@devanalyst/analyzer';

/** The part of Vite's resolved `resolve.alias` entries that this module reads. */
export interface ViteAlias {
  readonly find: string | RegExp;
  readonly replacement: string;
  readonly customResolver?: unknown;
}
/** `/^@\//` and `/^@\/(.*)$/` are prefixes in disguise; any other expression stays unsupported. */
function prefixOf(find: RegExp): { readonly prefix: string; readonly captured: boolean } | null {
  if (find.flags) return null;
  const match = /^\^((?:\\[^\w\s]|[\w@~#%:/-])+)(\(\.[*+]\)\$?)?$/.exec(find.source);
  return match?.[1]
    ? { prefix: match[1].replace(/\\(.)/g, '$1'), captured: match[2] !== undefined }
    : null;
}
/**
 * Translate Vite aliases that point into the workspace. Vite takes the first entry that matches, so an
 * entry hidden by an earlier one is dropped. Packages, custom resolvers and general expressions are
 * left out, so such an import stays unresolved instead of getting a guessed target.
 */
export function viteAliasPaths(
  entries: readonly ViteAlias[],
  root: string,
  workspaceRoot: string,
): ProjectPaths {
  const paths: Record<string, string[]> = {};
  const earlier: string[] = [];
  const locate = (replacement: string): string | null => {
    if (!replacement.startsWith('/')) return workspaceTarget(workspaceRoot, replacement);
    // Vite reads `/src` from the project root before it tries the root of the file system.
    const local = resolve(root, '.' + replacement);
    return workspaceTarget(workspaceRoot, existsSync(local) ? local : replacement);
  };
  for (const { find, replacement, customResolver } of entries) {
    const expression = typeof find === 'string' ? null : prefixOf(find);
    const key = typeof find === 'string' ? find : expression?.prefix;
    if (!key || key.includes('*')) continue;
    const hidden = earlier.some((other) =>
      other.endsWith('/') ? key.startsWith(other) : key === other || key.startsWith(other + '/'),
    );
    if (hidden) continue;
    earlier.push(key);
    if (customResolver) continue;
    if (typeof find === 'string') {
      // Vite compares with `find + '/'`, so a remaining trailing slash never matches anything.
      if (key.endsWith('/')) continue;
      const target = locate(replacement);
      if (!target) continue;
      paths[key] = [target];
      paths[key + '/*'] = [target === '.' ? '*' : target + '/*'];
    } else if (expression && key.endsWith('/')) {
      const folder = expression.captured
        ? /^([^$]*\/)\$1$/.exec(replacement)?.[1]
        : /^[^$]*\/$/.exec(replacement)?.[0];
      const target = folder ? locate(folder) : null;
      if (target) paths[key + '*'] = [target === '.' ? '*' : target + '/*'];
    }
  }
  return paths;
}
