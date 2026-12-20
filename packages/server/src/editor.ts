import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import {
  DevAnalystError,
  configSchema,
  sourceReferenceSchema,
  type DevAnalystConfig,
} from '@devanalyst/core';
import { createWorkspaceAccess } from './workspace.js';

type EditorCommand = DevAnalystConfig['editor']['command'];
/** The command that each macOS application ships with; installing it into PATH is a manual step. */
const bundled: Readonly<Record<EditorCommand, string>> = {
  code: 'Visual Studio Code.app/Contents/Resources/app/bin/code',
  cursor: 'Cursor.app/Contents/Resources/app/bin/cursor',
  zed: 'Zed.app/Contents/MacOS/cli',
};
const windowsEditors: Readonly<Record<EditorCommand, string>> = {
  code: 'Microsoft VS Code/Code.exe',
  cursor: 'Cursor/Cursor.exe',
  zed: 'Zed/bin/zed.exe',
};
function applicationFolders(): readonly string[] {
  if (process.platform === 'darwin') return ['/Applications', join(homedir(), 'Applications')];
  if (process.platform !== 'win32') return [];
  return [
    join(homedir(), 'AppData/Local/Programs'),
    process.env['ProgramFiles'] ?? 'C:\\Program Files',
  ];
}

function editorCandidates(command: EditorCommand, folders: readonly string[]): string[] {
  if (process.platform !== 'win32')
    return [command, ...folders.map((folder) => join(folder, bundled[command]))];
  // Resolve only native commands on explicit PATH entries. Windows otherwise
  // looks in the working directory before searching PATH.
  const entries = (process.env['PATH'] ?? '').split(delimiter).filter(isAbsolute);
  return [
    ...entries.map((folder) => join(folder, command + '.exe')),
    ...folders.map((folder) => join(folder, windowsEditors[command])),
  ];
}
const editorArguments = (command: EditorCommand, target: string): readonly string[] =>
  command === 'zed' ? ['--add', target] : ['--reuse-window', '--goto', target];

/** Resolves to false when this executable does not exist, so another location can be tried. */
async function launch(executable: string, args: readonly string[]): Promise<boolean> {
  return new Promise<boolean>((done, reject) => {
    const child = spawn(executable, args, { shell: false, stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => {
      // A native Windows editor may be the running GUI itself.
      if (process.platform === 'win32') {
        child.unref();
        done(true);
        return;
      }
      child.kill();
      const force = setTimeout(() => child.kill('SIGKILL'), 250);
      force.unref();
      child.once('exit', () => clearTimeout(force));
      reject(
        new DevAnalystError(
          'INTERNAL_ERROR',
          'Editor launch timed out. Start the editor and retry.',
        ),
      );
    }, 5000);
    const failed = () =>
      reject(
        new DevAnalystError(
          'UNSUPPORTED_FEATURE',
          'Editor launch failed. Start the editor once, check editor.command and retry.',
        ),
      );
    child.once('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (error.code === 'ENOENT') done(false);
      else failed();
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) done(true);
      else failed();
    });
  });
}

/** Fixed executable, no shell/URI handlers. The local CLI/editor remains a trusted boundary. */
export async function openSource(
  root: string,
  configuration: DevAnalystConfig,
  input: unknown,
  revision?: string,
  folders = applicationFolders(),
): Promise<void> {
  const settings = configSchema.safeParse(configuration);
  if (!settings.success)
    throw new DevAnalystError(
      'INVALID_CONFIG',
      'Check editor.command and source policy in DevAnalyst configuration.',
    );
  const config = settings.data;
  if (!config.editor.enabled || process.env['NODE_ENV'] === 'production')
    throw new DevAnalystError(
      'DEVELOPMENT_ONLY',
      'Editor navigation is disabled. Enable editor.enabled in a development session.',
    );
  const parsed = sourceReferenceSchema.safeParse(input);
  if (!parsed.success || !parsed.data.start)
    throw new DevAnalystError(
      'INVALID_CONFIG',
      'Choose an exact source file with a one-based line and column.',
    );
  const reference = parsed.data;
  const workspace = await realpath(resolve(root, config.workspaceRoot));
  const access = await createWorkspaceAccess(workspace, config.source);
  const canonical = await access.canonicalSourcePath(resolve(workspace, reference.file));
  if (
    !canonical ||
    [...canonical].some(
      (character) =>
        character === ':' || character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    throw new DevAnalystError(
      'WORKSPACE_ACCESS_DENIED',
      'Choose an allowed source file inside the workspace; excluded files and unsafe paths cannot open.',
    );
  const source = await access.readSource(canonical);
  if (
    revision !== undefined &&
    (!/^[a-f0-9]{64}$/.test(revision) ||
      createHash('sha256').update(source).digest('hex') !== revision)
  )
    throw new DevAnalystError(
      'SOURCE_CHANGED',
      'Source revision changed. Save and refresh inspection before opening the editor.',
    );
  const position = parsed.data.start;
  const lines = source.split(/\r?\n/);
  if (position.line > lines.length || position.column > (lines[position.line - 1]?.length ?? 0) + 1)
    throw new DevAnalystError(
      'SOURCE_CHANGED',
      'The source position is no longer valid. Refresh inspection after saving the file.',
    );
  const target = resolve(workspace, canonical);
  const before = await stat(target);
  const rechecked = await access.readSource(canonical);
  const after = await stat(target);
  if (
    rechecked !== source ||
    // A Windows drive prefix is the only colon allowed before the coordinates.
    [...target.replace(/^[A-Za-z]:(?=\\)/, '')].some(
      (character) =>
        character === ':' || character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    ) ||
    (await realpath(target)) !== target ||
    before.dev !== after.dev ||
    before.ino !== after.ino ||
    before.mtimeMs !== after.mtimeMs
  )
    throw new DevAnalystError(
      'SOURCE_CHANGED',
      'Source changed during navigation. Refresh and retry.',
    );
  const { command } = config.editor,
    args = editorArguments(command, `${target}:${position.line}:${position.column}`);
  for (const executable of editorCandidates(command, folders))
    if (await launch(executable, args)) return;
  throw new DevAnalystError(
    'UNSUPPORTED_FEATURE',
    `Editor not found. Install the "${command}" command in PATH, or set editor.command to code, cursor or zed, then restart the development server.`,
  );
}
