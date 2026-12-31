import { expect, test, type Page } from '@playwright/test';
import { serverEventSchema, type InspectorUpdate } from '@devanalyst/core';
import { claudeFixture } from '../active/helpers/claude-fixture.js';
import { formSources } from '../active/helpers/form-fixtures.js';
import { registerNextCodex } from './next-codex.live.js';
import { stopChild } from '../active/helpers/child.js';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, cp, writeFile, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, resolve, join } from 'node:path';
import process from 'node:process';
import { version as viteVersion } from 'vite';

test.use({ actionTimeout: 10000 });
// `pnpm test:versions` runs these journeys on Vite 7 as well.
const vite7 = Number(viteVersion.split('.')[0]) < 8;
const activeFixtures = new Set<() => Promise<void>>();
/**
 * What the bridge told the page, kept for a failed test. Traces stay off because they would store
 * credentials. This list only has event names, states, error codes and paths of the fixture.
 */
const bridgeEvents: string[] = [];
test.beforeEach(({ page }) => {
  bridgeEvents.length = 0;
  const started = Date.now();
  const add = (...parts: unknown[]) => {
    if (bridgeEvents.length >= 400) bridgeEvents.shift();
    bridgeEvents.push([Date.now() - started, ...parts.filter(Boolean)].join(' '));
  };
  page.on('framenavigated', (frame) => add(frame.parentFrame() ? 'frame' : 'page', 'navigated'));
  page.on('websocket', (socket) => {
    if (!socket.url().endsWith('/__devanalyst/ws')) return;
    add('open');
    socket.on('close', () => add('close'));
    socket.on('framereceived', ({ payload }) => {
      const event = serverEventSchema.safeParse(JSON.parse(payload.toString()));
      if (!event.success) return add('unknown');
      const { type, payload: data } = event.data;
      if (type === 'inspector.update') add(type, data.lane, data.state, data.error, data.cache);
      else if (type === 'component.update')
        add(type, data.tests && 'tests', data.state, data.error);
      else if (type === 'source.changed') add(type, data.kind, data.file);
      else if (type === 'bridge.error') add(type, data.error.code);
      else if (type !== 'page.progress') add(type);
    });
  });
});
test.afterEach(async () => {
  const testInfo = test.info();
  if (testInfo.status !== testInfo.expectedStatus && bridgeEvents.length)
    await writeFile(testInfo.outputPath('bridge-events.txt'), bridgeEvents.join('\n') + '\n');
  for (const close of [...activeFixtures]) await close();
});
async function freePort() {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No port');
  await new Promise<void>((done) => server.close(() => done()));
  return address.port;
}
async function fixture(
  framework: 'react' | 'next',
  bundler = 'turbopack',
  configuration?: string,
  playground = false,
  /** Changes the copied project before its server starts. */
  prepare?: (root: string) => Promise<void>,
) {
  const base = resolve('apps/playground-' + framework),
    root = await mkdtemp(join(base, '.devanalyst-framework-'));
  const port = await freePort();
  // The React journeys assert exact source lines, so they use a frozen copy of a small app.
  // The temporary root stays in the workspace app, where its dependencies resolve.
  const content =
    framework === 'react' && !playground ? resolve('tests/fixtures/react-orders') : base;
  const files =
    framework === 'react'
      ? [
          'src',
          'index.html',
          'vite.config.ts',
          playground ? 'server' : 'demo-api.ts',
          'package.json',
        ]
      : ['app', 'next.config.ts', 'dev.mjs', 'package.json'];
  for (const file of files)
    await cp(join(content, file), join(root, file), {
      recursive: true,
      // A previous manual Inspector session may already have written the test under review.
      filter: (path) =>
        !playground || !/[\\/]entities[\\/]order[\\/]selectors\.(?:test|spec)\.tsx?$/.test(path),
    });
  await writeFile(
    join(root, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        jsx: 'preserve',
        strict: true,
        skipLibCheck: true,
        lib: ['ES2024', 'DOM'],
        types: ['node'],
      },
      include: ['**/*.ts', '**/*.tsx'],
      exclude: ['node_modules'],
    }),
  );
  if (configuration) await writeFile(join(root, 'devanalyst.config.ts'), configuration);
  await prepare?.(root);
  const windows = process.platform === 'win32';
  const args =
    framework === 'next'
      ? ['dev.mjs']
      : [
          resolve(base, 'node_modules/vite/bin/vite.js'),
          '--host',
          '127.0.0.1',
          '--port',
          String(port),
          '--strictPort',
        ];
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(port),
    DEVANALYST_TEST_BUNDLER: bundler,
    NEXT_TELEMETRY_DISABLED: '1',
  };
  delete env['FORCE_COLOR'];
  // Use the isolated fixture policy even if the developer's playground has broader consent.
  delete env['DEVANALYST_AI'];
  delete env['DEVANALYST_EDIT_SOURCE'];
  delete env['DEVANALYST_RUNTIME_TEXT'];
  const child = spawn(process.execPath, args, {
    cwd: root,
    env,
    detached: !windows,
    windowsHide: true,
    shell: false,
    stdio:
      windows && framework === 'next'
        ? ['ignore', 'pipe', 'pipe', 'ipc']
        : ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  for (const stream of [child.stdout, child.stderr])
    stream?.on('data', (buffer: Buffer) => {
      logs = (logs + buffer.toString()).slice(-16000);
    });
  const done = new Promise<number | null>((done, reject) => {
    child.once('error', reject);
    child.once('exit', done);
  });
  let closing: Promise<void> | undefined;
  function close(): Promise<void> {
    closing ??= (async () => {
      let forced = false;
      activeFixtures.delete(close);
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        stopChild(child);
        const timeout = setTimeout(() => {
          forced = true;
          try {
            stopChild(child, true);
          } catch {
            /* Already stopped. */
          }
        }, 8000);
        await done;
        clearTimeout(timeout);
      }
      if (!windows && child.pid)
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          /* Owned process group already stopped. */
        }
      await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      if (forced)
        throw new Error('Framework shutdown exceeded its deadline: ' + framework + ' ' + bundler);
      if (framework === 'next' && child.exitCode !== 0)
        throw new Error('Next development did not shut down cleanly.');
    })();
    return closing;
  }
  activeFixtures.add(close);
  const url = `http://127.0.0.1:${port}`;
  try {
    await expect
      .poll(
        async () => {
          if (child.exitCode !== null) throw new Error('Framework exited: ' + logs);
          try {
            return (
              await fetch(url + '/__devanalyst/diagnostics', { signal: AbortSignal.timeout(3000) })
            ).status;
          } catch {
            return 0;
          }
        },
        { timeout: 90000 },
      )
      .toBe(200);
  } catch (error) {
    await close();
    throw new Error(String(error) + '\n' + logs, { cause: error });
  }
  return { root, url, close, logs: () => logs, child };
}
async function connected(page: Page, timeout = 30000) {
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status), {
      timeout,
    })
    .toBe('connected');
}
async function select(page: Page, selector: string) {
  await page.locator(selector).click({ modifiers: ['Alt'], position: { x: 2, y: 2 } });
  await expect
    .poll(() =>
      page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.mapping.status),
    )
    .toBe('VERIFIED');
  return page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.mapping);
}

/** Open one function in the Unit Test tab. Its cases, approval and results share one screen. */
async function openUnit(page: Page, name: string) {
  const panel = page.locator('devanalyst-inspector #panel');
  await panel.locator('.ide-tabs [data-icon=tests]').click();
  await panel.getByRole('button', { name, exact: true }).click({ timeout: 20000 });
  const review = panel.locator('.test-unit');
  await expect(review.locator('[data-case]').first()).toBeVisible({ timeout: 15000 });
  return {
    panel,
    review,
    draft: review.locator('.test-draft'),
    main: review.locator('.test-actions > .test-primary'),
    status: review.locator('.test-actions [role=status]'),
    options: review.locator('.test-options > summary'),
    frame: review.frameLocator('iframe'),
    field: (id: string) =>
      review.locator('[data-case=' + id + '] .test-row :is(input,select,textarea)'),
    result: (id: string) => review.locator('[data-case=' + id + '] .test-side [data-result]'),
  };
}
for (const [framework, bundler] of [
  ['react', 'vite'],
  ['next', 'webpack'],
  ['next', 'turbopack'],
] as const)
  test(`a slow, failed, late or disconnected analysis recovers without selecting the element again in ${framework} ${bundler}`, async ({
    page,
  }, testInfo) => {
    const app = await fixture(
      framework,
      bundler,
      "export default { bridge: { reconnectAttempts: 2 }, inspector: { layout: 'ide', language: 'en' } };",
    );
    test.setTimeout(120000);
    let mode: 'pass' | 'hold' | 'fail' | 'refuse' = 'pass';
    let disconnect = async () => {};
    let release = () => {};
    let waiting = () => 0;
    try {
      await page.routeWebSocket(/__devanalyst\/ws/, async (socket) => {
        if (mode === 'refuse') return socket.close();
        const server = socket.connectToServer();
        const held: (string | Buffer)[] = [];
        disconnect = () => socket.close();
        waiting = () => held.length;
        release = () => {
          for (const frame of held.splice(0)) socket.send(frame);
        };
        server.onMessage((frame) => {
          const message = JSON.parse(String(frame)) as {
            type: string;
            payload: { lane?: string; state?: string };
          };
          const answer =
            message.type === 'inspector.update' &&
            message.payload.lane === 'analysis' &&
            message.payload.state === 'READY';
          if (answer && mode === 'hold') held.push(frame);
          else if (answer && mode === 'fail')
            socket.send(
              JSON.stringify({
                ...message,
                payload: {
                  ...message.payload,
                  state: 'FAILED',
                  error: 'ANALYSIS_TIMEOUT',
                  items: [],
                  editKey: undefined,
                },
              }),
            );
          else socket.send(frame);
        });
      });
      await page.goto(app.url);
      await connected(page);
      const panel = page.locator('devanalyst-inspector #panel');
      const notice = panel.locator('#recovery');
      const reader = panel.locator('.src-code pre');
      const sourceTab = panel.locator('.ide-tabs [data-icon=source]');

      mode = 'hold';
      await page.getByLabel('注文を選択: 42', { exact: true }).check();
      await select(page, '.bulk button');
      await sourceTab.click();
      await expect(notice).toBeHidden();
      await expect(notice).toContainText('taking longer than usual', { timeout: 10000 });
      await expect(notice.getByRole('button')).toBeHidden();
      await panel.screenshot({ path: testInfo.outputPath('slow.png') });
      mode = 'pass';
      release();
      await expect(notice).toBeHidden();
      await expect(reader).toContainText('onApprove');

      // A late answer for the previous element must not replace the current one.
      mode = 'hold';
      await select(page, 'h1');
      await expect.poll(() => waiting()).toBeGreaterThan(0);
      mode = 'pass';
      await select(page, '.bulk button');
      release();
      await expect(reader).toContainText('onApprove');
      await expect(reader).not.toContainText('h1');

      // The same applies to an answer about source that changed while it was on its way.
      mode = 'hold';
      await select(page, 'h1');
      await expect.poll(() => waiting()).toBeGreaterThan(0);
      mode = 'pass';
      const heading = join(
        app.root,
        framework === 'next' ? 'app' : 'src',
        'components/PageHeading.tsx',
      );
      const code = await readFile(heading, 'utf8');
      await writeFile(heading, code.replace('<h1>', '<h1 className="revised">'));
      await expect(page.locator('h1.revised')).toBeVisible();
      release();
      await expect(reader).toContainText('revised', { timeout: 15000 });
      await expect(notice).toBeHidden();

      mode = 'fail';
      await select(page, '.bulk button');
      await sourceTab.click();
      await expect(notice).toContainText('did not finish');
      const again = notice.getByRole('button', { name: 'Analyze again' });
      await panel.screenshot({ path: testInfo.outputPath('failed.png') });
      await again.focus();
      await page.keyboard.press('Enter');
      await expect(notice).toContainText('did not finish');
      await expect(again).toBeFocused();
      mode = 'pass';
      await page.keyboard.press('Enter');
      await expect(notice).toBeHidden();
      await expect(sourceTab).toBeFocused();
      await expect(reader).toContainText('onApprove');

      mode = 'refuse';
      await disconnect();
      const reconnect = notice.getByRole('button', { name: 'Reconnect' });
      await expect(reconnect).toBeVisible({ timeout: 30000 });
      await panel.screenshot({ path: testInfo.outputPath('disconnected.png') });
      mode = 'pass';
      await reconnect.press('Enter');
      await connected(page);
      await expect(notice).toBeHidden();
      await expect(reader).toContainText('onApprove');
    } finally {
      await app.close();
    }
  });
test('React IDE keeps order details accessible and the pinned approval notice current', async ({
  page,
}, testInfo) => {
  const app = await fixture(
    'react',
    undefined,
    "export default { inspector: { layout: 'ide', language: 'vi', theme: 'dark' } };",
  );
  try {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(app.url);
    await connected(page);
    const inspector = page.locator('devanalyst-inspector');
    const detail = page.getByRole('button', { name: '注文の詳細: 43', exact: true });
    await expect(detail).toBeInViewport();
    await page.evaluate(() => document.fonts.ready);
    // A locator click may scroll the page and hide the overlap. Hit the original center.
    const box = await detail.boundingBox();
    if (!box) throw Error('Missing order action');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#drawer-title')).toHaveText('注文 #43');
    await expect(inspector.locator('#analysis-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '詳細を閉じる' }).click();

    const approval = page.locator('.bulk button');
    await expect(approval).toBeDisabled();
    await approval.click({ modifiers: ['Alt'], force: true });
    const summary = inspector.locator('.selection-overview');
    const notice = summary.getByText('Đang khóa', { exact: true });
    await expect(inspector.locator('#hint .quick-file')).toHaveText('BulkActions.tsx:20:7');
    await expect(inspector.locator('#hint .jsx-verified')).toHaveText('Đã xác minh');
    await expect(summary.locator('li')).toHaveCount(4);
    await expect(summary).toContainText('reviewer');
    await expect(summary).toContainText('App.tsx:82');
    await expect(summary).toContainText('POST /api/react-orders');
    await expect(summary).toContainText('onApprove → approve → execute');
    await expect(notice).toBeVisible();
    await inspector.locator('#panel').screenshot({ path: testInfo.outputPath('approval.png') });
    for (const selected of [true, false]) {
      await page.getByLabel('注文を選択: 42', { exact: true }).setChecked(selected);
      await expect(approval).toBeEnabled({ enabled: selected });
      await expect(notice).toBeVisible({ visible: !selected });
      await expect(summary.getByText('Đang bật', { exact: true })).toBeVisible({
        visible: selected,
      });
      await expect(inspector.locator('#panel')).toContainText('BulkActions');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(notice).toBeInViewport();
    await expect(summary.getByText('POST /api/react-orders', { exact: true })).toBeInViewport();
    await expect
      .poll(() =>
        inspector.locator('#panel').evaluate((node) => node.scrollWidth <= node.clientWidth),
      )
      .toBe(true);
    await inspector
      .locator('#panel')
      .screenshot({ path: testInfo.outputPath('approval-mobile.png') });
    const conditions = summary.locator('.overview-code');
    await expect(conditions).not.toHaveAttribute('open');
    await conditions.locator('summary').press('Enter');
    await expect(conditions).toHaveAttribute('open');
    await expect(conditions).toContainText('selected.length');
    await conditions.locator('summary').press('Space');
    await expect(conditions).not.toHaveAttribute('open');
    await inspector.locator('.ide-tabs [data-icon=business]').click();
    const diagram = inspector.locator('.business-diagram');
    await expect(diagram.locator('[data-kind=api]').first()).toContainText(
      'POST /api/react-orders',
    );
    const viewport = inspector.locator('.business-viewport');
    await expect
      .poll(() => viewport.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      .toBe(true);
    await inspector
      .locator('#panel')
      .screenshot({ path: testInfo.outputPath('flow-approval.png') });
    await expect(inspector.locator('.business-status')).toHaveText('AI: đang tắt');
    await expect(diagram.locator('.business-setup summary')).toHaveText('Chuẩn bị xử lý · 3 bước');
    const gates = diagram.locator('.business-conditions');
    await expect(gates.locator('summary')).toHaveText('Điều kiện · 4');
    await gates.locator('summary').press('Enter');
    await expect(gates.locator('button:visible')).toHaveCount(4);
    await gates.locator('summary').press('Space');
    const apiStep = diagram.locator('[data-kind=api]').first();
    const proof = inspector.locator('.business-proof');
    const separator = inspector.locator('.business-divider');
    const targetLine = proof.locator('.business-code .code-line[data-selected]').first();
    await apiStep.click();
    await expect(targetLine).toContainText('/api/react-orders');
    await expect(targetLine).toBeInViewport();
    await expect(apiStep).toBeInViewport();
    await expect(separator).toHaveAttribute('aria-orientation', 'horizontal');
    await expect
      .poll(() => proof.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      .toBe(true);
    await inspector.locator('#panel').screenshot({ path: testInfo.outputPath('split-mobile.png') });
    const zoomIn = inspector.locator('.business-scale button').nth(2);
    for (let i = 0; i < 3; i++) await zoomIn.click();
    await expect(apiStep).toBeInViewport({ ratio: 0.65 });
    await expect(targetLine).toBeInViewport();
    await inspector.locator('#panel').screenshot({ path: testInfo.outputPath('context-zoom.png') });
    await inspector.locator('.ide-prefs').click();
    await inspector.locator('.inspection-controls select').first().selectOption('en');
    await inspector.locator('.ide-tabs [data-icon=business]').click();
    await expect(inspector.locator('.business-reset')).toHaveText('160%');
    await expect(targetLine).toContainText('/api/react-orders');
    await expect(apiStep).toHaveAttribute('aria-pressed', 'true');
    await expect(apiStep).toBeInViewport({ ratio: 0.65 });
    await inspector
      .locator('#panel')
      .screenshot({ path: testInfo.outputPath('context-language.png') });
    await inspector.locator('.ide-prefs').click();
    await inspector.locator('.inspection-controls select').first().selectOption('vi');
    await inspector.locator('.ide-tabs [data-icon=business]').click();
    await inspector.locator('.business-reset').click();
    await page.setViewportSize({ width: 790, height: 460 });
    await expect(targetLine).toBeInViewport({ ratio: 0.9 });
    await expect(apiStep).toBeInViewport({ ratio: 0.9 });
    await inspector
      .locator('#panel')
      .screenshot({ path: testInfo.outputPath('context-short.png') });
    await page.setViewportSize({ width: 790, height: 320 });
    await expect(targetLine).toBeInViewport({ ratio: 0.9 });
    await expect(apiStep).toBeInViewport({ ratio: 0.9 });
    await inspector
      .locator('#panel')
      .screenshot({ path: testInfo.outputPath('context-minimum.png') });
    await proof.locator('.business-close').click();
    await page.setViewportSize({ width: 1366, height: 768 });
    await inspector.locator('#panel').screenshot({ path: testInfo.outputPath('flow-desktop.png') });
    await inspector.locator('.business-expand').click();
    await apiStep.click();
    await expect(separator).toHaveAttribute('aria-orientation', 'vertical');
    await expect(targetLine).toContainText('/api/react-orders');
    await expect(targetLine).toBeInViewport();
    await expect(apiStep).toBeInViewport();
    await inspector
      .locator('#panel')
      .screenshot({ path: testInfo.outputPath('split-desktop.png') });
    await page.keyboard.press('Escape');
    await expect(proof).toBeHidden();
    await page.keyboard.press('Escape');
    const input = page.getByLabel('注文を検索');
    await input.fill('REDACT_RUNTIME_QUERY');
    await input.click({ modifiers: ['Alt'] });
    await expect(summary).toContainText('query');
    await expect(summary).toContainText('onQueryChange');
    await expect(inspector.locator('#panel')).not.toContainText('REDACT_RUNTIME_QUERY');
    await page.keyboard.press('Escape');
    await input.fill('');
    await page.getByLabel('ステータスで絞り込み').click({ modifiers: ['Alt'] });
    await expect(summary).toContainText('Object.entries(statusLabels)');
    await expect(summary).toContainText('onStatusChange');
    await expect(summary).not.toContainText('onSortChange');
    await inspector.locator('#panel').screenshot({ path: testInfo.outputPath('select.png') });
    await page.keyboard.press('Escape');
    await page
      .locator('table')
      .evaluate((el) =>
        el.dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }),
        ),
      );
    await expect(summary).toHaveAttribute('data-kind', 'table');
    await expect(summary).toContainText('orders');
    await expect(summary).toContainText('filtered.slice');
    await expect(summary).toContainText('query.toLowerCase');
    await inspector.locator('#panel').screenshot({ path: testInfo.outputPath('table.png') });
  } finally {
    await app.close();
  }
});

for (const entry of [
  { framework: 'next' as const, bundler: 'webpack' },
  { framework: 'next' as const, bundler: 'turbopack' },
]) {
  test(`${entry.framework} ${entry.bundler ?? 'Vite'}: real mapping, source analysis and navigation preserve host state`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(150000);
    const app = await fixture(entry.framework, entry.bundler);
    try {
      const failures: string[] = [];
      const analysisFrames: InspectorUpdate[] = [];
      page.on('pageerror', (error) => failures.push(error.message));
      page.on('websocket', (socket) => {
        const url = new URL(socket.url());
        if (!url.pathname.endsWith('/__devanalyst/ws')) return;
        socket.on('framereceived', ({ payload }) => {
          const event = serverEventSchema.safeParse(JSON.parse(payload.toString()));
          if (
            event.success &&
            event.data.type === 'inspector.update' &&
            event.data.payload.lane === 'analysis'
          )
            analysisFrames.push(event.data.payload);
        });
      });
      await page.goto(app.url);
      await connected(page);
      expect(failures).toEqual([]);
      await expect(page.locator('#counter')).toBeVisible({ timeout: 20000 });
      await page.locator('#counter').click();
      await expect(page.locator('#counter')).toContainText('1');
      const analysisStarted = performance.now();
      const mapping = await select(page, '#save');
      expect(mapping?.source?.file).toContain('app/components/InspectorLab.tsx');
      if (mapping?.status !== 'VERIFIED') throw new Error('No mapping');
      expect(mapping.strategy).toBe('compile-time-ref-v1');
      await expect
        .poll(
          () =>
            page.evaluate(
              () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection?.analysis.state,
            ),
          { timeout: 20000 },
        )
        .toBe('READY');
      const selectedAnalysisMs = performance.now() - analysisStarted;
      const inspection = await page.evaluate(
        () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection,
      );
      expect(inspection?.analysis.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            group: 'api',
            confidence: 'VERIFIED',
            evidence: expect.objectContaining({
              code: expect.stringContaining('/api/next-orders'),
            }),
          }),
        ]),
      );
      const findings = page.locator('devanalyst-inspector #panel .finding-sections');
      await expect(findings.locator('[data-origin=ast] [data-group=api]')).toContainText(
        '/api/next-orders',
      );
      await expect(findings.locator('[data-origin=ai]')).toHaveCount(0);
      const structure = page.locator(
        'devanalyst-inspector .inspection-details [data-section=structure]',
      );
      await expect(structure.locator('.tree-root')).toHaveText('InspectorLab');
      await expect(page.locator('devanalyst-inspector .selection-overview')).toContainText(
        '/api/next-orders',
      );
      await page.locator('devanalyst-inspector .ide-tabs [data-icon=business]').click();
      await expect(structure).toBeHidden();
      const business = page.locator('devanalyst-inspector .business-pane');
      await expect(business.locator('.business-diagram [data-kind=api]')).toContainText(
        '/api/next-orders',
        { timeout: 15000 },
      );
      await expect(business.locator('[data-origin=ai]')).toHaveCount(0);
      await expect(business.locator('.business-message')).toContainText('AI is disabled');
      await business.locator('.business-diagram [data-kind=api]').click();
      await expect(business.locator('.business-proof .business-code pre')).toContainText(
        '/api/next-orders',
      );
      await page.keyboard.press('Escape');
      await expect(business.locator('.business-proof')).toBeHidden();
      await expect(business).toBeVisible();
      await expect(business.locator('.business-results')).toHaveAttribute('aria-busy', 'false');
      const batches = analysisFrames.filter(
        (frame) => frame.requestId === inspection?.requestId && frame.items.length > 0,
      );
      expect(batches.length).toBeGreaterThan(1);
      expect(batches.slice(0, -1).map((frame) => frame.state)).toEqual(
        batches.slice(0, -1).map(() => 'ANALYZING'),
      );
      expect(batches.at(-1)?.state).toBe('READY');
      const source = await readFile(join(app.root, mapping.source.file), 'utf8');
      expect(source.split('\n')[(mapping.source.start?.line ?? 0) - 1]).toContain('save');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Turn off analysis', exact: true }).click();
      await expect
        .poll(() =>
          page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().analysisEnabled),
        )
        .toBe(false);
      await expect
        .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
        .toBe('disconnected');
      await expect(page.locator('devanalyst-inspector #panel')).toBeHidden();
      await expect(page.locator('#counter')).toContainText('1');
      await page.getByRole('button', { name: 'Turn on analysis', exact: true }).click();
      await connected(page);
      await writeFile(
        join(app.root, mapping.source.file),
        source.replace(/(>\s*)保存(\s*<\/button\b)/, '$1更新$2'),
      );
      await expect(page.locator('#save')).toHaveText('更新', { timeout: 20000 });
      await expect(page.locator('#counter')).toContainText('1');
      const updated = await select(page, '#save');
      if (updated?.status !== 'VERIFIED') throw new Error('Missing HMR source');
      expect(updated.revision).not.toBe(mapping.revision);
      await page.keyboard.press('Escape');
      const navigationStarted = performance.now();
      await page.getByRole('link', { name: '注文42', exact: true }).click();
      // The development server compiles this route on its first visit.
      await expect(page.locator('#route-action')).toBeVisible({ timeout: 20000 });
      await expect
        .poll(() =>
          page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().serverRoute?.pathname),
        )
        .toBe('/orders/42');
      await select(page, '#route-action');
      await expect
        .poll(
          () =>
            page.evaluate(
              () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection?.analysis.state,
            ),
          { timeout: 20000 },
        )
        .toBe('READY');
      const items = await page.evaluate(
        () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection?.analysis.items ?? [],
      );
      expect(items.some((item) => item.confidence === 'VERIFIED')).toBe(true);
      await expect
        .poll(
          () =>
            page.evaluate(
              () => window.__DEVANALYST_BRIDGE__?.getSnapshot().pageAnalysis?.completed,
            ),
          { timeout: 20000 },
        )
        .toBeGreaterThan(0);
      const navigationAnalysisMs = performance.now() - navigationStarted;
      await page.keyboard.press('Escape');
      await page.locator('#server-heading').click({ modifiers: ['Alt'] });
      await expect
        .poll(() =>
          page.evaluate(
            () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.mapping.status,
          ),
        )
        .toBe('UNKNOWN');
      expect(failures).toEqual([]);
      const timingPath = testInfo.outputPath('framework-timing.json');
      await writeFile(timingPath, JSON.stringify({ selectedAnalysisMs, navigationAnalysisMs }));
      await testInfo.attach('framework-timing', {
        path: timingPath,
        contentType: 'application/json',
      });
      await testInfo.attach('framework-diagnostics', {
        body: JSON.stringify(
          await page.evaluate(() => ({
            status: window.__DEVANALYST_BRIDGE__?.getSnapshot().status,
            completed: window.__DEVANALYST_BRIDGE__?.getSnapshot().pageAnalysis?.completed,
          })),
        ),
        contentType: 'application/json',
      });
    } catch (error) {
      throw new Error(String(error) + '\n' + app.logs(), { cause: error });
    } finally {
      await app.close();
    }
  });
}

