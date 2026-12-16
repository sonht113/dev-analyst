import { execFile, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';

/** Gracefully stop an owned dev server, including Windows children started with IPC. */
export function stopChild(child: ChildProcess, force = false): void {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform !== 'win32') {
    process.kill(-child.pid, force ? 'SIGKILL' : 'SIGTERM');
  } else if (!force && child.connected) {
    child.disconnect();
  } else {
    // npm starts a shell and a separate Vite process on Windows.
    const command = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32/taskkill.exe');
    execFile(
      command,
      ['/PID', String(child.pid), '/T', '/F'],
      { windowsHide: true, timeout: 3000 },
      (error) => {
        if (error && child.exitCode === null) child.kill('SIGKILL');
      },
    );
  }
}
