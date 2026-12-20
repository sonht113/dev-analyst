import process from 'node:process';
import { startNextDevelopment } from '@devanalyst/next-plugin';
// Only "auto" grants both CLIs access to permitted evidence and screen texts.
const provider = process.env.DEVANALYST_AI;
const ai = provider === '1' || provider === 'auto' || provider === 'codex';
const server = await startNextDevelopment({
  root: process.cwd(),
  port: Number(process.env.PORT ?? 3000),
  bundler: process.env.DEVANALYST_TEST_BUNDLER === 'webpack' ? 'webpack' : 'turbopack',
  config: {
    inspector: { layout: 'ide', theme: 'dark' },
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
