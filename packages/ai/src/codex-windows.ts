import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { rootCertificates } from 'node:tls';
import { DevAnalystError } from '@devanalyst/core';
import { aiError, type Options } from './options.js';
import { cancellation, resolveExecutable, runProcess, type Executable } from './process.js';

/** Only immutable launch artifacts. The owner keeps its private job directory until work settles. */
class LaunchCache<T> {
  private readonly entries = new Map<string, Promise<T>>();
  constructor(private readonly capacity: number) {}

  async get(
    key: string,
    signal: AbortSignal,
    work: () => Promise<T>,
    observe?: (reused: boolean) => void,
    retry = true,
  ): Promise<T> {
    if (signal.aborted) throw cancellation(signal);
    const current = this.entries.get(key);
    observe?.(!!current);
    if (!current) {
      if (this.entries.size >= this.capacity) {
        const oldest = this.entries.keys().next();
        if (!oldest.done) this.entries.delete(oldest.value);
      }
      const pending = work();
      this.entries.set(key, pending);
      try {
        return await pending;
      } catch (error) {
        if (this.entries.get(key) === pending) this.entries.delete(key);
        throw error;
      }
    }
    let abort: (() => void) | undefined;
    const cancelled = new Promise<never>((_, reject) => {
      abort = () => reject(cancellation(signal));
      signal.addEventListener('abort', abort, { once: true });
    });
    try {
      return await Promise.race([current, cancelled]);
    } catch (error) {
      // Cancellation of the owner must not cancel another caller with its own deadline.
      if (
        retry &&
        !signal.aborted &&
        error instanceof DevAnalystError &&
        (error.code === 'CANCELLED' || error.code === 'AI_TIMEOUT')
      )
        return this.get(key, signal, work, observe, false);
      throw error;
    } finally {
      if (abort) signal.removeEventListener('abort', abort);
    }
  }
}

const launchers = new LaunchCache<Buffer>(1);
const capabilities = new LaunchCache<string>(16);

export async function prepareWindowsLauncher(
  cwd: string,
  options: Options,
  signal: AbortSignal,
  observe?: (reused: boolean) => void,
) {
  const SystemRoot = process.env['SystemRoot'] ?? 'C:\\Windows';
  const compiler = await resolveExecutable(
    join(SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),
  ).catch(() => {
    throw aiError('AI_CLI_INCOMPATIBLE');
  });
  const source = await readFile(new URL('../src/codex-windows.cs', import.meta.url));
  const key = JSON.stringify([
    compiler.path,
    compiler.identity,
    createHash('sha256').update(source).digest('hex'),
  ]);
  const launcher = await launchers.get(
    key,
    signal,
    async () => {
      // Compile exactly the bytes used for the cache key, with no user response files.
      await writeFile(join(cwd, 'launcher.cs'), source, { flag: 'wx' });
      const result = await runProcess(
        compiler,
        [
          '/noconfig',
          '/nologo',
          '/platform:x64',
          '/r:System.dll',
          '/out:compiled.exe',
          'launcher.cs',
        ],
        cwd,
        options,
        signal,
        '',
        undefined,
        { env: { SystemRoot, TEMP: cwd, TMP: cwd } },
      );
      if (result.code !== 0) throw aiError('AI_CLI_INCOMPATIBLE');
      return readFile(join(cwd, 'compiled.exe'));
    },
    observe,
  );
  if (signal.aborted) throw cancellation(signal);
  await writeFile(join(cwd, 'isolate.exe'), launcher, { flag: 'wx' });
  // The restricted CLI cannot rely on the Windows certificate store.
  await writeFile(join(cwd, 'roots.pem'), rootCertificates.join('\n'), { flag: 'wx' });
  return key;
}

export function windowsCapabilities(
  executable: Executable,
  launcher: string,
  signal: AbortSignal,
  check: () => Promise<string>,
  observe?: (reused: boolean) => void,
) {
  return capabilities.get(
    JSON.stringify([launcher, executable.path, executable.identity]),
    signal,
    check,
    observe,
  );
}
