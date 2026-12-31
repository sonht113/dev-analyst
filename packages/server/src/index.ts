import { routeExcluded } from './configuration.js';
import { openSource } from './editor.js';
export { loadConfiguration, defineConfig, analysisLimits } from './configuration.js';
export type { ConfigurationFile } from './configuration.js';
export { openSource } from './editor.js';
import { createSourceReview } from './source-review.js';
import { createTestActions } from './test-actions.js';
import { createInspectionService } from './inspection.js';
import { sourceValidator } from './validate-sources.js';
import { createScreenService } from './screen.js';
import { loadGlossary, type Lookup } from './glossary.js';
import { aiStatusLine } from './ai-status.js';
import { createHash } from 'node:crypto';
import {
  createPageOrchestrator,
  createWorkerAnalyzer,
  type PageOrchestratorOptions,
  type PageAnalysisSnapshot,
  type StaticAnalyzerOptions,
} from '@devanalyst/analyzer';
import {
  createAIRouter,
  type ClaudeCodeOptions,
  type ClaudeReadiness,
  type AIRouter,
} from '@devanalyst/ai';
import { isSafeCacheContent, type CacheInspection, type CacheIdentity } from '@devanalyst/cache';
import { createViteAnalysisCache } from './cache.js';
import { readFile } from 'node:fs/promises';
import { resolve, sep, relative, isAbsolute } from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { Server, ServerResponse } from 'node:http';
import type { FrameworkId } from '@devanalyst/core';
import {
  bridgeOptionsSchema,
  configSchema,
  DevAnalystError,
  type AiStatus,
  type BridgeOptionsInput,
  type DevAnalystConfigInput,
  type SerializedError,
  createLogger,
} from '@devanalyst/core';
import {
  startLocalBridge,
  isLoopbackPeer,
  type BridgeClient,
  type BridgeLifecycleEvent,
  type LocalBridge,
} from './bridge.js';
import { createWorkspaceAccess } from './workspace.js';
import { createSourceMapping, type SourceMappingDiagnostic } from './mapping.js';
export type { SourceMappingDiagnostic } from './mapping.js';

export type { BridgeClient, BridgeLifecycleEvent } from './bridge.js';

export interface DevelopmentIntegrationOptions {
  readonly framework?: FrameworkId;
  readonly enabled?: boolean;
  readonly preanalysis?: {
    readonly enabled?: boolean;
    readonly limits?: PageOrchestratorOptions['limits'];
    readonly analyzer?: Pick<
      StaticAnalyzerOptions,
      'aliases' | 'tsconfig' | 'compilerOptions' | 'limits'
    >;
    /** Additional explicit consent for automatic source transmission; config.ai must also be enabled. */
    readonly backgroundAI?: boolean;
    readonly claude?: Pick<ClaudeCodeOptions, 'executable' | 'model'>;
  };
  readonly config?: DevAnalystConfigInput;
  readonly bridge?: BridgeOptionsInput;
  /** Observes validated metadata. Keep callbacks lightweight; exceptions are isolated. */
  readonly onEvent?: (event: BridgeLifecycleEvent) => void | Promise<void>;
}

export interface DevelopmentSnapshot {
  readonly state: 'inactive' | 'starting' | 'ready' | 'failed' | 'closed';
  readonly port: number | null;
  readonly clients: readonly BridgeClient[];
  readonly error: SerializedError | null;
}

export interface DevelopmentApi {
  /** Resolves without credentials; failures resolve null and remain available in getSnapshot(). */
  readonly ready: Promise<{ readonly host: '127.0.0.1'; readonly port: number } | null>;
  getSnapshot(): DevelopmentSnapshot;
  getConfigurationDiagnostic(): SerializedError | null;
  getDoctorDiagnostics(probe?: 'codex'): Promise<{
    readonly aiEnabled: boolean;
    readonly claude?: ClaudeReadiness;
    readonly routing?: Awaited<ReturnType<AIRouter['diagnostics']>>;
  } | null>;
  getMappingDiagnostics(): readonly SourceMappingDiagnostic[];
  getPageAnalysis(clientId: string): PageAnalysisSnapshot | null;
  inspectCache(): Promise<CacheInspection | null>;
  clearCache(filter?: {
    scope?: CacheIdentity['scope'];
    kind?: CacheIdentity['kind'];
  }): Promise<number>;
}

export interface DevelopmentHost {
  readonly root: string;
  readonly base: string;
  readonly publicDirectory: string | false;
  readonly outputDirectory: string;
  readonly httpServer: {
    readonly listening: boolean;
    address(): ReturnType<Server['address']>;
    once(event: 'listening' | 'close', listener: () => void): unknown;
    off(event: 'listening' | 'close', listener: () => void): unknown;
  } | null;
  readonly https?: boolean;
  readonly logger: { warn(message: string): void; info(message: string): void };
  use(
    middleware: (request: IncomingMessage, response: ServerResponse, next: () => void) => void,
  ): void;
  watchSource(listener: (kind: string, file: string) => void): () => void;
  invalidateMapping(change: { readonly moduleId: string; readonly revision: string }): void;
}
function localOrigins(server: DevelopmentHost): string[] {
  const address = server.httpServer?.address();
  if (address === null || address === undefined || typeof address === 'string') return [];
  return ['127.0.0.1', 'localhost', '[::1]'].map(
    (host) => new URL(`http://${host}:${address.port}`).origin,
  );
}

