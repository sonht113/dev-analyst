import { describe, expect, it } from 'vitest';
import { requestCompiler, startCompilerService } from './compiler.js';
import { stat } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { dirname } from 'node:path';
function pipeKey(path: string) {
  return 'DEVANALYST_COMPILER_KEY_' + path.slice(-32);
}
describe('owner-only compiler channel', () => {
  it('uses private socket permissions, validates compiler identity and closes resources', async () => {
    const calls: string[] = [];
    const service = await startCompilerService(async (file, revision) => {
      calls.push(file);
      expect(revision).toBe('a'.repeat(64));
      return { code: 'export const value=1;', map: null };
    });
    try {
      if (process.platform === 'win32') {
        const variable = pipeKey(service.path);
        const key = process.env[variable];
        if (!key) throw Error('Missing compiler key');
        expect(service.path).not.toContain(key);
        try {
          process.env[variable] = '0'.repeat(64);
          expect(await requestCompiler(service.path, 'src/Client.tsx', 'a'.repeat(64))).toBeNull();
          expect(calls).toEqual([]);
        } finally {
          process.env[variable] = key;
        }
      } else {
        expect((await stat(dirname(service.path))).mode & 0o777).toBe(0o700);
        expect((await stat(service.path)).mode & 0o777).toBe(0o600);
      }
      expect(await requestCompiler(service.path, 'src/Client.tsx', 'a'.repeat(64))).toEqual({
        code: 'export const value=1;',
        map: null,
      });
      expect(await requestCompiler(service.path, '../private.ts', 'a'.repeat(64))).toBeNull();
      expect(calls).toEqual(['src/Client.tsx']);
      const reply = await new Promise<string>((done, reject) => {
        const socket = createConnection(service.path);
        let text = '';
        socket.once('error', reject);
        socket.once('connect', () =>
          socket.write(
            JSON.stringify({
              file: 'src/App.tsx',
              revision: 'a'.repeat(64),
              key: process.env[pipeKey(service.path)],
              command: 'PRIVATE_COMMAND',
            }) + '\n',
          ),
        );
        socket.on('data', (value) => {
          text += String(value);
        });
        socket.once('end', () => done(text));
      });
      expect(reply).toContain('INVALID_COMPILER_REQUEST');
      expect(reply).not.toContain('PRIVATE_COMMAND');
    } finally {
      await service.close();
    }
    if (process.platform === 'win32') {
      expect(process.env[pipeKey(service.path)]).toBeUndefined();
      const closed = createConnection(service.path);
      await expect(
        new Promise((done, reject) => {
          closed.once('connect', done);
          closed.once('error', reject);
        }),
      ).rejects.toMatchObject({ code: 'ENOENT' });
    } else await expect(stat(service.path)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('queues a burst of compiler requests instead of leaving files unmapped', async () => {
    let active = 0,
      peak = 0;
    const service = await startCompilerService(async (file) => {
      peak = Math.max(peak, ++active);
      await new Promise((done) => setTimeout(done, 5));
      active--;
      return { code: file, map: null };
    });
    try {
      const files = Array.from({ length: 100 }, (_, index) => `src/Client${index}.tsx`);
      const results = await Promise.all(
        files.map((file) => requestCompiler(service.path, file, 'a'.repeat(64))),
      );
      expect(results.map((result) => result?.code)).toEqual(files);
      expect(peak).toBe(8);
    } finally {
      await service.close();
    }
  });
  it('drops waiting requests whose compiler disconnected', async () => {
    const calls: string[] = [];
    let release = () => {};
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const service = await startCompilerService(async (file) => {
      calls.push(file);
      await gate;
      return { code: file, map: null };
    });
    try {
      const running = Array.from({ length: 8 }, (_, index) =>
        requestCompiler(service.path, `src/Running${index}.tsx`, 'a'.repeat(64)),
      );
      await expect.poll(() => calls.length).toBe(8);
      const abandoned = createConnection(service.path);
      await new Promise<void>((done) => abandoned.once('connect', () => done()));
      abandoned.write(
        JSON.stringify({
          file: 'src/Gone.tsx',
          key: process.env[pipeKey(service.path)],
          revision: 'a'.repeat(64),
        }) + '\n',
      );
      await new Promise((done) => setTimeout(done, 30));
      abandoned.destroy();
      await new Promise((done) => setTimeout(done, 30));
      const last = requestCompiler(service.path, 'src/Last.tsx', 'a'.repeat(64));
      release();
      expect((await Promise.all(running)).every((result) => result !== null)).toBe(true);
      expect((await last)?.code).toBe('src/Last.tsx');
      expect(calls).not.toContain('src/Gone.tsx');
    } finally {
      release();
      await service.close();
    }
  });
});
