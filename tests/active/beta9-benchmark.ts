import { chromium, type Page } from '@playwright/test';
import {
  analyzeScreen,
  createStaticAnalyzer,
  createWorkspaceAccess,
  screenLimits,
} from '@devanalyst/analyzer';
import { cacheFingerprint, openPersistentCache, type CacheIdentityInput } from '@devanalyst/cache';
import { configSchema } from '@devanalyst/core';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { cpus, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer, version } from 'vite';

const samples = 40;
function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
  return { n: sorted.length, p50: rank(0.5), p95: rank(0.95), max: rank(1) };
}

async function screens() {
  const { source } = configSchema.parse({ source: { include: ['src/**'] } });
  for (const entry of ['App', 'pages/ProductListPage', 'pages/CartPage']) {
    const workspaceRoot = resolve(
      entry === 'App' ? 'tests/fixtures/react-orders' : 'examples/react-ja',
    );
    const times: number[] = [];
    for (let i = 0; i < samples + 3; i++) {
      const result = await analyzeScreen(
        { workspaceRoot, source, framework: 'react-vite', limits: screenLimits },
        [{ file: 'src/' + entry + '.tsx', start: null, end: null }],
      );
      if (result.completion !== 'complete' || !result.components.length)
        throw Error('Incomplete screen');
      if (i >= 3) times.push(result.durationMs);
      if (i === samples + 2)
        console.log(entry, {
          files: Object.keys(result.hashes).length,
          missing: result.missing.length,
          components: result.components.length,
          fingerprint: cacheFingerprint({ ...result, durationMs: 0 }),
          ms: stats(times),
        });
    }
  }
}

async function sqlite(workspaceRoot: string) {
  const file = 'src/components/InspectorLab.tsx';
  const result = await createStaticAnalyzer({ workspaceRoot }).analyzeDetailed({
    requestId: 'benchmark',
    sources: [{ file, start: null, end: null }],
  });
  const identity: CacheIdentityInput = {
    scope: 'component',
    kind: 'analysis',
    subject: cacheFingerprint(file),
    revision: result.sourceHashes[file] ?? '',
    policy: cacheFingerprint('benchmark'),
    runtime: cacheFingerprint('static-only'),
    provider: 'deterministic',
    model: 'typescript',
    schemaVersion: 'static-2',
  };
  const cache = await openPersistentCache({ workspaceRoot });
  try {
    const { generation } = await cache.get(identity);
    const write = await cache.put({
      identity,
      payload: { type: 'static', result },
      generation,
      hashes: result.dependencyHashes ?? result.sourceHashes,
      missing: result.missingDependencies ?? [],
      aliases: result.sourceAliases ?? {},
    });
    if (!write.stored) throw Error('Cache unavailable');
    const times: number[] = [];
    for (let i = 0; i < samples; i++) {
      const start = performance.now();
      const hit = await cache.get(identity);
      if (hit.status !== 'fresh') throw Error('Cache not fresh');
      times.push(performance.now() - start);
    }
    console.log('SQLite get ms', stats(times));
  } finally {
    await cache.close();
  }
}

interface Timing {
  click: number;
  ready: number;
  panel: number;
  cache: string;
  revision?: string;
}
declare global {
  interface Window {
    beta9Timing?: Timing;
  }
}