for (const bundler of ['webpack', 'turbopack']) {
  test(`next ${bundler}: client children need no directive and server output stays UNKNOWN`, async ({
    page,
  }) => {
    test.setTimeout(150000);
    const app = await fixture('next', bundler);
    try {
      const files = {
        'Shared.tsx': `export function Shared({ id }: { id: string }) {
  return <p id={id}>{id}</p>;
}
`,
        'Panel.tsx': `'use client';
import { useState, type ReactNode } from 'react';
import { Shared } from './Shared';
import { Counter } from './Counter';
export function Panel({ children }: { children: ReactNode }) {
  const [open] = useState(true);
  return <section id="panel-root">{open && <Shared id="client-shared" />}<Counter />{children}</section>;
}
`,
        'Counter.tsx': `import { useState } from 'react';
export function Counter() {
  const [value, setValue] = useState(0);
  return <button id="nested" onClick={() => setValue(value + 1)}>count {value}</button>;
}
`,
        'page.tsx': `import { Panel } from './Panel';
import { Shared } from './Shared';
export default async function BoundaryPage() {
  return <main><h2 id="server-title">server-title</h2><Shared id="server-shared" /><Panel><em id="server-slot">server-slot</em></Panel></main>;
}
`,
      };
      await mkdir(join(app.root, 'app/boundary'));
      for (const [name, code] of Object.entries(files))
        await writeFile(join(app.root, 'app/boundary', name), code);
      // Next discovers a route added while it runs asynchronously.
      await expect
        .poll(async () => (await fetch(app.url + '/boundary')).status, { timeout: 30000 })
        .toBe(200);
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      await page.goto(app.url + '/boundary');
      await connected(page);
      const mapping = async (selector: string, text = selector.slice(1)) => {
        await page.keyboard.press('Escape');
        await page.locator(selector).click({ modifiers: ['Alt'], position: { x: 2, y: 2 } });
        await expect
          .poll(() =>
            page.evaluate(
              () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.text ?? null,
            ),
          )
          .toBe(text);
        return page.evaluate(
          () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.mapping ?? null,
        );
      };
      const shared = await mapping('#client-shared');
      if (shared?.status !== 'VERIFIED') throw new Error('Shared client child is not mapped');
      expect(shared.source.file).toBe('app/boundary/Shared.tsx');
      expect(shared.component?.name).toBe('Shared');
      const nested = await mapping('#nested', 'count 0');
      expect(nested?.source?.file).toBe('app/boundary/Counter.tsx');
      // The same module rendered by a Server Component has no browser instance to map.
      for (const selector of ['#server-shared', '#server-title', '#server-slot'])
        expect((await mapping(selector))?.status, selector).toBe('UNKNOWN');
      await page.keyboard.press('Escape');
      await page.locator('#nested').click();
      await expect(page.locator('#nested')).toHaveText('count 1');
      await writeFile(
        join(app.root, 'app/boundary/Counter.tsx'),
        files['Counter.tsx'].replace('count {value}', 'total {value}'),
      );
      await expect(page.locator('#nested')).toHaveText('total 1', { timeout: 20000 });
      const updated = await mapping('#nested', 'total 1');
      if (updated?.status !== 'VERIFIED' || nested?.status !== 'VERIFIED')
        throw new Error('Missing mapping after HMR');
      expect(updated.revision).not.toBe(nested.revision);
      expect(problems).toEqual([]);
    } catch (error) {
      throw new Error('Client boundary journey failed.\n' + app.logs(), { cause: error });
    } finally {
      await app.close();
    }
  });
}

for (const framework of ['next'] as const) {
  test(`${framework}: invalid configuration disables inspection while the host remains usable`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    const app = await fixture(
      framework,
      'turbopack',
      "export default {analysis:{depth:'invalid'}};",
    );
    try {
      const diagnostic = await (await fetch(app.url + '/__devanalyst/diagnostics')).json();
      expect(diagnostic.state).toBe('failed');
      expect(diagnostic.error).toBe('INVALID_CONFIG');
      await page.goto(app.url);
      await page.locator('#counter').click();
      await expect(page.locator('#counter')).toContainText('1');
      expect(await page.evaluate(() => window.__DEVANALYST_BRIDGE__)).toBeUndefined();
    } finally {
      await app.close();
    }
  });
}

for (const entry of [
  { framework: 'react' as const },
  { framework: 'next' as const, bundler: 'webpack' },
  { framework: 'next' as const, bundler: 'turbopack' },
]) {
  test(`${entry.framework} ${entry.bundler ?? 'Vite'}: commerce filters, role guards, editing, API failures and bulk approval`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(150000);
    const app = await fixture(entry.framework, entry.bundler);
    try {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(app.url);
      await connected(page);
      const endpoint = '/api/' + entry.framework + '-orders';
      await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
      const ready = await page.request.get(app.url + endpoint);
      expect(ready.status()).toBe(200);
      expect(
        (await page.request.post(app.url + endpoint, { data: { action: 'unknown' } })).status(),
      ).toBe(400);
      expect(
        (
          await page.request.post(app.url + endpoint, {
            data: { action: 'update', ids: [42], quantity: 0, priority: false, note: 'invalid' },
          })
        ).status(),
      ).toBe(400);
      expect(
        (
          await page.request.post(app.url + endpoint, {
            data: {
              action: 'update',
              ids: [42],
              quantity: 1,
              priority: false,
              note: 'x'.repeat(9000),
            },
          })
        ).status(),
      ).toBe(413);
      await expect(
        page.getByRole('heading', { name: '注文管理センター', exact: true }),
      ).toBeVisible();
      await expect(page.locator('tbody tr')).toHaveCount(6);
      // Hover names the component that owns each area, not the page that composes them.
      for (const [selector, name] of [
        ['#save', 'InspectorLab'],
        ['.kpi-title', 'StatCard'],
        ['[data-testid="order-row-43"] .customer strong', 'OrderRow'],
        ['.pagination button:last-child', 'Pagination'],
      ] as const) {
        await page.locator(selector).first().hover();
        await expect
          .poll(() =>
            page.evaluate(
              () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().component?.name ?? null,
            ),
          )
          .toBe(name);
        await page.keyboard.press('Escape');
      }
      // A combined condition is listed, and a long handler is told by outcome.
      await page.locator('.bulk').hover({ position: { x: 4, y: 4 } });
      const view = page.locator('devanalyst-inspector .component-view');
      // The Next fixture uses IDE layout. Open the component analysis from its compact preview.
      if (entry.framework === 'next') {
        await expect(view.locator('.quick-summary')).toContainText('選択した注文を承認');
        const bounds = await page.locator('devanalyst-inspector #panel').boundingBox();
        if (!bounds) throw new Error('Missing compact panel');
        await page.mouse.move(bounds.x + 12, bounds.y + 12);
        await view.locator('[data-focus="open:quick:tools"]').click();
        await view.locator('[data-focus="whole-component"]').click();
      }
      await expect(view.locator('[data-section="conditions"] .requirements li')).toHaveText([
        "role === 'reviewer'",
        'selected.length > 0',
        "selected.every((order) => order.status === 'pending')",
        '!busy',
      ]);
      await expect(view.locator('[data-section="summary"]')).toContainText('all 4 conditions');
      const phase = (moment: string) => view.locator(`.phase[data-moment="${moment}"]`);
      await expect(phase('start')).toContainText(/POST \/api\//);
      await expect(phase('after')).toContainText('setOrders(result.orders)');
      await expect(phase('error')).toContainText('setError(');
      await expect(phase('after')).not.toContainText('setBusy');
      // Exercise the same on-demand projections through all three dev servers.
      await expect(view.locator('[data-tool=qa]')).toHaveCount(0);
      await view.locator('[data-tool=controls]').dispatchEvent('click');
      const controls = view.locator('[data-result=controls]');
      await expect(controls).toContainText("role === 'reviewer'");
      await expect(controls).toContainText('selected.length > 0');
      await view.locator('[data-tool="flow"]').dispatchEvent('click');
      const summary = view.locator('[data-result="flow"] .case-summary').first();
      await expect(summary).toContainText('Update the order list');
      await expect(summary).toContainText('Record the error');
      await expect(view.locator('[data-result="flow"]')).not.toContainText('OrderDrawer');
      await view.locator('[data-tool="impact"]').dispatchEvent('click');
      await expect(view.locator('[data-result="impact"]')).toContainText('POST /api/');
      await page.keyboard.press('Escape');
      const approval = page.getByRole('button', { name: '選択した注文を承認', exact: true });
      await expect(approval).toBeDisabled();
      await page.getByLabel('注文を検索', { exact: true }).fill('no-matching-order');
      await expect(page.getByText('該当する注文がありません', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: '絞り込みを解除', exact: true }).click();
      await expect(page.locator('tbody tr')).toHaveCount(6);
      await page.getByRole('button', { name: '次へ →', exact: true }).click();
      await expect(page.getByText('ページ 2 / 6', { exact: true })).toBeVisible();
      await page.getByLabel('ステータスで絞り込み', { exact: true }).selectOption('pending');
      await expect(page.getByTestId('order-row-42')).toBeVisible();
      await page.getByLabel('デモの権限', { exact: true }).selectOption('viewer');
      await page.getByLabel('注文を選択: 42', { exact: true }).check();
      await expect(approval).toBeDisabled();
      await page.getByRole('button', { name: '注文の詳細: 42', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByRole('button', { name: '変更を保存', exact: true })).toBeDisabled();
      await page.getByRole('button', { name: '詳細を閉じる', exact: true }).click();
      await page.getByLabel('デモの権限', { exact: true }).selectOption('reviewer');
      await page.getByRole('button', { name: '注文の詳細: 42', exact: true }).click();
      await page.getByLabel('数量', { exact: true }).fill('3');
      await page.getByLabel('配送メモ', { exact: true }).fill('PRIVATE_FORM_NOTE_FOR_DEMO');
      const saved = page.waitForResponse(
        (response) => response.url().endsWith(endpoint) && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: '変更を保存', exact: true }).click();
      expect((await saved).status()).toBe(200);
      await expect(page.getByRole('dialog')).toBeHidden();
      await expect(page.getByTestId('order-row-42')).toContainText('3 点');
      await page.getByLabel('注文を選択: 42', { exact: true }).check();
      await expect(approval).toBeEnabled();
      const approved = page.waitForResponse(
        (response) => response.url().endsWith(endpoint) && response.request().method() === 'POST',
      );
      await approval.click();
      expect((await approved).status()).toBe(200);
      await expect(page.getByTestId('order-row-42')).toHaveCount(0);
      const conflict = await page.request.post(app.url + endpoint, {
        data: { action: 'approve', ids: [42] },
      });
      expect(conflict.status()).toBe(409);
      await page.getByLabel('APIエラーを再現', { exact: true }).check();
      await page.getByRole('button', { name: '↻ データを同期', exact: true }).click();
      await expect(page.getByRole('alert', { name: 'デモAPIエラー', exact: true })).toContainText(
        'デモデータを読み込めません',
      );
      await page.getByRole('button', { name: '再試行', exact: true }).click();
      await expect(page.getByRole('alert', { name: 'デモAPIエラー', exact: true })).toHaveCount(0);
      await expect(page.getByLabel('APIエラーを再現', { exact: true })).not.toBeChecked();
      await page.getByLabel('ステータスで絞り込み', { exact: true }).selectOption('all');
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: '↓ CSVを出力', exact: true }).click();
      const exported = await download;
      expect(exported.suggestedFilename()).toBe('demo-orders.csv');
      const downloadPath = await exported.path();
      if (!downloadPath) throw Error('No CSV artifact');
      const csv = await readFile(downloadPath, 'utf8');
      expect(csv.split('\n')[0]).toBe('注文番号,顧客,数量,合計金額,ステータス');
      expect(csv.split('\n').length).toBeGreaterThan(2);
      expect(csv).not.toContain('PRIVATE_FORM_NOTE_FOR_DEMO');
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(
        page.getByRole('heading', { name: '注文管理センター', exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      expect(errors).toEqual([]);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.screenshot({ path: testInfo.outputPath('commerce-dashboard.png') });
    } catch (error) {
      throw new Error('Commerce journey failed.\n' + app.logs(), { cause: error });
    } finally {
      await app.close();
    }
  });
}

for (const bundler of ['webpack', 'turbopack']) {
  test(
    'next ' + bundler + ': compact IDE hover scopes the selected client button with AI off',
    async ({ page }) => {
      test.setTimeout(90000);
      const app = await fixture(
        'next',
        bundler,
        "export default {source:{include:['app/**'],fullFile:['app/components/InspectorLab.tsx']}, inspector:{layout:'ide'},ai:{enabled:false}}",
      );
      try {
        await page.goto(app.url);
        await connected(page);
        const card = page.locator('devanalyst-inspector #panel');
        await page.locator('#save').hover({ modifiers: ['Alt'] });
        await expect(card.locator('.quick-summary > .quick-flow')).toContainText(
          'POST /api/next-orders',
          { timeout: 15000 },
        );
        await expect(card.locator('.quick-title')).toContainText('保存');
        await expect(card.locator('.quick-chat')).toBeHidden();
        await page.locator('#counter').hover({ modifiers: ['Alt'] });
        await expect(card.locator('.quick-title')).toContainText('カウント');
        await expect(card.locator('.quick-impact')).toContainText('count > 3');
        await expect(card.locator('.quick-summary')).not.toContainText('/api/next-orders');
        await page.keyboard.press('Escape');
        await select(page, '#save');
        await card.locator('.ide-tabs [data-icon=source]').click();
        const reader = card.locator('.src-reader');
        await expect(reader.locator('pre')).toContainText('<button');
        const whole = reader.locator('.src-whole');
        await whole.press('Enter');
        await expect(whole).toHaveAttribute('aria-pressed', 'true');
        await expect(reader.locator('pre')).toContainText('import { useState }');
        await whole.press('Enter');
        await expect(reader.locator('pre')).not.toContainText('import { useState }');
        await expect(reader.locator('pre')).toContainText('export function InspectorLab');
        // Diagnostics stay closed, and what could not be resolved is a position like any other.
        await expect(card.locator('.technical-info')).not.toHaveAttribute('open');
        await expect(card.locator('.raw-findings')).toBeHidden();
        await reader
          .locator('.src-symbol')
          .filter({ hasText: /^save$/ })
          .press('Enter');
        await reader
          .locator('.src-symbol')
          .filter({ hasText: /^probeOrders$/ })
          .press('Enter');
        await expect(reader.locator('pre')).toContainText('/api/next-orders');
        await reader.locator('.src-nav > button').first().click();
        await expect(reader.locator('pre')).toContainText('function save');
        await card.locator('.src-row[data-kind=api]').first().press('Enter');
        await expect(reader).toHaveAttribute('data-state', 'ready');
        await expect(reader.locator('pre')).toContainText('/api/next-orders');
        await page.keyboard.press('Escape');
      } finally {
        await app.close();
      }
    },
  );
  test(
    'next ' + bundler + ': local source edit with AI disabled preserves JSX indentation',
    async ({ page }) => {
      test.setTimeout(90000);
      const app = await fixture(
        'next',
        bundler,
        "export default {source:{include:['app/**'],editLiterals:true},ai:{enabled:false}}",
      );
      try {
        await page.goto(app.url);
        await connected(page);
        await select(page, '#save');
        const panel = page.locator('devanalyst-inspector #panel');
        await panel.locator('.ide-tabs button').filter({ hasText: 'Source' }).click();
        await panel.locator('button[aria-controls=devanalyst-edit-source]').click();
        const composer = panel.locator('.edit-source');
        const picker = composer.locator('.edit-picker select');
        await expect(picker).toBeVisible({ timeout: 15000 });
        await picker.selectOption({
          label: await picker.locator('option').filter({ hasText: 'Text content' }).innerText(),
        });
        await composer.locator('.literal-value').fill('確認');
        await composer.getByRole('button', { name: 'Review local diff' }).click();
        const tab = page.frameLocator('devanalyst-inspector .edit-dialog iframe');
        await expect(tab.locator('.inline .new')).toContainText('確認');
        await expect(page.locator('#save')).toHaveText('保存');
        await tab.getByRole('button', { name: 'Apply' }).click();
        await expect(page.locator('#save')).toHaveText('確認', { timeout: 20000 });
        await tab.getByRole('button', { name: 'Undo' }).click();
        await expect(page.locator('#save')).toHaveText('保存', { timeout: 20000 });
      } finally {
        await app.close();
      }
    },
  );
  test(
    'next ' + bundler + ': approved source edit updates the selected client element',
    async ({ page, context }) => {
      test.setTimeout(120000);
      const cli = await claudeFixture();
      try {
        const config = {
          ai: {
            enabled: true,
            autoTranslate: false,
            editSource: true,
            permittedPaths: ['app/**'],
            providers: { claude: { enabled: true, executable: cli.executable } },
          },
        };
        const app = await fixture('next', bundler, 'export default ' + JSON.stringify(config));
        await page.goto(app.url);
        await connected(page);
        await select(page, '#save');
        const panel = page.locator('devanalyst-inspector #panel');
        await panel.locator('.ide-tabs button').filter({ hasText: 'Source' }).click();
        await panel.locator('button[aria-controls=devanalyst-edit-source]').click();
        await panel.locator('.edit-source textarea').fill('Change 保存 to 確認');
        await panel.getByRole('button', { name: 'Review diff' }).click();
        const tab = page.frameLocator('devanalyst-inspector .edit-dialog iframe');
        await expect(page.locator('.edit-dialog:modal')).toBeVisible({ timeout: 15000 });
        expect(context.pages()).toHaveLength(1);
        await expect(tab.locator('.inline .new')).toContainText('確認', { timeout: 15000 });
        await expect(page.locator('#save')).toHaveText('保存');
        await tab.getByRole('button', { name: 'Side by side' }).click();
        const input = tab.getByRole('textbox', { name: 'Request further changes' });
        await input.fill('Keep the label and add title');
        await input.press('Enter');
        await expect(tab.locator('#version')).toHaveText('v2', { timeout: 15000 });
        await expect(tab.locator('.split .new').filter({ hasText: 'title=' })).toContainText(
          'title="確定"',
        );
        await expect(tab.locator('.split .old').filter({ hasText: '保存' })).toContainText('保存');
        await expect(page.locator('#save')).toHaveText('保存');
        await tab.getByRole('button', { name: 'Apply' }).click();
        await expect(tab.locator('h1')).toHaveText('File updated');
        await expect(page.locator('#save')).toHaveText('確認', { timeout: 20000 });
        await expect(page.locator('#save')).toHaveAttribute('title', '確定');
        await tab.getByRole('button', { name: 'Undo' }).click();
        await expect(tab.locator('h1')).toHaveText('Change undone');
        await expect(page.locator('#save')).toHaveText('保存', { timeout: 20000 });
        expect(context.pages()).toHaveLength(1);
        await app.close();
      } finally {
        await rm(cli.root, { recursive: true, force: true });
      }
    },
  );
}

test('react Vite: Inspector Lab probes refresh at three, disables at four and hides at five', async ({
  page,
}) => {
  const app = await fixture('react');
  await page.goto(app.url);
  await connected(page);
  const counter = page.locator('#counter');
  for (let i = 0; i < 3; i++) await counter.click();
  const save = page.locator('#save');
  await expect(save).toBeEnabled();
  const probe = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/react-orders'),
  );
  await save.click();
  expect((await probe).postDataJSON()).toEqual({ action: 'refresh' });
  await counter.click();
  await expect(save).toBeDisabled();
  await counter.click();
  await expect(save).toHaveCount(0);
});

