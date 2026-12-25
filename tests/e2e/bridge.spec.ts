import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { WebSocket } from 'ws';
import react from '@vitejs/plugin-react';
import { devanalyst, type DevAnalystPlugin } from '@devanalyst/vite-plugin';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { BrowserBridgeSnapshot } from '../../packages/inspector/src/bridge-runtime.js';
import { clientEventSchema } from '@devanalyst/core';

let root: string;
let server: ViteDevServer;
let plugin: DevAnalystPlugin;
let url: string;
let lastAppChange = -Infinity;

async function snapshot(page: Page): Promise<BrowserBridgeSnapshot | null> {
  return page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot() ?? null);
}

async function saveApp(file: string, code: string): Promise<void> {
  // Native Chokidar coalesces same-file changes for 50 ms. Allow a separate watcher event
  // for each simulated save, including restoration, measured from the previous event.
  const remaining = 100 - (performance.now() - lastAppChange);
  if (remaining > 0) await delay(remaining);
  await writeFile(file, code);
}

/**
 * Vite keeps a full reload sent while no browser is connected and replays it to the next one. A
 * throwaway HMR client takes it, so it cannot reload the first page under test.
 */
async function drainBufferedReload(origin: string): Promise<void> {
  const socket = new WebSocket(origin.replace('http', 'ws'), 'vite-hmr');
  await new Promise<void>((drained, failed) => {
    // A replayed message follows the greeting at once, so wait briefly after it.
    socket.once('message', () => setTimeout(drained, 100));
    socket.once('error', failed);
  });
  socket.close();
}

/**
 * macOS can report the fixture files written just before `createServer` once Vite first serves
 * them. Vite then sends a full reload, which would reload a page under test. Request the files
 * first and wait until the watcher is quiet.
 */
async function watcherSettled(
  target: ViteDevServer,
  origin: string,
  quietMs = 1_000,
): Promise<void> {
  for (const path of ['/', '/src/main.tsx', '/src/App.tsx']) {
    const response = await fetch(new URL(path, origin));
    await response.arrayBuffer();
    if (!response.ok) throw new Error(`Warm-up request for ${path} failed: ${response.status}`);
  }
  await new Promise<void>((settled) => {
    const finish = () => {
      target.watcher.off('all', restart);
      settled();
    };
    let timer = setTimeout(finish, quietMs);
    function restart() {
      clearTimeout(timer);
      timer = setTimeout(finish, quietMs);
    }
    target.watcher.on('all', restart);
  });
}

