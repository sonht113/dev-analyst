import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type Server, type IncomingMessage } from 'node:http';
import type { createSourceReview } from './source-review.js';
import type { createTestActions } from './test-actions.js';
import type { Duplex } from 'node:stream';
import { isIP } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import {
  clientEventSchema,
  DevAnalystError,
  PROTOCOL_VERSION,
  type BridgeOptions,
  type SourceReference,
  type ClientEvent,
  type PageProgress,
  type InspectorUpdate,
  type EditPreview,
  type ComponentUpdate,
  type RuntimeTranslation,
  type ScreenTranslation,
  type RoutePayload,
  type ServerEvent,
  type BridgeBootstrap,
  type SerializedError,
  type AiStatus,
} from '@devanalyst/core';

export interface BridgeClient {
  readonly id: string;
  readonly route: Readonly<RoutePayload> | null;
}

export type BridgeLifecycleEvent =
  | {
      readonly type: 'inspector';
      readonly clientId: string;
      readonly event: Extract<
        ClientEvent,
        {
          type:
            | 'inspector.request'
            | 'inspector.explain'
            | 'inspector.translate'
            | 'inspector.ask'
            | 'inspector.cancel';
        }
      >;
    }
  | {
      readonly type: 'component';
      readonly clientId: string;
      readonly event: Extract<ClientEvent, { type: 'component.request' }>;
    }
  | {
      readonly type: 'provider';
      readonly clientId: string;
      readonly event: Extract<ClientEvent, { type: 'ai.select' }>;
    }
  | {
      readonly type: 'translation';
      readonly clientId: string;
      readonly event: Extract<ClientEvent, { type: 'translation.language' }>;
    }
  | {
      readonly type: 'runtime';
      readonly clientId: string;
      readonly route: RoutePayload;
      readonly event: Extract<ClientEvent, { type: 'runtime.text' }>;
    }
  | {
      readonly type: 'page';
      readonly clientId: string;
      readonly event: Extract<ClientEvent, { type: 'page.index' | 'page.priority' }>;
    }
  | { readonly type: 'connected' | 'disconnected'; readonly clientId: string }
  | { readonly type: 'route'; readonly clientId: string; readonly route: Readonly<RoutePayload> }
  | { readonly type: 'source'; readonly file: string; readonly kind: 'add' | 'change' | 'unlink' };

export interface LocalBridge {
  readonly port: number;
  bootstrap(): BridgeBootstrap;
  clients(): readonly BridgeClient[];
  mappingInvalidated(change: { readonly moduleId: string; readonly revision: string }): void;
  sourceChanged(file: string, kind: 'add' | 'change' | 'unlink', writer?: string): void;
  reportError(error: SerializedError): void;
  progress(clientId: string, payload: PageProgress): void;
  inspection(clientId: string, payload: InspectorUpdate): void;
  component(clientId: string, payload: ComponentUpdate): void;
  translation(clientId: string, payload: ScreenTranslation): void;
  runtimeTranslation(clientId: string, payload: RuntimeTranslation): void;
  /** Kept and repeated to every browser that connects later. */
  aiStatus(status: AiStatus): void;
  close(): Promise<void>;
}

interface Peer {
  readonly id: string;
  route: RoutePayload | null;
  alive: boolean;
  windowStart: number;
  messages: number;
}

export function errorHasCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

export function isLoopbackPeer(address: string | undefined): boolean {
  if (address === '::1') return true;
  const normalized = address?.replace(/^::ffff:/i, '');
  return normalized !== undefined && isIP(normalized) === 4 && normalized.startsWith('127.');
}

function envelope(): { version: 1; id: string; timestamp: string } {
  return { version: PROTOCOL_VERSION, id: randomUUID(), timestamp: new Date().toISOString() };
}