async function prepare(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().pageAnalysis);
  await page.getByLabel('ステータスで絞り込み', { exact: true }).selectOption('pending');
  await page.getByLabel('注文を選択: 42', { exact: true }).check();
  await page.evaluate(() => {
    window.addEventListener(
      'pointerdown',
      (event) => {
        if (!event.altKey) return;
        const start = performance.now();
        const snapshot = () => window.__DEVANALYST_INSPECTOR__?.getSnapshot();
        const previous = snapshot()?.inspection?.requestId;
        let ready: number | undefined;
        function inspect() {
          const current = snapshot();
          const result = current?.inspection;
          if (
            current?.pinned &&
            result &&
            result.requestId !== previous &&
            result.analysis.state === 'READY'
          ) {
            if (ready === undefined) {
              ready = performance.now() - start;
              requestAnimationFrame(frame);
            }
            return result.analysis.cache;
          }
          return null;
        }
        window.addEventListener('devanalyst:inspection', inspect);
        const timer = setTimeout(
          () => window.removeEventListener('devanalyst:inspection', inspect),
          15000,
        );
        function frame() {
          const cache = inspect();
          const panel = document
            .querySelector('devanalyst-inspector')
            ?.shadowRoot?.querySelector('#panel');
          if (
            cache &&
            ready !== undefined &&
            panel?.getClientRects().length &&
            panel.querySelector('.overview-action')?.getClientRects().length
          ) {
            window.removeEventListener('devanalyst:inspection', inspect);
            clearTimeout(timer);
            const revision = snapshot()?.inspection?.revision;
            window.beta9Timing = {
              click: start,
              ready,
              panel: performance.now() - start,
              cache,
              ...(revision ? { revision } : {}),
            };
          } else if (performance.now() - start < 15000) requestAnimationFrame(frame);
          else window.removeEventListener('devanalyst:inspection', inspect);
        }
      },
      true,
    );
  });
}

async function select(page: Page, selector: string, keepOpen = false) {
  await page.evaluate(() => {
    delete window.beta9Timing;
  });
  await page
    .locator(selector)
    .click({ modifiers: ['Alt'], position: { x: 2, y: 2 }, timeout: 5000 });
  const handle = await page.waitForFunction(() => window.beta9Timing, undefined, {
    timeout: 16000,
  });
  const result = await handle.jsonValue();
  await handle.dispose();
  if (!result) throw Error('Missing panel timing');
  if (p0 && (startup || tabs) && result.revision !== expectedRevisions.get(selector))
    throw Error('Unexpected selection revision');
  delete result.revision;
  if (!keepOpen) await page.keyboard.press('Escape');
  return result;
}

const model = 'gpt-6-luna';
async function liveSelection(page: Page) {
  await page.waitForFunction(
    () => {
      const ai = window.__DEVANALYST_BRIDGE__?.getSnapshot().ai;
      return ai && ai.state !== 'checking';
    },
    undefined,
    { timeout: 90000 },
  );
  const status = await page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().ai);
  if (status?.state !== 'ready' || status.routing?.active !== 'codex' || status.routing.switchable)
    throw Error('Codex unavailable: ' + (status?.error ?? 'configuration'));
  // This label has a built-in translation, so only the explanation needs inference.
  if ((await page.locator('#save').innerText()).trim() !== '保存')
    throw Error('Unexpected demo button');
  const local = await select(page, '#save', true);
  const answer = await page.waitForFunction(
    (start) => {
      const ai = window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection?.ai;
      if (
        !ai ||
        (!ai.error && ai.state !== 'READY' && ai.state !== 'FAILED' && ai.state !== 'STALE')
      )
        return null;
      return {
        elapsedMs: performance.now() - start,
        state: ai.state,
        error: ai.error,
        cache: ai.cache,
        verified:
          window.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.verification === 'inference-verified',
        findings: ai.items.length,
        cited: ai.items.filter((item) => item.evidence?.source.start).length,
        valid: ai.items.every(
          (item) => item.confidence === 'INFERRED' || item.confidence === 'UNKNOWN',
        ),
      };
    },
    local.click,
    { timeout: 110000 },
  );
  const result = await answer.jsonValue();
  await answer.dispose();
  console.log('Codex', { model, local, result });
  if (
    result?.state !== 'READY' ||
    !result.verified ||
    !result.valid ||
    !result.cited ||
    result.cache !== 'miss'
  )
    throw Error('No fresh source-backed explanation');
}

