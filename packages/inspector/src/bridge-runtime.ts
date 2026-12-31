import type { EditLocation } from './edit-controls.js';
import { taskRoute, validModelSettings, type ModelMenu } from './model-settings.js';
import { invalidateSourceModule } from './mapping-runtime.js';
import { createInspectionClient } from './inspection-client.js';
import { createRuntimeTextClient } from './runtime-text.js';
import { createComponentClient } from './component-client.js';
import { startElementInspector, type ElementInspectorHandle } from './browser.js';
import type {
  AiStatus,
  CodingMenu,
  EditPreview,
  EditContext,
  DevAnalystConfig,
  PageProgress,
  RoutePayload,
  SourceReference,
} from '@devanalyst/core';
import { startPagePreanalysis, type BrowserPageAnalysis } from './preanalysis-runtime.js';

export interface BrowserBridgeSnapshot {
  readonly analysisEnabled: boolean;
  readonly status:
    'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'failed' | 'stopped';
  readonly clientId: string | null;
  readonly route: RoutePayload;
  readonly serverRoute: RoutePayload | null;
  readonly lastSource: { readonly file: string; readonly kind: string } | null;
  readonly lastError: string | null;
  /** Local UI hint only. Never expose the server's diagnostic prose. */
  readonly lastErrorScope?: 'cache' | null;
  /** Null until the server reports it. */
  readonly ai: AiStatus | null;
  readonly pageAnalysis: BrowserPageAnalysis | null;
}

export interface BrowserBridgeHandle {
  getSnapshot(): BrowserBridgeSnapshot;
  setAnalysisEnabled(enabled: boolean): void;
  reconnect(): void;
  stop(): void;
}

declare global {
  interface Window {
    __DEVANALYST_BRIDGE__?: BrowserBridgeHandle;
  }
}

// Register only the bridge's own faces. The browser fetches each subset on first use.
function inspectorFonts(): FontFace[] {
  if (typeof FontFace === 'undefined' || !document.fonts) return [];
  const runtime = new URL(import.meta.url);
  if (runtime.origin !== location.origin || !runtime.pathname.endsWith('/__devanalyst/client.js'))
    return [];
  const faces: FontFace[] = [];
  for (const [family, file, weight] of [
    ['DevAnalyst Inter', 'inter', '100 900'],
    ['DevAnalyst Mono', 'jetbrains-mono', '100 800'],
  ] as const) {
    for (const [subset, unicodeRange] of [
      ['latin', 'U+0000-00FF,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215'],
      [
        'vietnamese',
        'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
      ],
    ] as const) {
      const url = new URL(`${file}-${subset}-wght-normal.woff2`, runtime);
      faces.push(
        new FontFace(family, `url("${url.href}")`, { weight, unicodeRange, display: 'swap' }),
      );
    }
  }
  return faces;
}

/**
 * Self-contained development module, served without importing Node.js or application code.
 * Query strings, history state, input values, and opaque fragments are never collected.
 */