test('react Vite: selected call sites agree across Source and Business after parent HMR and restart', async ({
  page,
}) => {
  test.setTimeout(90000);
  const config = "export default {inspector:{layout:'ide'},ai:{enabled:false}}";
  const app = await fixture('react', undefined, config);
  const parent = (path: string) => `import {Action} from './Action';
  export default function App(){
    function first(){return fetch('/left')}
    function second(){return fetch('${path}')}
    return <main><Action id="first" go={first}/><Action id="second" go={second}/></main>
  }`;
  const child =
    'export function Action({id,go:run}){return <button id={id} onClick={run}>{id}</button>}';
  const setup = async (root: string, url: string, path: string) => {
    await writeFile(join(root, 'src/Action.tsx'), child);
    await writeFile(join(root, 'src/App.tsx'), parent(path));
    await page.goto(url);
    await connected(page);
  };
  const verify = async (id: string, yes: string, no: string) => {
    await select(page, '#' + id);
    const card = page.locator('devanalyst-inspector #panel');
    await card.locator('.ide-tabs [data-icon=source]').click();
    const evidence = card.locator('.action-evidence');
    await expect(evidence).toContainText(yes, { timeout: 15000 });
    await expect(evidence).toContainText('src/App.tsx');
    await expect(evidence).toContainText('src/Action.tsx');
    await expect(evidence).not.toContainText(no);
    const reader = card.locator('.src-reader');
    await reader.locator('.src-symbol').filter({ hasText: /^run$/ }).press('Enter');
    await expect(reader.locator('pre')).toContainText('go={');
    await reader.locator('.src-symbol').first().press('Enter');
    await expect(reader.locator('pre')).toContainText(yes);
    await expect(reader.locator('pre')).not.toContainText(no);
    await card.locator('.ide-tabs [data-icon=business]').click();
    await expect(card.locator('.business-diagram')).toContainText(yes);
    await expect(card.locator('.business-diagram')).not.toContainText(no);
    await page.keyboard.press('Escape');
  };
  await setup(app.root, app.url, '/right');
  await verify('first', '/left', '/right');
  await verify('second', '/right', '/left');
  await select(page, '#second');
  const business = page.locator('devanalyst-inspector .business-pane');
  await page.locator('devanalyst-inspector .ide-tabs [data-icon=business]').click();
  const api = business.locator('.business-step[data-kind=api]');
  const proof = business.locator('.business-proof');
  await api.click();
  await expect(proof).toContainText('/right');
  await business.locator('.business-scale button').nth(2).click();
  const request = () =>
    page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection?.requestId);
  const before = await request();
  await writeFile(
    join(app.root, 'src/App.tsx'),
    parent('/right').replace("fetch('/right')}", "fetch('/right'); /* refreshed handler */}"),
  );
  await expect.poll(request, { timeout: 15000 }).not.toBe(before);
  await expect(proof.locator('pre').first()).toContainText('refreshed handler', { timeout: 15000 });
  await expect(proof.locator('pre').first()).toContainText('/right');
  await expect(business.locator('.business-reset')).toHaveText('120%');
  await expect(api).toHaveAttribute('aria-pressed', 'true');
  await writeFile(join(app.root, 'src/App.tsx'), parent('/other'));
  await expect(api).toContainText('/other', { timeout: 15000 });
  await expect(proof).toBeHidden();
  await expect(business).not.toContainText('/right');
  await page.keyboard.press('Escape');
  await writeFile(
    join(app.root, 'src/App.tsx'),
    parent('/updated').replace('id="second"', 'id="updated"'),
  );
  await verify('updated', '/updated', '/right');
  await app.close();
  const fresh = await fixture('react', undefined, config);
  await setup(fresh.root, fresh.url, '/updated');
  await verify('second', '/updated', '/right');
  await writeFile(
    join(fresh.root, 'src/App.tsx'),
    parent('/updated')
      .replace('<main>', '<main>{Boolean(first)&&<>')
      .replace('</main>', '</>}</main>')
      .replace('id="second"', 'id="grouped"'),
  );
  await verify('grouped', '/updated', '/left');
  await writeFile(
    join(fresh.root, 'src/App.tsx'),
    parent('/updated')
      .replace('<Action id="first" go={first}/>', '{false && <Action id="first" go={first}/>}')
      .replace('id="second"', 'id="conditional"'),
  );
  await select(page, '#conditional');
  // HMR starts a new analysis. Wait for its stable source links before choosing one.
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection?.analysis.state,
        ),
      { timeout: 15000 },
    )
    .toBe('READY');
  const card = page.locator('devanalyst-inspector #panel');
  for (const tab of ['source', 'business']) {
    await card.locator('.ide-tabs [data-icon=' + tab + ']').click();
    const section = card.locator(tab === 'source' ? '.action-evidence' : '.business-flow');
    await expect(section).toContainText('UNKNOWN');
    await expect(section).not.toContainText(/\/(left|updated)/);
    if (tab === 'source') {
      const reader = card.locator('.src-reader');
      const candidate = reader.getByRole('link', { name: / · run$/ });
      await expect(candidate).toHaveCSS('text-decoration-style', 'double');
      await candidate.press('Enter');
      await expect(reader.locator('pre')).toContainText('<button');
      const choices = reader.locator('.src-choices button').filter({ hasText: 'INFERRED · run' });
      await expect(choices).toHaveCount(2);
      await choices.last().press('Enter');
      await expect(reader.locator('pre')).toContainText('go={second}');
    }
  }
});

test('react Vite: one shared button shows the request of its own handler and why an address is uncertain', async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide'},ai:{enabled:false}}",
    false,
    async (root) => {
      const write = (name: string, code: string) => writeFile(join(root, 'src', name), code);
      await write(
        'http.ts',
        `import axios from 'axios';
export const orders = axios.create({baseURL:'/api'});
orders.interceptors.request.use((config) => {
  config.url = '/v2' + config.url;
  return config;
});
export const reports = axios.create({baseURL:import.meta.env.VITE_REPORTS});
`,
      );
      await write(
        'use-orders.ts',
        `import {orders} from './http';
export function useOrders(){
  const approve = (id:string) => orders.post('/orders/' + id + '/approve');
  return {approve};
}
`,
      );
      await write(
        'Action.tsx',
        'export function Action({id,go:run}){return <button id={id} onClick={run}>{id}</button>}',
      );
      await write(
        'App.tsx',
        `import {Action} from './Action';
import {reports} from './http';
import {useOrders} from './use-orders';
export default function App(){
  const {approve} = useOrders();
  function save(){return fetch('/api/drafts',{method:'POST'})}
  function report(){return reports.get('/daily')}
  async function refresh(){await Promise.all([fetch('/api/orders'),fetch('/api/customers')])}
  return <main>
    <Action id="save" go={save}/>
    <Action id="report" go={report}/>
    <Action id="refresh" go={refresh}/>
    <Action id="approve" go={() => approve('A-1')}/>
  </main>
}`,
      );
      await writeFile(join(root, '.env.development'), 'VITE_REPORTS=/reports\n');
    },
  );
  const sent: string[] = [];
  await page.route(/\/(api|reports)\//, async (route) => {
    const request = route.request();
    sent.push(request.method() + ' ' + new URL(request.url()).pathname);
    await route.fulfill({ status: 201, json: {} });
  });
  await page.goto(app.url);
  await connected(page);
  const panel = page.locator('devanalyst-inspector #panel');
  const steps = panel.locator('.business-step[data-kind=api]');
  const trace = panel.locator('.business-proof .request-trace');
  const status = panel.locator('.business-proof .request-status');
  const inspect = async (id: string) => {
    await select(page, '#' + id);
    await panel.locator('.ide-tabs [data-icon=business]').click();
    await expect(steps.first()).toBeVisible({ timeout: 15000 });
    await steps.first().click();
    await expect(status).toBeInViewport();
  };
  /** The page itself decides what the shown address is worth. */
  const press = async (id: string, expected: string[]) => {
    sent.length = 0;
    await page.keyboard.press('Escape');
    await page.locator('#' + id).click();
    await expect.poll(() => [...sent].sort()).toEqual(expected);
  };

  await inspect('save');
  await expect(steps).toHaveCount(1);
  await expect(steps).toContainText('POST /api/drafts');
  await expect(status).toHaveAttribute('data-certainty', 'verified');
  await expect(trace.locator('.request-observed')).toContainText(/.+ · \d/);
  await expect(trace.locator('li')).toHaveCount(0);
  await expect(panel).not.toContainText('/daily');
  await press('save', ['POST /api/drafts']);

  await inspect('report');
  await expect(steps).toHaveCount(1);
  await expect(steps).toContainText('INFERRED');
  await expect(steps).toContainText('/daily');
  await expect(status).toHaveAttribute('data-certainty', 'inferred');
  await expect(trace.locator('li[data-note=environment]')).toContainText('src/http.ts:7:');
  // Values of environment variables stay out of the panel.
  await expect(panel).not.toContainText('/reports');
  await expect(panel).not.toContainText('/api/drafts');
  await press('report', ['GET /reports/daily']);

  await inspect('refresh');
  await expect(steps).toHaveCount(2);
  await expect(steps.first()).toContainText('GET /api/orders');
  await expect(steps.last()).toContainText('GET /api/customers');
  for (const step of await steps.all())
    await expect(step).toContainText('Starts together with 1 other request');
  await press('refresh', ['GET /api/customers', 'GET /api/orders']);

  await inspect('approve');
  await expect(steps).toHaveCount(1);
  await expect(steps).toContainText('UNKNOWN');
  await expect(status).toHaveAttribute('data-certainty', 'unknown');
  await expect(trace).toContainText('approve');
  const rewrite = trace.locator('li[data-note=rewrite]');
  await expect(rewrite).toContainText('src/http.ts:');
  // An HTTP 201 is not evidence about stored data, and the panel never says so.
  await expect(trace).not.toContainText(/201|saved|stored/i);
  await panel.locator('.ide-tabs [data-icon=source]').click();
  const evidence = panel.locator('.action-evidence');
  await expect(evidence).toContainText('UNKNOWN');
  await evidence.getByText('An interceptor changes the address').click();
  await expect(panel.locator('.src-reader pre')).toContainText("config.url = '/v2' + config.url");
  await press('approve', ['POST /api/v2/orders/A-1/approve']);
});

test('react Vite: approval guards, selected row and renamed Lab counter remain source scoped', async ({
  page,
}) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide'},ai:{enabled:false}}",
  );
  const lab = join(app.root, 'src/components/InspectorLab.tsx');
  await writeFile(lab, (await readFile(lab, 'utf8')).replaceAll(/\bcount\b/g, 'attempts'));
  await page.goto(app.url);
  await connected(page);
  const card = page.locator('devanalyst-inspector #panel');
  const source = card.locator('.action-evidence');
  const inspect = async (selector: string) => {
    await select(page, selector);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await expect(source).toBeVisible({ timeout: 12000 });
  };
  await inspect('#save');
  await expect(source).toContainText('attempts < 5');
  await expect(source.locator('.src-whole')).toBeHidden();
  await expect(source).toContainText('attempts > 3');
  await expect(source).toContainText("action: 'refresh'");
  await expect(source).not.toContainText('saveOrder');
  await page.keyboard.press('Escape');
  await inspect('[data-testid="order-row-42"] button.order-number');
  await expect(source).toContainText('setEditing(order)');
  await expect(source).toContainText('OrderDrawer');
  await expect(source).not.toContainText(/POST|setEditing\(42\)/);
  await page.keyboard.press('Escape');
  await page.getByLabel('ステータスで絞り込み', { exact: true }).selectOption('pending');
  await page.getByLabel('注文を選択: 42', { exact: true }).check();
  await inspect('.bulk button');
  for (const text of [
    'onApprove',
    'approve',
    'execute',
    'saveOrder',
    "role === 'reviewer'",
    'selected.length > 0',
    "order.status === 'pending'",
    '!busy',
    "command.action !== 'refresh'",
    'POST /api/react-orders',
  ])
    await expect(source).toContainText(text);
  await expect(source).not.toContainText('probeOrders');
  const reader = source.locator('.src-reader');
  await expect(reader.locator('pre')).toContainText('disabled={!canApprove}');
  const link = (name: string) => reader.locator('.src-symbol').filter({ hasText: name }).first();
  const back = reader.locator('.src-nav > button').first();
  const forward = reader.locator('.src-nav > button').nth(1);
  const pre = reader.locator('pre');
  await expect(back).toBeDisabled();
  const symbol = link('canApprove');
  await expect(symbol).toBeVisible({ timeout: 15000 });
  const bounds = await symbol.boundingBox();
  if (!bounds) throw new Error('Missing source token');
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(bounds.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 2, y, { steps: 8 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toContain('canApprov');
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
  await expect(back).toBeDisabled();
  await expect(symbol).toHaveAttribute('tabindex', '0');
  await link('canApprove').press('Enter');
  await expect(pre).toHaveText('canApprove={canApprove}');
  await link('canApprove').click();
  await expect(pre).toContainText('const canApprove');
  await reader.locator('.src-nav nav button').first().click();
  await expect(link('canApprove')).toBeFocused();
  await link('onApprove').click();
  await expect(pre).toHaveText('onApprove={approve}');
  await expect(forward).toBeDisabled();
  await link('approve').click();
  await expect(pre).toContainText('function approve');
  await link('execute').press('Enter');
  await expect(pre).toContainText('function execute');
  await pre.press('Control+f');
  const search = reader.locator('.src-search input');
  await expect(search).toBeFocused();
  await search.fill('setError(');
  await expect(reader.locator('output')).toHaveText('1 / 2');
  await search.press('Enter');
  await expect(reader.locator('output')).toHaveText('2 / 2');
  await expect(reader.locator('.src-hit')).not.toHaveCount(0);
  await search.press('Shift+Enter');
  await expect(reader.locator('output')).toHaveText('1 / 2');
  await search.fill('not-in-this-snippet');
  await expect(reader.locator('output')).toHaveText('0 / 0');
  await search.press('Escape');
  await expect(search).toBeHidden();
  await expect(card).toBeVisible();
  await link('saveOrder').focus();
  const offset = await pre.evaluate((el) => {
    el.scrollTop = 54;
    return el.scrollTop;
  });
  expect(offset).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  await expect(pre).toContainText('/api/react-orders');
  await expect(reader.locator('.src-path')).toContainText('orders.ts');
  await back.click();
  await expect(link('saveOrder')).toBeFocused();
  await expect.poll(() => pre.evaluate((el) => el.scrollTop)).toBe(offset);
  await back.click();
  await expect(link('execute')).toBeFocused();
  await forward.click();
  await expect(pre).toContainText('function execute');
  await card.locator('.ide-tabs [data-icon=business]').click();
  await card.locator('.ide-tabs [data-icon=source]').click();
  await expect(pre).toContainText('function execute');
  await forward.click();
  await expect(pre).toContainText('/api/react-orders');
  await source.locator('.src-row[data-kind=hop]').first().click();
  await expect(pre).toHaveText('onApprove={approve}');
  const locked = source.locator('.src-row[data-kind=disabled]');
  await expect(locked).toHaveCount(4);
  await expect(locked.first()).toBeInViewport();
  await locked.first().press('Enter');
  await expect(reader.locator('[data-selected]').first()).toContainText("role === 'reviewer'");
  await expect(reader.locator('pre')).toContainText("order.status === 'pending'");
  await expect(reader.locator('.src-path')).toContainText('App.tsx');
  await reader.locator('.src-wrap').click();
  await expect(reader.locator('pre')).toHaveCSS('white-space', 'pre');
  await reader.locator('.src-focus').click();
  await expect(source.locator('.src-index')).toBeHidden();
  await reader.locator('.src-focus').press('Enter');
  await expect(locked.first()).toBeFocused();
  await card.locator('.ide-top [data-icon=maximize]').click();
  const handle = source.getByRole('separator');
  await expect(handle).toHaveAttribute('aria-orientation', 'vertical');
  const width = () => source.locator('.src-index').evaluate((el) => el.clientWidth);
  const initial = await width();
  await handle.press('ArrowRight');
  expect(await width()).toBeGreaterThan(initial);
  const box = await handle.boundingBox();
  if (!box) throw new Error('Missing source divider');
  await page.mouse.move(box.x + 5, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x - 90, box.y + 10);
  await page.mouse.up();
  expect(await width()).toBeLessThan(initial);
  await expect(locked.first()).toHaveAttribute('aria-pressed', 'true');
  await card.locator('.ide-top [data-icon=restore]').click();
  await expect(handle).toBeHidden();
  await source.locator('.src-row[data-kind=api]').first().click();
  await expect(reader.locator('pre')).toContainText('/api/react-orders');
  await expect(reader.locator('.src-path')).toContainText('orders.ts');
  await expect(page.getByLabel('注文を選択: 42', { exact: true })).toBeChecked();
});

