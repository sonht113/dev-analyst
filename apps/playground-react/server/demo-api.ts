import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { createDemoStore, type Reply } from './store';

const maxBody = 8192;

async function readBody(request: IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const chunk of request) {
    body += String(chunk);
    if (body.length > maxBody) throw new RangeError('Body too large');
  }
  return body ? JSON.parse(body) : null;
}

/** Same-origin synthetic API for development and preview. Data stays in this process. */
export function demoApi(): Plugin {
  const store = createDemoStore();
  async function answer(request: IncomingMessage, path: string): Promise<Reply> {
    if (request.headers['x-demo-failure'] === 'true')
      return { status: 503, body: { message: 'デモのエラー再現' } };
    try {
      return store.handle(request.method ?? 'GET', path, await readBody(request));
    } catch (error) {
      return error instanceof RangeError
        ? { status: 413, body: { message: 'リクエストが大きすぎます' } }
        : { status: 400, body: { message: 'デモのリクエストが無効です' } };
    }
  }
  function middleware(request: IncomingMessage, response: ServerResponse, next: () => void): void {
    const path = request.url?.split('?')[0] ?? '';
    if (!path.startsWith('/api/')) {
      next();
      return;
    }
    void answer(request, path).then(({ status, body }) => {
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      response.end(JSON.stringify(body));
    });
  }
  return {
    name: 'commerce-demo-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
