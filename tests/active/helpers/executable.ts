import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

let launcher: Promise<Buffer> | undefined;

async function compileLauncher(): Promise<Buffer> {
  const directory = await mkdtemp(join(tmpdir(), 'devanalyst-launcher-'));
  try {
    const compiler = join(
      process.env['SystemRoot'] ?? 'C:\\Windows',
      'Microsoft.NET/Framework64/v4.0.30319/csc.exe',
    );
    const output = join(directory, 'fixture.exe');
    await promisify(execFile)(
      compiler,
      [
        '/nologo',
        '/noconfig',
        '/r:System.dll',
        '/out:' + output,
        resolve('tests/fixtures/node-launcher.cs'),
      ],
      { windowsHide: true, timeout: 10000 },
    );
    return await readFile(output);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** A real executable with inherited pipes on both platforms, without a command shell. */
export async function nodeFixture(path: string, source: string) {
  const windows = process.platform === 'win32';
  const executable = windows ? path + '.exe' : path;
  const script = windows ? executable + '.mjs' : executable;
  if (windows) {
    launcher ??= compileLauncher();
    await writeFile(executable, await launcher);
    await writeFile(executable + '.node', process.execPath);
  }
  await writeFile(script, `#!${process.execPath}\n${source}`, { mode: 0o700 });
  return { executable, script };
}