test.beforeAll(async () => {
  root = await mkdtemp(resolve('apps/playground-react/.devanalyst-e2e-'));
  await mkdir(join(root, 'src'));
  await writeFile(
    join(root, 'index.html'),
    '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  );
  await writeFile(
    join(root, 'src/main.tsx'),
    'import {createRoot} from "react-dom/client"; import App from "./App"; const root=document.getElementById("root"); if(root===null) throw new Error("Missing root"); createRoot(root).render(<App/>);',
  );
  await writeFile(
    join(root, 'src/App.tsx'),
    'import {useState} from "react"; export default function App(){const [count,setCount]=useState(0);return <main><h1>Before HMR</h1><button onClick={()=>setCount(count+1)}>Count: {count}</button></main>;}',
  );
  plugin = devanalyst();
  server = await createServer({
    root,
    cacheDir: join(root, 'node_modules/.vite'),
    configFile: false,
    plugins: [react(), plugin],
    logLevel: 'silent',
    // Use the native fs.watch backend exercised by Linux CI.
    server: { host: '127.0.0.1', port: 0, watch: { useFsEvents: false, usePolling: false } },
  });
  const app = join(server.config.root, 'src/App.tsx');
  server.watcher.on('change', (file) => {
    if (file === app) lastAppChange = performance.now();
  });
  await server.listen();
  await plugin.api.ready;
  await expect
    .poll(() => server.watcher.getWatched()[join(server.config.root, 'src')], { timeout: 5000 })
    .toContain('App.tsx');
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('Vite did not bind');
  url = `http://127.0.0.1:${address.port}`;
  await watcherSettled(server, url);
  await drainBufferedReload(url);
});

test.afterAll(async () => {
  await server?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

test.beforeEach(async ({ page }) => {
  await page.goto(url);
  await expect.poll(async () => (await snapshot(page))?.status).toBe('connected');
  await expect.poll(async () => (await snapshot(page))?.serverRoute?.pathname).toBe('/');
});

test('automatically connects, tracks every navigation API without reload, and excludes sensitive route values', async ({
  page,
}) => {
  const initial = await page.evaluate(() => performance.timeOrigin);
  await page.evaluate(() =>
    history.pushState(
      { keep: 'host-state' },
      '',
      '/orders?token=private-value#/detail?key=private-value',
    ),
  );
  await expect
    .poll(async () => (await snapshot(page))?.serverRoute)
    .toEqual({ pathname: '/orders', hashPath: '/detail', reason: 'pushState' });
  expect(
    plugin.api.getSnapshot().clients.some((client) => client.route?.pathname === '/orders'),
  ).toBe(true);
  expect(await page.evaluate(() => history.state)).toEqual({ keep: 'host-state' });
  expect(JSON.stringify(plugin.api.getSnapshot())).not.toContain('private-value');
  await page.evaluate(() =>
    history.replaceState({ keep: 'replaced' }, '', '/settings#opaque-private-value'),
  );
  await expect
    .poll(async () => (await snapshot(page))?.serverRoute)
    .toEqual({ pathname: '/settings', hashPath: null, reason: 'replaceState' });
  await page.evaluate(() => history.back());
  await expect.poll(async () => (await snapshot(page))?.serverRoute?.pathname).toBe('/');
  await page.evaluate(() => {
    location.hash = '/hash-route?token=private-value';
  });
  await expect
    .poll(async () => (await snapshot(page))?.serverRoute)
    .toEqual({ pathname: '/', hashPath: '/hash-route', reason: 'hashchange' });
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(initial);
  expect(JSON.stringify(await snapshot(page))).not.toContain('private-value');
});

test('keeps React Fast Refresh functional and reports source changes without losing state', async ({
  page,
}) => {
  const before = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('button', { name: 'Count: 0', exact: true }).click();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  try {
    await saveApp(file, original.replace('Before HMR', 'After HMR'));
    await expect(page.getByRole('heading', { name: 'After HMR' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Count: 1', exact: true })).toBeVisible();
    await expect.poll(async () => (await snapshot(page))?.lastSource?.file).toBe('src/App.tsx');
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(before);
  } finally {
    await saveApp(file, original);
    await expect(page.getByRole('heading', { name: 'Before HMR', exact: true })).toBeVisible();
  }
});

test('reconnects with a new authenticated session and stops without changing host navigation', async ({
  page,
}) => {
  const first = (await snapshot(page))?.clientId;
  const before = await page.evaluate(() => performance.timeOrigin);
  await page.evaluate(() => window.__DEVANALYST_BRIDGE__?.reconnect());
  await expect.poll(async () => (await snapshot(page))?.status).toBe('connected');
  await expect.poll(async () => (await snapshot(page))?.clientId).not.toBe(first);
  await expect.poll(() => plugin.api.getSnapshot().clients.length).toBe(1);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(before);
  await page.evaluate(() => window.__DEVANALYST_BRIDGE__?.stop());
  await expect.poll(() => plugin.api.getSnapshot().clients.length).toBe(0);
  expect(await page.evaluate(() => history.pushState.toString().includes('[native code]'))).toBe(
    true,
  );
  await page.evaluate(() => history.pushState({ preserved: true }, '', '/after-stop'));
  expect(await page.evaluate(() => history.state)).toEqual({ preserved: true });
  expect(await snapshot(page)).toBeNull();
});

test('floating analysis switch pauses this tab across native actions, HMR and lifecycle, then resumes the current route', async ({
  page,
}, testInfo) => {
  const sent: string[] = [];
  let bootstraps = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/__devanalyst/bootstrap')) bootstraps++;
  });
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      let value: unknown;
      try {
        value = JSON.parse(String(payload));
      } catch {
        return;
      }
      const parsed = clientEventSchema.safeParse(value);
      if (parsed.success && parsed.data.type !== 'inspector.cancel') sent.push(parsed.data.type);
    }),
  );
  await page.reload();
  await expect.poll(async () => (await snapshot(page))?.status).toBe('connected');
  await expect(page.getByRole('heading', { name: 'Before HMR', exact: true })).toBeVisible();
  await expect
    .poll(async () => (await snapshot(page))?.pageAnalysis?.completed, { timeout: 15000 })
    .toBeGreaterThan(0);
  const client = (await snapshot(page))?.clientId;
  const origin = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('button', { name: 'Count: 0', exact: true }).click({ modifiers: ['Alt'] });
  await expect(page.locator('devanalyst-inspector #panel')).toBeVisible();
  const toggle = page.locator('devanalyst-inspector #analysis-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAccessibleName('Turn on analysis');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toBeFocused();
  await expect.poll(() => plugin.api.getSnapshot().clients.length).toBe(0);
  expect(plugin.api.getPageAnalysis(client ?? '')).toBeNull();
  expect(await snapshot(page)).toMatchObject({
    analysisEnabled: false,
    status: 'disconnected',
    pageAnalysis: null,
  });
  await expect(page.locator('devanalyst-inspector #panel')).toBeHidden();
  await expect(page.locator('devanalyst-inspector .box')).toHaveCount(0);
  const sentBefore = sent.length,
    bootstrapsBefore = bootstraps;
  const file = join(root, 'src/App.tsx'),
    original = await readFile(file, 'utf8');
  try {
    await page.getByRole('button', { name: 'Count: 0', exact: true }).hover();
    await page.getByRole('button', { name: 'Count: 0', exact: true }).click({ modifiers: ['Alt'] });
    await expect(page.getByRole('button', { name: 'Count: 1', exact: true })).toBeVisible();
    await page.keyboard.press('Alt+Shift+KeyI');
    await page.evaluate(() => {
      history.pushState({ preserved: true }, '', '/while-off?private=value');
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      window.dispatchEvent(new Event('online'));
      window.__DEVANALYST_BRIDGE__?.reconnect();
    });
    await saveApp(file, original.replace('Before HMR', 'Paused HMR'));
    await expect(page.getByRole('heading', { name: 'Paused HMR', exact: true })).toBeVisible();
    // Observe longer than the collector flush and first automatic reconnect window.
    await page.waitForTimeout(600);
    expect(sent).toHaveLength(sentBefore);
    expect(bootstraps).toBe(bootstrapsBefore);
    expect((await snapshot(page))?.analysisEnabled).toBe(false);
    expect(await page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot())).toMatchObject(
      { analysisEnabled: false, inspecting: false, metadata: null, inspection: null },
    );
    await expect(page.locator('devanalyst-inspector #panel')).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    const bounds = await toggle.boundingBox();
    expect(
      bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390 && bounds.y + bounds.height <= 844,
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('analysis-off-mobile.png') });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAccessibleName('Turn off analysis');
    await expect.poll(async () => (await snapshot(page))?.status).toBe('connected');
    await expect.poll(async () => (await snapshot(page))?.serverRoute?.pathname).toBe('/while-off');
    await expect
      .poll(async () => (await snapshot(page))?.pageAnalysis?.completed, { timeout: 15000 })
      .toBeGreaterThan(0);
    expect((await snapshot(page))?.clientId).not.toBe(client);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
    expect(await page.evaluate(() => history.state)).toEqual({ preserved: true });
    await page.getByRole('button', { name: 'Count: 1', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Count: 2', exact: true })).toBeVisible();
  } finally {
    await saveApp(file, original);
    await expect(page.getByRole('heading', { name: 'Before HMR', exact: true })).toBeVisible();
  }
});

test('pauses for page lifecycle suspension, resumes, and preserves native navigation errors', async ({
  page,
}) => {
  const original = (await snapshot(page))?.clientId;
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })),
  );
  await expect.poll(() => plugin.api.getSnapshot().clients.length).toBe(0);
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
  );
  await expect.poll(async () => (await snapshot(page))?.status).toBe('connected');
  expect((await snapshot(page))?.clientId).not.toBe(original);
  const error = await page.evaluate(() => {
    try {
      history.pushState({}, '', 'https://untrusted.example/');
      return null;
    } catch (cause: unknown) {
      return cause instanceof DOMException ? cause.name : 'unexpected';
    }
  });
  expect(error).toBe('SecurityError');
  expect((await snapshot(page))?.route.pathname).toBe('/');
});