function trustedRequest(request: IncomingMessage, server: DevelopmentHost): boolean {
  if (!isLoopbackPeer(request.socket.remoteAddress)) return false;
  const origins = localOrigins(server);
  if (!origins.includes(`http://${request.headers.host ?? ''}`)) return false;
  if (request.headers.origin !== undefined && !origins.includes(request.headers.origin))
    return false;
  const site = request.headers['sec-fetch-site'];
  return site === undefined || site === 'same-origin' || site === 'none';
}

export interface DevelopmentIntegration {
  readonly namespace: string;
  readonly ready: DevelopmentApi['ready'];
  getSnapshot(): DevelopmentSnapshot;
  getPageAnalysis(clientId: string): PageAnalysisSnapshot | null;
  inspectCache(): Promise<CacheInspection | null>;
  clearCache(filter?: {
    scope?: CacheIdentity['scope'];
    kind?: CacheIdentity['kind'];
  }): Promise<number>;
  close(): Promise<void>;
  transform: ReturnType<typeof createSourceMapping>['transform'];
  getMappingDiagnostics(): readonly SourceMappingDiagnostic[];
}

/**
 * Counts only: how many files and JSX sites are mapped and why other sites were skipped. No file
 * names, paths or source text, so the credential-free diagnostics endpoint stays safe to read.
 */
