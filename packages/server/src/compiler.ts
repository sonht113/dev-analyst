import { createServer, createConnection, type Socket } from 'node:net';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdtemp, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workspacePathSchema } from '@devanalyst/core';
export interface CompilerResult {
  readonly code: string;
  readonly map: object | null;
}
// Bundlers compile many files at once; a refused request would leave its file unmapped.
const concurrentTransforms = 8;
const waitingTransforms = 256;
const requestTimeoutMs = 5000;
const transformTimeoutMs = 15000;
const pipePrefix = '\\\\.\\pipe\\devanalyst-compiler-';
function keyName(path: string): string | null {
  const id = path.slice(pipePrefix.length);
  return path.startsWith(pipePrefix) && /^[a-f0-9]{32}$/.test(id)
    ? 'DEVANALYST_COMPILER_KEY_' + id
    : null;
}

/** Private compiler IPC. The Windows pipe name alone never authorizes a transform. */
export async function startCompilerService(
  transform: (file: string, revision: string) => Promise<CompilerResult>,
) {
  const directory =
    process.platform === 'win32' ? null : await mkdtemp(join(tmpdir(), 'devanalyst-compiler-'));
  const path = directory
    ? join(directory, 'compiler.sock')
    : pipePrefix + randomBytes(16).toString('hex');
  const variable = keyName(path);
  const secret = variable ? randomBytes(32) : null;
  let active = 0;
  const waiting: { readonly socket: Socket; readonly run: () => void }[] = [];
  function next(): void {
    while (active < concurrentTransforms) {
      const entry = waiting.shift();
      if (!entry) return;
      if (entry.socket.destroyed) continue;
      active++;
      entry.run();
    }
  }
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.setTimeout(requestTimeoutMs, () => socket.destroy());
    let buffer = '',
      started = false;
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      if (started) {
        socket.destroy();
        return;
      }
      buffer += chunk;
      if (buffer.length > 4096) {
        socket.destroy();
        return;
      }
      if (!buffer.endsWith('\n')) return;
      started = true;
      if (waiting.length >= waitingTransforms) {
        socket.end('{"error":"COMPILER_BUSY"}\n');
        return;
      }
      let file: string, revision: string;
      try {
        const value: unknown = JSON.parse(buffer);
        if (
          typeof value !== 'object' ||
          value === null ||
          !('file' in value) ||
          !('revision' in value) ||
          Object.keys(value).length !== (secret ? 3 : 2) ||
          (secret &&
            (!('key' in value) ||
              typeof value.key !== 'string' ||
              !/^[a-f0-9]{64}$/.test(value.key) ||
              !timingSafeEqual(secret, Buffer.from(value.key, 'hex')))) ||
          typeof value.revision !== 'string' ||
          !/^[a-f0-9]{64}$/.test(value.revision)
        )
          throw new Error('Invalid');
        file = workspacePathSchema.parse(value.file);
        revision = value.revision;
      } catch {
        socket.end('{"error":"INVALID_COMPILER_REQUEST"}\n');
        return;
      }
      socket.setTimeout(transformTimeoutMs, () => socket.destroy());
      const run = () => {
        void transform(file, revision)
          .then(
            (result) => {
              const data = JSON.stringify(result);
              if (Buffer.byteLength(data) > 4 * 1024 * 1024)
                socket.end('{"error":"COMPILER_LIMIT"}\n');
              else socket.end(data + '\n');
            },
            () => socket.end('{"error":"SOURCE_MAPPING_UNAVAILABLE"}\n'),
          )
          .finally(() => {
            active--;
            next();
          });
      };
      waiting.push({ socket, run });
      next();
    });
    socket.on('error', () => socket.destroy());
  });
  server.maxConnections = concurrentTransforms + waitingTransforms;
  try {
    if (directory) await chmod(directory, 0o700);
    await new Promise<void>((done, reject) => {
      server.once('error', reject);
      server.listen(path, () => {
        server.off('error', reject);
        done();
      });
    });
    if (directory) await chmod(path, 0o600);
    // Inherited by compiler workers, never serialized into loader options.
    if (variable && secret) process.env[variable] = secret.toString('hex');
  } catch (error) {
    if (server.listening) server.close();
    if (directory) await rm(directory, { recursive: true, force: true });
    throw error;
  }
  return {
    path,
    async close() {
      if (variable) delete process.env[variable];
      waiting.length = 0;
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((done) => server.close(() => done()));
      if (directory) await rm(directory, { recursive: true, force: true });
    },
  };
}
export function requestCompiler(
  path: string,
  file: string,
  revision: string,
): Promise<CompilerResult | null> {
  const variable = keyName(path);
  const key = variable ? process.env[variable] : undefined;
  if (process.platform === 'win32' && !key) return Promise.resolve(null);
  return new Promise((resolve) => {
    const socket = createConnection(path);
    let data = '',
      settled = false;
    const finish = (value: CompilerResult | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(transformTimeoutMs, () => finish(null));
    socket.once('error', () => finish(null));
    socket.once('connect', () => socket.write(JSON.stringify({ file, revision, key }) + '\n'));
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      data += chunk;
      if (data.length > 4 * 1024 * 1024) {
        finish(null);
        return;
      }
      if (!data.endsWith('\n')) return;
      try {
        const value: unknown = JSON.parse(data);
        if (
          typeof value !== 'object' ||
          value === null ||
          !('code' in value) ||
          typeof value.code !== 'string' ||
          !('map' in value) ||
          (value.map !== null && typeof value.map !== 'object')
        )
          throw new Error('Invalid');
        finish({ code: value.code, map: value.map });
      } catch {
        finish(null);
      }
    });
    socket.once('end', () => {
      if (!settled) finish(null);
    });
  });
}