// Real inference is opt-in and stays outside the offline regression suite.
if (process.env['DEVANALYST_LIVE_NEXT_CODEX'] === '1')
  registerNextCodex((bundler, config) => fixture('next', bundler, config));

test('react Vite: IDE source history expires on parent HMR in both foreground and background', async ({
  page,
}) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide'},ai:{enabled:false}}",
  );
  const parent = (n: number) => `import {Action} from './Action';
export default function App(){
 function send(){return fetch('/endpoint-${n}')}
 return <main><Action run={send}/></main>
}`;
  await writeFile(
    join(app.root, 'src/Action.tsx'),
    "export function Action({run}){return <button title='🧾 保存 run' id='navigate' onClick={run}>Go</button>}",
  );
  await writeFile(join(app.root, 'src/App.tsx'), parent(0));
  await page.goto(app.url);
  await connected(page);
  await select(page, '#navigate');
  const card = page.locator('devanalyst-inspector #panel'),
    reader = card.locator('.src-reader');
  const tab = (key: string) => card.locator('.ide-tabs [data-icon=' + key + ']').click();
  await tab('source');
  for (let n = 0; n < 2; n++) {
    const link = reader.locator('.src-symbol').filter({ hasText: /^run$/ });
    await expect(link).toHaveCount(1, { timeout: 15000 });
    await expect(reader.locator('.src-nav > button').first()).toBeDisabled();
    await reader.locator('.src-nav [data-icon=definitions]').click();
    await reader.locator('.src-choices button').filter({ hasText: 'run' }).press('Enter');
    await expect(reader.locator('pre')).toHaveText('run={send}');
    await reader.locator('.src-symbol').press('Enter');
    await expect(reader.locator('pre')).toContainText('/endpoint-' + n);
    if (n === 1) await tab('business');
    await writeFile(join(app.root, 'src/App.tsx'), parent(n + 1));
    await expect(reader.locator('pre').filter({ hasText: '/endpoint-' + n })).toHaveCount(0, {
      timeout: 15000,
    });
    if (n === 1) await tab('source');
    await expect(card.locator('.src-index')).toContainText('/endpoint-' + (n + 1), {
      timeout: 15000,
    });
    await expect(reader.locator('pre')).toContainText('<button');
    await expect(reader.locator('.src-nav > button').first()).toBeDisabled();
  }
});

test('react Vite: IDE full file opens only on explicit action, keeps the line and clears on tab change', async ({
  page,
}) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {source:{fullFile:['src/components/InspectorLab.tsx']},inspector:{layout:'ide'},ai:{enabled:false}}",
  );
  const lab = join(app.root, 'src/components/InspectorLab.tsx');
  await writeFile(
    lab,
    (await readFile(lab, 'utf8')) +
      '\n' +
      ('// 注文🍀' + 'x'.repeat(28) + '\n').repeat(2400) +
      '// endOfLab\n',
  );
  await page.goto(app.url);
  await connected(page);
  await select(page, '#save');
  const card = page.locator('devanalyst-inspector #panel');
  const source = card.locator('.ide-tabs [data-icon=source]');
  await source.click();
  const reader = card.locator('.src-reader'),
    whole = reader.locator('.src-whole'),
    pre = reader.locator('pre');
  await expect(whole).toBeVisible({ timeout: 12000 });
  const selected = pre.locator('[data-selected]').first();
  const line = await selected.getAttribute('data-line');
  await whole.evaluate((el) => {
    if (el instanceof HTMLButtonElement) el.click();
  });
  await expect(whole).toHaveAttribute('aria-pressed', 'false');
  await expect(pre).not.toContainText('endOfLab');
  await whole.click();
  await expect(whole).toHaveAttribute('aria-pressed', 'true');
  await expect(pre).toContainText('endOfLab');
  for (const offset of [-2, -1, 1, 2])
    await expect(pre.locator('[data-line="' + (Number(line) + offset) + '"]')).toHaveCount(1);
  expect(await pre.locator('.code-line').count()).toBeLessThanOrEqual(2000);
  await expect(selected.locator('.src-symbol').filter({ hasText: /^save$/ })).toHaveCount(1);
  await expect(selected).toHaveAttribute('data-line', String(line));
  await pre.press('Control+f');
  await reader.locator('.src-search input').fill('endOfLab');
  await expect(reader.locator('.src-search output')).toHaveText('1 / 1');
  await whole.click();
  await expect(pre).not.toContainText('endOfLab');
  await expect(selected).toHaveAttribute('data-line', String(line));
  await expect(reader.locator('.src-search output')).toHaveText('0 / 0');
  await whole.click();
  await expect(whole).toHaveAttribute('aria-pressed', 'true');
  await card.locator('.ide-tabs [data-icon=business]').click();
  await source.click();
  await expect(pre).not.toContainText('endOfLab');
});

test('react Vite: IDE source shows the whole component and moves within it', async ({ page }) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide'},ai:{enabled:false}}",
  );
  const steps: string[] = [];
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      const group = /"group":"(\w+)"/.exec(String(payload))?.[1];
      if (group) steps.push(group);
    }),
  );
  await page.goto(app.url);
  await connected(page);
  const card = page.locator('devanalyst-inspector #panel');
  const tab = (key: string) => card.locator('.ide-tabs [data-icon=' + key + ']').click();
  const reader = card.locator('.src-reader'),
    pre = reader.locator('pre'),
    marked = pre.locator('[data-selected]');
  // A static element has no related action, so its component is the only context.
  await select(page, 'h1');
  expect(steps).toEqual([]);
  await tab('source');
  await expect(pre).toContainText('export function PageHeading');
  await expect(pre).toContainText('exportOrders(orders)');
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText('</h1>');
  await expect(marked).toBeInViewport();
  await expect(card.locator('.edit-source')).toBeHidden();
  expect(steps).toEqual(['component']);
  await page.keyboard.press('Escape');

  steps.length = 0;
  await select(page, '#save');
  await tab('source');
  await expect(pre).toContainText('export function InspectorLab');
  await expect(marked).toHaveCount(3);
  await card.locator('.src-row[data-kind=visible]').first().click();
  await expect(marked).toContainText('count < 5');
  await expect(pre).toContainText('export function InspectorLab');
  await card.locator('.src-row[data-kind=hop]').first().click();
  await expect(marked.first()).toContainText('function save');
  // Everything above was already on screen. Only another file needs a request.
  expect(steps).toEqual(['component']);
  await card.locator('.src-row[data-kind=api]').first().click();
  await expect(reader.locator('.src-path')).toContainText('orders.ts');
  await expect(pre).not.toContainText('export function InspectorLab');
  await reader.locator('.src-nav > button').first().click();
  await expect(marked.first()).toContainText('function save');
  await expect(pre).toContainText('export function InspectorLab');
  expect(steps).toEqual(['component', 'effect']);
  await page.keyboard.press('Escape');

  // Literal option values keep the filter form out. Its clean title is still readable.
  await select(page, '.toolbar-title h2');
  await tab('source');
  await expect(reader.locator('.src-message')).not.toBeEmpty();
  await expect(pre).toContainText('toolbar-title');
  await expect(pre).not.toContainText(/<option|export function/);
});

test('React playground: every page, lazy route and order workflow works', async ({ page }) => {
  test.setTimeout(60000);
  const app = await fixture('react', undefined, 'export default {ai:{enabled:false}}', true);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const nav = page.getByRole('navigation', { name: 'ワークスペース内の移動' });
  const visit = async (link: string, heading: string) => {
    await nav.getByRole('link', { name: link }).click();
    await expect(page.locator('h1')).toHaveText(heading);
  };
  await page.goto(app.url);
  await expect(page.locator('h1')).toHaveText('ダッシュボード');
  await expect(page.locator('.queue-item')).toHaveCount(5);

  await visit('注文', '注文管理センター');
  const row = page.getByTestId('order-row-42');
  const approve = page.getByRole('button', { name: '選択した注文を承認' });
  await expect(approve).toBeDisabled();
  await page.getByLabel('注文を選択: 42').check();
  await approve.click();
  await expect(row.locator('.status')).toHaveText('承認済み');
  await expect(page.locator('.toast')).toContainText('1件の注文を承認しました。');
  await page.getByLabel('注文を検索').fill('該当なし');
  await page.getByRole('button', { name: '絞り込みを解除' }).click();
  await page.getByLabel('注文を選択: 45').check();
  await page.getByRole('button', { name: 'キャンセル', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '注文をキャンセル' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('order-row-45').locator('.status')).toHaveText('キャンセル済み');

  await page.goto(app.url + '/orders/47');
  await page.getByLabel('数量').fill('0');
  await expect(page.getByRole('button', { name: '変更を保存' })).toBeDisabled();
  await page.getByLabel('数量').fill('3');
  await page.getByRole('button', { name: '変更を保存' }).click();
  await expect(page.locator('h1')).toHaveText('注文管理センター');
  await expect(page.getByTestId('order-row-47')).toContainText('3 点');

  await visit('顧客', '顧客');
  await page.getByRole('link', { name: '青空ストア' }).click();
  await expect(page.getByRole('table', { name: '顧客の注文履歴' }).locator('tbody tr')).toHaveCount(
    6,
  );
  await page.goBack();
  await expect(page.locator('h1')).toHaveText('顧客');

  await visit('在庫', '在庫');
  const product = page.getByTestId('product-p-03');
  await product.getByRole('button', { name: '在庫を補充' }).click();
  await dialog.getByRole('button', { name: '補充する' }).click();
  await expect(product).toContainText('在庫 10 / 40');

  await visit('設定', '設定');
  await page.getByLabel('デモの権限').selectOption('viewer');
  await expect(page.getByRole('button', { name: 'デモをリセット' })).toBeDisabled();
  await page.getByRole('switch', { name: 'APIエラーを再現' }).click();
  await visit('ダッシュボード', 'ダッシュボード');
  await page.getByRole('button', { name: 'データを同期' }).click();
  await expect(page.getByRole('alert', { name: 'デモAPIエラー' })).toContainText('503');

  await visit('検証ラボ', '検証ラボ');
  await expect(page.locator('[data-pattern]')).toHaveCount(7);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    '/',
    '/orders',
    '/orders/47',
    '/customers',
    '/inventory',
    '/settings',
    '/lab',
  ]) {
    await page.goto(app.url + path);
    await expect(page.locator('h1')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      path,
    ).toBeLessThanOrEqual(0);
  }
  await page.goto(app.url + '/missing');
  await expect(page.getByText('ページが見つかりません').last()).toBeVisible();
  expect(errors).toEqual([]);
});

test('Unit Test retries a failed Claude request only on explicit approval', async ({ page }) => {
  test.setTimeout(90000);
  const cli = await claudeFixture({ mode: 'overload-once', delay: 500 });
  let app: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    app = await fixture(
      'react',
      undefined,
      'export default ' +
        JSON.stringify({
          inspector: { layout: 'ide', language: 'vi', theme: 'dark' },
          ai: {
            enabled: true,
            autoTranslate: false,
            generateTests: true,
            permittedPaths: ['src/**'],
            providers: { claude: { enabled: true, executable: cli.executable } },
          },
        }),
      true,
    );
    await page.goto(app.url);
    await connected(page);
    await select(page, '.cards .kpi:nth-child(4) .kpi-value');
    const { review, draft, main, options, field } = await openUnit(page, 'activeRevenue');
    await field('R3').fill('50');
    await review.getByRole('button', { name: 'Chi tiết ca R3' }).click();
    const note = review.getByRole('textbox', { name: 'R3 ghi chú' });
    await note.fill('local only note');
    await options.click();
    await review.getByRole('checkbox', { name: /Nhờ AI đặt tên ca/ }).check();
    await main.click();
    await expect(main).toHaveText('Gửi AI và tạo test', { timeout: 15000 });
    const exact = await draft.locator('pre').textContent();
    const calls = async () =>
      (await cli.calls()).flatMap((c) => (c.input?.includes('"unitTests"') ? [c.input] : []));
    expect(await calls()).toEqual([]);
    await main.click();
    await expect(draft.getByRole('alert')).toContainText('Chưa kết nối được với Claude', {
      timeout: 20000,
    });
    await expect(draft).not.toContainText('AI_PROVIDER_UNAVAILABLE');
    await expect(main).toHaveText('Thử lại');
    await expect(main).toBeFocused();
    await expect(main).toBeInViewport();
    await expect(review.getByRole('button', { name: 'Xem lại dữ liệu' })).toBeVisible();
    expect(await calls()).toEqual([exact]);
    await main.press('Enter');
    await expect(draft.locator('pre.source-code')).toContainText('.toBe(50)', { timeout: 20000 });
    expect(await calls()).toEqual([exact, exact]);
    await review.getByRole('button', { name: 'Quay lại sửa' }).click();
    await expect(note).toHaveValue('local only note');
  } finally {
    await app?.close();
    await rm(cli.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
});

test('Unit Test previews the exact AI payload and copies the confirmed expectation', async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  const cli = await claudeFixture({ delay: 1500 });
  let app: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    app = await fixture(
      'react',
      undefined,
      'export default ' +
        JSON.stringify({
          inspector: { layout: 'ide', language: 'en' },
          ai: {
            enabled: true,
            autoTranslate: false,
            generateTests: true,
            permittedPaths: ['src/**'],
            providers: { claude: { enabled: true, executable: cli.executable } },
          },
        }),
      true,
    );
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(app.url);
    await connected(page);
    await select(page, '.cards .kpi:nth-child(4) .kpi-value');
    const { panel, review, draft, main, status, options, field } = await openUnit(
      page,
      'activeRevenue',
    );
    await expect(review.locator('[data-case=R3] tbody tr')).toHaveCount(3);
    await field('R3').fill('50');
    await review.getByRole('button', { name: 'Details of case R3' }).click();
    await review.getByRole('textbox', { name: 'R3 note' }).fill('private PM note');
    await options.click();
    const naming = review.getByRole('checkbox', { name: /Let AI name the cases/ });
    await naming.check();
    const hostScroll = await page.evaluate(() => window.scrollY);
    const calls = async () => (await cli.calls()).filter((c) => c.input?.includes('"unitTests"'));
    await expect(main).toBeInViewport({ ratio: 0.95 });
    await main.press('Enter');
    const payload = draft.locator('pre');
    await expect(payload).toContainText('function activeRevenue', { timeout: 15000 });
    await expect(payload).toContainText('"expected":50');
    await expect(payload).not.toContainText('private PM note');
    await expect(payload).not.toContainText('function countByStatus');
    await expect(payload).toBeInViewport();
    const exact = await payload.textContent();
    expect(await calls()).toHaveLength(0);
    await expect(main).toHaveText('Send to AI and create test');
    await expect(main).toBeInViewport({ ratio: 0.95 });
    await expect(main).toBeFocused();
    await main.press('Enter');
    await expect(review).toHaveAttribute('data-stage', 'work');
    await expect(review.getByRole('timer')).toContainText(/Waiting [1-9]/);
    await expect(review.getByRole('button', { name: 'Cancel' })).toBeInViewport();
    const code = draft.locator('pre.source-code');
    await expect(code).toBeVisible({ timeout: 20000 });
    await expect(code).toBeInViewport({ ratio: 0.8 });
    await expect(code.locator('.tok-function').first()).toHaveText('describe');
    await expect(review.getByRole('timer')).toHaveCount(0);
    await expect(draft.getByRole('button', { name: 'Copy code' })).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(hostScroll);
    expect((await calls()).map((c) => c.input)).toEqual([exact]);
    await expect(code).toContainText('activeRevenue as subject');
    await expect(code).toContainText('.toBe(50)');
    // Without permission the code can only be copied.
    await expect(status).toContainText('Nothing was written to the project.');
    await expect(main).toBeHidden();
    await expect(review.locator('iframe')).toHaveCount(0);
    await draft.getByRole('button', { name: /R3 · L/ }).click();
    await expect(code.locator('[data-assertion=R3]')).toBeInViewport();
    const selection = () => page.evaluate(() => window.getSelection()?.toString());
    expect(await selection()).toContain('.toBe(50)');
    await code.press('ControlOrMeta+a');
    expect(await selection()).toBe(await code.textContent());
    await draft.getByRole('button', { name: 'Copy code' }).press('Enter');
    await expect
      .poll(async () =>
        (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n'),
      )
      .toBe(await code.textContent());
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(Error('denied')) },
        configurable: true,
      }),
    );
    await draft.getByRole('button', { name: 'Copied' }).click();
    await expect(draft).toContainText('Ctrl/Cmd+C');
    expect(await selection()).toBe(await code.textContent());
    await review.getByRole('button', { name: 'Back to cases' }).click();
    await expect(code).toHaveCount(0);
    await expect(main).toBeFocused();
    await field('R3').fill('250');
    await page.setViewportSize({ width: 375, height: 640 });
    await expect(main).toBeInViewport({ ratio: 0.95 });
    await main.click();
    await expect(main).toHaveText('Send to AI and create test', { timeout: 15000 });
    expect(
      await panel.locator('.test-targets-panel').evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await main.click();
    await review.getByRole('button', { name: 'Cancel' }).click();
    await expect(status).toHaveText('Cancelled.');
    await expect(review.getByRole('timer')).toHaveCount(0);
    await expect(main).toBeFocused();
    await expect(code).toHaveCount(0);
    await main.click();
    await expect(main).toHaveText('Send to AI and create test', { timeout: 15000 });
    const before = (await calls()).length;
    await main.click();
    await expect.poll(async () => (await calls()).length, { timeout: 15000 }).toBe(before + 1);
    const selectors = join(app.root, 'src/entities/order/selectors.ts');
    const original = await readFile(selectors, 'utf8');
    await writeFile(
      selectors,
      original.replace('order.quantity * order.unitPrice', 'order.unitPrice'),
    );
    await expect(review).toHaveCount(0, { timeout: 15000 });
    await expect(panel.locator('pre.source-code:visible')).toHaveCount(0);
  } finally {
    // Windows holds the fixture executable until the cancelled provider exits.
    try {
      await app?.close();
    } finally {
      await rm(cli.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    }
  }
});