test('recovers from unavailable bootstrap responses through bounded automatic retries', async ({
  page,
}) => {
  let failures = 0;
  await page.route('**/__devanalyst/bootstrap', async (route) => {
    if (failures < 2) {
      failures += 1;
      await route.fulfill({ status: 503, body: '{}' });
    } else await route.continue();
  });
  await page.reload();
  await expect
    .poll(async () => (await snapshot(page))?.status, { timeout: 10_000 })
    .toBe('connected');
  expect(failures).toBe(2);
  await expect(page.getByRole('button', { name: 'Count: 0', exact: true })).toBeVisible();
});

test('restores a fresh bridge after a real Vite restart', async ({ page }) => {
  const first = (await snapshot(page))?.clientId;
  const origin = await page.evaluate(() => performance.timeOrigin);
  await server.restart();
  await plugin.api.ready;
  // The old page can reconnect before Vite reloads it, so wait for the bridge of the new page. The
  // reload can also interrupt an evaluation.
  await expect
    .poll(
      async () => {
        const loaded = await page.evaluate(() => performance.timeOrigin).catch(() => origin);
        if (loaded === origin) return false;
        const current = await snapshot(page).catch(() => null);
        return current?.status === 'connected' && current.clientId !== first;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  await page.evaluate(() => history.pushState({}, '', '/after-restart'));
  await expect
    .poll(async () => (await snapshot(page))?.serverRoute?.pathname)
    .toBe('/after-restart');
});

test('a malformed bridge frame reconnects without an invalid browser close code', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.name));
  await page.addInitScript(() => {
    const NativeSocket = window.WebSocket;
    window.WebSocket = class extends NativeSocket {
      constructor(...args: ConstructorParameters<typeof NativeSocket>) {
        super(...args);
        this.addEventListener('open', () => {
          if (this.protocol === 'devanalyst.v1')
            window.addEventListener(
              'fixture-invalid-frame',
              () => {
                this.dispatchEvent(new MessageEvent('message', { data: '{}' }));
              },
              { once: true },
            );
        });
      }
    };
  });
  await page.reload();
  await expect.poll(async () => (await snapshot(page))?.status).toBe('connected');
  const id = (await snapshot(page))?.clientId;
  await page.evaluate(() => window.dispatchEvent(new Event('fixture-invalid-frame')));
  await expect
    .poll(async () => {
      const next = await snapshot(page);
      return next?.status === 'connected' && next.clientId !== id;
    })
    .toBe(true);
  expect(errors).toEqual([]);
});