export function startBridgeRuntime(options: {
  readonly modelMenu?: ModelMenu;
  readonly coding?: CodingMenu;
  readonly bootstrapUrl: string;
  readonly shortcuts?: DevAnalystConfig['inspector']['shortcuts'];
  readonly layout?: 'classic' | 'ide';
  readonly theme?: 'system' | 'light' | 'dark';
  readonly language?: 'en' | 'vi' | 'ja';
  readonly hoverDelayMs?: number;
  readonly preanalysis?: boolean;
  readonly maxMessageBytes?: number;
}): BrowserBridgeHandle {
  window.__DEVANALYST_BRIDGE__?.stop();
  const fonts = inspectorFonts();
  const editorRequests = new Map<
    string,
    { finish: (message: string) => void; timer: ReturnType<typeof setTimeout> }
  >();
  let preview: { id: string; finish: (value: EditPreview | null) => void } | undefined;
  function loadContext(
    requestId: string,
    target: string,
    context: EditContext,
    location?: EditLocation,
  ): Promise<EditPreview | null> {
    preview?.finish(null);
    const id = crypto.randomUUID();
    if (
      !inspection?.editGrant(requestId) ||
      !sendFrame('edit.context', { id, requestId, target, context, ...location })
    )
      return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(null), 7000);
      function finish(value: EditPreview | null) {
        clearTimeout(timer);
        preview = undefined;
        resolve(value);
      }
      preview = { id, finish };
    });
  }
  function finishEditorRequests(): void {
    preview?.finish(null);
    for (const request of editorRequests.values()) {
      clearTimeout(request.timer);
      request.finish('Bridge disconnected. Reconnect and retry.');
    }
    editorRequests.clear();
  }
  let inspector: ElementInspectorHandle | undefined;
  let inspection: ReturnType<typeof createInspectionClient> | undefined;
  let runtimeText: ReturnType<typeof createRuntimeTextClient> | undefined;
  let components: ReturnType<typeof createComponentClient> | undefined;
  const inspectionPageId = crypto.randomUUID();
  let preanalysis: ReturnType<typeof startPagePreanalysis> | undefined;
  let disposed = false;
  let analysisEnabled = true;
  let suspended = false;
  let paused = false;
  let connecting = false;
  let generation = 0;
  let attempts = 0;
  let maxAttempts = 12;
  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let abort: AbortController | undefined;

  function currentRoute(reason: NonNullable<RoutePayload['reason']>): RoutePayload {
    const hash = location.hash.startsWith('#!/') ? location.hash.slice(2) : location.hash.slice(1);
    return {
      pathname: location.pathname,
      hashPath: hash.startsWith('/') ? (hash.split(/[?#]/, 1)[0] ?? null) : null,
      reason,
    };
  }

  let snapshot: BrowserBridgeSnapshot = {
    analysisEnabled,
    status: 'connecting',
    clientId: null,
    route: currentRoute('initial'),
    serverRoute: null,
    lastSource: null,
    lastError: null,
    ai: null,
    pageAnalysis: null,
  };

  function publish(change: Partial<BrowserBridgeSnapshot>): void {
    if (change.status && change.status !== 'connected' && change.status !== 'connecting')
      finishEditorRequests();
    snapshot = {
      ...snapshot,
      ...('lastError' in change ? { lastErrorScope: null } : {}),
      ...change,
    };
    try {
      window.dispatchEvent(new CustomEvent('devanalyst:bridge', { detail: handle.getSnapshot() }));
    } catch {
      snapshot = { ...snapshot, lastError: 'INTERNAL_ERROR', lastErrorScope: null };
    }
  }

  function isEditPreview(value: unknown): value is EditPreview {
    return (
      record(value) &&
      typeof value['id'] === 'string' &&
      (value['promptBytes'] === undefined ||
        (typeof value['promptBytes'] === 'number' &&
          Number.isInteger(value['promptBytes']) &&
          value['promptBytes'] > 0 &&
          value['promptBytes'] <= 64000)) &&
      (value['attributes'] === undefined ||
        (Array.isArray(value['attributes']) &&
          value['attributes'].length <= 3 &&
          value['attributes'].every(
            (item: unknown) =>
              record(item) &&
              typeof item['targetId'] === 'string' &&
              /^scope-\d{1,2}$/.test(item['targetId']) &&
              (item['file'] === undefined ||
                (typeof item['file'] === 'string' && item['file'].length <= 1024)) &&
              typeof item['fragment'] === 'string' &&
              item['fragment'].length <= 8192,
          ))) &&
      (value['attributeBytes'] === undefined ||
        (typeof value['attributeBytes'] === 'number' &&
          Number.isInteger(value['attributeBytes']) &&
          value['attributeBytes'] > 0 &&
          value['attributeBytes'] <= 64000)) &&
      (value['observedAt'] === undefined ||
        (typeof value['observedAt'] === 'string' &&
          value['observedAt'].length <= 32 &&
          Number.isFinite(Date.parse(value['observedAt'])))) &&
      (value['callers'] === undefined ||
        (Array.isArray(value['callers']) &&
          value['callers'].length <= 4 &&
          value['callers'].every(
            (ref: unknown) =>
              record(ref) &&
              typeof ref['file'] === 'string' &&
              ref['file'].length <= 1024 &&
              record(ref['start']) &&
              Number.isSafeInteger(ref['start']['line']) &&
              Number.isSafeInteger(ref['start']['column']),
          ))) &&
      typeof value['limited'] === 'boolean' &&
      (value['error'] === null ||
        value['error'] === 'unavailable' ||
        value['error'] === 'limit' ||
        value['error'] === 'restricted') &&
      (value['targets'] === undefined ||
        (Array.isArray(value['targets']) &&
          value['targets'].length <= 12 &&
          value['targets'].every(
            (item: unknown) =>
              record(item) &&
              typeof item['id'] === 'string' &&
              /^scope-\d{1,2}$/.test(item['id']) &&
              typeof item['kind'] === 'string' &&
              (item['literal'] === undefined ||
                item['literal'] === 'text' ||
                item['literal'] === 'attribute') &&
              (item['localOnly'] === undefined || typeof item['localOnly'] === 'boolean') &&
              (item['repeated'] === undefined || typeof item['repeated'] === 'boolean') &&
              ['prop', 'attribute', 'text', 'usage', 'component', 'handler'].includes(
                item['kind'],
              ) &&
              typeof item['name'] === 'string' &&
              item['name'].length <= 160 &&
              typeof item['inferred'] === 'boolean' &&
              record(item['source']) &&
              typeof item['source']['file'] === 'string' &&
              item['source']['file'].length <= 1024 &&
              ['start', 'end'].every((key) => {
                const point = item['source'];
                if (!record(point)) return false;
                const pos = point[key];
                return (
                  record(pos) &&
                  Number.isSafeInteger(pos['line']) &&
                  Number.isSafeInteger(pos['column'])
                );
              }),
          ))) &&
      Array.isArray(value['snippets']) &&
      value['snippets'].length <= 13 &&
      value['snippets'].every(
        (item: unknown, index: number) =>
          record(item) &&
          typeof item['index'] === 'number' &&
          Number.isInteger(item['index']) &&
          item['index'] >= 0 &&
          item['index'] <= 24 &&
          (index === 0) === (item['index'] === 0) &&
          typeof item['code'] === 'string' &&
          item['code'].length <= 8192 &&
          record(item['source']) &&
          typeof item['source']['file'] === 'string' &&
          record(item['source']['start']) &&
          typeof item['source']['start']['line'] === 'number',
      )
    );
  }
  function record(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function path(value: unknown): value is string {
    return (
      typeof value === 'string' &&
      value.startsWith('/') &&
      value.length <= 2048 &&
      !value.includes('?') &&
      !value.includes('#') &&
      [...value].every(
        (character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
      )
    );
  }

  function route(value: unknown): value is RoutePayload {
    return (
      record(value) &&
      path(value['pathname']) &&
      (value['hashPath'] === null || value['hashPath'] === undefined || path(value['hashPath'])) &&
      (value['reason'] === undefined ||
        ['initial', 'pushState', 'replaceState', 'popstate', 'hashchange', 'reconnect'].includes(
          String(value['reason']),
        ))
    );
  }

  function capture(reason: NonNullable<RoutePayload['reason']>): void {
    if (disposed || paused || !analysisEnabled) return;
    try {
      const payload = currentRoute(reason);
      if (
        snapshot.route?.pathname !== payload.pathname ||
        (snapshot.route?.hashPath ?? null) !== (payload.hashPath ?? null)
      )
        refresh();
      publish({ route: payload });
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            version: 1,
            id: crypto.randomUUID(),
            timestamp: new Date().toISOString(),
            type: 'route.changed',
            payload,
          }),
        );
        preanalysis?.reset(payload);
      }
    } catch {
      // A metadata failure must never turn a successful native navigation into an exception.
      publish({ lastError: 'BRIDGE_DISCONNECTED' });
    }
  }

  function progress(value: unknown): value is PageProgress {
    const states = ['NOT_ANALYZED', 'QUEUED', 'ANALYZING', 'READY', 'STALE', 'FAILED'];
    return (
      record(value) &&
      typeof value['requestId'] === 'string' &&
      /^[a-f0-9-]{36}$/.test(value['requestId']) &&
      typeof value['total'] === 'number' &&
      Number.isInteger(value['total']) &&
      value['total'] >= 0 &&
      value['total'] <= 128 &&
      typeof value['completed'] === 'number' &&
      Number.isInteger(value['completed']) &&
      value['completed'] >= 0 &&
      value['completed'] <= value['total'] &&
      typeof value['limited'] === 'boolean' &&
      Array.isArray(value['items']) &&
      value['items'].length <= 16 &&
      value['items'].every(
        (item: unknown) =>
          record(item) &&
          typeof item['revision'] === 'string' &&
          /^[a-f0-9]{64}$/.test(item['revision']) &&
          typeof item['elementId'] === 'string' &&
          /^[a-f0-9]{64}$/.test(item['elementId']) &&
          typeof item['state'] === 'string' &&
          states.includes(item['state']) &&
          typeof item['aiState'] === 'string' &&
          states.includes(item['aiState']) &&
          ['miss', 'fresh', 'stale'].includes(String(item['cache'])) &&
          (item['error'] === null ||
            (typeof item['error'] === 'string' && /^[A-Z_]{1,64}$/.test(item['error']))),
      )
    );
  }

  function retry(): void {
    if (disposed || paused || !analysisEnabled || retryTimer !== undefined) return;
    if (attempts >= maxAttempts) {
      publish({ status: 'failed', lastError: 'BRIDGE_DISCONNECTED' });
      return;
    }
    const delay = Math.min(250 * 2 ** attempts, 5000) + Math.floor(Math.random() * 100);
    attempts += 1;
    publish({ status: 'reconnecting', clientId: null });
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      void connect();
    }, delay);
  }

  async function connect(): Promise<void> {
    if (disposed || paused || !analysisEnabled || connecting || socket !== null) return;
    connecting = true;
    const revision = generation;
    const controller = new AbortController();
    abort = controller;
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const bootstrap = new URL(options.bootstrapUrl, location.href);
      if (bootstrap.origin !== location.origin) throw new Error('Invalid bootstrap origin');
      const response = await fetch(bootstrap, {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Bridge is unavailable');
      const text = await response.text();
      if (text.length > 4096) throw new Error('Invalid bootstrap size');
      const value: unknown = JSON.parse(text);
      if (
        !record(value) ||
        value['version'] !== 1 ||
        typeof value['endpoint'] !== 'string' ||
        typeof value['token'] !== 'string' ||
        !/^[a-f0-9]{64}$/.test(value['token']) ||
        typeof value['reconnectAttempts'] !== 'number' ||
        !Number.isInteger(value['reconnectAttempts']) ||
        value['reconnectAttempts'] < 0 ||
        value['reconnectAttempts'] > 20
      )
        throw new Error('Invalid bootstrap');
      const endpoint = new URL(value['endpoint']);
      if (
        endpoint.protocol !== 'ws:' ||
        endpoint.hostname !== '127.0.0.1' ||
        endpoint.pathname !== '/__devanalyst/ws' ||
        endpoint.search ||
        endpoint.hash ||
        endpoint.username ||
        endpoint.password
      ) {
        throw new Error('Invalid bridge endpoint');
      }
      if (disposed || paused || !analysisEnabled || revision !== generation) return;
      maxAttempts = value['reconnectAttempts'];
      const connection = new WebSocket(endpoint, [
        'devanalyst.v1',
        `devanalyst.auth.${value['token']}`,
      ]);
      socket = connection;
      const readyTimeout = setTimeout(() => {
        if (socket === connection && snapshot.status !== 'connected')
          connection.close(1000, 'Handshake timeout');
      }, 5000);
      connection.onmessage = (event: MessageEvent<unknown>) => {
        if (disposed || socket !== connection) return;
        try {
          if (typeof event.data !== 'string' || event.data.length > 65_536)
            throw new Error('Invalid frame');
          const message: unknown = JSON.parse(event.data);
          if (
            !record(message) ||
            message['version'] !== 1 ||
            typeof message['id'] !== 'string' ||
            typeof message['timestamp'] !== 'string' ||
            !record(message['payload'])
          )
            throw new Error('Invalid frame');
          const payload = message['payload'];
          if (message['type'] === 'editor.result') {
            if (typeof payload['requestId'] !== 'string') throw new Error('Invalid editor reply');
            const request = editorRequests.get(payload['requestId']);
            if (request) {
              const error = payload['error'];
              if (
                error !== null &&
                (!record(error) ||
                  typeof error['message'] !== 'string' ||
                  error['message'].length > 1024)
              )
                throw new Error('Invalid editor reply');
              clearTimeout(request.timer);
              editorRequests.delete(payload['requestId']);
              request.finish(
                error === null ? 'Source opened in editor.' : String(error['message']),
              );
            }
          } else if (message['type'] === 'bridge.ready') {
            if (
              typeof payload['clientId'] !== 'string' ||
              !/^[a-f0-9-]{36}$/.test(payload['clientId'])
            )
              throw new Error('Invalid client');
            clearTimeout(readyTimeout);
            attempts = 0;
            publish({
              status: 'connected',
              clientId: payload['clientId'],
              lastError: null,
              ai: null,
            });
            refresh();
            // Before the page index, so the screen is prepared in the chosen language only.
            sendTranslationLanguage();
            capture(snapshot.serverRoute === null ? 'initial' : 'reconnect');
          } else if (message['type'] === 'ai.status') {
            const { state, error, verification } = payload;
            if (
              (verification !== undefined &&
                (state !== 'ready' ||
                  (verification !== 'login-detected' && verification !== 'inference-verified'))) ||
              (state !== 'off' &&
                state !== 'checking' &&
                state !== 'ready' &&
                state !== 'unavailable') ||
              (error !== null && (typeof error !== 'string' || !/^[A-Z_]{1,64}$/.test(error)))
            )
              throw new Error('Invalid AI status');
            const route = payload['routing'];
            let routing: AiStatus['routing'];
            if (route !== undefined) {
              if (!record(route)) throw new Error('Invalid AI routing');
              const { active, selection, automatic, switchable, reason, revision } = route;
              if (
                (active !== 'claude' && active !== 'codex') ||
                (selection !== 'claude' && selection !== 'codex' && selection !== 'auto') ||
                typeof automatic !== 'boolean' ||
                typeof switchable !== 'boolean' ||
                (reason !== null &&
                  (typeof reason !== 'string' || !/^[A-Z_]{1,64}$/.test(reason))) ||
                typeof revision !== 'number' ||
                !Number.isSafeInteger(revision) ||
                revision < 0
              )
                throw new Error('Invalid AI routing');
              const { cooling, notice } = route;
              const provider = (name: unknown) => name === 'claude' || name === 'codex';
              if (
                cooling !== undefined &&
                (!Array.isArray(cooling) || cooling.length > 2 || !cooling.every(provider))
              )
                throw new Error('Invalid provider cooldown');
              routing = {
                active,
                selection,
                automatic,
                switchable,
                reason,
                revision,
                ...(cooling ? { cooling } : {}),
              };
              if (notice !== undefined) {
                if (!record(notice)) throw new Error('Invalid AI notice');
                const { id, task, from, to, reason } = notice;
                if (
                  typeof id !== 'number' ||
                  !Number.isSafeInteger(id) ||
                  id <= 0 ||
                  !provider(from) ||
                  !provider(to) ||
                  from === to ||
                  typeof reason !== 'string' ||
                  !/^[A-Z_]{1,64}$/.test(reason) ||
                  (task !== 'translate' &&
                    task !== 'explain' &&
                    task !== 'chat' &&
                    task !== 'background' &&
                    task !== 'check' &&
                    task !== 'qa')
                )
                  throw new Error('Invalid provider switch');
                routing.notice = { id, task, from, to, reason };
              }
            }
            const models = payload['models'];
            if (models !== undefined && !validModelSettings(models, options.modelMenu))
              throw new Error('Invalid task models');
            const previous = snapshot.ai?.routing;
            if (snapshot.ai && models) {
              const before = snapshot.ai.models;
              const changed = (task: 'translate' | 'explain') =>
                before?.providers?.[task] !== models.providers?.[task] ||
                options.modelMenu?.providers.some(
                  ({ provider }) =>
                    (before?.[provider]?.[task] ?? 0) !== (models[provider]?.[task] ?? 0),
                );
              if (changed('translate')) {
                components?.resetTranslations();
                runtimeText?.setEnabled(false);
              }
              if (changed('translate') || changed('explain')) inspection?.providerChanged(true);
            }
            if (
              routing &&
              previous &&
              (routing.cooling?.join() !== previous.cooling?.join() ||
                routing.active !== previous.active ||
                routing.revision !== previous.revision)
            ) {
              const manual = routing.revision !== previous.revision;
              const changed = (task: 'translate' | 'explain') =>
                taskRoute(options.modelMenu, snapshot.ai ?? undefined, task).current !==
                taskRoute(options.modelMenu, { routing, models }, task).current;
              if (manual || changed('translate')) components?.resetTranslations();
              if (manual || changed('translate') || changed('explain'))
                inspection?.providerChanged(manual);
              if (manual) runtimeText?.setEnabled(false);
            }
            // Only an explicit server opt-in lets this tab send a selected element's text.
            runtimeText?.setEnabled(payload['runtimeText'] === true);
            publish({
              ai: {
                state,
                error,
                ...(verification ? { verification } : {}),
                ...(routing ? { routing } : {}),
                ...(models ? { models } : {}),
              },
            });
          } else if (message['type'] === 'route.acknowledged') {
            if (!route(payload['route']) || payload['clientId'] !== snapshot.clientId)
              throw new Error('Invalid route');
            publish({ serverRoute: payload['route'] });
          } else if (message['type'] === 'edit.preview') {
            if (!isEditPreview(payload)) throw new Error('Invalid source preview');
            if (preview?.id === payload.id) preview.finish(payload);
          } else if (message['type'] === 'inspector.update') {
            if (!inspection?.accept(payload)) throw new Error('Invalid inspector result');
          } else if (message['type'] === 'component.update') {
            if (!components?.accept(payload)) throw new Error('Invalid component result');
          } else if (message['type'] === 'runtime.translation') {
            if (!runtimeText?.accept(payload)) throw new Error('Invalid runtime translation');
          } else if (message['type'] === 'screen.translation') {
            if (!components?.acceptTranslation(payload)) throw new Error('Invalid translation');
          } else if (message['type'] === 'page.progress') {
            if (!progress(payload)) throw new Error('Invalid page progress');
            preanalysis?.progress(payload);
          } else if (message['type'] === 'mapping.invalidated') {
            if (
              typeof payload['moduleId'] !== 'string' ||
              !/^[a-f0-9]{64}$/.test(payload['moduleId']) ||
              typeof payload['revision'] !== 'string' ||
              !/^[a-f0-9]{64}$/.test(payload['revision'])
            )
              throw new Error('Invalid mapping notice');
            invalidateSourceModule(payload);
          } else if (message['type'] === 'source.changed') {
            const file = payload['file'];
            if (
              typeof file !== 'string' ||
              file.length > 1024 ||
              file.startsWith('/') ||
              file.split('/').includes('..') ||
              !['add', 'change', 'unlink'].includes(String(payload['kind']))
            )
              throw new Error('Invalid source event');
            refresh();
            publish({ lastSource: { file, kind: String(payload['kind']) } });
            preanalysis?.refresh(file);
          } else if (message['type'] === 'bridge.error') {
            const error = payload['error'];
            if (
              !record(error) ||
              typeof error['code'] !== 'string' ||
              !/^[A-Z_]{1,64}$/.test(error['code'])
            )
              throw new Error('Invalid error');
            if (['SOURCE_CHANGED', 'WORKSPACE_ACCESS_DENIED'].includes(error['code'])) refresh();
            // INVALID_MESSAGE is also used for malformed frames. Only this fixed
            // cache diagnostic is a recoverable persistence warning.
            publish({
              lastError: error['code'],
              lastErrorScope:
                error['message'] ===
                'Persistent cache could not reuse or store this context. Inspect cache diagnostics; fresh analysis remains available.'
                  ? 'cache'
                  : null,
            });
          } else throw new Error('Unsupported frame');
        } catch {
          publish({ lastError: 'INVALID_MESSAGE' });
          // Browser close() accepts 1000 or an application code in 3000–4999.
          connection.close(4008, 'Invalid bridge message');
        }
      };
      connection.onerror = () => {
        if (!disposed) publish({ lastError: 'BRIDGE_DISCONNECTED' });
      };
      connection.onclose = () => {
        clearTimeout(readyTimeout);
        if (socket !== connection) return;
        socket = null;
        runtimeText?.setEnabled(false);
        preanalysis?.pause();
        refresh();
        if (!disposed && !paused) retry();
      };
    } catch {
      if (!disposed && !paused && revision === generation) retry();
    } finally {
      clearTimeout(timeout);
      if (revision === generation) {
        connecting = false;
        abort = undefined;
      }
    }
  }

  const originalPush = history.pushState;
  const originalReplace = history.replaceState;
  const push: History['pushState'] = function (
    this: History,
    ...args: Parameters<History['pushState']>
  ): void {
    const result = originalPush.apply(this, args);
    capture('pushState');
    return result;
  };
  const replace: History['replaceState'] = function (
    this: History,
    ...args: Parameters<History['replaceState']>
  ): void {
    const result = originalReplace.apply(this, args);
    capture('replaceState');
    return result;
  };
  const pop = (): void => capture('popstate');
  const hash = (): void => capture('hashchange');
  function refresh(): void {
    inspection?.invalidate();
    components?.invalidate();
  }
  const mappingInvalidated = (): void => refresh();

  function pause(): void {
    paused = true;
    preanalysis?.pause();
    refresh();
    generation += 1;
    connecting = false;
    abort?.abort();
    clearTimeout(retryTimer);
    retryTimer = undefined;
    const previous = socket;
    socket = null;
    runtimeText?.setEnabled(false);
    previous?.close(1000, 'Page suspended');
    publish({ status: 'disconnected', clientId: null });
  }

  function resume(): void {
    if (disposed || !analysisEnabled || suspended) return;
    paused = false;
    attempts = 0;
    void connect();
  }

  const suspend = (): void => {
    suspended = true;
    pause();
  };
  const show = (): void => {
    suspended = false;
    resume();
  };
  /** False when the frame cannot be sent now; callers report or retry, nothing is queued. */
  function sendFrame(type: string, payload: unknown): boolean {
    if (!analysisEnabled || paused) return false;
    if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 32768) return false;
    const message = JSON.stringify({
      version: 1,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      type,
      payload,
    });
    if (new TextEncoder().encode(message).length > (options.maxMessageBytes ?? 16384)) return false;
    socket.send(message);
    return true;
  }
  function sendTranslationLanguage(): void {
    const language = components?.getTranslations().language;
    if (language) sendFrame('translation.language', { language });
  }
  function createPreanalysis(): ReturnType<typeof startPagePreanalysis> | undefined {
    if (options.preanalysis === false) return undefined;
    return startPagePreanalysis({
      maxMessageBytes: options.maxMessageBytes ?? 16384,
      send: (type, payload) => {
        if (
          !analysisEnabled ||
          paused ||
          socket?.readyState !== WebSocket.OPEN ||
          socket.bufferedAmount >= 32768
        )
          return false;
        const message = JSON.stringify({
          version: 1,
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          type,
          payload,
        });
        if (new TextEncoder().encode(message).length > (options.maxMessageBytes ?? 16384))
          return false;
        socket.send(message);
        return true;
      },
      // publish() already takes a fresh page snapshot for event listeners.
      changed: () => publish({}),
    });
  }
  function setAnalysisEnabled(enabled: boolean): void {
    if (disposed || analysisEnabled === enabled) return;
    analysisEnabled = enabled;
    inspector?.setAnalysisEnabled(enabled);
    if (!enabled) {
      inspection?.cancel();
      preanalysis?.stop();
      preanalysis = undefined;
      pause(); // Disconnect removes this client's queued/active server subscriptions too.
    } else {
      preanalysis = createPreanalysis();
    }
    publish({ analysisEnabled, pageAnalysis: null });
    if (enabled) resume();
  }

  const committed = (): void => capture('replaceState');
  const handle: BrowserBridgeHandle = {
    setAnalysisEnabled,
    getSnapshot: () => ({
      ...snapshot,
      analysisEnabled,
      pageAnalysis: preanalysis?.getSnapshot() ?? null,
      route: { ...snapshot.route },
      serverRoute: snapshot.serverRoute === null ? null : { ...snapshot.serverRoute },
      lastSource: snapshot.lastSource === null ? null : { ...snapshot.lastSource },
    }),
    reconnect: () => {
      if (!disposed) {
        pause();
        resume();
      }
    },
    stop: () => {
      if (disposed) return;
      disposed = true;
      inspector?.stop();
      for (const font of fonts) document.fonts.delete(font);
      inspection?.stop();
      components?.stop();
      preanalysis?.stop();
      pause();
      if (history.pushState === push) history.pushState = originalPush;
      if (history.replaceState === replace) history.replaceState = originalReplace;
      window.removeEventListener('popstate', pop);
      window.removeEventListener('hashchange', hash);
      window.removeEventListener('devanalyst:route-committed', committed);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', show);
      window.removeEventListener('online', resume);
      window.removeEventListener('devanalyst:mapping-invalidated', mappingInvalidated);
      if (window.__DEVANALYST_BRIDGE__ === handle) delete window.__DEVANALYST_BRIDGE__;
      publish({ status: 'stopped' });
    },
  };
  window.__DEVANALYST_BRIDGE__ = handle;
  try {
    history.pushState = push;
    history.replaceState = replace;
    window.addEventListener('popstate', pop);
    window.addEventListener('hashchange', hash);
    window.addEventListener('devanalyst:route-committed', committed);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', show);
    window.addEventListener('online', resume);
    window.addEventListener('devanalyst:mapping-invalidated', mappingInvalidated);
    preanalysis = createPreanalysis();
    inspection = createInspectionClient({
      route: () => snapshot.route,
      pageId: () => preanalysis?.requestId ?? inspectionPageId,
      rememberSelection: (language, entry) => components?.rememberSelection(language, entry),
      language: () => components?.getTranslations().language ?? 'vi',
      changed: () => window.dispatchEvent(new Event('devanalyst:inspection')),
      send: sendFrame,
    });
    runtimeText = createRuntimeTextClient({
      language: () => components?.getTranslations().language ?? 'vi',
      changed: () => window.dispatchEvent(new Event('devanalyst:inspection')),
      send: sendFrame,
    });
    components = createComponentClient({
      route: () => snapshot.route,
      changed: () => window.dispatchEvent(new Event('devanalyst:inspection')),
      send: sendFrame,
    });
    for (const font of fonts) document.fonts.add(font);
    inspector = startElementInspector({
      onAnalysisEnabled: setAnalysisEnabled,
      getSwitchNotice: () =>
        analysisEnabled && snapshot.status === 'connected'
          ? snapshot.ai?.routing?.notice
          : undefined,
      onProvider: (selection) => sendFrame('ai.select', { selection }),
      ...(options.modelMenu
        ? {
            models: {
              menu: options.modelMenu,
              apply: (models) => sendFrame('ai.select', { selection: 'models', models }),
            },
          }
        : {}),
      ...(options.shortcuts ? { shortcuts: options.shortcuts } : {}),
      openSource: (source: SourceReference, revision?: string) =>
        new Promise<string>((finish) => {
          if (
            !analysisEnabled ||
            socket?.readyState !== WebSocket.OPEN ||
            editorRequests.size > 0
          ) {
            finish('Bridge unavailable or editor launch pending. Reconnect or retry.');
            return;
          }
          const requestId = crypto.randomUUID();
          const timer = setTimeout(() => {
            editorRequests.delete(requestId);
            finish('Editor launch timed out. Start the editor, then retry.');
          }, 7000);
          editorRequests.set(requestId, { finish, timer });
          try {
            socket.send(
              JSON.stringify({
                version: 1,
                id: crypto.randomUUID(),
                timestamp: new Date().toISOString(),
                type: 'editor.open',
                payload: { requestId, source, ...(revision ? { revision } : {}) },
              }),
            );
          } catch {
            finishEditorRequests();
          }
        }),
      layout: options.layout ?? 'classic',
      theme: options.theme ?? 'system',
      language: options.language ?? 'en',
      ...(options.hoverDelayMs === undefined ? {} : { hoverDelayMs: options.hoverDelayMs }),
      components,
      onTranslateSource: () => {
        if (analysisEnabled) inspection?.translateSource();
      },
      onExplain: () => {
        if (analysisEnabled) inspection?.explain();
      },
      onInspection: (metadata, expanded, target, deferExplanation) => {
        if (analysisEnabled) inspection?.inspect(metadata, expanded, target, deferExplanation);
      },
      onRetryInspection: () => {
        if (analysisEnabled) inspection?.retry();
      },
      onTranslateRuntimeText: (metadata) => {
        if (analysisEnabled) runtimeText?.translate(metadata);
      },
      getRuntimeText: (metadata) => runtimeText?.get(metadata) ?? null,
      cachedPurpose: (metadata, target) => inspection?.cachedPurpose(metadata, target),
      getPreparedTranslation: () =>
        components ? (inspection?.preparedTranslation(components.getTranslations()) ?? null) : null,
      getInspection: () => inspection?.getSnapshot() ?? null,
      // Before the connection is ready nothing is sent here; `bridge.ready` sends the choice.
      onTranslationLanguage: (language) => {
        components?.setLanguage(language);
        if (snapshot.status === 'connected') sendTranslationLanguage();
      },
      ...(options.coding ? { coding: { menu: options.coding, preview: loadContext } } : {}),
      onReviewEdit: (requestId) => {
        const key = inspection?.editGrant(requestId);
        if (!analysisEnabled || !key || socket?.readyState !== WebSocket.OPEN) return false;
        return { key, origin: 'http://' + new URL(socket.url).host };
      },
      onAsk: (question, target) =>
        analysisEnabled && inspection ? inspection.ask(question, target) : 'NO_SELECTION',
      onClose: () => inspection?.cancel(),
      onPriority: (element, priority) => {
        if (analysisEnabled) preanalysis?.prioritize(element, priority);
      },
    });
    void connect();
  } catch {
    handle.stop();
    publish({ status: 'failed', lastError: 'UNSUPPORTED_FEATURE' });
  }
  return handle;
}
