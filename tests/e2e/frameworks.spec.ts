import { expect, test, type Page } from '@playwright/test';
import { serverEventSchema, type InspectorUpdate } from '@devanalyst/core';
import { claudeFixture } from '../active/helpers/claude-fixture.js';
import { registerNextCodex } from './next-codex.live.js';
import { stopChild } from '../active/helpers/child.js';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, cp, writeFile, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve, join } from 'node:path';
import process from 'node:process';

test.use({ actionTimeout: 10000 });
const activeFixtures = new Set<() => Promise<void>>();
test.afterEach(async () => {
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
async function fixture(framework: 'react' | 'next', bundler = 'turbopack', configuration?: string) {
  const base = resolve('apps/playground-' + framework),
    root = await mkdtemp(join(base, '.devanalyst-framework-'));
  const port = await freePort();
  const files =
    framework === 'react'
      ? ['src', 'index.html', 'vite.config.ts', 'demo-api.ts', 'package.json']
      : ['app', 'next.config.ts', 'dev.mjs', 'package.json'];
  for (const file of files) await cp(join(base, file), join(root, file), { recursive: true });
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
async function connected(page: Page) {
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status), {
      timeout: 30000,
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
      await expect(page.locator('#route-action')).toBeVisible();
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
        "export default {inspector:{layout:'ide'},ai:{enabled:false}}",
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
      .replace('<Action id="first" go={first}/>', '{false && <Action id="first" go={first}/>}')
      .replace('id="second"', 'id="conditional"'),
  );
  await select(page, '#conditional');
  const card = page.locator('devanalyst-inspector #panel');
  for (const tab of ['source', 'business']) {
    await card.locator('.ide-tabs [data-icon=' + tab + ']').click();
    const section = card.locator(tab === 'source' ? '.action-evidence' : '.business-flow');
    await expect(section).toContainText('UNKNOWN');
    await expect(section).not.toContainText(/\/(left|updated)/);
  }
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
  await expect(page.getByLabel('注文を選択: 42', { exact: true })).toBeChecked();
});

// Real inference is opt-in and stays outside the offline regression suite.
if (process.env['DEVANALYST_LIVE_NEXT_CODEX'] === '1')
  registerNextCodex((bundler, config) => fixture('next', bundler, config));