for (const [target, runner] of [
  ['ActionButton', 'Vitest'],
  ['Button', 'Vitest'],
  ['summarize', 'Vitest'],
  ['summarize', 'Jest'],
] as const) {
  test(
    'Inspector generates and runs ' + target + ' test cases with ' + runner,
    async ({ page }) => {
      test.setTimeout(90000);
      const cli = await claudeFixture({});
      let app: Awaited<ReturnType<typeof fixture>> | undefined;
      try {
        app = await fixture(
          'react',
          undefined,
          'export default ' +
            JSON.stringify({
              inspector: { layout: 'ide', language: 'en' },
              source: { writeTests: true, runTests: true },
              ai: {
                enabled: true,
                autoTranslate: false,
                generateTests: true,
                permittedPaths: ['src/**'],
                providers: { claude: { enabled: true, executable: cli.executable } },
              },
            }),
          true,
          async (root) => {
            if (target === 'Button') {
              await writeFile(
                join(root, 'tsconfig.json'),
                JSON.stringify({
                  compilerOptions: {
                    module: 'ESNext',
                    moduleResolution: 'Bundler',
                    jsx: 'react-jsx',
                    paths: { '@/*': ['./src/*'] },
                  },
                }),
              );
              return;
            }
            await writeFile(
              join(root, 'src/main.tsx'),
              `import {createRoot} from 'react-dom/client';
          import {ActionButton} from './ActionButton';
          import {summarize} from './summary';
          function App(){return <main><ActionButton disabled={false} onClick={()=>{}}/><button id="summary" onClick={()=>summarize(1)}>Summary</button></main>}
          createRoot(document.getElementById('root')!).render(<App/>);`,
            );
            await writeFile(
              join(root, 'src/ActionButton.tsx'),
              `export function ActionButton({disabled,onClick}:{disabled:boolean,onClick:()=>void}){
          return <button id="action" disabled={disabled} onClick={onClick}>Run</button>
        }`,
            );
            await writeFile(
              join(root, 'src/summary.ts'),
              `export async function summarize(n:number):Promise<{n:number;items:number[]}>{return {n,items:[n,n+1]}}`,
            );
          },
        );
        await page.goto(app.url + (target === 'Button' ? '/orders' : ''));
        await connected(page);
        if (target === 'Button') await page.getByLabel('注文を選択: 42').check();
        await select(
          page,
          target === 'Button'
            ? '.bulk button:nth-of-type(1)'
            : target === 'ActionButton'
              ? '#action'
              : '#summary',
        );
        if (target === 'summarize') {
          const { review, draft, main, status, options, frame } = await openUnit(page, target);
          await options.click();
          await review.getByLabel('Test runner').selectOption(runner.toLowerCase());
          await review.getByRole('checkbox', { name: /Let AI name the cases/ }).check();
          await main.click();
          await expect(main).toHaveText('Send to AI and create test', { timeout: 15000 });
          await main.click();
          await expect(draft.locator('pre.source-code')).toContainText(
            'expect(await subject(1)).toStrictEqual',
            { timeout: 20000 },
          );
          await frame.getByRole('button', { name: 'Write file and run' }).click();
          await expect(status).toHaveText(
            '2/2 cases passed · summary.' + (runner === 'Jest' ? 'jest.' : '') + 'test.ts',
            { timeout: 40000 },
          );
          await main.click();
          await expect(frame.getByRole('status')).toContainText(
            /2\/2 passed .*Coverage · Lines \d/,
          );
          await expect(frame.getByRole('button', { name: 'Run again' })).toBeVisible();
          return;
        }
        const panel = page.locator('devanalyst-inspector #panel');
        await panel.locator('.ide-tabs [data-icon=tests]').click();
        await expect(panel.locator('.test-targets-panel .test-pick')).toContainText([target], {
          timeout: 15000,
        });
        await panel.getByRole('button', { name: target, exact: true }).click({ timeout: 10000 });
        const review = panel.locator('.test-review');
        await review.getByRole('button', { name: 'Confirm cases' }).click({ timeout: 15000 });
        await review.getByRole('button', { name: 'Generate component tests with AI' }).click();
        const draft = review.locator('.test-draft');
        await draft.getByRole('button', { name: 'Send to AI and generate Vitest draft' }).click();
        await expect(draft.locator('pre.source-code')).toContainText('toHaveBeenCalledTimes', {
          timeout: 20000,
        });
        await draft.getByRole('button', { name: 'Write file / Run Vitest' }).click();
        const frame = draft.frameLocator('iframe');
        await frame.getByRole('button', { name: 'Write file and run' }).click();
        await expect(frame.getByRole('status')).toContainText('2/2 passed', { timeout: 35000 });
        await expect(frame.getByRole('status')).toContainText(/Coverage · Lines \d/);
      } finally {
        await app?.close();
        await rm(cli.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
      }
    },
  );
}

test('Unit Test keeps the cases and an approved run when another file changes', async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await fixture(
    'react',
    undefined,
    'export default ' +
      JSON.stringify({
        inspector: { layout: 'ide', language: 'en' },
        source: { writeTests: true, mergeTests: true, runTests: true },
        ai: { enabled: false },
      }),
    true,
  );
  try {
    let disconnect = async () => {};
    await page.routeWebSocket(/__devanalyst\/ws/, (socket) => {
      socket.connectToServer();
      disconnect = () => socket.close();
    });
    const request = () =>
      page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection?.requestId);
    /** Saving any other source file makes the server analyse the selected element again. */
    const touch = async (name: string) => {
      const before = await request();
      await writeFile(join(app.root, 'src', name), 'export const note = 1;');
      await expect.poll(request, { timeout: 15000 }).not.toBe(before);
    };
    await page.goto(app.url);
    await connected(page);
    await select(page, '.cards .kpi:nth-child(4) .kpi-value');
    const { main, status, frame, field, result, review } = await openUnit(page, 'activeRevenue');
    await field('R3').fill('250');
    await touch('first-note.ts');
    await expect(field('R3')).toBeFocused();
    await page.keyboard.type('0');
    await expect(field('R3')).toHaveValue('2500');
    await field('R3').fill('250');
    await main.click();
    await frame.getByRole('button', { name: 'Write file and run' }).click({ timeout: 20000 });
    await expect(status).toHaveText('Saving and running…');
    await touch('second-note.ts');
    await expect(status).toHaveText('8/8 cases passed · selectors.test.ts', { timeout: 55000 });
    await expect(review.locator('iframe')).toHaveCount(0);
    await expect(result('R3')).toHaveText('✓ Pass');
    // The earlier approval belongs to the previous analysis, so running again asks for a new one.
    await main.click();
    await frame.getByRole('button', { name: 'Run Vitest' }).click({ timeout: 20000 });
    await expect(status).toHaveText('8/8 cases passed · selectors.test.ts', { timeout: 55000 });
    // The run goes on while the page connects to the server again.
    await main.click();
    await frame.getByRole('button', { name: /^Run/ }).click({ timeout: 20000 });
    const before = await request();
    await disconnect();
    await expect(status).toHaveText('8/8 cases passed · selectors.test.ts', { timeout: 55000 });
    await connected(page, 15000);
    await expect.poll(request, { timeout: 15000 }).not.toBe(before);
    // An approval that is still open describes the file as it was, so it closes.
    await main.click();
    await expect(review.locator('iframe')).toHaveCount(1, { timeout: 20000 });
    await touch('third-note.ts');
    await expect(review.locator('iframe')).toHaveCount(0, { timeout: 15000 });
    await touch('fourth-note.ts');
    await expect(status).toHaveText(
      'The code was analyzed again, so the review closed. Choose “Run test” to review again.',
    );
    await expect(field('R3')).toHaveValue('250');
    // A change of the function itself ends its cases.
    const source = join(app.root, 'src/entities/order/selectors.ts');
    await writeFile(source, (await readFile(source, 'utf8')) + '\nexport const changed = 1;\n');
    await expect(review).toHaveCount(0, { timeout: 15000 });
  } finally {
    await app.close();
  }
});

for (const { expected, matcher, suffix, offline = false } of [
  { expected: '50', matcher: 'toStrictEqual(0)', suffix: 'test.ts', offline: true },
  { expected: '50', matcher: '', suffix: 'test.ts' },
  { expected: '250', matcher: '', suffix: 'test.ts' },
  { expected: '250', matcher: 'toEqual(0)', suffix: 'test.ts' },
  { expected: '50', matcher: 'toStrictEqual(0)', suffix: 'spec.ts' },
  { expected: '250', matcher: 'toBeFalsy()', suffix: 'spec.ts' },
]) {
  const merge = !!matcher;
  const partial = matcher === 'toBeFalsy()';
  test(
    offline
      ? 'Unit Test merges and detects a conflicting expectation without AI'
      : merge
        ? 'Unit Test merges cases alongside ' + matcher + ' in ' + suffix
        : 'Unit Test writes only after approval and runs only the saved draft with R3 = ' +
          expected,
    async ({ page }) => {
      test.setTimeout(90000);
      const cli = await claudeFixture({});
      let app: Awaited<ReturnType<typeof fixture>> | undefined;
      try {
        app = await fixture(
          'react',
          undefined,
          'export default ' +
            JSON.stringify({
              inspector: { layout: 'ide', language: 'en' },
              source: { writeTests: true, mergeTests: merge, runTests: true },
              ai: {
                enabled: !offline,
                autoTranslate: false,
                generateTests: !offline,
                permittedPaths: ['src/**'],
                providers: { claude: { enabled: true, executable: cli.executable } },
              },
            }),
          true,
        );
        const file = join(app.root, 'src/entities/order/selectors.' + suffix);
        const original = [
          '// Keep my tests and aliases',
          "import { test as check, describe, expect } from 'vitest';",
          "import { activeRevenue as sum } from './selectors';",
          `check('empty orders', () => expect(sum([])).${matcher});`,
          "check('R3 · previous failure', () => expect(1).toBe(2));",
        ].join('\r\n');
        if (merge) await writeFile(file, original, { flag: 'wx' });
        await writeFile(
          join(app.root, 'src/unrelated.test.ts'),
          "throw new Error('unrelated test executed')",
        );
        await page.goto(app.url);
        await connected(page);
        await select(page, '.cards .kpi:nth-child(4) .kpi-value');
        const { panel, review, main, status, options, frame, field, result } = await openUnit(
          page,
          'activeRevenue',
        );
        await field('R3').fill(expected);
        if (!offline) {
          await options.click();
          await review.getByRole('checkbox', { name: /Let AI name the cases/ }).check();
        }
        await main.click();
        if (!offline) {
          await expect(main).toHaveText('Send to AI and create test', { timeout: 15000 });
          await main.click();
        }
        // One approval names both steps: saving this file and running it.
        const save = frame.getByRole('button', {
          name: merge ? 'Add to file and run' : 'Write file and run',
        });
        await expect(save).toBeEnabled({ timeout: 20000 });
        if (offline) expect(await cli.calls()).toEqual([]);
        await expect(frame.locator('pre .tok-function').first()).toBeVisible();
        const approval = review.locator('iframe');
        await approval.evaluate((el) => {
          if (el instanceof HTMLElement) el.style.opacity = '0';
        });
        await expect(save).toBeDisabled();
        await approval.evaluate((el) => {
          if (el instanceof HTMLElement) el.style.removeProperty('opacity');
        });
        await expect(save).toBeEnabled();
        await save.evaluate((button) => {
          if (button instanceof HTMLButtonElement) button.click();
        });
        if (merge) {
          expect(await readFile(file, 'utf8')).toBe(original);
          await expect(frame.locator('body')).toContainText(
            partial ? 'Kept for review because only the inputs match R1' : 'Already there R1',
          );
          await expect(frame.locator('pre')).not.toContainText('previous failure');
        } else await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
        await review.getByRole('button', { name: 'Close', exact: true }).click();
        const code = await review.locator('.test-draft pre').textContent();
        await expect(main).toHaveText('Review and run');
        await main.click();
        await save.click();
        // The page closes by itself. The cases show the result.
        const passed = expected === '50' ? 7 : 8;
        await expect(status).toHaveText(
          passed +
            '/8 cases passed · selectors.' +
            suffix +
            (merge ? ' · Other failing tests in this file: 1' : ''),
          { timeout: 55000 },
        );
        await expect(approval).toHaveCount(0);
        await expect(result('R3')).toHaveText(expected === '50' ? '✗ Fail' : '✓ Pass');
        await expect(result('R1')).toHaveText('✓ Pass');
        if (merge) {
          const saved = await readFile(file, 'utf8');
          expect(saved.startsWith(original + '\r\n\r\n')).toBe(true);
          expect(saved.match(/from 'vitest'/g)).toHaveLength(1);
          expect(saved.match(/expect\(sum\(\[\]\)\)/g)).toHaveLength(partial ? 2 : 1);
          if (partial) expect(saved).toContain('expect(sum([])).toBe(0);');
          expect(saved).toContain('check("R3 · ');
        } else expect(await readFile(file, 'utf8')).toBe(code);
        await expect(main).toHaveText('Run again');
        await main.click();
        await expect(frame.getByRole('button', { name: 'Run again' })).toBeVisible();
        await expect(frame.getByRole('status')).toContainText(
          expected === '50' ? /R3 · L\d+ FAIL/ : /R3 · L\d+ PASS/,
        );
        if (merge)
          await expect(frame.getByRole('status')).toContainText(
            'Other tests in the file ' + (partial ? 1 : 0) + ' PASS · 1 FAIL',
          );
        await review.getByRole('button', { name: 'Close', exact: true }).click();
        if (offline) {
          // Correcting the answer changes only that test and needs no refresh of the list.
          await field('R3').fill('250');
          await expect(result('R3')).toHaveCount(0);
          await expect(main).toHaveText('Run test');
          await main.click();
          await expect(frame.locator('body')).toContainText('Updated R3', { timeout: 20000 });
          await frame.getByRole('button', { name: 'Update file and run' }).click();
          await expect(status).toContainText('8/8 cases passed', { timeout: 55000 });
          const saved = await readFile(file, 'utf8');
          expect(saved.startsWith(original + '\r\n\r\n')).toBe(true);
          expect(saved.match(/check\("R3 · /g)).toHaveLength(1);
        } else if (!merge && expected === '250') {
          await field('R3').fill('50');
          await review.getByRole('checkbox', { name: /Let AI name the cases/ }).uncheck();
          await main.click();
          await expect(frame.getByRole('status')).toContainText('Enable source.mergeTests', {
            timeout: 20000,
          });
          await expect(frame.getByRole('button')).toHaveCount(0);
          await review.getByRole('button', { name: 'Close', exact: true }).click();
          expect(await readFile(file, 'utf8')).toBe(code);
          await review.getByRole('button', { name: 'Back to cases' }).click();
        } else if (!merge) {
          await review.getByRole('button', { name: 'Ask AI why it fails' }).click();
          const question = page.getByRole('textbox', { name: 'Follow-up question' });
          const notice = panel.locator('.followup');
          const disclosure = 'It also sends the source of activeRevenue and the code it uses.';
          await expect(question).toHaveValue(/Preserve expectations[\s\S]*R3 .*→ 50/);
          await expect(notice).toContainText(disclosure);
          // Clearing the prepared question also drops the source that belonged to it.
          await question.fill('');
          await expect(notice).not.toContainText(disclosure);
          await panel.locator('.ide-tabs [data-icon=tests]').click();
          await review.getByRole('button', { name: 'Ask AI why it fails' }).click();
          await expect(notice).toContainText(disclosure);
          expect(
            (await cli.calls()).some((c) => c.input?.includes('Diagnose the failed cases')),
          ).toBe(false);
          await question.press('Enter');
          await expect
            .poll(
              async () =>
                (await cli.calls()).find((c) => c.input?.includes('Diagnose the failed cases'))
                  ?.input,
              { timeout: 15000 },
            )
            .toContain('export function activeRevenue');
          await expect(notice).not.toContainText(disclosure);
          // The cases and their results are still there after the chat.
          await panel.locator('.ide-tabs [data-icon=tests]').click();
          await expect(status).toContainText('7/8 cases passed', { timeout: 20000 });
          await expect(field('R3')).toHaveValue('50');
        }
        await main.click();
        await expect(approval).toHaveCount(1, { timeout: 20000 });
        await writeFile(file, '// existing manual test');
        await expect(approval).toHaveCount(0, { timeout: 15000 });
        expect(await readFile(file, 'utf8')).toBe('// existing manual test');
      } finally {
        await app?.close();
        await rm(cli.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
      }
    },
  );
}

test('Unit Test says what is missing and runs a file that already has the cases', async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await fixture(
    'react',
    undefined,
    'export default ' +
      JSON.stringify({
        inspector: { layout: 'ide', language: 'en' },
        source: { writeTests: true, mergeTests: true, runTests: true },
        ai: { enabled: false },
      }),
    true,
  );
  try {
    const file = join(app.root, 'src/entities/order/selectors.test.ts');
    const original = [
      "import { test as check, describe, expect } from 'vitest';",
      "import { activeRevenue as sum } from './selectors';",
      "describe('my revenue tests', () => {",
      "  check('no orders', () => expect(sum([])).toBe(0));",
      '});',
      "check('previous failure', () => expect(1).toBe(2));",
    ].join('\n');
    await writeFile(file, original, { flag: 'wx' });
    await page.goto(app.url);
    await connected(page);
    await select(page, '.cards .kpi:nth-child(4) .kpi-value');
    // The result of this function is unknown from source, so the fields start blank.
    const money = await openUnit(page, 'formatMoney');
    await expect(money.status).toHaveText('Enter the result of at least one case.');
    await expect(money.main).toBeDisabled();
    await money.field('R1').fill('￥1');
    await expect(money.status).toHaveText('Skipped without a result: 1.');
    await expect(money.main).toBeEnabled();
    await money.panel.getByRole('button', { name: '‹ All targets' }).click();
    const row = money.panel.getByRole('button', { name: 'activeRevenue', exact: true });
    await expect(row).toContainText('Has a test');

    const { review, main, status, frame, field } = await openUnit(page, 'activeRevenue');
    await expect(field('R1')).toHaveValue('0');
    await field('R2').fill('none');
    await expect(review.locator('[data-case=R2]')).toContainText('The result must be number');
    await expect(status).toHaveText('Fix case R2.');
    await expect(status).toBeInViewport();
    await expect(main).toBeDisabled();
    const count = await review.locator('[data-case]').count();
    for (let index = 2; index <= count; index++) await field('R' + index).fill('');
    await expect(main).toHaveText('Run test');
    await main.click();
    await expect(frame.getByRole('status')).toContainText('The file already has these cases.', {
      timeout: 20000,
    });
    await expect(frame.locator('pre')).toContainText('my revenue tests');
    await expect(frame.locator('body')).toContainText('Vitest will run every test in this file.');
    await expect(frame.getByRole('button')).toHaveCount(1);
    await frame.getByRole('button', { name: 'Run Vitest' }).click();
    await expect(status).toHaveText(
      '1/1 cases passed · selectors.test.ts · Other failing tests in this file: 1',
      { timeout: 40000 },
    );
    await main.click();
    await expect(frame.getByRole('status')).toContainText('R1 · L4 PASS');
    await expect(frame.getByRole('status')).toContainText(
      'Other tests in the file 0 PASS · 1 FAIL',
    );
    await review.getByRole('button', { name: 'Close', exact: true }).click();
    await money.panel.getByRole('button', { name: '‹ All targets' }).click();
    await expect(row).toContainText('1/1 passed');
    await expect(row).toBeFocused();
    expect(await readFile(file, 'utf8')).toBe(original);
  } finally {
    await app.close();
  }
});

test('Unit Test imports a specification, finds the mismatch and keeps rule text local', async ({
  page,
}) => {
  test.setTimeout(90000);
  const cli = await claudeFixture({});
  let app: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    app = await fixture(
      'react',
      undefined,
      'export default ' +
        JSON.stringify({
          inspector: { layout: 'ide', language: 'en' },
          source: { writeTests: true, runTests: true },
          ai: {
            enabled: true,
            autoTranslate: false,
            generateTests: true,
            permittedPaths: ['src/**'],
            providers: { claude: { enabled: true, executable: cli.executable } },
          },
        }),
      true,
    );
    const order = (status: string, unitPrice: number) => ({
      id: 1,
      customerId: 'sample',
      customer: 'sample',
      productId: 'sample',
      product: 'sample',
      quantity: 1,
      unitPrice,
      status,
      priority: false,
      note: '',
      date: 'sample',
    });
    const orders = JSON.stringify([[order('pending', 200), order('shipped', 50)]]);
    const spec = (version: string) =>
      [
        '# Revenue',
        `## REV-01 · ${version} · activeRevenue`,
        'Count shipped orders only.',
        '',
        '| input | expected |',
        '| --- | --- |',
        '| `' + orders + '` | `50` |',
        '| `[[]]` | `0` |',
        '',
        '## REV-02 · v1 · src/entities/order/selectors.ts#activeRevenue',
        'Refunds need a separate decision.',
        '',
        '## CNT-01 · v1 · countByStatus',
        'Counts one status.',
      ].join('\n');
    const frames: string[] = [];
    page.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => frames.push(String(payload))),
    );
    await page.goto(app.url);
    await connected(page);
    await select(page, '.cards .kpi:nth-child(4) .kpi-value');
    const { review, draft, main, status, options, frame, field } = await openUnit(
      page,
      'activeRevenue',
    );
    await options.click();
    const panel = review.locator('.test-spec');
    await panel.locator('summary').click({ timeout: 15000 });
    const text = panel.getByRole('textbox', { name: 'Specification text' });
    await text.fill(spec(''));
    await panel.getByRole('button', { name: 'Import rules' }).click();
    await expect(panel.getByRole('listitem')).toContainText(['Missing version']);
    await expect(review.locator('[data-case=R1]')).toBeVisible();
    await panel.locator('input[type=file]').setInputFiles({
      name: 'orders.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from(spec('v2')),
    });
    await expect(text).toHaveValue(spec('v2'));
    await panel.getByRole('button', { name: 'Import rules' }).click();
    await expect(panel.locator('.test-spec-status')).toContainText('rules 2 · examples 2');
    await expect(panel.locator('.test-spec-status')).toContainText('For other functions 1');
    await expect(panel.getByRole('listitem')).toContainText(['REV-02 v1 · No example']);
    const cases = review.locator('[data-case]');
    await expect(cases).toHaveCount(2);
    await expect(cases.first().locator('.test-rule')).toHaveText(
      'REV-01 v2 · Count shipped orders only.',
    );
    const naming = review.getByRole('checkbox', { name: /Let AI name the cases/ });
    await naming.check();
    await main.click();
    const payload = draft.locator('pre').first();
    await expect(payload).toContainText('unitTests', { timeout: 15000 });
    await expect(payload).not.toContainText('REV-01');
    await review.getByRole('button', { name: 'Back to cases' }).click();
    await naming.uncheck();
    await main.click();
    await expect(draft.locator('pre.source-code')).toContainText('[REV-01 v2]', {
      timeout: 20000,
    });
    expect(frames.join('\n')).toContain('REV-01 v2');
    expect(frames.join('\n')).not.toContain('Count shipped orders only.');
    // Selecting an element may request its usual explanation. No call may carry the specification.
    const sent = JSON.stringify(await cli.calls());
    for (const text of ['REV-01', 'Count shipped orders only.', 'unitTests'])
      expect(sent).not.toContain(text);
    await frame.getByRole('button', { name: 'Write file and run' }).click();
    // The playground also counts pending orders. The specification must expose that.
    await expect(status).toContainText('1/2 cases passed', { timeout: 40000 });
    expect(
      await readFile(join(app.root, 'src/entities/order/selectors.test.ts'), 'utf8'),
    ).toContain('[REV-01 v2]');
    const coverage = review.locator('.test-coverage');
    await expect(coverage).toContainText('Rule examples · 2/2 · 1 PASS · 1 FAIL');
    await expect(coverage).toContainText('REV-02 v1 · No example');
    const first = await cases.first().getAttribute('data-case');
    await field(first ?? '').fill('250');
    await expect(cases.first().locator('.test-rule')).toBeHidden();
    await expect(coverage).toContainText('Edited or removed');
    await expect(coverage).not.toContainText('Run at');
  } finally {
    await app?.close();
    await rm(cli.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
});

test('Unit Test shows specification gaps and unexecuted branches even on a green run', async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'en'},source:{writeTests:true,runTests:true},ai:{enabled:false}}",
    true,
    async (root) => {
      await writeFile(
        join(root, 'src/main.tsx'),
        "import {createRoot} from 'react-dom/client';import {fee} from './fee';function App(){return <p id=\"fee\">{fee(100)}</p>}createRoot(document.getElementById('root')).render(<App/>);",
      );
      await writeFile(
        join(root, 'src/fee.ts'),
        [
          'export function fee(total: number): number {',
          '  if (total < 0) {',
          '    return -1;',
          '  }',
          '  return 20;',
          '}',
        ].join('\n'),
      );
    },
  );
  await page.goto(app.url);
  await connected(page);
  await select(page, '#fee');
  const { panel, review, main, status, options, frame } = await openUnit(page, 'fee');
  await options.click();
  await review.locator('.test-spec summary').click();
  await review.getByRole('textbox', { name: 'Specification text' }).fill(
    JSON.stringify({
      schema: 1,
      requirements: [
        {
          id: 'BASE',
          version: 1,
          target: 'fee',
          rule: 'Flat fee',
          examples: [{ input: [100], expected: 20 }],
        },
        {
          id: 'BULK',
          version: 2,
          target: 'fee',
          rule: 'Same fee for bulk orders',
          examples: [
            { input: [100], expected: 20 },
            { input: [101], expected: 20 },
          ],
        },
        {
          id: 'REFUND',
          version: 1,
          target: 'fee',
          rule: 'Awaiting QA',
          examples: [{ input: [-1] }],
        },
      ],
    }),
  );
  await review.getByRole('button', { name: 'Import rules' }).click();
  // The example without an answer is left out by itself. The user leaves out another one.
  const extra = review.locator('[data-case]').nth(2);
  await extra.getByRole('button', { name: /^Details of case/ }).click();
  await extra.getByRole('button', { name: 'Skip this case' }).click();
  await expect(extra).toContainText('Skipped.');
  await main.click();
  await frame.getByRole('button', { name: 'Write file and run' }).click({ timeout: 20000 });
  await expect(status).toHaveText('1/1 cases passed · fee.test.ts', { timeout: 40000 });
  const evidence = review.locator('.test-coverage');
  await expect(evidence).toContainText('Rule examples · 2/4 · 2 PASS · 0 FAIL');
  await expect(evidence).toContainText('Rules with gaps 2');
  await expect(evidence).toContainText('Answered 3 · Confirmed 2 · Run 2');
  await expect(evidence.locator('[data-result=passed]')).toHaveCount(2);
  await expect(evidence.locator('[data-result=excluded]')).toContainText('BULK v2');
  await expect(evidence.locator('[data-result=missing]')).toContainText('REFUND v1');
  await evidence
    .locator('summary')
    .filter({ hasText: 'Uncovered branches in file · 1' })
    .click({ timeout: 5000 });
  await expect(evidence.getByRole('button')).toHaveText('src/fee.ts:2:3');
  await writeFile(join(app.root, 'src/fee.ts'), 'export function fee(total:number){return 0}');
  await expect(panel).not.toContainText('Run at', { timeout: 15000 });
});

