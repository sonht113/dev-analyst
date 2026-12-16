import process from 'node:process';
import { startNextDevelopment } from '@sonht113/next-plugin';
// Opt-in: sends the Japanese texts in app/ to the local Claude Code account for translation.
const ai = process.env.DEVANALYST_AI === '1';
const server = await startNextDevelopment({
  root: process.cwd(),
  port: Number(process.env.PORT ?? 3000),
  bundler: process.env.DEVANALYST_TEST_BUNDLER === 'webpack' ? 'webpack' : 'turbopack',
  ...(ai ? { config: { ai: { enabled: true, permittedPaths: ['app/**'] } } } : {}),
});
for (const signal of ['SIGINT', 'SIGTERM', 'disconnect'])
  process.once(signal, () => {
    void server.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
