import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { build } from 'vite';

afterEach(() => vi.unstubAllEnvs());

it('excludes bridge code, endpoints, credentials, and local paths from the real React playground build', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  const root = resolve('apps/playground-react');
  const output = await build({ root, logLevel: 'silent', build: { write: false } });
  const builds = Array.isArray(output) ? output : [output];
  let chunks = 0;
  for (const result of builds) {
    if (!('output' in result)) throw new Error('Expected a completed production build');
    for (const chunk of result.output) {
      const text =
        chunk.type === 'chunk'
          ? chunk.code
          : typeof chunk.source === 'string'
            ? chunk.source
            : new TextDecoder().decode(chunk.source);
      for (const forbidden of [
        '/__devanalyst/',
        '__DEVANALYST_BRIDGE__',
        'devanalyst.auth.',
        'startBridgeRuntime',
        '__DEVANALYST_INSPECTOR__',
        'devanalyst-inspector',
        'analysis-toggle',
        'ide-panel.js',
        'compact-view.js',
        'overview-tree.js',
        'overview.js',
        'business-flow.js',
        'source-model.js',
        'source-panel.js',
        'tests-panel.js',
        'scenario-panel.js',
        'api-fixtures.js',
        'api-fixtures-panel.js',
        'requirements.js',
        'specification-panel.js',
        'comparison-panel.js',
        'draft-view.js',
        'unit-panel.js',
        'request-trace.js',
        'test-review.js',
        'test-draft-panel.js',
        '/__devanalyst/test-review',
        '/__devanalyst/test-decision',
        'test-targets-panel',
        'source-navigation.js',
        'src-whole',
        'fileGrant',
        'business-diagram',
        'devanalyst.ide.v1',
        'setupRefinement',
        'Request further changes',
        'DevAnalyst Inter',
        'DevAnalyst Mono',
        'data-devanalyst-overlay',
        'startElementInspector',
        'extractElementMetadata',
        'registerSourceModule',
        'createStaticAnalyzer',
        'createPageOrchestrator',
        'openPersistentCache',
        'analysis.sqlite',
        'createViteAnalysisCache',
        'createInspectionService',
        'createInspectionPanel',
        'editor.open',
        'editor.result',
        '--reuse-window',
        'loadConfiguration',
        'devanalyst.config.ts',
        'inspector.request',
        'inspector.update',
        'inspection-client.js',
        'ja-vi-ui-1',
        'node:sqlite',
        'createWorkerAnalyzer',
        'startPagePreanalysis',
        'page.progress',
        'analysis-worker.js',
        'preanalysis-runtime.js',
        'runtime-text.js',
        'runtime.text',
        'runtime.translation',
        'createClaudeCodeProvider',
        'createCodexProvider',
        'createAIRouter',
        'ai.select',
        '--ignore-user-config',
        '/usr/bin/sandbox-exec',
        'codex-windows.cs',
        '--probe-codex',
        'probeAttempted',
        'DEVANALYST_LOGIN',
        'devanalyst-claude-',
        '--strict-mcp-config',
        '__devanalyst_workspace__',
        'not-evaluated',
        'compile-time-ref-v1',
        'mapping-runtime.js',
        'devanalyst.mapping.registry',
        '__devanalystBinding',
        root,
        process.cwd(),
      ])
        expect(text).not.toContain(forbidden);
      chunks += 1;
    }
  }
  expect(chunks).toBeGreaterThan(0);
});