function mappingSummary(diagnostics: readonly SourceMappingDiagnostic[]): {
  readonly files: number;
  readonly unavailableFiles: number;
  readonly sites: number;
  readonly skipped: Readonly<Record<string, number>>;
} {
  const skipped: Record<string, number> = {};
  let sites = 0,
    unavailableFiles = 0;
  for (const entry of diagnostics) {
    sites += entry.sites;
    if (entry.status === 'unavailable') unavailableFiles += 1;
    for (const item of entry.skipped) skipped[item.code] = (skipped[item.code] ?? 0) + 1;
  }
  return { files: diagnostics.length, unavailableFiles, sites, skipped };
}
export function createDevelopmentIntegration(
  server: DevelopmentHost,
  options: DevelopmentIntegrationOptions,
  previousClose: Promise<void>,
  configFailure?: DevAnalystError,
): DevelopmentIntegration {
  let state: DevelopmentSnapshot['state'] = 'inactive';
  let error: SerializedError | null = null;
  let bridge: LocalBridge | undefined;
  let startup: Promise<void> = Promise.resolve();
  let disposed = false;
  let dispose: () => Promise<void> = async () => undefined;
  let namespace = '/__devanalyst/';
  let inspection: ReturnType<typeof createInspectionService> | undefined = undefined;
  let screen: ReturnType<typeof createScreenService> | undefined = undefined;
  let persistence: ReturnType<typeof createViteAnalysisCache> | undefined = undefined;
  let orchestrator: ReturnType<typeof createPageOrchestrator> | undefined;
  let analysisWorkers: ReturnType<typeof createWorkerAnalyzer> | undefined;
  const mapping: { service?: ReturnType<typeof createSourceMapping> } = {};
  let resolveReady: (value: { host: '127.0.0.1'; port: number } | null) => void = () => undefined;
  const ready: DevelopmentApi['ready'] = new Promise((resolvePromise) => {
    resolveReady = resolvePromise;
  });
  const context: DevelopmentIntegration = {
    get namespace() {
      return namespace;
    },
    ready,
    transform: async (code, id) => mapping.service?.transform(code, id) ?? null,
    getMappingDiagnostics: () => mapping.service?.diagnostics() ?? [],
    getPageAnalysis: (clientId) => orchestrator?.getSnapshot(clientId) ?? null,
    inspectCache: () => persistence?.inspect() ?? Promise.resolve(null),
    clearCache: async (filter) => {
      const count = (await persistence?.clear(filter)) ?? 0;
      orchestrator?.invalidate('*', true);
      inspection?.invalidate('*');
      screen?.invalidate('*');
      return count;
    },
    getSnapshot: () => ({
      state,
      port: bridge?.port ?? null,
      clients: bridge?.clients() ?? [],
      error,
    }),
    close: () => dispose?.() ?? Promise.resolve(),
  };
  const configuration = configSchema.safeParse(options.config ?? {});
  const settings = bridgeOptionsSchema.safeParse(options.bridge ?? {});
  function report(failure: DevAnalystError): void {
    error = failure.toJSON();
    bridge?.reportError(error);
    try {
      server.logger.warn(`[DevAnalyst] ${failure.code}: ${failure.message}`);
    } catch {
      error = new DevAnalystError(
        'LOG_WRITE_FAILED',
        'DevAnalyst logging failed. Check the configured Vite logger.',
      ).toJSON();
      bridge?.reportError(error);
    }
  }
  // Operational state stays diagnosable even when configuration disables the feature.
  server.use((request, response, next) => {
    if (request.url !== `${server.base.replace(/\/$/, '')}/__devanalyst/diagnostics`) {
      next();
      return;
    }
    if (request.method !== 'GET' || !trustedRequest(request, server)) {
      response.writeHead(403);
      response.end();
      return;
    }
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.end(
      JSON.stringify({
        state,
        clients: bridge?.clients().length ?? 0,
        error: error?.code ?? null,
        mapping: mappingSummary(mapping.service?.diagnostics() ?? []),
        recovery:
          'Run framework development with DevAnalyst enabled; check configuration and reload the browser.',
      }),
    );
  });
  if (configFailure || !configuration.success || !settings.success) {
    state = 'failed';
    report(
      configFailure ??
        new DevAnalystError(
          'INVALID_CONFIG',
          'Invalid DevAnalyst configuration. Check source paths, AI consent, and loopback bridge settings.',
        ),
    );
    resolveReady(null);
    return context;
  }
  if (options.enabled === false || !configuration.data.inspector.enabled) {
    state = 'inactive';
    resolveReady(null);
    return context;
  }
  if (server.httpServer === null || server.https) {
    state = 'failed';
    report(
      new DevAnalystError(
        'UNSUPPORTED_FEATURE',
        'The local bridge requires a bound HTTP development server on loopback. HTTPS and unbound middleware hosts are unsupported.',
      ),
    );
    resolveReady(null);
    return context;
  }
  namespace = `${server.base.replace(/\/$/, '')}/__devanalyst/`;
  state = 'starting';
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let pending = 0;
  let overflowReported = false;
  const router = createAIRouter({
    workspaceRoot: resolve(server.root, configuration.data.workspaceRoot),
    config: configuration.data,
    ...(options.preanalysis?.claude ? { claude: options.preanalysis.claude } : {}),
    changed: publishAiStatus,
  });
  let aiStatus = router.snapshot();
  let lastTranslation = router.destination('translate').provider;
  let selections: number[] = [];
  function publishAiStatus(status: AiStatus): void {
    if (disposed || !configuration.success) return;
    const before = aiStatus.routing;
    const aiStatusBefore = aiStatus.models;
    aiStatus =
      configuration.data.ai.enabled && configuration.data.ai.translateRuntimeText
        ? { ...status, runtimeText: true }
        : status;
    if (status.routing && before) {
      const selected = before.revision !== status.routing.revision;
      const translation = router.destination('translate').provider;
      if (
        selected ||
        (status.models?.revision === aiStatusBefore?.revision && lastTranslation !== translation)
      )
        screen?.providerChanged(selected);
      lastTranslation = translation;
      if (selected) inspection?.invalidate('*');
    }
    // Tells the browser whether it may send the text of a selected element for translation.
    bridge?.aiStatus(aiStatus);
    const line = aiStatusLine(
      status,
      configuration.data.inspector.language,
      configuration.data.logLevel,
    );
    if (!line) return;
    try {
      server.logger[line.severity](line.message);
    } catch {
      report(
        new DevAnalystError(
          'LOG_WRITE_FAILED',
          'DevAnalyst logging failed. Check the configured Vite logger.',
        ),
      );
    }
  }
  const changes = new Map<
    string,
    { kind: 'add' | 'change' | 'unlink'; writer: string | undefined }
  >();
  const debug = createLogger({
    scope: 'server',
    level: configuration.data.logLevel,
    sink: (record) => server.logger.info(JSON.stringify(record)),
  });
  const emit = (event: BridgeLifecycleEvent): void => {
    if (event.type === 'provider') {
      if (disposed) return;
      const choice = event.event.payload;
      const now = Date.now();
      selections = selections.filter((at) => now - at < 60000);
      if (selections.length >= 12) return;
      if (choice.selection === 'models') {
        const previous = aiStatus.models;
        if (!router.selectModels(choice.models)) return;
        selections.push(now);
        const changed = (task: 'translate' | 'explain' | 'background') =>
          previous?.providers?.[task] !== choice.models.providers?.[task] ||
          router.menus.some(
            ({ provider }) =>
              (previous?.[provider]?.[task] ?? 0) !== (choice.models[provider]?.[task] ?? 0),
          );
        if (changed('translate')) screen?.providerChanged(true);
        if (changed('translate') || changed('explain')) inspection?.invalidate('*');
        if (changed('background') && options.preanalysis?.backgroundAI)
          orchestrator?.invalidate('*', true);
        return;
      }
      if (!router.select(choice.selection)) return;
      selections.push(now);
      readiness = router.check();
      return;
    }
    const logged = debug.log('debug', `bridge.${event.type}`);
    if (logged.status === 'failed') report(logged.error);
    if (
      event.type === 'inspector' &&
      event.event.type === 'inspector.request' &&
      routeExcluded(configuration.data, event.event.payload.route)
    ) {
      for (const lane of ['translation', 'analysis', 'ai'] as const)
        bridge?.inspection(event.clientId, {
          requestId: event.event.payload.requestId,
          elementId: event.event.payload.element.elementId,
          revision: event.event.payload.element.revision,
          lane,
          state: 'FAILED',
          cache: 'miss',
          completion: 'partial',
          error: 'ROUTE_EXCLUDED',
          reset: true,
          limited: false,
          items: [],
          observedAt: new Date().toISOString(),
        });
      return;
    }
    if (event.type === 'inspector' && event.event.type === 'inspector.ask') {
      const ask = event.event.payload;
      const error = routeExcluded(configuration.data, ask.route)
        ? 'ROUTE_EXCLUDED'
        : inspection
          ? null
          : 'INVALID_CONFIG';
      if (error)
        bridge?.inspection(event.clientId, {
          requestId: ask.requestId,
          elementId: ask.elementId,
          revision: ask.revision,
          lane: 'followup',
          questionId: ask.questionId,
          state: 'FAILED',
          cache: 'miss',
          completion: 'partial',
          error,
          reset: true,
          limited: false,
          items: [],
          observedAt: new Date().toISOString(),
        });
      else inspection?.ask(event.clientId, ask);
      return;
    }
    if (event.type === 'component') {
      const { requestId, route } = event.event.payload;
      const error = routeExcluded(configuration.data, route)
        ? 'ROUTE_EXCLUDED'
        : screen
          ? null
          : 'INVALID_CONFIG';
      if (error)
        bridge?.component(event.clientId, {
          requestId,
          state: 'FAILED',
          error,
          completion: 'partial',
          limited: false,
          candidates: 0,
          reset: true,
          items: [],
        });
      else screen?.request(event.clientId, event.event.payload);
      return;
    }
    if (event.type === 'translation') {
      screen?.setLanguage(event.clientId, event.event.payload.language);
      return;
    }
    if (event.type === 'runtime') {
      if (routeExcluded(configuration.data, event.route)) {
        const { requestId, language } = event.event.payload;
        bridge?.runtimeTranslation(event.clientId, {
          requestId,
          language,
          state: 'FAILED',
          translation: null,
          error: 'ROUTE_EXCLUDED',
        });
      } else screen?.translateText(event.clientId, event.event.payload);
      return;
    }
    if (
      event.type === 'page' &&
      event.event.type === 'page.index' &&
      routeExcluded(configuration.data, event.event.payload.route)
    )
      return;
    if (event.type === 'inspector') {
      if (event.event.type === 'inspector.request') {
        if (inspection) inspection.request(event.clientId, event.event.payload);
        else
          for (const lane of ['translation', 'analysis', 'ai'] as const)
            bridge?.inspection(event.clientId, {
              requestId: event.event.payload.requestId,
              elementId: event.event.payload.element.elementId,
              revision: event.event.payload.element.revision,
              lane,
              state: 'FAILED',
              cache: 'miss',
              completion: 'partial',
              error: 'INVALID_CONFIG',
              reset: true,
              limited: false,
              items: [],
              observedAt: new Date().toISOString(),
            });
      } else if (
        event.event.type === 'inspector.explain' ||
        event.event.type === 'inspector.translate'
      ) {
        if (!routeExcluded(configuration.data, event.event.payload.route))
          inspection?.resume(
            event.clientId,
            event.event.type === 'inspector.explain' ? 'ai' : 'translation',
            event.event.payload,
          );
      } else inspection?.cancel(event.clientId, event.event.payload.requestId);
    }
    if (event.type === 'disconnected') {
      orchestrator?.remove(event.clientId);
      inspection?.cancel(event.clientId);
      screen?.disconnect(event.clientId);
    } else if (event.type === 'route') {
      if (orchestrator && !routeExcluded(configuration.data, event.route)) {
        try {
          analysisWorkers?.warmup();
        } catch {
          report(new DevAnalystError('INTERNAL_ERROR', 'Analysis worker warmup failed.'));
        }
      }
      inspection?.route(event.clientId, event.route);
      const previous = orchestrator?.getSnapshot(event.clientId);
      if (
        previous &&
        (previous.route.pathname !== event.route.pathname ||
          (previous.route.hashPath ?? null) !== (event.route.hashPath ?? null))
      ) {
        orchestrator?.remove(event.clientId);
        screen?.remove(event.clientId);
      }
    } else if (event.type === 'page') {
      const payload = event.event.payload;
      if (event.event.type === 'page.index') {
        const data = event.event.payload;
        const elements = data.elements.filter((element) => mapping.service?.resolve(element));
        orchestrator?.index(
          event.clientId,
          data.requestId,
          data.route,
          elements,
          data.limited || elements.length !== data.elements.length,
        );
        screen?.index(event.clientId, data.requestId, elements);
      } else {
        const data = event.event.payload;
        const previous = orchestrator?.getSnapshot(event.clientId);
        if (previous?.requestId === payload.requestId && mapping.service?.resolve(data.element)) {
          orchestrator?.index(
            event.clientId,
            data.requestId,
            previous.route,
            [data.element],
            false,
            data.priority,
          );
        }
      }
    }
    const observerFailed = (): void =>
      report(
        new DevAnalystError(
          'INTERNAL_ERROR',
          'A DevAnalyst event observer failed. Check the configured onEvent callback.',
        ),
      );
    try {
      const observed = options.onEvent?.(event);
      if (observed !== undefined) void Promise.resolve(observed).catch(observerFailed);
    } catch {
      observerFailed();
    }
  };
  const access = createWorkspaceAccess(
    resolve(server.root, configuration.data.workspaceRoot),
    configuration.data.source,
  );
  const actionOptions =
    configuration.data.source.writeTests ||
    configuration.data.source.mergeTests ||
    configuration.data.source.runTests
      ? {
          testActions: createTestActions(
            resolve(server.root, configuration.data.workspaceRoot),
            access,
            configuration.data.source,
            () => bridge?.port,
          ),
        }
      : {};
  let vocabulary: Lookup;
  const glossary: Lookup = (text, language) => vocabulary(text, language);
  const cacheDirectory = resolve(
    server.root,
    configuration.data.workspaceRoot,
    configuration.data.cache.directory,
  );
  const contains = (directory: string, path: string) => {
    const value = relative(directory, path);
    return value === '' || (!isAbsolute(value) && value !== '..' && !value.startsWith('..' + sep));
  };
  const publicDirectory = server.publicDirectory;
  const outputDirectory = resolve(server.root, server.outputDirectory);
  const unsafeCacheDirectory =
    Boolean(publicDirectory && contains(publicDirectory, cacheDirectory)) ||
    contains(outputDirectory, cacheDirectory);
  if (unsafeCacheDirectory && configuration.data.cache.enabled)
    report(
      new DevAnalystError(
        'INVALID_CONFIG',
        'Choose a cache directory outside Vite public and build output directories. Persistence is disabled.',
      ),
    );
  persistence = createViteAnalysisCache({
    workspaceRoot: resolve(server.root, configuration.data.workspaceRoot),
    config: unsafeCacheDirectory
      ? { ...configuration.data, cache: { ...configuration.data.cache, enabled: false } }
      : configuration.data,
    analyzer: { ...options.preanalysis?.analyzer, framework: options.framework ?? 'react-vite' },
    model: router.identity('background').model,
    backgroundModel: () => router.identity('background').model,
    provider: router.identity('background').provider,
    // Background jobs can finish after a manual switch. Only persist these for a fixed destination.
    enabledAI:
      options.preanalysis?.backgroundAI === true &&
      configuration.data.ai.enabled &&
      !aiStatus.routing?.switchable,
    report,
  });
  if (options.preanalysis?.enabled !== false) {
    try {
      const worker = (analysisWorkers = createWorkerAnalyzer({
        ...options.preanalysis?.analyzer,
        framework: options.framework ?? 'react-vite',
        workspaceRoot: resolve(server.root, configuration.data.workspaceRoot),
        source: configuration.data.source,
      }));
      const provider =
        options.preanalysis?.backgroundAI === true && configuration.data.ai.enabled
          ? router.provider({}, 'background')
          : null;
      orchestrator = createPageOrchestrator({
        ...(options.preanalysis?.limits ? { limits: options.preanalysis.limits } : {}),
        analyze: worker.analyzeDetailed,
        persistence: persistence.hooks,
        validate: sourceValidator(resolve(server.root, configuration.data.workspaceRoot), access),
        ...(provider
          ? ({
              enrich: (result, signal) =>
                provider.explain({
                  requestId: result.requestId,
                  evidence: result.findings
                    .filter(
                      (finding) => finding.evidence && isSafeCacheContent(finding.evidence.code),
                    )
                    .slice(0, 24),
                  sourceHashes: result.sourceHashes,
                  depth: configuration.data.ai.depth,
                  signal,
                }),
            } satisfies Pick<PageOrchestratorOptions, 'enrich'>)
          : {}),
        onProgress: (clientId, page) => {
          persistence?.index(clientId, page);
          const statuses = page.items.map(
            ({ elementId, revision, state, aiState, cache, error }) => ({
              elementId,
              revision,
              state,
              aiState,
              cache,
              error,
            }),
          );
          for (let offset = 0; offset < Math.max(1, statuses.length); offset += 16)
            bridge?.progress(clientId, {
              requestId: page.requestId,
              items: statuses.slice(offset, offset + 16),
              total: page.total,
              completed: page.completed,
              limited: page.limited,
            });
        },
      });
    } catch {
      report(
        new DevAnalystError(
          'INVALID_CONFIG',
          'Page pre-analysis is unavailable. Check its resource limits and analyzer settings.',
        ),
      );
    }
  }
  mapping.service = createSourceMapping(
    access,
    `${namespace}mapping-runtime.js`,
    (data) => {
      if (!disposed) {
        server.invalidateMapping(data);
        bridge?.mappingInvalidated(data);
      }
    },
    options.framework ?? 'react-vite',
  );
  try {
    inspection = createInspectionService({
      selectedAction: async (client, request) => screen?.selectedAction(client, request),
      testedSource: async (client, ask) => screen?.testedSource(client, ask),
      glossary,
      workspaceRoot: resolve(server.root, configuration.data.workspaceRoot),
      config: configuration.data,
      access,
      mapping: mapping.service,
      persistence,
      ...(orchestrator ? { orchestrator } : {}),
      analyzer: { ...options.preanalysis?.analyzer, framework: options.framework ?? 'react-vite' },
      router,
      maxMessageBytes: settings.data.maxMessageBytes,
      send: (client, payload) => bridge?.inspection(client, payload),
    });
  } catch {
    report(
      new DevAnalystError(
        'INVALID_CONFIG',
        'Inspector analysis is unavailable. Check analyzer and AI CLI settings; local DOM inspection remains available.',
      ),
    );
  }
  try {
    analysisWorkers ??= createWorkerAnalyzer({
      ...options.preanalysis?.analyzer,
      framework: options.framework ?? 'react-vite',
      workspaceRoot: resolve(server.root, configuration.data.workspaceRoot),
      source: configuration.data.source,
    });
    screen = createScreenService({
      ...actionOptions,
      fileSelection: (client, id, route) => inspection?.fileSelection(client, id, route),
      access,
      glossary,
      workspaceRoot: resolve(server.root, configuration.data.workspaceRoot),
      config: configuration.data,
      mapping: mapping.service,
      analyze: analysisWorkers.analyzeScreen,
      testTargets: analysisWorkers.testTargets,
      persistence,
      router,
      maxMessageBytes: settings.data.maxMessageBytes,
      sendComponent: (client, payload) => bridge?.component(client, payload),
      sendTranslation: (client, payload) => bridge?.translation(client, payload),
      sendRuntimeTranslation: (client, payload) => bridge?.runtimeTranslation(client, payload),
    });
  } catch {
    report(
      new DevAnalystError(
        'INVALID_CONFIG',
        'Component analysis is unavailable. Check analyzer and AI CLI settings.',
      ),
    );
  }
  // Vite can configure the replacement server before closing the old one.
  // Bind only once this particular HTTP server starts listening.
  let releaseListening: () => void = () => undefined;
  const listening = new Promise<void>((resolveListening) => {
    releaseListening = resolveListening;
  });
  const hostListening = (): void => releaseListening();
  if (server.httpServer.listening) releaseListening();
  else server.httpServer.once('listening', hostListening);
  let readiness: Promise<void> = Promise.resolve();
  // This promise is deliberately not returned from configureServer: no analysis blocks Vite.
  startup = (async () => {
    [vocabulary] = await Promise.all([
      loadGlossary(server.root, configuration.data),
      access,
      previousClose,
      listening,
    ]);
    if (disposed) return;
    const local = await startLocalBridge({
      ...actionOptions,
      ...(inspection &&
      (configuration.data.source.editLiterals ||
        (configuration.data.ai.enabled && configuration.data.ai.editSource))
        ? {
            editContext: inspection.editContext,
            review: createSourceReview(
              resolve(server.root, configuration.data.workspaceRoot),
              access,
              inspection.proposeEdit,
            ),
          }
        : {}),
      settings: settings.data,
      openSource: (source, revision) =>
        openSource(server.root, configuration.data, source, revision),
      origins: () => localOrigins(server),
      onEvent: emit,
      onError: report,
    });
    if (disposed) {
      await local.close();
      return;
    }
    bridge = local;
    state = 'ready';
    publishAiStatus(aiStatus);
    if (aiStatus.state === 'checking') readiness = router.check();
    resolveReady({ host: '127.0.0.1', port: local.port });
  })().catch((cause: unknown) => {
    if (!disposed) {
      state = 'failed';
      report(
        cause instanceof DevAnalystError
          ? cause
          : new DevAnalystError(
              'BRIDGE_START_FAILED',
              'Unable to initialize the configured local workspace bridge. Check workspace access and restart Vite.',
              { cause },
            ),
      );
    }
    resolveReady(null);
  });

  const watcher = (kind: string, file: string): void => {
    if (disposed || !['add', 'change', 'unlink'].includes(kind)) return;
    if (pending >= 256) {
      if (!overflowReported)
        report(
          new DevAnalystError(
            'SOURCE_CHANGED',
            'Source notifications overflowed. Refresh the inspection after this edit burst.',
          ),
        );
      overflowReported = true;
      return;
    }
    const eventKind = kind === 'add' ? 'add' : kind === 'unlink' ? 'unlink' : 'change';
    pending += 1;
    void access
      .then((workspace) => workspace.sourcePath(file, kind === 'unlink'))
      .then(async (source) => {
        if (disposed || source === null) return;
        let observedRevision: string | undefined;
        if (kind !== 'unlink') {
          try {
            observedRevision = createHash('sha256')
              .update(await (await access).readSource(source))
              .digest('hex');
          } catch {
            /* Invalid/unreadable source must still invalidate old evidence. */
          }
        }
        if (disposed) return;
        mapping.service?.invalidate(source, observedRevision);
        const writer = actionOptions.testActions?.writer(source, observedRevision);
        inspection?.invalidate(source, writer);
        screen?.invalidate(source);
        void persistence?.invalidate(
          source,
          observedRevision ?? null,
          kind !== 'change' || source.endsWith('.json'),
        );
        orchestrator?.invalidate(
          source,
          kind !== 'change' || source.endsWith('.json'),
          observedRevision,
        );
        if (changes.size >= 256 && !changes.has(source)) {
          report(
            new DevAnalystError(
              'SOURCE_CHANGED',
              'Too many source changes were queued. Refresh the inspection after the edit burst.',
            ),
          );
          return;
        }
        // A file that appeared in this batch is still new, however often it was written after.
        const batched =
          eventKind === 'change' && changes.get(source)?.kind === 'add' ? 'add' : eventKind;
        changes.set(source, { kind: batched, writer });
        flushTimer ??= setTimeout(() => {
          flushTimer = undefined;
          if (!disposed)
            for (const [path, change] of changes)
              bridge?.sourceChanged(path, change.kind, change.writer);
          changes.clear();
          overflowReported = false;
        }, 30);
      })
      .catch(() =>
        report(
          new DevAnalystError(
            'WORKSPACE_ACCESS_DENIED',
            'Source-change notifications are unavailable for the configured workspace.',
          ),
        ),
      )
      .finally(() => {
        pending -= 1;
      });
  };
  const stopWatching = server.watchSource(watcher);
  const runtimeAssets = new Map<string, Promise<string>>();
  const fonts = new Map<string, string>();
  for (const family of ['inter', 'jetbrains-mono']) {
    for (const subset of ['latin', 'vietnamese']) {
      const name = `${family}-${subset}-wght-normal.woff2`;
      fonts.set(namespace + name, `@fontsource-variable/${family}/files/${name}`);
    }
  }
  const aiEditing = configuration.data.ai.editSource && configuration.data.ai.enabled;
  const coding =
    aiEditing || configuration.data.source.editLiterals
      ? {
          project: createHash('sha256')
            .update(resolve(server.root, configuration.data.workspaceRoot))
            .digest('hex'),
          local: configuration.data.source.editLiterals === true,
          models: aiEditing ? router.editModels : [],
          effort: configuration.data.ai.effort?.coding ?? 'medium',
        }
      : undefined;
  const modelMenu = configuration.data.ai.enabled
    ? {
        providers: router.menus,
        defaults: configuration.data.ai.taskProviders,
        background:
          options.preanalysis?.enabled !== false && options.preanalysis?.backgroundAI === true,
        coding: aiEditing,
      }
    : undefined;
  const assets: Readonly<Record<string, string>> = {
    'client.js': '@devanalyst/inspector/runtime',
    'browser.js': '@devanalyst/inspector/browser',
    'component-client.js': '@devanalyst/inspector/component-client',
    'qa-cases.js': '@devanalyst/inspector/qa-cases',
    'analysis-tools.js': '@devanalyst/inspector/analysis-tools',
    'component-view.js': '@devanalyst/inspector/component-view',
    'code-view.js': '@devanalyst/inspector/code-view',
    'metadata.js': '@devanalyst/inspector/metadata',
    'edit-intent.js': '@devanalyst/inspector/edit-intent',
    'edit-controls.js': '@devanalyst/inspector/edit-controls',
    'model-settings.js': '@devanalyst/inspector/model-settings',
    'tokenize.js': '@devanalyst/inspector/tokenize',
    'edit-review.js': '@devanalyst/inspector/edit-review',
    'inspection-client.js': '@devanalyst/inspector/inspection-client',
    'overview.js': '@devanalyst/inspector/overview',
    'overview-tree.js': '@devanalyst/inspector/overview-tree',
    'compact-view.js': '@devanalyst/inspector/compact-view',
    'business-flow.js': '@devanalyst/inspector/business-flow',
    'source-model.js': '@devanalyst/inspector/source-model',
    'source-navigation.js': '@devanalyst/inspector/source-navigation',
    'source-panel.js': '@devanalyst/inspector/source-panel',
    'test-workflow.js': '@devanalyst/inspector/test-workflow',
    'runtime-checks.js': '@devanalyst/inspector/runtime-checks',
    'tests-panel.js': '@devanalyst/inspector/tests-panel',
    'test-draft-panel.js': '@devanalyst/inspector/test-draft-panel',
    'scenario-panel.js': '@devanalyst/inspector/scenario-panel',
    'api-fixtures.js': '@devanalyst/inspector/api-fixtures',
    'api-fixtures-panel.js': '@devanalyst/inspector/api-fixtures-panel',
    'requirements.js': '@devanalyst/inspector/requirements',
    'specification-panel.js': '@devanalyst/inspector/specification-panel',
    'comparison-panel.js': '@devanalyst/inspector/comparison-panel',
    'draft-view.js': '@devanalyst/inspector/draft-view',
    'unit-panel.js': '@devanalyst/inspector/unit-panel',
    'request-trace.js': '@devanalyst/inspector/request-trace',
    'test-review.js': '@devanalyst/inspector/test-review',
    'ide-panel.js': '@devanalyst/inspector/ide-panel',
    'ide-styles.js': '@devanalyst/inspector/ide-styles',
    'ide-window.js': '@devanalyst/inspector/ide-window',
    'inspection-panel.js': '@devanalyst/inspector/inspection-panel',
    'inspection-strings.js': '@devanalyst/inspector/inspection-strings',
    'glossary.js': '@devanalyst/inspector/glossary',
    'preanalysis-runtime.js': '@devanalyst/inspector/preanalysis-runtime',
    'runtime-text.js': '@devanalyst/inspector/runtime-text',
    'mapping-runtime.js': '@devanalyst/inspector/mapping-runtime',
  };
  server.use((request, response, next) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    let decoded: string;
    try {
      decoded = decodeURIComponent(url.pathname);
    } catch {
      response.writeHead(400);
      response.end();
      return;
    }
    const relativePath = decoded.startsWith(server.base)
      ? decoded.slice(server.base.length)
      : decoded.replace(/^\//, '');
    const candidates = [
      resolve(server.root, relativePath),
      ...(publicDirectory ? [resolve(publicDirectory, relativePath)] : []),
      ...(decoded.includes('/@fs/') ? [resolve(decoded.slice(decoded.indexOf('/@fs/') + 4))] : []),
    ];
    if (
      candidates.some((candidate) => contains(cacheDirectory, candidate)) ||
      decoded.includes('/' + configuration.data.cache.directory.replaceAll('\\', '/') + '/')
    ) {
      response.writeHead(403);
      response.end();
      return;
    }
    if (!url.pathname.startsWith(namespace)) {
      if (
        request.method === 'GET' &&
        request.headers['sec-fetch-dest'] === 'document' &&
        state === 'ready' &&
        trustedRequest(request, server)
      ) {
        const sync = mapping.service?.beforeDocument();
        if (sync) {
          const resume = () => {
            if (!response.destroyed) next();
          };
          void sync.then(resume, () => {
            report(
              new DevAnalystError(
                'WORKSPACE_ACCESS_DENIED',
                'Could not check mapped files before navigation. The host page will load normally.',
              ),
            );
            resume();
          });
          return;
        }
      }
      next();
      return;
    }
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    // Vite adds its own timestamp to this import once no module has used the runtime for a moment,
    // for example while an editor truncates a file before saving it. Refusing it blanks the app.
    const acceptedQuery =
      url.search === '' ||
      (url.pathname === `${namespace}mapping-runtime.js` && /^\?t=\d{1,16}$/.test(url.search));
    if (request.method !== 'GET' || !acceptedQuery || !trustedRequest(request, server)) {
      response.writeHead(403);
      response.end();
      return;
    }
    const font = fonts.get(url.pathname);
    if (font) {
      void Promise.resolve()
        .then(() => readFile(new URL(import.meta.resolve(font))))
        .then((bytes) => {
          if (response.destroyed) return;
          response.setHeader('Content-Type', 'font/woff2');
          response.end(bytes);
        })
        .catch(() => {
          if (response.destroyed) return;
          response.writeHead(503);
          response.end();
        });
    } else if (url.pathname === `${namespace}diagnostics`) {
      response.setHeader('Content-Type', 'application/json');
      response.end(
        JSON.stringify({
          state,
          clients: bridge?.clients().length ?? 0,
          error: error?.code ?? null,
          recovery:
            state === 'ready'
              ? 'Reload the browser if disconnected; check CSP connect-src for the loopback WebSocket.'
              : 'Run devanalyst doctor; check configuration and restart Vite.',
        }),
      );
    } else if (url.pathname === `${namespace}bootstrap`) {
      response.setHeader('Content-Type', 'application/json');
      if (disposed || state !== 'ready' || bridge === undefined) {
        response.writeHead(503);
        response.end('{"error":"BRIDGE_UNAVAILABLE"}');
        return;
      }
      response.end(JSON.stringify(bridge.bootstrap()));
    } else if (Object.hasOwn(assets, url.pathname.slice(namespace.length))) {
      const name = url.pathname.slice(namespace.length);
      const asset = assets[name];
      if (!asset) return;
      let runtime = runtimeAssets.get(name);
      if (!runtime) {
        runtime = readFile(new URL(import.meta.resolve(asset)), 'utf8');
        runtimeAssets.set(name, runtime);
      }
      void runtime
        .then((code) => {
          if (response.destroyed) return;
          response.setHeader('Content-Type', 'text/javascript');
          const bootstrapUrl = JSON.stringify(`${namespace}bootstrap`).replaceAll('<', '\\u003c');
          response.end(
            `${code.replace(/\/\/# sourceMappingURL=.*$/m, '')}${name === 'client.js' ? `\nstartBridgeRuntime({modelMenu:${JSON.stringify(modelMenu)},coding:${JSON.stringify(coding)},bootstrapUrl:${bootstrapUrl},layout:${JSON.stringify(configuration.data.inspector.layout ?? 'classic')},theme:${JSON.stringify(configuration.data.inspector.theme)},language:${JSON.stringify(configuration.data.inspector.language)},shortcuts:${JSON.stringify(configuration.data.inspector.shortcuts)},hoverDelayMs:${configuration.data.inspector.hoverDelayMs},preanalysis:${options.preanalysis?.enabled !== false},maxMessageBytes:${settings.data.maxMessageBytes}});` : ''}`,
          );
        })
        .catch(() => {
          report(
            new DevAnalystError(
              'BRIDGE_START_FAILED',
              'The browser bridge module is unavailable. Rebuild the DevAnalyst packages and restart Vite.',
            ),
          );
          if (!response.destroyed) {
            response.writeHead(503);
            response.end();
          }
        });
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  let closing: Promise<void> | undefined;
  dispose = () => {
    closing ??= (async () => {
      disposed = true;
      state = 'closed';
      resolveReady(null);
      server.httpServer?.off('listening', hostListening);
      releaseListening();
      router.stop();
      stopWatching();
      clearTimeout(flushTimer);
      changes.clear();
      mapping.service?.stop();
      const stoppedInspection = inspection?.stop();
      const stoppedAnalysis = orchestrator?.stop();
      const stoppedScreen = screen?.stop();
      await startup;
      await readiness;
      await Promise.all([stoppedInspection, stoppedAnalysis, stoppedScreen, bridge?.close()]);
      await analysisWorkers?.close();
      await persistence?.close();
    })();
    return closing;
  };
  server.httpServer.once('close', () => {
    void dispose?.();
  });

  return context;
}

export { inspectClaude, inspectProviders, manageCache, analyzeSource } from './operations.js';
export { startCompilerService, requestCompiler } from './compiler.js';
