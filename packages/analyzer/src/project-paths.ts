import ts from 'typescript';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

/** Module patterns of a project, with targets relative to its workspace root. */
export type ProjectPaths = Readonly<Record<string, readonly string[]>>;

const maxPatterns = 64;
const maxConfigBytes = 1024 * 1024;
const real = (path: string): string => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};
/**
 * Workspace-relative POSIX form of an absolute path, or null outside the workspace. A project can be
 * opened through a symbolic link while its bundler reports the real path, so both forms are compared.
 */
export function workspaceTarget(workspaceRoot: string, path: string): string | null {
  if (!isAbsolute(path)) return null;
  const roots = new Set([resolve(workspaceRoot), real(workspaceRoot)]);
  for (const target of new Set([resolve(path), real(path)]))
    for (const root of roots) {
      const inside = relative(root, target);
      if (inside === '') return '.';
      if (inside !== '..' && !inside.startsWith('..' + sep) && !isAbsolute(inside))
        return inside.split(sep).join('/');
    }
  return null;
}

/** Add detected patterns below explicit ones. Detected paths never replace what the user wrote. */
export function mergeProjectPaths(
  explicit: {
    readonly aliases?: Readonly<Record<string, string>> | undefined;
    readonly baseUrl?: string | undefined;
    readonly paths?: Readonly<Record<string, readonly string[]>> | undefined;
  },
  detected: ProjectPaths,
): Record<string, string[]> {
  const merged: Record<string, string[]> = Object.fromEntries(
    Object.entries(explicit.paths ?? {}).map(([key, targets]) => [key, [...targets]]),
  );
  for (const [pattern, targets] of Object.entries(detected)) {
    if (Object.keys(merged).length >= maxPatterns) break;
    if (Object.hasOwn(merged, pattern) || pattern.length > 256) continue;
    if (Object.hasOwn(explicit.aliases ?? {}, pattern.replace(/\/\*$/, ''))) continue;
    // Explicit `paths` are relative to an explicit `baseUrl`, so detected targets must be as well.
    const local = targets
      .map((target) =>
        explicit.baseUrl
          ? relative(resolve('/', explicit.baseUrl), resolve('/', target)).split(sep).join('/')
          : target,
      )
      .filter((target) => target.length <= 1024)
      .slice(0, 8);
    if (local.length) merged[pattern] = local;
  }
  return merged;
}

function parse(file: string): ts.ParsedCommandLine | undefined {
  // TypeScript normalizes diagnostic filenames before attaching them to the config source.
  const configFile = file.split(sep).join('/');
  const readFile = (name: string): string | undefined => {
    try {
      return statSync(name).size <= maxConfigBytes ? readFileSync(name, 'utf8') : undefined;
    } catch {
      return undefined;
    }
  };
  // `readDirectory` stays empty: only compiler options are needed, never the project's file list.
  return ts.getParsedCommandLineOfConfigFile(
    configFile,
    {},
    {
      useCaseSensitiveFileNames: true,
      getCurrentDirectory: () => dirname(configFile),
      fileExists: (name) => existsSync(name),
      readFile,
      readDirectory: () => [],
      onUnRecoverableConfigFileDiagnostic: () => undefined,
    },
  );
}
/**
 * `paths` and `baseUrl` of the project's own tsconfig or jsconfig, including what it extends and the
 * configurations it references directly. This runs in the trusted development process, like loading
 * the bundler's configuration. Only the patterns leave this function, never configuration text.
 */
export function readTsconfigPaths(projectRoot: string, workspaceRoot: string): ProjectPaths {
  const first = ['tsconfig.json', 'jsconfig.json']
    .map((name) => resolve(projectRoot, name))
    .find((file) => existsSync(file));
  if (!first) return {};
  const found: Record<string, string[]> = {};
  const main = parse(first);
  // Vite templates keep an empty tsconfig.json that references tsconfig.app.json.
  const references = (main?.projectReferences ?? [])
    .slice(0, 8)
    .map((reference) => ts.resolveProjectReferencePath(reference))
    .filter((file) => workspaceTarget(projectRoot, file) !== null);
  for (const config of [main, ...references.map(parse)]) {
    if (!config) continue;
    // TypeScript still parses the deprecated `baseUrl`, and Next still resolves through it.
    const legacy: { readonly baseUrl?: string } = config.options;
    const declared = config.options['pathsBasePath'];
    const base = legacy.baseUrl ?? (typeof declared === 'string' ? declared : undefined);
    const patterns: Record<string, readonly string[]> = { ...config.options.paths };
    if (legacy.baseUrl) patterns['*'] ??= ['*'];
    for (const [pattern, targets] of Object.entries(patterns)) {
      if (!base || Object.hasOwn(found, pattern) || Object.keys(found).length >= maxPatterns)
        continue;
      const local = targets.flatMap(
        (target) => workspaceTarget(workspaceRoot, resolve(base, target)) ?? [],
      );
      if (local.length) found[pattern] = local;
    }
  }
  return found;
}
