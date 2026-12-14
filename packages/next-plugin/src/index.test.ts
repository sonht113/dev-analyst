import console from 'node:console';
import { afterEach, expect, it, vi } from 'vitest';
import { withDevAnalyst } from './index.js';
afterEach(() => vi.unstubAllEnvs());
it('leaves production and ordinary Next startup configuration untouched', () => {
  const config = { reactStrictMode: true };
  expect(withDevAnalyst(config)('phase-production-build')).toBe(config);
  expect(withDevAnalyst(config)('phase-development-server')).toBe(config);
});
it('preserves conflicting user compiler rules without blocking the host', () => {
  vi.stubEnv('DEVANALYST_NEXT_COMPILER_SOCKET', '/owned/compiler.sock');
  vi.stubEnv('DEVANALYST_NEXT_WORKSPACE_ROOT', '/workspace');
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const config = { turbopack: { rules: { '*.tsx': { loaders: ['original'] } } } };
  expect(withDevAnalyst(config)('phase-development-server')).toBe(config);
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('mapping is disabled'));
});
it('registers the mapping loader for browser compilations only', () => {
  vi.stubEnv('DEVANALYST_NEXT_COMPILER_SOCKET', '/owned/compiler.sock');
  vi.stubEnv('DEVANALYST_NEXT_WORKSPACE_ROOT', '/workspace');
  const config = withDevAnalyst({})('phase-development-server');
  expect(config.turbopack?.['rules']).toMatchObject({
    '*.tsx': { condition: 'browser' },
    '*.jsx': { condition: 'browser' },
  });
  const rules = (context: { dev: boolean; isServer: boolean }) => {
    const webpack = { module: { rules: [] } };
    config.webpack?.(webpack, context);
    return webpack.module.rules.length;
  };
  expect(rules({ dev: true, isServer: false })).toBe(1);
  expect(rules({ dev: true, isServer: true })).toBe(0);
  expect(rules({ dev: false, isServer: false })).toBe(0);
});
