import process from 'node:process';

// pnpm sets npm_execpath when it runs a package script. Use the native binary or
// Node entry point to avoid invoking a Windows .cmd shim through a shell.
const scriptRunner = process.env['npm_execpath'];
const pnpmEntry =
  scriptRunner && /(?:^|[\\/])pnpm(?:\.(?:[cm]?js|exe))?$/i.test(scriptRunner)
    ? scriptRunner
    : 'pnpm';
const pnpmScript = /\.[cm]?js$/i.test(pnpmEntry) ? pnpmEntry : null;
export const pnpm = pnpmScript ? process.execPath : pnpmEntry;

export const pnpmArgs = pnpmScript ? [pnpmScript] : [];