test('Unit Test compares approved rules with source and points at a boundary error', async ({
  page,
}) => {
  test.setTimeout(120000);
  const approve = (operator: string) =>
    'export function approve(amount: number): boolean {\n' +
    `  return amount ${operator} 100_000_000;\n}`;
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'en'},source:{writeTests:true,runTests:true},ai:{enabled:false}}",
    true,
    async (root) => {
      await writeFile(
        join(root, 'src/main.tsx'),
        "import {createRoot} from 'react-dom/client';import {approve} from './approve';function App(){return <p id=\"result\">{String(approve(5))}</p>}createRoot(document.getElementById('root')).render(<App/>);",
      );
      await writeFile(join(root, 'src/approve.ts'), approve('>'));
    },
  );
  const spec = JSON.stringify({
    schema: 1,
    requirements: [
      {
        id: 'APPROVE',
        version: 1,
        target: 'approve',
        rule: 'Allow an order of 100,000,000 or more.',
        examples: [
          { input: [99999999], expected: false },
          { input: [100000000], expected: true },
          { input: [100000001], expected: true },
        ],
      },
    ],
  });
  await page.goto(app.url);
  await connected(page);
  const review = page.locator('devanalyst-inspector #panel .test-unit');
  const compared = review.locator('.test-compare');
  async function importRules() {
    await select(page, '#result');
    const screen = await openUnit(page, 'approve');
    await screen.options.click();
    await review.locator('.test-spec summary').click();
    await review.getByRole('textbox', { name: 'Specification text' }).fill(spec);
    await expect(compared).toBeHidden();
    await review.getByRole('button', { name: 'Import rules' }).click();
    return screen;
  }
  const { main, status, frame } = await importRules();
  // The comparison also works after the approved test was saved and failed.
  await main.click();
  await frame.getByRole('button', { name: 'Write file and run' }).click({ timeout: 20000 });
  await expect(status).toContainText('2/3 cases passed', { timeout: 40000 });
  const compare = compared.getByRole('button', { name: 'Compare answers with source' });
  await compare.focus();
  await page.keyboard.press('Enter');
  const heading = compared.getByRole('heading', { level: 5 });
  await expect(heading).toContainText('Match 2 · Differ 1 · Unknown 0', { timeout: 15000 });
  await expect(heading).toBeFocused();
  const different = compared.locator('tr[data-compare=differ]');
  await expect(different).toHaveCount(1);
  await expect(different.locator('td')).toHaveText([/APPROVE v1/, 'true', /false/, 'FAIL']);
  await expect(compared.locator('[data-finding=boundary]')).toContainText(
    '100000000 > 100000000 → false. With >= instead of >',
  );
  await expect(compared.locator('[data-finding] button')).toHaveText('src/approve.ts:2:10');
  await expect(compared).not.toContainText('Rely on the test run');
  // The approved answer stays as it was imported.
  await expect(review.locator('[data-case]').nth(1).locator('.test-row select')).toHaveValue(
    'true',
  );

  // Nothing in this page accepts the update, so Vite reloads it after the panel drops the result.
  const reloaded = page.waitForEvent('load');
  await writeFile(join(app.root, 'src/approve.ts'), approve('>='));
  await expect(compared).toHaveCount(0, { timeout: 15000 });
  await reloaded;
  await connected(page);
  await importRules();
  await compare.click();
  await expect(heading).toContainText('Match 3 · Differ 0 · Unknown 0', { timeout: 15000 });
  await expect(compared.locator('[data-finding],[data-gap]')).toHaveCount(0);
});

test('Unit Test reports injected faults that the approved cases miss', async ({ page }) => {
  test.setTimeout(120000);
  const app = await fixture(
    'react',
    undefined,
    'export default ' +
      JSON.stringify({
        inspector: { layout: 'ide', language: 'en' },
        source: { writeTests: true, runTests: true },
        ai: { enabled: false },
      }),
    true,
  );
  try {
    const subject = join(app.root, 'src/entities/order/selectors.ts');
    const original = await readFile(subject, 'utf8');
    await page.goto(app.url);
    await connected(page);
    await select(page, '.cards .kpi:nth-child(4) .kpi-value');
    const { review, main, status, options, frame } = await openUnit(page, 'activeRevenue');
    // An empty list alone passes on the original and on every injected fault.
    const spec = [
      '## REV-01 · v1 · activeRevenue',
      'No orders means no revenue.',
      '',
      '| input | expected |',
      '| --- | --- |',
      '| `[[]]` | `0` |',
    ].join('\n');
    await options.click();
    await review.locator('.test-spec summary').click();
    await review.getByRole('textbox', { name: 'Specification text' }).fill(spec);
    await review.getByRole('button', { name: 'Import rules' }).click();
    await main.click();
    const check = frame.getByRole('button', { name: 'Check fault detection' });
    const save = frame.getByRole('button', { name: 'Write file and run' });
    await expect(save).toBeVisible({ timeout: 20000 });
    await expect(check).toHaveCount(0);
    await save.click();
    await expect(status).toHaveText('1/1 cases passed · selectors.test.ts', { timeout: 40000 });
    await main.click();
    await check.click();
    await expect(frame.getByRole('status')).toContainText(
      'Injected faults 4 · Caught 0 · Missed 4',
      {
        timeout: 65000,
      },
    );
    await expect(frame.getByRole('listitem').first()).toContainText('X1 · L11 Missed');
    await expect(frame.getByRole('listitem').first()).toContainText('(order) => true');
    await review.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(status).toContainText('Missed 4');
    expect(await readFile(subject, 'utf8')).toBe(original);
  } finally {
    await app.close();
  }
});

test('Unit Test drops edited cases on helper and caller changes with the same JSX', async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'en'},ai:{enabled:false}}",
  );
  const parent = join(app.root, 'src/App.tsx');
  const helper = join(app.root, 'src/helper.ts');
  const code = (n: number) => `import {price} from './price';import {Card} from './Card';
 export default function App(){return <main><Card value={price(${n})}/></main>}`;
  await writeFile(
    join(app.root, 'src/Card.tsx'),
    'export function Card({value}){return <p id="price">{value}</p>}',
  );
  await writeFile(helper, 'export function unit(n:number){return n+1}');
  await writeFile(
    join(app.root, 'src/price.ts'),
    "import {unit} from './helper';export function price(n:number){return unit(n)}",
  );
  await writeFile(parent, code(2));
  await page.goto(app.url);
  await connected(page);
  const edit = async () => {
    await select(page, '#price');
    const { review, status, field } = await openUnit(page, 'price');
    await expect(field('R1')).not.toHaveValue('77');
    await field('R1').fill('77');
    await expect(status).toHaveText('');
    await expect(review.locator('[data-case=R1]')).toContainText('The code gives');
    return review;
  };
  const review = await edit();
  await writeFile(helper, 'export function unit(n:number){return n+2}');
  await expect(page.locator('#price')).toHaveText('4', { timeout: 15000 });
  await expect(review).toHaveCount(0, { timeout: 15000 });
  await page.keyboard.press('Escape');
  await edit();
  await writeFile(parent, code(3));
  await expect(page.locator('#price')).toHaveText('5', { timeout: 15000 });
  await expect(review).toHaveCount(0, { timeout: 15000 });
});

test('Unit Test leaves indistinguishable callers unresolved', async ({ page }) => {
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'en'},ai:{enabled:false}}",
  );
  await writeFile(
    join(app.root, 'src/App.tsx'),
    `function Value({value}){return <p>{value}</p>}
  export function left(){return 1}
  export function right(){return 2}
  export default function App(){return <main>{[1].map(i=><Value key={i} value={left()}/>)}<Value value={right()}/></main>}`,
  );
  await page.goto(app.url);
  await connected(page);
  await select(page, 'main > p:first-child');
  const card = page.locator('devanalyst-inspector #panel');
  await card.locator('.ide-tabs [data-icon=tests]').click();
  const tests = card.locator('.test-targets-panel');
  await expect(tests).toContainText('Ambiguous caller', { timeout: 15000 });
  await expect(tests.locator('code')).toHaveCount(2);
  await expect(tests.locator('[data-kind=unit]')).toHaveCount(0);
});

test('Unit Test targets follow the selected revenue card and approval button with AI off', async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'vi'},ai:{enabled:false}}",
    true,
  );
  const card = page.locator('devanalyst-inspector #panel');
  const tests = card.locator('.test-targets-panel');
  const tab = card.locator('.ide-tabs [data-icon=tests]');
  const calls: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && new URL(req.url()).pathname.startsWith('/api/'))
      calls.push(req.method());
  });
  await page.goto(app.url);
  await connected(page);
  await select(page, '.cards .kpi:nth-child(4) .kpi-value');
  await tab.press('Enter');
  const revenue = tests.getByRole('button', { name: 'activeRevenue', exact: true });
  await expect(revenue).toBeVisible({ timeout: 20000 });
  await expect(tests).toContainText('Chọn hàm muốn test.');
  await expect(revenue).toContainText('Chưa có test');
  await expect(tests).toContainText('orderTotal');
  await expect(tests).toContainText('value={formatMoney(activeRevenue(orders))}');
  await expect(tests).not.toContainText('countByStatus');
  await revenue.press('Enter');
  const review = tests.locator('.test-unit');
  await expect(review.locator('h4')).toBeFocused({ timeout: 15000 });
  await expect(tests.locator('.test-pick')).toHaveCount(0);
  const main = review.locator('.test-actions > .test-primary');
  const state = review.locator('.test-actions [role=status]');
  const r3 = review.locator('[data-case=R3]');
  const result = r3.locator('.test-row input');
  const r4 = review.locator('[data-case=R4] .test-row input');
  await expect(result).toHaveValue('250');
  await expect(r4).toHaveValue('280');
  // Only the fields that the function reads are shown.
  await expect(r3.locator('th')).toHaveText(['quantity', 'unitPrice', 'status']);
  await expect(r3.locator('tbody tr')).toHaveCount(3);
  await expect(r3).not.toContainText('customerId');
  const details = r3.getByRole('button', { name: 'Chi tiết ca R3' });
  await expect(details).toHaveAttribute('aria-expanded', 'false');
  await details.press('Enter');
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  await expect(r3.getByRole('textbox', { name: 'R3 đối số JSON' })).toHaveValue(/customerId/);
  await expect(r3).toContainText("order.status !== 'cancelled'");
  await result.fill('50');
  await r3.getByRole('textbox', { name: 'R3 ghi chú' }).fill('PM chỉ tính đơn đã giao');
  await expect(r3).toContainText('Code đang cho 250. Giữ nguyên nếu yêu cầu đúng là 50.');
  await review.locator('.test-options > summary').click();
  await expect(review.locator('.test-options')).toContainText('ai.generateTests');
  await review.locator('.test-related > summary').click();
  await expect(review.locator('.test-related pre')).toContainText('orderTotal(order)');
  await card.locator('.ide-tabs [data-icon=overview]').click();
  await tab.click();
  // Leaving the tab keeps the open function and its edits.
  await expect(result).toHaveValue('50', { timeout: 15000 });
  await result.fill('nhiều');
  await expect(main).toBeDisabled();
  await expect(state).toHaveText('Sửa ca R3.');
  await result.fill('50');
  await expect(main).toBeEnabled();
  await review.getByRole('button', { name: '+ Thêm ca' }).click();
  const manual = review.locator('[data-case]').last();
  await expect(manual.locator('.test-more textarea').first()).toBeFocused();
  await manual.locator('.test-row input').fill('1');
  await expect(manual).toContainText('Cùng đầu vào với R1');
  await manual.getByRole('button', { name: /Xóa ca/ }).click();
  await expect(main).toBeEnabled();
  await review.locator('.test-options > summary').click();
  await review.getByRole('button', { name: 'Tự nhập kết quả, không xem gợi ý' }).click();
  await expect(result).toHaveValue('50');
  await expect(r4).toHaveValue('');
  await expect(r3).not.toContainText('Code đang cho');
  await expect(state).toHaveText('Bỏ qua 7 ca chưa điền.');
  await main.click();
  const local = review.locator('.test-draft pre');
  await expect(local).toContainText('toBe(50)', { timeout: 15000 });
  await expect(local).not.toContainText('PM chỉ tính');
  await expect(state).toContainText('Mã chưa được ghi vào dự án.');
  await review.getByRole('button', { name: 'Quay lại sửa' }).click();
  await expect(local).toHaveCount(0);
  const back = tests.getByRole('button', { name: '‹ Danh sách' });
  await back.click();
  await expect(revenue).toBeFocused();
  await tests.getByRole('button', { name: 'orderTotal', exact: true }).click();
  await expect(review.locator('h4')).toHaveText('orderTotal');
  await page.setViewportSize({ width: 375, height: 640 });
  await expect.poll(() => tests.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(app.url + '/orders');
  await connected(page);
  await page.getByLabel('注文を選択: 42').check();
  await select(page, '.bulk button:nth-of-type(1)');
  await tab.click();
  await expect(tests).toContainText('isPending', { timeout: 15000 });
  await expect(tests).toContainText('disabled={!canApprove}');
  await expect(tests.locator('[data-kind=unit]')).toContainText(['isPending']);
  await expect(tests.locator('[data-kind=component]')).toContainText(['handleApprove']);
  await expect(tests.locator('[data-kind=component]')).toContainText(['canApprove']);
  await expect(tests).not.toContainText('handleShip');
  await tests.getByRole('button', { name: 'isPending', exact: true }).click();
  await expect(review.locator('[data-case=R1] select')).toHaveValue('true', { timeout: 15000 });
  await expect(review.locator('[data-case=R2] select')).toHaveValue('false');
  await back.click();
  // Local conditions of a component stay one step away from what can be tested here.
  await tests.locator('.test-conditions > summary').click();
  await tests.getByRole('button', { name: 'canApprove', exact: true }).click();
  const conditions = tests.locator('.test-review');
  await expect(conditions.locator('table')).toContainText('selected.length > 0');
  await expect(conditions.locator('table')).toContainText('Trạng thái trộn');
  await expect(conditions.locator('table')).toContainText('!saving');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await conditions.getByRole('button', { name: 'Sao chép bảng' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('canEdit');
  await back.click();
  const runtime = tests.locator('.test-runtime');
  await runtime.locator(':scope > summary').click();
  await runtime.getByRole('button', { name: 'Bắt đầu theo dõi' }).click();
  await page.route('**/api/orders/approve?**', (route) =>
    route.fulfill({ status: 200, body: '{}' }),
  );
  await page
    .locator('.bulk button')
    .first()
    .evaluate(async (el) => {
      el.setAttribute('aria-expanded', 'true');
      await fetch('/api/orders/approve?secret=never-display');
    });
  await expect(runtime.locator('ol')).toContainText('aria-expanded=true');
  await expect(runtime.locator('ol')).toContainText('/api/orders/approve');
  await runtime.getByRole('button', { name: 'Dừng theo dõi' }).click();
  const qaId = runtime.getByLabel(/data-testid/);
  await qaId.fill('wrong');
  await runtime.getByRole('button', { name: 'Thêm bước bấm' }).click();
  await expect(runtime.locator('ul li')).toHaveCount(0);
  await page
    .locator('.bulk button')
    .first()
    .evaluate((el) => el.setAttribute('data-testid', 'approve-order'));
  await qaId.fill('approve-order');
  await runtime.getByRole('button', { name: 'Thêm bước kiểm tra hiển thị' }).click();
  await runtime.getByRole('button', { name: 'Thêm bước bấm' }).click();
  await expect(runtime.locator('ul li')).toHaveCount(2);
  await runtime.getByRole('button', { name: 'Tạo test Playwright' }).click();
  await runtime.getByRole('button', { name: 'Sao chép Playwright' }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("toHaveAttribute('aria-expanded', 'true')");
  const script = await page.evaluate(() => navigator.clipboard.readText());
  expect(script).toContain('await expect(page.getByTestId("approve-order")).toBeVisible();');
  expect(script).toContain('await page.getByTestId("approve-order").click();');
  expect(script).not.toContain('never-display');
  await page
    .locator('.bulk button')
    .first()
    .evaluate((el) => el.setAttribute('aria-expanded', 'false'));
  await expect(runtime).not.toContainText('aria-expanded=false');
  await expect(runtime).not.toContainText('never-display');
  await card.locator('.ide-tabs [data-icon=source]').click();
  const api = card.locator('.src-row[data-kind=api]').filter({ hasText: '/api/orders/approve' });
  await expect(api).toContainText('Suy luận');
  await expect(api).toContainText('POST /api/orders/approve');
  await expect(card.locator('.src-row[data-kind=api]')).not.toContainText('/api/orders/ship');
  await card
    .locator('.src-row[data-kind=hop]')
    .filter({ hasText: 'approveOrders' })
    .first()
    .click();
  await expect(card.locator('.src-reader')).toContainText('/api/orders/approve');
  expect(calls).toEqual([]);
});

test('React playground: the inspector follows aliases, barrels, hooks and wrapped components', async ({
  page,
}) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'vi'},ai:{enabled:false}}",
    true,
  );
  const panel = page.locator('devanalyst-inspector #panel');
  const pre = panel.locator('.src-reader pre');
  const source = () => panel.locator('.ide-tabs [data-icon=source]').click();
  await page.goto(app.url + '/orders');
  await connected(page);
  // The value and the change cross the shared input, the toolbar, the board and a hook.
  await select(page, '.search input');
  const summary = panel.locator('.selection-overview');
  for (const step of ['SearchInput.tsx', 'OrderToolbar.tsx', 'OrderBoard.tsx'])
    await expect(summary).toContainText(step);
  await expect(summary).toContainText('useOrderSelection.ts');
  await page.keyboard.press('Escape');

  await select(page, '[data-testid=order-row-42] .customer strong');
  await source();
  await expect(pre).toContainText('export const OrderRow = memo(function OrderRow');
  await page.keyboard.press('Escape');

  await page.goto(app.url + '/lab');
  await connected(page);
  for (const [sample, declaration] of [
    ['memo', 'export const MemoArrow = memo('],
    ['forward-ref', 'const RefButton = forwardRef<'],
    ['class', 'export class ClassCounter extends Component'],
    ['switch', 'export function SwitchView()'],
  ] as const) {
    await select(page, `[data-sample=${sample}]`);
    await source();
    await expect(pre).toContainText(declaration);
    await page.keyboard.press('Escape');
  }
  // The private sibling blocks the component listing and never reaches the page.
  await select(page, '[data-sample=private-parent] span');
  await source();
  await expect(panel.locator('.src-message')).not.toBeEmpty();
  await expect(pre).toContainText('公開テキスト');
  await expect(panel).not.toContainText('この領域は検査から除外されます');
  await page.keyboard.press('Escape');
  await select(page, '#save');
  await source();
  await expect(panel.locator('.src-row', { hasText: 'fetchOrders' })).toContainText('api.ts');
});