async function soakSession(page: Page, root: string) {
  const file = 'src/components/InspectorLab.tsx';
  const access = await createWorkspaceAccess(
    root,
    configSchema.parse({ source: { include: ['src/**'] } }).source,
  );
  const original = await access.readSource(file);
  const start = performance.now();
  let cpu = process.cpuUsage();
  const samples: number[] = [];
  for (let minute = 1; minute <= 60; minute++) {
    let cache = 'unknown';
    let step = 'open';
    try {
      cache = (await select(page, '.bulk button')).cache;
      step = 'route';
      await page.evaluate(() => {
        location.hash = location.hash === '#orders' ? 'insights' : 'orders';
      });
      await select(page, '#save');
      step = 'update';
      await page.locator('#save').scrollIntoViewIfNeeded();
      const code = original.replace('id="save"', `id="save" data-update="${minute}"`);
      await writeFile(join(root, file), code);
      await page.waitForFunction(
        (i) => document.querySelector('#save')?.getAttribute('data-update') === String(i),
        minute,
        { timeout: 10000 },
      );
      step = 'ready';
    } catch (error) {
      if (!(error instanceof Error && error.name === 'TimeoutError')) throw error;
      console.log('Timeout at minute', minute, step);
    }
    await delay(Math.max(0, start + minute * 60000 - performance.now()));
    const pending = await page.evaluate(() => {
      const analysis = window.__DEVANALYST_BRIDGE__?.getSnapshot().pageAnalysis;
      return analysis ? analysis.total - analysis.completed : null;
    });
    const { rss, heapUsed } = process.memoryUsage();
    const usage = process.cpuUsage(cpu);
    cpu = process.cpuUsage();
    samples.push(rss);
    console.log(
      JSON.stringify({
        minute,
        rss,
        heapUsed,
        cpuMs: (usage.system + usage.user) / 1000,
        pending,
        cache,
        step,
        messagePorts: process.getActiveResourcesInfo().filter((r) => r === 'MessagePort').length,
      }),
    );
  }
  console.log('RSS bytes', stats(samples.slice(10, 20)), stats(samples.slice(-10)));
}

async function hotUpdates(pages: Page[], root: string) {
  const child = 'src/components/InspectorLab.tsx';
  const parent = 'src/App.tsx';
  const access = await createWorkspaceAccess(
    root,
    configSchema.parse({ source: { include: ['src/**'] } }).source,
  );
  const original = await access.readSource(child);
  const importer = p0 ? await access.readSource(parent) : '';
  const origins = await Promise.all(
    pages.map(async (page) => {
      const origin = await page.evaluate(() => performance.timeOrigin);
      await page.locator('#save').scrollIntoViewIfNeeded();
      await page.waitForFunction(
        (file) =>
          window.__DEVANALYST_BRIDGE__
            ?.getSnapshot()
            .pageAnalysis?.items.some((item) => item.file === file && item.state === 'READY'),
        child,
        { timeout: 20000 },
      );
      return origin;
    }),
  );
  const visible: number[] = [],
    ready: number[] = [];
  let lastWrite = 0;
  for (let i = 0; i < (p0 ? 30 : 20); i++) {
    const editParent = p0 && i % 2 === 1;
    const file = editParent ? parent : child;
    const selector = editParent ? '.demo-main' : '#save';
    const source = editParent ? importer : original;
    const marker = editParent ? 'className="demo-main"' : 'id="save"';
    const code = source.replace(marker, `${marker} data-update="${i}"`);
    if (code === source) throw Error('Missing HMR fixture');
    const revision = createHash('sha256').update(code).digest('hex');
    const start = performance.now();
    lastWrite = start;
    await writeFile(join(root, file), code);
    await Promise.all(
      pages.map((page) =>
        page.waitForFunction(
          ({ selector, i }) =>
            document.querySelector(selector)?.getAttribute('data-update') === String(i),
          { selector, i },
          { timeout: 10000 },
        ),
      ),
    );
    visible.push(performance.now() - start);
    await Promise.all(
      pages.map((page) =>
        page.waitForFunction(
          ({ file, revision }) =>
            window.__DEVANALYST_BRIDGE__
              ?.getSnapshot()
              .pageAnalysis?.items.some(
                (item) =>
                  item.file === file && item.revision === revision && item.state === 'READY',
              ),
          { file, revision },
          { timeout: 20000 },
        ),
      ),
    );
    ready.push(performance.now() - start);
    await Promise.all(
      pages.map(async (page, index) => {
        if ((await page.evaluate(() => performance.timeOrigin)) !== origins[index])
          throw Error('Unexpected page reload');
      }),
    );
  }
  // Allow the importer to catch up after the final edit as well. A fast
  // result for the edited module alone would hide a stalled dependency queue.
  await Promise.all(
    pages.map((page) =>
      page.waitForFunction(
        () => {
          const analysis = window.__DEVANALYST_BRIDGE__?.getSnapshot().pageAnalysis;
          return (
            analysis?.items.some((item) => item.file === 'src/App.tsx') &&
            analysis.items.every((item) => item.state === 'READY')
          );
        },
        undefined,
        { timeout: 20000 },
      ),
    ),
  );
  console.log('HMR', {
    tabs: pages.length,
    domMs: stats(visible),
    indexedMs: stats(ready),
    firstMs: ready[0],
    lastWriteToAllReadyMs: performance.now() - lastWrite,
  });
}