function reject(socket: Duplex, status: number): void {
  socket.end(`HTTP/1.1 ${status} Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, () =>
    socket.destroy(),
  );
}

async function listen(server: Server, port: number): Promise<number> {
  await new Promise<void>((resolve, rejectPromise) => {
    const failed = (error: Error): void => {
      server.off('listening', listening);
      rejectPromise(error);
    };
    const listening = (): void => {
      server.off('error', failed);
      resolve();
    };
    server.once('error', failed);
    server.once('listening', listening);
    server.listen(port, '127.0.0.1');
  });
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new DevAnalystError('BRIDGE_START_FAILED', 'The loopback bridge address is unavailable.');
  return address.port;
}

/** Authenticates upgrades before allocating a WebSocket session. Never serves files. */
export async function startLocalBridge(options: {
  readonly openSource?: (source: SourceReference, revision?: string) => Promise<void>;
  readonly editContext?: (
    client: string,
    input: Extract<ClientEvent, { type: 'edit.context' }>['payload'],
  ) => Promise<
    Pick<
      EditPreview,
      | 'snippets'
      | 'limited'
      | 'targets'
      | 'callers'
      | 'observedAt'
      | 'attributes'
      | 'attributeBytes'
      | 'promptBytes'
    >
  >;
  readonly review?: ReturnType<typeof createSourceReview>;
  readonly testActions?: ReturnType<typeof createTestActions>;
  readonly settings: BridgeOptions;
  readonly origins: () => readonly string[];
  readonly onEvent: (event: BridgeLifecycleEvent) => void;
  readonly onError: (error: DevAnalystError) => void;
}): Promise<LocalBridge> {
  const { settings } = options;
  const token = randomBytes(32).toString('hex');
  const tokenBytes = Buffer.from(token);
  const peers = new Map<WebSocket, Peer>();
  const http = createServer((request, response) => {
    const host = port === 80 ? '127.0.0.1' : '127.0.0.1:' + port;
    const testReview = request.url === '/__devanalyst/test-review';
    const testDecision = request.url === '/__devanalyst/test-decision';
    const handler = testReview || testDecision ? options.testActions : options.review;
    const review = testReview || request.url === '/__devanalyst/review';
    const refine = request.url === '/__devanalyst/refine';
    const origin = request.headers.origin;
    if (
      !handler ||
      request.method !== 'POST' ||
      !isLoopbackPeer(request.socket.remoteAddress) ||
      request.headers.host !== host ||
      !origin ||
      request.headers['sec-fetch-dest'] !== (refine ? 'empty' : 'iframe') ||
      (review
        ? !options.origins().includes(origin)
        : (!testDecision && !refine && request.url !== '/__devanalyst/decision') ||
          origin !== 'http://' + host)
    ) {
      response.writeHead(404).end();
      return;
    }
    void handler
      .handle(request, response, review, options.origins())
      .catch(() => response.destroy());
  });
  http.requestTimeout = 5000;
  http.headersTimeout = 5000;
  http.on('clientError', (_error, socket) => socket.destroy());
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: settings.maxMessageBytes,
    perMessageDeflate: false,
    handleProtocols: (protocols) => (protocols.has('devanalyst.v1') ? 'devanalyst.v1' : false),
  });
  let ai: AiStatus | null = null;
  let port = settings.port;
  for (let attempt = 0; ; attempt += 1) {
    try {
      port = await listen(http, port);
      break;
    } catch (cause: unknown) {
      if (
        !errorHasCode(cause, 'EADDRINUSE') ||
        settings.strictPort ||
        port === 0 ||
        attempt + 1 >= settings.maxPortAttempts ||
        port === 65535
      ) {
        sockets.close();
        throw new DevAnalystError(
          errorHasCode(cause, 'EADDRINUSE') ? 'BRIDGE_PORT_IN_USE' : 'BRIDGE_START_FAILED',
          'The local bridge could not bind. Choose bridge.port: 0, a free port, or strictPort: false.',
          { cause },
        );
      }
      port += 1;
    }
  }
  let closing: Promise<void> | undefined;
  http.on('error', () =>
    options.onError(
      new DevAnalystError(
        'BRIDGE_START_FAILED',
        'The local bridge server failed. Restart the Vite server.',
      ),
    ),
  );
  sockets.on('error', () =>
    options.onError(
      new DevAnalystError(
        'BRIDGE_DISCONNECTED',
        'The local WebSocket server failed. Restart the Vite server.',
      ),
    ),
  );

  function send(socket: WebSocket, message: ServerEvent): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > settings.maxMessageBytes * 4) {
      socket.terminate();
      return;
    }
    socket.send(JSON.stringify(message), (error) => {
      if (error) socket.terminate();
    });
  }

  function authorized(request: IncomingMessage): boolean {
    if (!isLoopbackPeer(request.socket.remoteAddress)) return false;
    if (!request.headers.origin || !options.origins().includes(request.headers.origin))
      return false;
    if (
      (request.headers.host !== `127.0.0.1:${port}` &&
        !(port === 80 && request.headers.host === '127.0.0.1')) ||
      request.url !== '/__devanalyst/ws'
    )
      return false;
    const protocols =
      request.headers['sec-websocket-protocol']?.split(',').map((value) => value.trim()) ?? [];
    if (protocols.length !== 2 || !protocols.includes('devanalyst.v1')) return false;
    const credential = protocols
      .find((value) => value.startsWith('devanalyst.auth.'))
      ?.slice('devanalyst.auth.'.length);
    if (credential === undefined || !/^[a-f0-9]{64}$/.test(credential)) return false;
    const supplied = Buffer.from(credential);
    return supplied.length === tokenBytes.length && timingSafeEqual(supplied, tokenBytes);
  }

  http.on('upgrade', (request, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (closing !== undefined) {
      reject(socket, 503);
      return;
    }
    if (!authorized(request)) {
      reject(socket, 403);
      return;
    }
    if (peers.size >= settings.maxConnections) {
      reject(socket, 429);
      return;
    }
    sockets.handleUpgrade(request, socket, head, (connection) =>
      sockets.emit('connection', connection),
    );
  });

  sockets.on('connection', (socket) => {
    const peer: Peer = {
      id: randomUUID(),
      route: null,
      alive: true,
      windowStart: Date.now(),
      messages: 0,
    };
    peers.set(socket, peer);
    options.onEvent({ type: 'connected', clientId: peer.id });
    send(socket, { ...envelope(), type: 'bridge.ready', payload: { clientId: peer.id } });
    if (ai) send(socket, { ...envelope(), type: 'ai.status', payload: ai });
    socket.on('pong', () => {
      peer.alive = true;
    });
    socket.on('error', () => {
      if (socket.readyState === WebSocket.OPEN) socket.terminate();
    });
    socket.once('close', () => {
      peers.delete(socket);
      options.onEvent({ type: 'disconnected', clientId: peer.id });
    });
    let previews = 0;
    let opening = false,
      lastOpen = 0;
    socket.on('message', (data, binary) => {
      if (Date.now() - peer.windowStart >= 1000) {
        peer.windowStart = Date.now();
        peer.messages = 0;
      }
      peer.messages += 1;
      if (binary || peer.messages > 60) {
        socket.close(1008, 'Unsupported or excessive messages');
        return;
      }
      let value: unknown;
      try {
        value = JSON.parse(data.toString());
      } catch {
        socket.close(1008, 'Invalid JSON');
        return;
      }
      const parsed = clientEventSchema.safeParse(value);
      if (!parsed.success) {
        socket.close(1008, 'Invalid bridge message');
        return;
      }
      if (parsed.data.type === 'edit.context') {
        const input = parsed.data.payload;
        const reply = (payload: EditPreview) =>
          send(socket, { ...envelope(), type: 'edit.preview', payload });
        const fail = (error: EditPreview['error']) =>
          reply({ id: input.id, snippets: [], limited: false, error });
        if (!options.editContext || !peer.route || previews >= 3) {
          fail('unavailable');
          return;
        }
        previews++;
        void options
          .editContext(peer.id, input)
          .then(
            (result) => {
              const payload: EditPreview = { id: input.id, ...result, error: null };
              while (Buffer.byteLength(JSON.stringify(payload)) + 180 > settings.maxMessageBytes) {
                if (payload.attributes?.length) {
                  payload.attributes.pop();
                  payload.limited = true;
                  continue;
                }
                if (payload.callers?.length) {
                  payload.callers.pop();
                  payload.limited = true;
                  continue;
                }
                if (payload.targets?.length) {
                  payload.targets.pop();
                  payload.limited = true;
                  continue;
                }
                if (payload.snippets.length <= 1) return fail('limit');
                payload.snippets.pop();
                payload.limited = true;
              }
              reply(payload);
            },
            (error: unknown) =>
              fail(
                error instanceof DevAnalystError && error.code === 'AI_CONTEXT_REJECTED'
                  ? 'restricted'
                  : 'unavailable',
              ),
          )
          .finally(() => {
            previews--;
          });
        return;
      }
      if (parsed.data.type === 'editor.open') {
        const { requestId, source, revision } = parsed.data.payload;
        if (opening || Date.now() - lastOpen < 1000) {
          send(socket, {
            ...envelope(),
            type: 'editor.result',
            payload: {
              requestId,
              error: new DevAnalystError(
                'UNSUPPORTED_FEATURE',
                'Wait before opening another source file.',
              ).toJSON(),
            },
          });
          return;
        }
        opening = true;
        lastOpen = Date.now();
        void (async () => {
          if (!options.openSource)
            throw new DevAnalystError(
              'UNSUPPORTED_FEATURE',
              'Editor navigation is unavailable in this session.',
            );
          await options.openSource(source, revision);
        })()
          .then(
            () =>
              send(socket, {
                ...envelope(),
                type: 'editor.result',
                payload: { requestId, error: null },
              }),
            (cause: unknown) =>
              send(socket, {
                ...envelope(),
                type: 'editor.result',
                payload: {
                  requestId,
                  error: (cause instanceof DevAnalystError
                    ? cause
                    : new DevAnalystError(
                        'WORKSPACE_ACCESS_DENIED',
                        'Cannot open source safely. Check workspace permissions and refresh inspection.',
                      )
                  ).toJSON(),
                },
              }),
          )
          .finally(() => {
            opening = false;
          });
      } else if (parsed.data.type === 'route.changed') {
        peer.route = parsed.data.payload;
        options.onEvent({ type: 'route', clientId: peer.id, route: { ...parsed.data.payload } });
        send(socket, {
          ...envelope(),
          type: 'route.acknowledged',
          payload: { clientId: peer.id, route: parsed.data.payload },
        });
      } else if (
        parsed.data.type === 'inspector.request' ||
        parsed.data.type === 'inspector.ask' ||
        parsed.data.type === 'inspector.explain' ||
        parsed.data.type === 'inspector.translate' ||
        parsed.data.type === 'inspector.cancel'
      ) {
        if (
          peer.route &&
          (parsed.data.type === 'inspector.cancel' ||
            (peer.route.pathname === parsed.data.payload.route.pathname &&
              (peer.route.hashPath ?? null) === (parsed.data.payload.route.hashPath ?? null)))
        )
          options.onEvent({ type: 'inspector', clientId: peer.id, event: parsed.data });
      } else if (parsed.data.type === 'component.request') {
        const { route } = parsed.data.payload;
        if (
          peer.route?.pathname === route.pathname &&
          (peer.route.hashPath ?? null) === (route.hashPath ?? null)
        )
          options.onEvent({ type: 'component', clientId: peer.id, event: parsed.data });
      } else if (parsed.data.type === 'runtime.text') {
        if (peer.route)
          options.onEvent({
            type: 'runtime',
            clientId: peer.id,
            route: peer.route,
            event: parsed.data,
          });
      } else if (parsed.data.type === 'ai.select') {
        if (peer.route)
          options.onEvent({ type: 'provider', clientId: peer.id, event: parsed.data });
      } else if (parsed.data.type === 'translation.language') {
        options.onEvent({ type: 'translation', clientId: peer.id, event: parsed.data });
      } else if (parsed.data.type === 'page.index' || parsed.data.type === 'page.priority') {
        if (
          peer.route &&
          (parsed.data.type === 'page.priority' ||
            (parsed.data.payload.route.pathname === peer.route.pathname &&
              (parsed.data.payload.route.hashPath ?? null) === (peer.route.hashPath ?? null)))
        )
          options.onEvent({ type: 'page', clientId: peer.id, event: parsed.data });
      } else {
        send(socket, {
          ...envelope(),
          type: 'bridge.error',
          payload: {
            requestId: parsed.data.payload.requestId,
            error: {
              code: 'UNSUPPORTED_FEATURE',
              message: 'This phase supports route tracking and source-change notifications only.',
              recoverable: true,
            },
          },
        });
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const [socket, peer] of peers) {
      if (!peer.alive) {
        socket.terminate();
        continue;
      }
      peer.alive = false;
      socket.ping(undefined, false, (error) => {
        if (error) socket.terminate();
      });
    }
  }, 15_000);
  heartbeat.unref();

  return {
    port,
    bootstrap: () => ({
      version: PROTOCOL_VERSION,
      endpoint: `ws://127.0.0.1:${port}/__devanalyst/ws`,
      token,
      reconnectAttempts: settings.reconnectAttempts,
    }),
    clients: () =>
      [...peers.values()].map((peer) => ({
        id: peer.id,
        route: peer.route === null ? null : { ...peer.route },
      })),
    mappingInvalidated(payload) {
      for (const socket of peers.keys())
        send(socket, { ...envelope(), type: 'mapping.invalidated', payload });
    },
    sourceChanged(file, kind, writer) {
      options.onEvent({ type: 'source', file, kind });
      for (const [socket, peer] of peers)
        if (peer.id !== writer)
          send(socket, { ...envelope(), type: 'source.changed', payload: { file, kind } });
    },
    progress(clientId, payload) {
      for (const [socket, peer] of peers)
        if (peer.id === clientId) send(socket, { ...envelope(), type: 'page.progress', payload });
    },
    inspection(clientId, payload) {
      for (const [socket, peer] of peers)
        if (peer.id === clientId)
          send(socket, { ...envelope(), type: 'inspector.update', payload });
    },
    component(clientId, payload) {
      for (const [socket, peer] of peers)
        if (peer.id === clientId)
          send(socket, { ...envelope(), type: 'component.update', payload });
    },
    translation(clientId, payload) {
      for (const [socket, peer] of peers)
        if (peer.id === clientId)
          send(socket, { ...envelope(), type: 'screen.translation', payload });
    },
    runtimeTranslation(clientId, payload) {
      for (const [socket, peer] of peers)
        if (peer.id === clientId)
          send(socket, { ...envelope(), type: 'runtime.translation', payload });
    },
    aiStatus(status) {
      ai = status;
      for (const socket of peers.keys())
        send(socket, { ...envelope(), type: 'ai.status', payload: status });
    },
    reportError(error) {
      for (const socket of peers.keys())
        send(socket, { ...envelope(), type: 'bridge.error', payload: { requestId: null, error } });
    },
    close() {
      closing ??= (async () => {
        clearInterval(heartbeat);
        for (const socket of peers.keys()) socket.close(1001, 'Vite server stopping');
        const deadline = setTimeout(() => {
          for (const socket of peers.keys()) socket.terminate();
        }, 250);
        deadline.unref();
        options.review?.stop();
        options.testActions?.stop();
        http.closeAllConnections();
        await Promise.all([
          new Promise<void>((resolve) => sockets.close(() => resolve())),
          new Promise<void>((resolve) => http.close(() => resolve())),
        ]);
        clearTimeout(deadline);
        peers.clear();
      })();
      return closing;
    },
  };
}
