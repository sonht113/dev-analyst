import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';

// Revalidate on every request. Bound concurrent file handles and stop at the
// first failing batch, even for screens with thousands of missing candidates.
async function checkBatch<T>(items: readonly T[], check: (item: T) => Promise<boolean>) {
  for (let i = 0; i < items.length; i += 4) {
    const matches = await Promise.all(items.slice(i, i + 4).map(check));
    if (!matches.every(Boolean)) return false;
  }
  return true;
}

export function sourceValidator(workspaceRoot: string, workspace: Promise<WorkspaceAccess>) {
  return async (
    hashes: Readonly<Record<string, string>>,
    missing: readonly string[] = [],
    aliases: Readonly<Record<string, string>> = {},
  ): Promise<boolean> => {
    try {
      const access = await workspace;
      const files = Object.entries(hashes);
      return (
        files.length > 0 &&
        (await checkBatch(
          files,
          async ([file, hash]) =>
            createHash('sha256')
              .update(await access.readSource(file))
              .digest('hex') === hash,
        )) &&
        (await checkBatch(
          missing,
          async (file) => !(await access.canonicalSourcePath(resolve(workspaceRoot, file))),
        )) &&
        (await checkBatch(
          Object.entries(aliases),
          async ([alias, target]) =>
            (await access.canonicalSourcePath(resolve(workspaceRoot, alias))) === target,
        ))
      );
    } catch {
      return false;
    }
  };
}