/** Overview of a selected element: status, conditions, handler and flow. */
const summaryOf = (page: Page) => page.locator('devanalyst-inspector #panel .selection-overview');

test('React playground: a shared button shows the handler and conditions of its caller', async ({
  page,
}) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'vi'},ai:{enabled:false}}",
    true,
  );
  const summary = summaryOf(page);
  const check = async (
    selector: string,
    expected: readonly string[],
    absent: readonly string[],
  ) => {
    await select(page, selector);
    for (const text of expected) await expect(summary).toContainText(text, { timeout: 15000 });
    for (const text of absent) await expect(summary).not.toContainText(text);
    await page.keyboard.press('Escape');
  };
  await page.goto(app.url + '/');
  await connected(page);
  await check('.page-heading button', ['reload', 'DashboardPage.tsx'], ['OrdersPage.tsx']);
  // Both pages hand buttons to the same header and stay loaded after this navigation.
  await page.locator('nav a[href="/orders"]').click();
  await expect(page.locator('h1')).toHaveText('注文管理センター');
  await expect(page.getByTestId('order-row-42')).toBeVisible();
  await check(
    '.page-heading button:nth-of-type(1)',
    ['exportOrders', 'OrdersPage.tsx', 'csv.ts'],
    ['DashboardPage.tsx'],
  );
  await check(
    '.page-heading button:nth-of-type(2)',
    ['reload', 'OrdersPage.tsx'],
    ['exportOrders'],
  );
  await select(page, '.page-heading button:nth-of-type(1)');
  const card = page.locator('devanalyst-inspector #panel');
  await card.locator('.ide-tabs [data-icon=source]').click();
  // The file analysis adds its content source and open points to the caller's conditions.
  const disabled = card.locator('.src-row[data-kind=disabled]');
  await expect(disabled).toHaveText([/loading/, /saving/], { timeout: 15000 });
  await expect(card.locator('.src-row[data-kind=value]')).toContainText('children');
  await expect(card.locator('.technical-details .finding')).toHaveCount(0);
  const open = card.locator('.src-row[data-kind=unknown]').filter({ hasText: '{...rest}' });
  await open.press('Enter');
  const reader = card.locator('.src-reader');
  await expect(reader.locator('[data-selected]')).toContainText('{...rest}');
  await expect(reader.locator('.src-message')).toContainText('Chưa xác định tên và giá trị');
  const diagnostics = card.locator('.technical-info');
  await expect(diagnostics).toHaveCount(1);
  await expect(diagnostics).not.toHaveAttribute('open');
  await diagnostics.locator(':scope > summary').press('Enter');
  await expect(diagnostics.locator('.raw-findings li').first()).toBeVisible();
  await diagnostics.locator('.raw-findings [data-group=disabled] a').press('Enter');
  await expect(reader.locator('[data-selected]')).toContainText('disabled={disabled || busy}');
  await page.keyboard.press('Escape');
  await check('[data-testid=order-row-42] button', ['onEdit(order)', 'OrderRow.tsx'], ['handle']);
  await page.getByLabel('注文を選択: 42').check();
  await check('.bulk button:nth-of-type(1)', ['handleApprove', 'BulkActions.tsx'], ['handleShip']);
  await check(
    '.bulk button:nth-of-type(3)',
    ['confirmation.open', 'BulkActions.tsx'],
    ['handleApprove'],
  );
});

for (const [framework, bundler] of [
  ['react', undefined],
  ['next', 'turbopack'],
] as const)
  test(`${framework}: imports through tsconfig paths need no DevAnalyst alias`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    const source = framework === 'react' ? 'src' : 'app';
    const app = await fixture(
      framework,
      bundler,
      "export default {inspector:{layout:'ide',language:'vi'},ai:{enabled:false}}",
      false,
      async (root) => {
        const tsconfig = join(root, 'tsconfig.json');
        const parsed = JSON.parse(await readFile(tsconfig, 'utf8')) as {
          compilerOptions: Record<string, unknown>;
        };
        parsed.compilerOptions['paths'] = { '~/*': [`./${source}/*`] };
        await writeFile(tsconfig, JSON.stringify(parsed));
        if (framework === 'react') {
          const config = join(root, 'vite.config.ts');
          const code = await readFile(config, 'utf8');
          await writeFile(
            config,
            // Vite 7 needs a plugin for tsconfig paths. This one has the name of the usual package.
            vite7
              ? code.replace(
                  'plugins: [',
                  "plugins: [{ name: 'vite-tsconfig-paths', enforce: 'pre', resolveId(id, importer) { return id.startsWith('~/') ? this.resolve(import.meta.dirname + '/src/' + id.slice(2), importer, { skipSelf: true }) : null; } }, ",
                )
              : code.replace('defineConfig({', 'defineConfig({ resolve: { tsconfigPaths: true },'),
          );
        } else {
          // The playground selects another tsconfig; this project keeps the default one.
          const config = join(root, 'next.config.ts');
          const code = await readFile(config, 'utf8');
          await writeFile(config, code.replace(/ {2}typescript: .*\n/, ''));
        }
        await writeFile(
          join(root, source, 'components/ActionButton.tsx'),
          `import type { ComponentProps } from 'react';
export function ActionButton({ children, ...rest }: ComponentProps<'button'>) {
  return <button {...rest}>{children}</button>;
}
`,
        );
        const bulk = join(root, source, 'components/BulkActions.tsx');
        const code = await readFile(bulk, 'utf8');
        await writeFile(
          bulk,
          "import { ActionButton } from '~/components/ActionButton';\n" +
            code.replaceAll('<button', '<ActionButton').replaceAll('</button>', '</ActionButton>'),
        );
      },
    );
    await page.goto(app.url);
    await connected(page);
    await page.getByRole('checkbox', { name: '注文を選択: 42' }).check();
    await select(page, '.bulk button');
    const summary = summaryOf(page);
    await expect(summary).toContainText('onApprove', { timeout: 30000 });
    await expect(summary).toContainText('BulkActions.tsx');
    // The callback continues through the page to the request it sends.
    await expect(summary).toContainText('POST');
  });

test('react Vite: IDE full file refuses a private tail before sending any part', async ({
  page,
}) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {source:{fullFile:['src/components/InspectorLab.tsx']},inspector:{layout:'ide'},ai:{enabled:false}}",
  );
  const lab = join(app.root, 'src/components/InspectorLab.tsx');
  await writeFile(
    lab,
    (await readFile(lab, 'utf8')) +
      '\n// ' +
      'x'.repeat(14000) +
      '\n// data-private doNotDiscloseThisTail\n',
  );
  let grants = 0,
    parts = 0;
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const data = String(payload);
      if (data.includes('"fileGrant"')) grants++;
      if (data.includes('"filePart"') || data.includes('doNotDiscloseThisTail')) parts++;
    }),
  );
  await page.goto(app.url);
  await connected(page);
  await select(page, '#save');
  const card = page.locator('devanalyst-inspector #panel');
  await card.locator('.ide-tabs [data-icon=source]').click();
  const reader = card.locator('.src-reader');
  await reader.locator('.src-whole').click();
  await expect(reader).toHaveAttribute('data-state', 'unavailable');
  await expect(reader.locator('pre')).toContainText('<button');
  expect(grants).toBe(1);
  expect(parts).toBe(0);
});

test('react Vite: IDE full file follows a verified import with independent file permission', async ({
  page,
}) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {source:{fullFile:['src/components/TestProbe.tsx']},inspector:{layout:'ide'},ai:{enabled:false}}",
  );
  const lab = join(app.root, 'src/components/InspectorLab.tsx');
  await writeFile(
    join(app.root, 'src/components/TestProbe.tsx'),
    `export function probeOrders(){return Promise.resolve()}
export function ProbeBadge(){return <span>Probe badge</span>}`,
  );
  await writeFile(
    lab,
    (await readFile(lab, 'utf8')).replace('../services/orders.js', './TestProbe.js'),
  );
  await page.goto(app.url);
  await connected(page);
  await select(page, '#save');
  const card = page.locator('devanalyst-inspector #panel');
  await card.locator('.ide-tabs [data-icon=source]').click();
  const reader = card.locator('.src-reader'),
    whole = reader.locator('.src-whole'),
    pre = reader.locator('pre'),
    history = reader.locator('.src-nav nav button');
  // The component contains every text below, so wait for it and for each step in the history. A key
  // pressed while the reader repaints is lost.
  await expect(pre).toContainText('function InspectorLab', { timeout: 15000 });
  await reader
    .locator('.src-symbol')
    .filter({ hasText: /^save$/ })
    .press('Enter');
  await expect(history).toHaveCount(2);
  await expect(reader).toHaveAttribute('data-state', 'ready');
  await expect(pre).toContainText('function save');
  await expect(whole).toBeHidden();
  await reader
    .locator('.src-symbol')
    .filter({ hasText: /^probeOrders$/ })
    .press('Enter');
  await expect(pre).toContainText('function probeOrders');
  await expect(pre).not.toContainText('Probe badge');
  await whole.click();
  await expect(pre).toContainText('Probe badge');
  await reader.locator('.src-nav > button').first().click();
  await expect(pre).toContainText('function save');
  await expect(whole).toBeHidden();
  await expect(pre).not.toContainText('Probe badge');
});

test('react Vite: IDE reader fits each panel width and remains keyboard accessible in all locales', async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide'},ai:{enabled:false}}",
  );
  const card = page.locator('devanalyst-inspector #panel');
  const source = card.locator('.ide-tabs [data-icon=source]');
  const reader = card.locator('.src-reader');
  const go = reader.getByRole('link', { name: / · save$/ });
  const search = reader.getByRole('textbox');
  const tabTo = async (selector: string) => {
    for (let n = 0; n < 40; n++) {
      if (
        await card.evaluate(
          (el, selector) =>
            el.getRootNode() instanceof ShadowRoot &&
            el.matches(':focus-within') &&
            !!el.querySelector(selector + ':focus-visible'),
          selector,
        )
      )
        return;
      await page.keyboard.press('Tab');
    }
    throw Error('Unreachable keyboard control ' + selector);
  };
  for (const language of ['en', 'vi', 'ja']) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(app.url);
    await page.evaluate(
      (language) =>
        localStorage.setItem(
          'devanalyst.display.v1',
          JSON.stringify({ language, theme: 'system' }),
        ),
      language,
    );
    await page.reload();
    await connected(page);
    await page.locator('#save').focus();
    await page.keyboard.press('Alt+Shift+KeyI');
    await page.keyboard.press('Enter');
    await expect(card).toBeVisible();
    await tabTo('.ide-tabs [data-icon=source]');
    await page.keyboard.press('Enter');
    await expect(go).toBeVisible({ timeout: 15000 });
    await expect(go).toHaveCSS('text-decoration-style', 'dotted');
    await tabTo('.src-reader .src-symbol');
    await expect(reader.locator('.src-symbol:focus-visible')).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Control+f');
    await expect(search).toBeFocused();
    await expect(search).toHaveAccessibleName(
      /Find in snippet|Tìm trong đoạn mã|表示中のコードを検索/,
    );
    await page.keyboard.type('save');
    await expect(reader.locator('output')).toHaveText('1 / 3');
    await page.keyboard.press('Escape');
    await expect(reader.locator('pre')).toBeFocused();
    await expect(card).toBeVisible();
    // The search moved to its first match. The selected position restores the marked element.
    await card.locator('.src-row[data-kind=jsx]').press('Enter');
    await expect(reader.locator('pre [data-selected]').first()).toBeInViewport();
    await card.locator('.ide-top [data-icon=maximize]').press('Enter');
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      for (const width of [320, 375, 540, 760, 1100]) {
        await page.setViewportSize({ width: width + 16, height: 740 });
        await expect
          .poll(() => card.evaluate((el) => el.getBoundingClientRect().width))
          .toBe(width);
        await expect(source).toHaveAttribute('aria-pressed', 'true');
        await expect(
          reader.getByRole('button', { name: /Wrap lines|Ngắt dòng|折り返し/ }),
        ).toBeInViewport();
        await expect(reader.locator('pre [data-selected]').first()).toBeInViewport();
        const problems = await card.evaluate((el) => {
          const bounds = el.getBoundingClientRect();
          const elements = el.querySelectorAll<HTMLElement>(
            '.src-bar button,.src-nav button,.src-row,.src-code,.src-reader,.src-heading',
          );
          return Array.from(elements)
            .filter((node) => {
              const box = node.getBoundingClientRect();
              return box.width > 0 && (box.left < bounds.left - 1 || box.right > bounds.right + 1);
            })
            .map((node) => node.className);
        });
        expect(problems, language + ' ' + theme + ' ' + width).toEqual([]);
        if (theme === 'dark' && (width === 320 || width === 760))
          await card.screenshot({ path: info.outputPath(language + '-' + width + '.png') });
      }
    }
    await go.press('Enter');
    await expect(reader.locator('[data-selected]').first()).toContainText('function save');
    await expect(reader.locator('pre')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#save')).toBeFocused();
  }
});

for (const bundler of ['webpack', 'turbopack']) {
  test(
    'next ' +
      bundler +
      ': IDE follows the approval prop to its client API and invalidates a changed parent · Unit Test targets',
    async ({ page }) => {
      test.setTimeout(100000);
      const app = await fixture(
        'next',
        bundler,
        "export default {source:{include:['app/**']},inspector:{layout:'ide'},ai:{enabled:false}}",
      );
      await page.goto(app.url);
      await connected(page);
      await page.getByLabel('ステータスで絞り込み', { exact: true }).selectOption('pending');
      await page.getByLabel('注文を選択: 42', { exact: true }).check();
      const card = page.locator('devanalyst-inspector #panel'),
        reader = card.locator('.src-reader'),
        pre = reader.locator('pre');
      const calls: string[] = [];
      page.on('request', (request) => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/next-orders')
          calls.push(request.method());
      });
      const inspect = async () => {
        await select(page, '.bulk button');
        await card.locator('.ide-tabs [data-icon=tests]').click();
        await expect(card.locator('.test-targets-panel [data-kind=component]')).toContainText(
          ['canApprove'],
          { timeout: 20000 },
        );
        await card.locator('.test-conditions').evaluate((group) => {
          if (group instanceof HTMLDetailsElement) group.open = true;
        });
        await card
          .locator('.test-targets-panel')
          .getByRole('button', { name: 'canApprove', exact: true })
          .click();
        await expect(card.locator('.test-review table')).toContainText("role === 'reviewer'", {
          timeout: 15000,
        });
        await card.locator('.ide-tabs [data-icon=source]').click();
        await expect(pre).toContainText('disabled={!canApprove}', { timeout: 15000 });
        await reader.getByRole('link', { name: / · onApprove$/ }).press('Enter');
      };
      await inspect();
      await expect(pre).toHaveText('onApprove={approve}');
      for (const token of ['approve', 'execute', 'saveOrder']) {
        await reader
          .getByRole('link', { name: new RegExp(' · ' + token + '$') })
          .first()
          .press('Enter');
        await expect(pre).toContainText('function ' + token);
      }
      await expect(pre).toContainText('/api/next-orders');
      await expect(reader.locator('.src-path code')).toContainText('app/services/orders.ts:');
      const parent = join(app.root, 'app/page.tsx');
      await writeFile(
        parent,
        (await readFile(parent, 'utf8'))
          .replace('className="demo-shell"', 'className="demo-shell" data-updated="true"')
          .replace('function approve()', 'function reviewOrders()')
          .replace('onApprove={approve}', 'onApprove={reviewOrders}'),
      );
      await expect(reader).not.toContainText('/api/next-orders', { timeout: 20000 });
      await expect(page.locator('.demo-shell[data-updated]')).toBeVisible({ timeout: 20000 });
      await page.keyboard.press('Escape');
      await inspect();
      await expect(pre).toHaveText('onApprove={reviewOrders}');
      await expect(reader.getByRole('link', { name: / · approve$/ })).toHaveCount(0);
      expect(calls).toEqual([]);
    },
  );
}