function report(label: string, runs: Timing[]) {
  console.log(label, {
    clickMs: stats(runs.map((r) => r.click)),
    readyMs: stats(runs.map((r) => r.ready)),
    panelMs: stats(runs.map((r) => r.panel)),
    navigationToPanelMs: stats(runs.map((r) => r.click + r.panel)),
  });
}
const cold: Timing[] = [];
async function browserRun() {
  const base = resolve('apps/playground-react');
  const root = await mkdtemp(join(base, '.devanalyst-e2e-benchmark-'));
  try {
    for (const name of ['src', 'index.html', 'vite.config.ts', 'demo-api.ts', 'package.json'])
      await cp(join(resolve('tests/fixtures/react-orders'), name), join(root, name), {
        recursive: true,
      });
    await writeFile(
      join(root, 'devanalyst.config.ts'),
      'export default ' +
        JSON.stringify({
          inspector: { layout: 'ide' },
          ai: live
            ? {
                enabled: true,
                provider: 'codex',
                providers: { codex: { enabled: true, model } },
                autoTranslate: false,
                translateRuntimeText: false,
                editSource: false,
                timeoutMs: 90000,
                permittedPaths: [
                  'src/components/InspectorLab.tsx',
                  'src/services/orders.ts',
                  'src/App.tsx',
                ],
              }
            : { enabled: false },
        }),
    );
    if (p0 && (startup || tabs)) {
      const access = await createWorkspaceAccess(
        root,
        configSchema.parse({ source: { include: ['src/**'] } }).source,
      );
      for (const [selector, component] of [
        ['.bulk button', 'BulkActions'],
        ['#save', 'InspectorLab'],
      ] as const) {
        const text = await access.readSource('src/components/' + component + '.tsx');
        expectedRevisions.set(selector, createHash('sha256').update(text).digest('hex'));
      }
    }
    const start = performance.now();
    const server = await createServer({
      root,
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0 },
    });
    try {
      await server.listen();
      const url = server.resolvedUrls?.local[0];
      if (!url) throw Error('Missing local URL');
      console.log('listenMs', performance.now() - start);
      const browser = await chromium.launch();
      try {
        console.log('Chromium', browser.version());
        const context = await browser.newContext();
        const page = await context.newPage();
        await prepare(page, url);
        if (soak) {
          await soakSession(page, root);
          return;
        }
        if (live) {
          await liveSelection(page);
          return;
        }
        if (startup) {
          const first = await select(page, '.bulk button');
          if (!p0 && first.cache !== 'miss') throw Error('Expected a cold selection');
          console.log(p0 ? 'first selection' : 'cold', first);
          cold.push(first);
          return;
        }
        if (tabs) {
          const pages = [page];
          for (const [count, alternate] of [
            [1, false],
            [2, false],
            [4, false],
            [4, true],
          ] as const) {
            if (!p0 && count === 1) continue;
            while (pages.length < count) {
              const tab = await context.newPage();
              await prepare(tab, url);
              pages.push(tab);
            }
            const round = (offset = 0) =>
              Promise.all(
                pages.map((tab, i) => select(tab, (i + offset) % 2 ? '#save' : '.bulk button')),
              );
            await round();
            await round(alternate ? 1 : 0);
            const runs: Timing[] = [];
            for (let i = 0; i < (p0 ? 50 : 20); i++) runs.push(...(await round(alternate ? i : 0)));
            if (runs.some((r) => r.cache !== 'fresh'))
              throw Error('Expected fresh paired analysis');
            console.log(alternate ? 'switching' : 'tabs', count, {
              readyMs: stats(runs.map((r) => r.ready)),
              panelMs: stats(runs.map((r) => r.panel)),
              rssMiB: Math.round(process.memoryUsage.rss() / 1048576),
            });
          }
          return;
        }
        if (hmr || hmrTabs) {
          const pages = [page];
          if (hmrTabs) {
            while (pages.length < 4) {
              const tab = await context.newPage();
              await prepare(tab, url);
              pages.push(tab);
            }
          }
          await hotUpdates(pages, root);
          return;
        }
        const rss = () => Math.round(process.memoryUsage.rss() / 1048576);
        console.log('RSS MiB before selections', rss());
        for (const selector of ['.bulk button', '#save']) {
          console.log('first', selector, await select(page, selector));
          await page.waitForFunction(
            () => {
              const analysis = window.__DEVANALYST_BRIDGE__?.getSnapshot().pageAnalysis;
              return analysis && analysis.total > 0 && analysis.completed === analysis.total;
            },
            undefined,
            { timeout: 20000 },
          );
          const runs: Timing[] = [];
          for (let i = 0; i < samples; i++) runs.push(await select(page, selector));
          if (runs.some((r) => r.cache !== 'fresh')) throw Error('Expected fresh analysis');
          console.log(selector, {
            readyMs: stats(runs.map((r) => r.ready)),
            panelMs: stats(runs.map((r) => r.panel)),
          });
        }
        console.log('RSS MiB after selections', rss());
        const second = await context.newPage();
        await prepare(second, url);
        await select(second, '#save');
        const paired: Timing[] = [];
        for (let i = 0; i < samples / 2; i++)
          paired.push(
            ...(await Promise.all([select(page, '.bulk button'), select(second, '#save')])),
          );
        if (paired.some((r) => r.cache !== 'fresh')) throw Error('Expected fresh paired analysis');
        console.log('two pages', { panelMs: stats(paired.map((r) => r.panel)), rssMiB: rss() });
      } finally {
        await browser.close();
      }
    } finally {
      await server.close();
    }
    await sqlite(root);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}

delete process.env['DEVANALYST_AI'];
delete process.env['DEVANALYST_EDIT_SOURCE'];
delete process.env['DEVANALYST_RUNTIME_TEXT'];
console.log(process.platform, process.version, cpus()[0]?.model, totalmem(), 'Vite', version);
const hmr = process.argv.includes('--hmr');
const hmrTabs = process.argv.includes('--hmr-tabs');
const tabs = process.argv.includes('--tabs');
const startup = process.argv.includes('--startup');
const live = process.argv.includes('--codex-luna');
const soak = process.argv.includes('--soak');
const p0 = process.argv.includes('--p0');
const expectedRevisions = new Map<string, string>();
const modes = [hmr, hmrTabs, tabs, startup, live, soak].filter(Boolean);
if (modes.length > 1) throw Error('Choose one benchmark mode');
if (!modes.length) await screens();
for (let i = 0; i < (startup ? (p0 ? 30 : 6) : 1); i++) await browserRun();
if (startup) {
  report('startup', cold);
  if (p0) console.log('already indexed', cold.filter((sample) => sample.cache === 'fresh').length);
}
