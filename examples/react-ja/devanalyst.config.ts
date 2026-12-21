import { defineConfig } from '@devanalyst/vite-plugin';

export default defineConfig({
  source: { include: ['src/**'], exclude: ['**/*.test.*'] },
  analysis: { depth: 'deep' },
  inspector: {
    enabled: true,
    layout: 'ide',
    language: 'vi',
    theme: 'system',
    hoverDelayMs: 800,
    shortcuts: { toggle: 'Alt+Shift+KeyI', pin: 'Alt+KeyP', copy: 'Alt+KeyC' },
  },
  translation: { glossary: './devanalyst.glossary.json', preferGlossary: true },
  cache: { enabled: true, directory: '.cache/devanalyst', maxSizeMb: 256 },
  editor: { enabled: true, command: 'code' },
  bridge: { host: '127.0.0.1', port: 0 },
  ai: { enabled: false },
  environments: {
    // Only pnpm dev:full opts into provider calls, including background analysis.
    full: {
      logLevel: 'debug',
      ai: {
        enabled: true,
        permittedPaths: ['src/**'],
        depth: 'deep',
        autoTranslate: true,
        translateRuntimeText: true,
        editSource: true,
        mode: 'auto-fallback',
        providers: {
          claude: { enabled: true, executable: 'claude' },
          codex: { enabled: true, executable: 'codex' },
        },
        priority: ['claude', 'codex'],
        fallback: {
          onQuotaExceeded: true,
          onRateLimit: true,
          onUnavailable: true,
          cooldownMinutes: 30,
        },
        effort: { coding: 'high' },
        concurrency: 1,
        timeoutMs: 120000,
      },
    },
  },
});
