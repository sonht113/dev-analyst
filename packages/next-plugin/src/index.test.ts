import console from 'node:console';
import { afterEach, expect, it, vi } from 'vitest';
import { withDevAnalyst } from './index.js';
import { browserRule } from './turbopack.js';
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
it('limits the Turbopack rule to the browser in the syntax of each Next major', () => {
  const rule = { loaders: [] };
  expect(browserRule('15.5.0', rule)).toEqual({ browser: rule });
  for (const version of ['16.4.6', '16.5.1', '17.0.0-canary.1', undefined])
    expect(browserRule(version, rule)).toEqual({ condition: 'browser', loaders: [] });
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
