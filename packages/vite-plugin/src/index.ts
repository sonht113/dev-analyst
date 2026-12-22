import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { bridgeOptionsSchema, configSchema, DevAnalystError } from '@devanalyst/core';
import { createAIRouter } from '@devanalyst/ai';
import { mergeProjectPaths, readTsconfigPaths } from '@devanalyst/analyzer';
import { viteAliasPaths } from './aliases.js';
import {
  createDevelopmentIntegration,
  loadConfiguration,
  analysisLimits,
  type DevelopmentIntegrationOptions,
  type DevelopmentApi,
  type DevelopmentSnapshot,
  type DevelopmentHost,
} from '@devanalyst/server';
export {
  loadConfiguration,
  defineConfig,
  analysisLimits,
  openSource,
  inspectClaude,
  inspectProviders,
  manageCache,
  analyzeSource,
} from '@devanalyst/server';
export type {
  ConfigurationFile,
  SourceMappingDiagnostic,
  BridgeClient,
  BridgeLifecycleEvent,
} from '@devanalyst/server';
export type ViteIntegrationOptions = DevelopmentIntegrationOptions;
export type DevAnalystPluginApi = DevelopmentApi;
export type DevAnalystPluginSnapshot = DevelopmentSnapshot;
export interface DevAnalystPlugin extends Plugin {
  api: DevAnalystPluginApi;
}
type Integration = ReturnType<typeof createDevelopmentIntegration>;
/** Automatic development-only route bridge for local HTTP React + Vite applications. */
export function devanalyst(options: ViteIntegrationOptions = {}): DevAnalystPlugin {
  let active = options.enabled !== false;
  let resolvedOptions = options;
  let configuredRoot: string | undefined;
  let configFailure: DevAnalystError | undefined;
  let current: Integration | undefined;
  const generations: Integration[] = [];
  let resolveFirst: (value: { host: '127.0.0.1'; port: number } | null) => void = () => undefined;
  const firstReady: DevAnalystPluginApi['ready'] = new Promise((resolvePromise) => {
    resolveFirst = resolvePromise;
  });
  function mappingRuntime(id: string): string | undefined {
    if (!active || !current) return undefined;
    // Vite 7 removes the `base` from an import before resolving it; Vite 8 keeps it.
    if (
      id === `${current.namespace}mapping-runtime.js` ||
      id === '/__devanalyst/mapping-runtime.js'
    )
      // Ordinary Vite loads and imports do not need a snapshot of every tab.
      return ['starting', 'ready'].includes(current.getSnapshot().state)
        ? '@devanalyst/inspector/mapping-runtime'
        : undefined;
    return undefined;
  }
  const plugin: DevAnalystPlugin = {
    name: 'devanalyst',
    enforce: 'pre',
    resolveId(source, _importer, resolveOptions) {
      if (resolveOptions.ssr || this.environment?.config.consumer === 'server') return null;
      if (mappingRuntime(source)) return source;
      return null;
    },
    async load(id, loadOptions) {
      if (loadOptions?.ssr || this.environment?.config.consumer === 'server') return null;
      const entry = mappingRuntime(id);
      if (!entry) return null;
      // Vite pre-transforms local imports without going through HTTP middleware.
      // Load the same public browser export at its existing URL; HTTP requests
      // still pass through the bridge's Origin/Host/query checks.
      return (await readFile(new URL(import.meta.resolve(entry)), 'utf8')).replace(
        /\/\/# sourceMappingURL=.*$/m,
        '',
      );
    },
    transform: {
      order: 'pre',
      async handler(code, id, transformOptions) {
        if (!active || transformOptions?.ssr || this.environment?.config.consumer === 'server')
          return null;
        try {
          return (await current?.transform(code, id)) ?? null;
        } catch {
          return null;
        }
      },
    },
    apply(_config, environment) {
      const enabled =
        active &&
        environment.command === 'serve' &&
        environment.mode !== 'production' &&
        process.env['NODE_ENV'] !== 'production';
      if (!enabled) resolveFirst(null);
      return enabled;
    },
    api: {
      get ready() {
        return current?.ready ?? firstReady;
      },
      getConfigurationDiagnostic: () => configFailure?.toJSON() ?? null,
      getDoctorDiagnostics: async (probe) => {
        if (configuredRoot === undefined || configFailure) return null;
        const config = configSchema.parse(resolvedOptions.config ?? {});
        try {
          if (!(await stat(resolve(configuredRoot, config.workspaceRoot))).isDirectory())
            throw new Error('Not a directory');
        } catch {
          throw new DevAnalystError(
            'WORKSPACE_ACCESS_DENIED',
            'Configured workspaceRoot is unavailable. Choose an existing source workspace directory and retry doctor.',
          );
        }
        const routing = await createAIRouter({
          ...(resolvedOptions.preanalysis?.claude
            ? { claude: resolvedOptions.preanalysis.claude }
            : {}),
          workspaceRoot: resolve(configuredRoot, config.workspaceRoot),
          config,
        }).diagnostics(probe);
        const claude = routing.providers['claude'];
        return { aiEnabled: config.ai.enabled, ...(claude ? { claude } : {}), routing };
      },
      getMappingDiagnostics: () => current?.getMappingDiagnostics() ?? [],
      getPageAnalysis: (clientId) => current?.getPageAnalysis(clientId) ?? null,
      inspectCache: () => current?.inspectCache() ?? Promise.resolve(null),
      clearCache: (filter) => current?.clearCache(filter) ?? Promise.resolve(0),
      getSnapshot: () =>
        current?.getSnapshot() ?? { state: 'inactive', port: null, clients: [], error: null },
    },
    async configResolved(config) {
      configuredRoot = config.root;
      active = config.plugins.find((entry) => entry.name === 'devanalyst') === plugin;
      if (!active) resolveFirst(null);
      if (active && !config.isProduction && config.command === 'serve') {
        try {
          const loaded = await loadConfiguration(config.root, config.mode, options.config);
          if (!bridgeOptionsSchema.safeParse({ ...loaded.bridge, ...options.bridge }).success)
            throw new DevAnalystError(
              'INVALID_CONFIG',
              'Invalid bridge options. Use host 127.0.0.1 and a port from 0 to 65535.',
            );
          const explicit = options.preanalysis?.analyzer;
          const workspaceRoot = resolve(config.root, loaded.workspaceRoot);
          const paths = mergeProjectPaths(
            { ...explicit?.compilerOptions, aliases: explicit?.aliases },
            {
              // Vite follows tsconfig paths only when it, or a plugin, was asked to.
              ...(!explicit?.tsconfig &&
              (('tsconfigPaths' in config.resolve && config.resolve.tsconfigPaths === true) ||
                config.plugins.some((entry) => /ts-?config-paths|ts-paths/.test(entry.name)))
                ? readTsconfigPaths(config.root, workspaceRoot)
                : {}),
              ...viteAliasPaths(config.resolve.alias, config.root, workspaceRoot),
            },
          );
          const analyzer = {
            ...explicit,
            compilerOptions: { ...explicit?.compilerOptions, paths },
            limits: { ...analysisLimits(loaded), ...explicit?.limits },
          };
          resolvedOptions = {
            ...options,
            config: loaded,
            bridge: { ...loaded.bridge, ...options.bridge },
            preanalysis: { ...options.preanalysis, analyzer },
          };
          configFailure = undefined;
        } catch (cause: unknown) {
          configFailure =
            cause instanceof DevAnalystError
              ? cause
              : new DevAnalystError(
                  'INVALID_CONFIG',
                  'Check devanalyst.config.ts and restart Vite.',
                );
          resolvedOptions = options;
        }
      }
    },
    configureServer(server) {
      if (!active || server.config.isProduction || process.env['NODE_ENV'] === 'production') {
        resolveFirst(null);
        return;
      }
      // Failed replacements may never receive their own restart hook. Retain only
      // the oldest hook owner plus the newest generation, disposing intermediates.
      const obsolete = generations.length > 1 ? generations.splice(1) : [];
      const previousClose = Promise.all([
        current?.close() ?? Promise.resolve(),
        ...obsolete.map((generation) => generation.close()),
      ]).then(() => undefined);
      const host: DevelopmentHost = {
        root: server.config.root,
        base: server.config.base,
        publicDirectory: server.config.publicDir,
        outputDirectory: server.config.build.outDir,
        httpServer: server.httpServer,
        https: Boolean(server.config.server.https),
        logger: server.config.logger,
        use: (middleware) => server.middlewares.use(middleware),
        watchSource: (listener) => {
          server.watcher.on('all', listener);
          return () => {
            server.watcher.off('all', listener);
          };
        },
        invalidateMapping: (data) =>
          server.ws.send({ type: 'custom', event: 'devanalyst:source-invalidated', data }),
      };
      current = createDevelopmentIntegration(host, resolvedOptions, previousClose, configFailure);
      generations.push(current);
      // Vite 7 has no `closeServer` hook and does not wait for the HTTP server's `close` event,
      // so persistence could still be open when `server.close()` resolves. Closing is idempotent.
      const integration = current;
      const closeViteServer = server.close.bind(server);
      server.close = async () => {
        try {
          await closeViteServer();
        } finally {
          await integration.close();
        }
      };
      void current.ready.then(resolveFirst);
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        if (
          !active ||
          context.server === undefined ||
          current === undefined ||
          !['starting', 'ready'].includes(current.getSnapshot().state)
        )
          return [];
        return [
          {
            tag: 'script',
            attrs: { type: 'module', async: true, src: `${current.namespace}client.js` },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
    async closeServer({ reason }) {
      // A restart hook belongs to the oldest server, not the newly configured replacement.
      if (reason === 'restart') await generations.shift()?.close();
      else await Promise.all(generations.splice(0).map((generation) => generation.close()));
    },
  };
  return plugin;
}

export default devanalyst;
