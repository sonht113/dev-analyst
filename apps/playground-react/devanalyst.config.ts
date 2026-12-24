import { defineConfig } from '@devanalyst/vite-plugin';
import { loadEnv } from 'vite';

const env = loadEnv('development', import.meta.dirname, 'DEVANALYST_');
const provider = env['DEVANALYST_AI'];
const enabled = provider === '1' || provider === 'auto' || provider === 'codex';
const model = env['DEVANALYST_CODEX_MODEL'];

export default defineConfig({
  source: {
    include: ['src/**'],
    editLiterals: env['DEVANALYST_EDIT_LITERALS'] === '1',
    writeTests: env['DEVANALYST_WRITE_TESTS'] === '1',
    mergeTests: env['DEVANALYST_MERGE_TESTS'] === '1',
    runTests: env['DEVANALYST_RUN_TESTS'] === '1',
    // Exposes whole files to page scripts, so list only synthetic demo sources.
    ...(env['DEVANALYST_FULL_FILE'] === '1'
      ? {
          fullFile: [
            'src/features/orders/ui/OrderBoard.tsx',
            'src/features/lab/ui/InspectorLab.tsx',
            'src/features/orders/ui/BulkActions.tsx',
          ],
        }
      : {}),
  },
  analysis: { depth: 'standard' },
  inspector: { language: 'vi', layout: 'ide', theme: 'dark' },
  // Only "auto" grants both CLIs access to permitted evidence and screen texts.
  ai: {
    enabled,
    generateTests: enabled && env['DEVANALYST_GENERATE_TESTS'] === '1',
    editSource: enabled && env['DEVANALYST_EDIT_SOURCE'] === '1',
    translateRuntimeText: enabled && env['DEVANALYST_RUNTIME_TEXT'] === '1',
    permittedPaths: ['src/**'],
    provider: provider === 'codex' ? 'codex' : 'claude-code',
    ...(provider === 'codex' && model
      ? {
          providers: { codex: { enabled: true, model, codingModel: model } },
          effort: { coding: 'low' },
          timeoutMs: 90_000,
        }
      : {}),
    ...(provider === 'auto'
      ? {
          mode: 'auto-fallback',
          providers: { claude: { enabled: true }, codex: { enabled: true } },
        }
      : {}),
  },
});
