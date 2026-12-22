import process from 'node:process';
import { startNextDevelopment } from '@devanalyst/next-plugin';
// Only "auto" grants both CLIs access to permitted evidence and screen texts.
const provider = process.env.DEVANALYST_AI;
const ai = provider === '1' || provider === 'auto' || provider === 'codex';
const editLiterals = process.env.DEVANALYST_EDIT_LITERALS === '1';
const fullFile = process.env.DEVANALYST_FULL_FILE === '1';
const server = await startNextDevelopment({
  root: process.cwd(),
  port: Number(process.env.PORT ?? 3000),
  bundler: process.env.DEVANALYST_TEST_BUNDLER === 'webpack' ? 'webpack' : 'turbopack',
  config: {
    inspector: { layout: 'ide', theme: 'dark' },
    // An inline source block replaces the one in devanalyst.config.ts. Pass it only on request.
    ...(editLiterals || fullFile
      ? {
          source: {
            include: ['app/**'],
            editLiterals,
            // Exposes whole files to page scripts, so list only synthetic demo sources.
            ...(fullFile
              ? {
                  fullFile: [
                    'app/page.tsx',
                    'app/components/InspectorLab.tsx',
                    'app/components/BulkActions.tsx',
                  ],
                }
              : {}),
          },
        }
      : {}),
    ...(ai
      ? {
          ai: {
            enabled: true,
            editSource: process.env.DEVANALYST_EDIT_SOURCE === '1',
            translateRuntimeText: process.env.DEVANALYST_RUNTIME_TEXT === '1',
            permittedPaths: ['app/**'],
            provider: provider === 'codex' ? 'codex' : 'claude-code',
            ...(provider === 'auto'
              ? {
                  mode: 'auto-fallback',
                  providers: { claude: { enabled: true }, codex: { enabled: true } },
                }
              : {}),
          },
        }
      : {}),
  },
});
for (const signal of ['SIGINT', 'SIGTERM', 'disconnect'])
  process.once(signal, () => {
    void server.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
