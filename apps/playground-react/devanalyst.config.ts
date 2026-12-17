import process from 'node:process';
import { defineConfig } from '@sonht113/vite-plugin';

const provider = process.env['DEVANALYST_AI'];
export default defineConfig({
  source: { include: ['src/**'] },
  analysis: { depth: 'standard' },
  inspector: { language: 'vi', layout: 'ide', theme: 'dark' },
  // Only "auto" grants both CLIs access to permitted evidence and screen texts.
  ai: {
    enabled: provider === '1' || provider === 'auto' || provider === 'codex',
    editSource: process.env['DEVANALYST_EDIT_SOURCE'] === '1',
    translateRuntimeText: process.env['DEVANALYST_RUNTIME_TEXT'] === '1',
    permittedPaths: ['src/**'],
    provider: provider === 'codex' ? 'codex' : 'claude-code',
    ...(provider === 'auto'
      ? {
          mode: 'auto-fallback',
          providers: { claude: { enabled: true }, codex: { enabled: true } },
        }
      : {}),
  },
});
