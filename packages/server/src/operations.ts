import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { createClaudeCodeProvider, createAIRouter } from '@devanalyst/ai';
import {
  createWorkerAnalyzer,
  createWorkspaceAccess,
  readTsconfigPaths,
} from '@devanalyst/analyzer';
import { openPersistentCache } from '@devanalyst/cache';
import { DevAnalystError } from '@devanalyst/core';
import { loadConfiguration, analysisLimits } from './configuration.js';

export async function inspectProviders(root: string, mode: string, probe?: 'codex') {
  const config = await loadConfiguration(root, mode);
  return createAIRouter({
    workspaceRoot: resolve(root, config.workspaceRoot),
    config,
  }).diagnostics(probe);
}

export async function inspectClaude(root: string, mode: string) {
  const config = await loadConfiguration(root, mode);
  return createClaudeCodeProvider({
    workspaceRoot: resolve(root, config.workspaceRoot),
    source: config.source,
    ai: config.ai,
  }).checkReadiness();
}
/** Offline administration uses the same worker/path guards as Vite; no database deletion. */
export async function manageCache(root: string, mode: string, clear: boolean) {
  const config = await loadConfiguration(root, mode);
  if (!config.cache.enabled) return { enabled: false, cleared: 0 };
  const cache = await openPersistentCache({
    workspaceRoot: resolve(root, config.workspaceRoot),
    source: config.source,
    directory: config.cache.directory,
    maxBytes: config.cache.maxSizeMb * 1024 * 1024,
  });
  try {
    return {
      enabled: true,
      cleared: clear ? await cache.clear() : 0,
      inspection: await cache.inspect(),
    };
  } finally {
    await cache.close();
  }
}
/** Explicit, deterministic analysis of one allowed source; never starts Claude. */
export async function analyzeSource(root: string, mode: string, file: string) {
  const config = await loadConfiguration(root, mode);
  if (process.env['NODE_ENV'] === 'production')
    throw new DevAnalystError('DEVELOPMENT_ONLY', 'Run source analysis in development mode.');
  await (
    await createWorkspaceAccess(resolve(root, config.workspaceRoot), config.source)
  ).readSource(file);
  const workers = createWorkerAnalyzer({
    workspaceRoot: resolve(root, config.workspaceRoot),
    source: config.source,
    // No bundler runs here, so imports resolve the way the project's own type check resolves them.
    compilerOptions: {
      paths: Object.fromEntries(
        Object.entries(readTsconfigPaths(root, resolve(root, config.workspaceRoot))).map(
          ([pattern, targets]) => [pattern, [...targets]],
        ),
      ),
    },
    limits: analysisLimits(config),
  });
  try {
    return await workers.analyzeDetailed({
      requestId: randomUUID(),
      sources: [{ file, start: null, end: null }],
    });
  } finally {
    await workers.close();
  }
}
