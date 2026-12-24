import { it, expect } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeScreen, screenLimits, instrumentReactSource } from '@devanalyst/analyzer';

it('retains the expected JSX, handlers, disabled gates and APIs across a large barrel', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-bench-'));
  try {
    const ids = Array.from({ length: 100 }, (_, i) => i);
    const file = 'App.tsx';
    const jsx = [
      "import {useSave} from './index'",
      ...Array.from({ length: 5 }, (_, j) =>
        [
          'export function Panel' + j + '({busy}){const save=useSave();return <main>',
          ...ids
            .slice(j * 20, j * 20 + 20)
            .map(
              (i) => '<button disabled={busy} onClick={()=>save.mutate(' + i + ')}>Save</button>',
            ),
          '</main>}',
        ].join('\n'),
      ),
    ].join('\n');
    await writeFile(join(root, file), jsx);
    await writeFile(
      join(root, 'index.ts'),
      [
        ...Array.from(
          { length: 119 },
          (_, i) => 'export {Widget' + i + "} from './widget" + i + "'",
        ),
        "export {useSave} from './service'",
      ].join('\n'),
    );
    await writeFile(
      join(root, 'service.ts'),
      "import {useMutation} from '@tanstack/react-query';export function useSave(){return useMutation({mutationFn:data=>fetch('/orders',{method:'POST',body:data})})}",
    );
    const sites = instrumentReactSource(jsx, file, '/dev/mapping-runtime.js').manifest.sites.filter(
      (s) => s.tag === 'button',
    );
    expect(sites).toHaveLength(100);
    const samples: number[] = [];
    const cpu = process.cpuUsage();
    for (let run = 0; run < 5; run++) {
      const result = await analyzeScreen(
        {
          workspaceRoot: root,
          source: { include: ['**/*.ts', '**/*.tsx'], exclude: [] },
          limits: { ...screenLimits, maxFiles: 4 },
        },
        [{ file, start: null, end: null }],
      );
      samples.push(result.durationMs);
      expect(result.completion).toBe('complete');
      expect(Object.keys(result.hashes).sort()).toEqual(['App.tsx', 'index.ts', 'service.ts']);
      expect(result.missing.some((name) => name.startsWith('widget'))).toBe(false);
      expect(result.missing).not.toContain('service.tsx');
      expect(result.missing).not.toContain('service/index.ts');
      const controls = result.components.flatMap((c) => c.controls ?? []);
      for (const i of ids) {
        const line = i + 3 + 2 * Math.floor(i / 20);
        const control = controls.find((c) => c.source.start?.line === line);
        expect(sites[i]?.source.start).toEqual({ line, column: 1 });
        expect(control?.action?.handler).toBe('()=>save.mutate(' + i + ')');
        expect(control?.disabled[0]?.expression).toBe('busy');
        expect(control?.action?.effects.map((e) => e.text)).toEqual(['POST /orders']);
      }
    }
    const used = process.cpuUsage(cpu);
    const p95 = samples.sort((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1] ?? Infinity;
    console.info('Screen benchmark', {
      controls: 100,
      runs: samples.length,
      p95Ms: Math.round(p95),
      cpuMs: Math.round((used.user + used.system) / 1000),
      peakRssKiB: process.resourceUsage().maxRSS,
    });
    const threshold = process.env['DEVANALYST_SCREEN_P95_MS'];
    if (threshold) expect(p95).toBeLessThanOrEqual(Number(threshold));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