for (const bundler of ['Vite', 'webpack', 'turbopack']) {
  const framework = bundler === 'Vite' ? 'react' : 'next';
  test(
    framework + ' ' + bundler + ': immediate navigation after save reads the freshly compiled JSX',
    async ({ browser }) => {
      test.setTimeout(90000);
      const app = await fixture(
        framework,
        bundler,
        "export default {inspector:{layout:'ide'},ai:{enabled:false},cache:{enabled:false}}",
      );
      const file = join(
        app.root,
        framework === 'react' ? 'src' : 'app',
        'components/InspectorLab.tsx',
      );
      const original = await readFile(file, 'utf8');
      for (const title of ['first-save', 'other-save', 'final-save']) {
        // Use a fresh client so it cannot rely on receiving an earlier HMR broadcast.
        const code = original.replace('id="save"', 'id="save" title="' + title + '"');
        const revision = createHash('sha256').update(code).digest('hex');
        await writeFile(file, code);
        const page = await browser.newPage();
        try {
          const open = async () => {
            await page.goto(app.url);
            await connected(page, bundler === 'webpack' ? 10000 : undefined);
            if (title === 'final-save') await page.locator('#counter').click();
            expect(await select(page, '#save')).toMatchObject({ status: 'VERIFIED', revision });
            await expect(page.locator('#save')).toHaveAttribute('title', title);
          };
          // During a rebuild, webpack in Next can serve the previous or a partly written chunk, also
          // without DevAnalyst. Load the page again, as a developer would. See ADR 0075.
          if (bundler === 'webpack') await expect(open).toPass({ timeout: 45000 });
          else await open();
          const panel = page.locator('devanalyst-inspector #panel');
          await panel.locator('.ide-tabs [data-icon=source]').click();
          await expect(panel.locator('.src-reader pre')).toContainText('title="' + title + '"', {
            timeout: 15000,
          });
          await expect
            .poll(() =>
              page.evaluate(
                () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection?.revision,
              ),
            )
            .toBe(revision);
          if (title === 'final-save') {
            const timeOrigin = await page.evaluate(() => performance.timeOrigin);
            const next = code.replace(title, 'after-hmr');
            await writeFile(file, next);
            await expect(page.locator('#save')).toHaveAttribute('title', 'after-hmr', {
              timeout: 20000,
            });
            await expect(panel.locator('.src-reader')).not.toContainText(title);
            await expect(page.locator('#counter')).toContainText('1');
            expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
            await page.keyboard.press('Escape');
            expect(await select(page, '#save')).toMatchObject({
              revision: createHash('sha256').update(next).digest('hex'),
            });
            await panel.locator('.ide-tabs [data-icon=source]').click();
            await expect(panel.locator('.src-reader pre')).toContainText('title="after-hmr"', {
              timeout: 15000,
            });
          }
        } finally {
          await page.close();
        }
      }
    },
  );
}

test('Local component drafts and Playwright steps follow two distinct selections', async ({
  page,
}, testInfo) => {
  test.setTimeout(60000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'en'},ai:{enabled:false}}",
    true,
    async (root) => {
      await writeFile(
        join(root, 'src/main.tsx'),
        `import {createRoot} from 'react-dom/client';
      import {useState} from 'react';
      export function Save({disabled,onClick,children}){
        return <button data-testid="order-save" disabled={disabled} onClick={onClick}>{children}</button>
      }
      function App(){
        const [done,setDone]=useState(false);
        return <main><Save disabled={done} onClick={()=>setDone(true)}>Save</Save>
          {done&&<button data-testid="order-done" aria-pressed="true">Done</button>}</main>
      }
      createRoot(document.getElementById('root')).render(<App/>);`,
      );
    },
  );
  await page.goto(app.url);
  await connected(page);
  const card = page.locator('devanalyst-inspector #panel');
  const tab = card.locator('.ide-tabs [data-icon=tests]');
  const tests = card.locator('.test-targets-panel');
  const runtime = tests.locator('.test-runtime');
  await select(page, '[data-testid=order-save]');
  await tab.click();
  await tests.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 15000 });
  const review = tests.locator('.test-review');
  await review.locator('summary').filter({ hasText: 'Local Vitest setup' }).click();
  for (const name of [
    'Redux Toolkit',
    'TanStack Query',
    'MemoryRouter',
    'Mock fetch',
    'Mock Axios',
  ])
    await review.getByRole('checkbox', { name }).check();
  await review.getByRole('button', { name: 'Confirm cases' }).click();
  await review.getByRole('button', { name: 'Generate without AI' }).click();
  const code = review.locator('.test-draft pre');
  for (const token of [
    'configureStore',
    'QueryClientProvider',
    'MemoryRouter',
    'stubGlobal',
    "vi.mock('axios'",
  ])
    await expect(code).toContainText(token);
  await tests.getByRole('button', { name: '‹ All targets' }).click();
  await runtime.locator(':scope > summary').click();
  await runtime.getByLabel(/data-testid/).fill('order-save');
  await runtime.getByRole('button', { name: 'Add click' }).click();
  await expect(page.getByTestId('order-done')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByTestId('order-save').click();
  await select(page, '[data-testid=order-done]');
  await tab.click();
  await runtime.locator(':scope > summary').click();
  await expect(runtime.locator('ul li')).toHaveCount(1);
  await runtime.getByLabel(/data-testid/).fill('order-done');
  await runtime.getByRole('button', { name: 'Generate Playwright test' }).click();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await runtime.getByRole('button', { name: 'Copy Playwright' }).click();
  const script = await page.evaluate(() => navigator.clipboard.readText());
  expect(script).toContain('await page.getByTestId("order-save").click()');
  expect(script).toContain('const control = page.getByTestId("order-done")');
  expect(script).toContain("toHaveAttribute('aria-pressed', 'true')");

  await testInfo.attach('workflow', { body: script, contentType: 'text/plain' });
  await runtime.getByRole('button', { name: 'Clear steps' }).click();
  await expect(runtime.locator('ul li')).toHaveCount(0);
  await expect(runtime.locator('pre')).toBeHidden();
});

for (const [name, jsx, selector, event] of [
  [
    'Consent',
    '<label id="target">Accept<input type="checkbox" disabled={disabled} onChange={onChange}/></label>',
    '#target',
    'onChange',
  ],
  [
    'SearchBox',
    '<label id="target">Search<input type="text" disabled={disabled} onChange={onChange}/></label>',
    '#target',
    'onChange',
  ],
  [
    'SaveForm',
    '<form onSubmit={onSubmit}><button id="target" type="submit" disabled={disabled}>Save</button></form>',
    '#target',
    'onSubmit',
  ],
] as const) {
  test(
    'Local component runs ' + name + ' with synthetic props and a mocked HTTP failure',
    async ({ page }) => {
      test.setTimeout(70000);
      const app = await fixture(
        'react',
        undefined,
        "export default {inspector:{layout:'ide',language:'en'},source:{writeTests:true,runTests:true},ai:{enabled:false}}",
        true,
        async (root) => {
          await writeFile(
            join(root, 'src/Control.tsx'),
            'export const ' + name + '=({disabled,' + event + '})=>(' + jsx + ');',
          );
          await writeFile(
            join(root, 'src/main.tsx'),
            "import {createRoot} from 'react-dom/client';import {" +
              name +
              "} from './Control';function App(){return <main><" +
              name +
              ' disabled={false} ' +
              event +
              "={()=>{}}/></main>}createRoot(document.getElementById('root')).render(<App/>);",
          );
        },
      );
      await page.goto(app.url);
      await connected(page);
      await select(page, selector);
      const panel = page.locator('devanalyst-inspector #panel');
      await panel.locator('.ide-tabs [data-icon=tests]').click();
      await panel.getByRole('button', { name, exact: true }).click({ timeout: 15000 });
      const review = panel.locator('.test-review');
      await review.locator('summary').filter({ hasText: 'Local Vitest setup' }).click();
      const profile = review.getByLabel('Mock API response');
      await expect(profile).toBeDisabled();
      await review.getByRole('checkbox', { name: 'Mock fetch' }).check();
      await profile.selectOption('unauthorized');
      await review.getByRole('button', { name: 'Confirm cases' }).click();
      await review.getByRole('button', { name: 'Generate without AI' }).click();
      const draft = review.locator('.test-draft');
      await expect(draft.locator('pre')).toContainText('status: 401');
      await expect(draft.locator('pre')).toContainText(
        'expect(' + event + ').toHaveBeenCalledTimes',
      );
      await draft.getByRole('button', { name: 'Write file / Run Vitest' }).click();
      const frame = draft.frameLocator('iframe');
      await frame.getByRole('button', { name: 'Write file and run' }).click();
      await expect(frame.getByRole('status')).toContainText('2/2 passed', { timeout: 35000 });
    },
  );
}

test('Local component answers each endpoint in order and checks how often it is called', async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'en'},source:{writeTests:true,runTests:true},ai:{enabled:false}}",
    true,
    async (root) => {
      await writeFile(
        join(root, 'src/SaveOrder.tsx'),
        `export function SaveOrder({ disabled, onClick }: { disabled: boolean; onClick(): void }) {
  async function save() {
    const response = await fetch('/api/orders', { method: 'POST', body: JSON.stringify({ name: 'Sample', note: '' }) });
    if (response.ok) onClick();
  }
  return <button id="target" disabled={disabled} onClick={() => save()}>Save</button>;
}
`,
      );
      await writeFile(
        join(root, 'src/main.tsx'),
        "import {createRoot} from 'react-dom/client';import {SaveOrder} from './SaveOrder';function App(){return <main><SaveOrder disabled={false} onClick={()=>{}}/></main>}createRoot(document.getElementById('root')).render(<App/>);",
      );
    },
  );
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/')) posts.push(request.url());
  });
  await page.goto(app.url);
  await connected(page);
  await select(page, '#target');
  const panel = page.locator('devanalyst-inspector #panel');
  await panel.locator('.ide-tabs [data-icon=tests]').click();
  await panel.getByRole('button', { name: 'SaveOrder', exact: true }).click({ timeout: 15000 });
  const review = panel.locator('.test-review');
  await review.locator('summary').filter({ hasText: 'Local Vitest setup' }).click();
  await review.getByRole('checkbox', { name: 'Mock fetch' }).check();
  await review.getByLabel('Mock API response').selectOption('endpoints');
  const api = review.locator('.test-api');
  // The request found in source prefills the first endpoint.
  await expect(api.getByLabel('Method 1')).toHaveValue('POST');
  await expect(api.getByLabel('Path 1')).toHaveValue('/api/orders');
  await review.getByRole('button', { name: 'Confirm cases' }).click();
  const generate = review.getByRole('button', { name: 'Generate without AI' });
  await api.getByLabel('Body must contain (JSON, optional) 1').fill('{"name":');
  await expect(api.getByRole('status')).toContainText('API 1 · The body must be a JSON object');
  await expect(generate).toBeDisabled();
  await api.getByLabel('Body must contain (JSON, optional) 1').fill('{"name":"Sample"}');
  await api.getByLabel('Response 1.1').selectOption('422');
  await api.getByLabel('JSON body 1.1').fill('{"message":"Invalid input"}');
  await api.getByRole('button', { name: '+ Next response 1' }).click();
  await api.getByLabel('Response 1.2').selectOption('201');
  await expect(api.getByLabel('Response 1.2')).toBeFocused();
  await api.getByLabel('Delay (ms) 1.2').fill('40');
  await api.getByLabel('Calls when enabled 1').fill('2');
  await api.getByLabel('Interactions').fill('2');
  await expect(api.getByRole('status')).toHaveText('Endpoints ready · 1');
  await panel.screenshot({ path: test.info().outputPath('endpoints.png') });
  await generate.click();
  const draft = review.locator('.test-draft');
  await expect(draft.locator('pre')).toContainText('"2 × POST /api/orders"');
  await draft.getByRole('button', { name: 'Write file / Run Vitest' }).click();
  const frame = draft.frameLocator('iframe');
  await frame.getByRole('button', { name: 'Write file and run' }).click();
  await expect(frame.getByRole('status')).toContainText('2/2 passed', { timeout: 35000 });
  // The generated file must notice a component that stops sending the reviewed payload.
  const file = join(app.root, 'src/SaveOrder.tsx');
  expect(await readFile(join(app.root, 'src/SaveOrder.component.test.ts'), 'utf8')).toContain(
    'api.settled([2])',
  );
  await writeFile(file, (await readFile(file, 'utf8')).replace("name: 'Sample'", "name: 'Other'"));
  await writeFile(
    join(app.root, 'check.config.mjs'),
    'export default {' +
      (vite7 ? "esbuild:{jsx:'automatic'}" : "oxc:{jsx:{runtime:'automatic'}}") +
      ",test:{include:['src/SaveOrder.component.test.ts']}}",
  );
  const outcome = await promisify(execFile)(
    process.execPath,
    [resolve('node_modules/vitest/vitest.mjs'), 'run', '--config', 'check.config.mjs'],
    { cwd: app.root, env: { ...process.env, NO_COLOR: '1' } },
  ).then(
    ({ stdout }) => stdout,
    (error: { stdout: string; stderr: string }) => error.stdout + error.stderr,
  );
  expect(outcome).toContain('POST /api/orders');
  expect(outcome).toMatch(/1 failed \| 1 passed/);
  expect(posts).toEqual([]);
});

test('Local form test fills in a modal and notices a form that stops validating', async ({
  page,
}) => {
  test.setTimeout(150000);
  const folder = 'src/orders/[id]/';
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'en'},source:{writeTests:true,runTests:true},ai:{enabled:false}}",
    true,
    async (root) => {
      for (const [file, code] of Object.entries(formSources)) {
        await mkdir(dirname(join(root, 'src', file)), { recursive: true });
        await writeFile(join(root, 'src', file), code);
      }
      await writeFile(
        join(root, 'src/main.tsx'),
        "import {createRoot} from 'react-dom/client';import RefundModal from './orders/[id]/RefundModal';function App(){return <main><RefundModal open orderId='A-1' onConfirm={()=>{}} onCancel={()=>{}}/></main>}createRoot(document.getElementById('root')).render(<App/>);",
      );
    },
  );
  await page.goto(app.url);
  await connected(page);
  // The label belongs to a shared component. The form is found through the mounted parents.
  await select(page, '.ant-modal span:text-is("Detail")');
  const panel = page.locator('devanalyst-inspector #panel');
  await panel.locator('.ide-tabs [data-icon=tests]').click();
  const form = panel.locator('.test-pick').first();
  await expect(form).toContainText('Form', { timeout: 15000 });
  await expect(form).toHaveAttribute('aria-label', 'RefundModal');
  await form.click();
  const review = panel.locator('.test-review');
  await expect(review).toContainText('These expectations come from the current source.');
  await expect(review.locator('summary').filter({ hasText: 'Local Vitest setup' })).toHaveCount(0);
  await review.getByRole('button', { name: 'Confirm cases' }).click();
  await expect(
    review.getByRole('button', { name: 'Generate component tests with AI' }),
  ).toBeHidden();
  await panel.screenshot({ path: test.info().outputPath('form.png') });
  await review.getByRole('button', { name: 'Generate without AI' }).click();
  const draft = review.locator('.test-draft');
  await expect(draft.locator('pre')).toContainText('blocks the untouched form');
  await draft.getByRole('button', { name: 'Write file / Run Vitest' }).click();
  const frame = draft.frameLocator('iframe');
  await frame.getByRole('button', { name: 'Write file and run' }).click();
  await expect(frame.getByRole('status')).toContainText('6/6 passed', { timeout: 45000 });
  const file = join(app.root, folder, 'RefundModal.tsx');
  const code = await readFile(file, 'utf8');
  const broken = code.replace(".required('Enter an amount.')", '');
  expect(broken).not.toBe(code);
  await writeFile(file, broken);
  await writeFile(
    join(app.root, 'check.config.mjs'),
    'export default {' +
      (vite7 ? "esbuild:{jsx:'automatic'}" : "oxc:{jsx:{runtime:'automatic'}}") +
      ",test:{include:['src/**/RefundModal.component.test.ts']}}",
  );
  const outcome = await promisify(execFile)(
    process.execPath,
    [resolve('node_modules/vitest/vitest.mjs'), 'run', '--config', 'check.config.mjs'],
    { cwd: app.root, env: { ...process.env, NO_COLOR: '1' } },
  ).then(
    ({ stdout }) => stdout,
    (error: { stdout: string; stderr: string }) => error.stdout + error.stderr,
  );
  expect(outcome).toMatch(/× R2 · blocks the untouched form/);
  expect(outcome).toMatch(/1 failed \| 5 passed/);
});

test('Playwright handoff replays an authenticated local POST across a full navigation', async ({
  page,
}) => {
  test.setTimeout(70000);
  const app = await fixture(
    'react',
    undefined,
    "export default {inspector:{layout:'ide',language:'en'},ai:{enabled:false}}",
    true,
    async (root) => {
      await writeFile(
        join(root, 'server/demo-api.ts'),
        `
  export function demoApi(){return {name:'order-fixture',configureServer(server){
    server.middlewares.use('/api/confirm',(req,res)=>{
      res.statusCode=req.method!=='POST'?405:req.headers.cookie?.split('; ').includes('demo=fixture')?201:401;
      res.end('{}');
    });
  }}}
  `,
      );
      await writeFile(
        join(root, 'src/main.tsx'),
        `
    import {createRoot} from 'react-dom/client';
    function App(){
      async function save(){
        const response=await fetch('/api/confirm',{method:'POST'});
        if(response.status===201)location.assign('/complete');
      }
      return <main>{location.pathname==='/complete'
      ? <button data-testid="finished">Finished</button>
      : <button data-testid="start-order" onClick={save}>Confirm</button>}</main>
    }
    createRoot(document.getElementById('root')).render(<App/>);
  `,
      );
    },
  );
  expect((await page.request.post(app.url + '/api/confirm')).status()).toBe(401);
  await page
    .context()
    .addCookies([{ name: 'demo', value: 'fixture', url: app.url, httpOnly: true }]);
  await page.goto(app.url);
  const card = page.locator('devanalyst-inspector #panel');
  const runtime = card.locator('.test-runtime');
  async function open(id: string) {
    await connected(page);
    await select(page, '[data-testid=' + id + ']');
    await card.locator('.ide-tabs [data-icon=tests]').click();
    await runtime.locator(':scope > summary').click({ timeout: 15000 });
    await runtime.getByLabel(/data-testid/).fill(id);
  }
  await open('start-order');
  await runtime.getByLabel('Check API after click').selectOption('POST /api/confirm');
  await runtime.getByLabel('Expected HTTP status').fill('201');
  await runtime.getByRole('button', { name: 'Add click' }).click();
  const transfer = runtime.getByText('Continue on another page', { exact: true });
  await transfer.click();
  await runtime.getByRole('button', { name: 'Export steps' }).click();
  const input = runtime.getByLabel('Workflow JSON');
  const raw = await input.inputValue();
  expect(raw).not.toMatch(/fixture|demo=|http:|Confirm/);
  await page.keyboard.press('Escape');
  await page.getByTestId('start-order').click();
  await page.waitForURL('**/complete');
  await open('finished');
  await expect(runtime.locator('ul li')).toHaveCount(0);
  await transfer.click();
  await input.fill(raw);
  await runtime.getByRole('button', { name: 'Import steps' }).click();
  await expect(runtime.locator('ul li')).toContainText(['POST /api/confirm → 201']);
  await runtime.getByRole('button', { name: 'Generate Playwright test' }).click();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await runtime.getByRole('button', { name: 'Copy Playwright' }).click();
  const spec = await page.evaluate(() => navigator.clipboard.readText());
  expect(spec).toContain('expect(response1.status()).toBe(201)');
  expect(spec).not.toContain('demo=fixture');
  // The generated test runs in a new browser. Its project supplies synthetic authentication.
  const replay = join(app.root, 'replay');
  await mkdir(replay);
  await writeFile(join(replay, 'order.spec.ts'), spec);
  await writeFile(
    join(replay, 'playwright.config.mjs'),
    "export default {workers:1,use:{storageState:{cookies:[{name:'demo',value:'fixture',domain:'127.0.0.1',path:'/',expires:-1,httpOnly:true,secure:false,sameSite:'Lax'}],origins:[]}}}",
  );
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith('TEST_') && !key.startsWith('PW_'),
    ),
  );
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [resolve('node_modules/@playwright/test/cli.js'), 'test', 'order.spec.ts', '--reporter=list'],
    { cwd: replay, env: { ...env, TEST_URL: app.url }, timeout: 35000 },
  );
  expect(stdout).toContain('1 passed');
});
