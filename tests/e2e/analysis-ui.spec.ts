import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { devanalyst, type DevAnalystPlugin } from '@sonht113/vite-plugin';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { claudeFixture } from '../active/helpers/claude-fixture.js';

let root: string, url: string, server: ViteDevServer, plugin: DevAnalystPlugin;
let cli: Awaited<ReturnType<typeof claudeFixture>>;
declare global {
  interface Window {
    inspectionTransitions: { state: string; confident: boolean }[];
  }
}
const app = `import {useState} from 'react';import {postOrder} from './service';import Private from './Private';
export default function App(){const [n,setN]=useState(0),[busy,setBusy]=useState(false),[visible]=useState(true);
function save(){setBusy(true);postOrder();window.location.assign('/orders')}
return <main><h1>日本語の注文画面</h1><button id="counter" onClick={()=>setN(n+1)}>Count {n}</button>
{visible&&<button id="save" disabled={busy} onClick={save}>保存</button>}
<button id="rare" onClick={save}>申請内容を承認する</button>
<button id="failure" onClick={save}>失敗を試す</button>
<button id="unknown" onClick={externalHandler}>確認処理</button><button id="analysis-switch" onClick={save}>解析の切り替え</button><Private/></main>}
const externalHandler=globalThis.unresolvedHandler;`;
const state = (page: Page) =>
  page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection ?? null);
const panel = (page: Page) => page.locator('devanalyst-inspector #panel');
async function open(page: Page, selector = '#save') {
  await page.locator(selector).click({ modifiers: ['Alt'], position: { x: 1, y: 1 } });
  await expect.poll(() => state(page)).not.toBeNull();
}
async function start(depth: 'shallow' | 'standard' | 'deep' = 'standard') {
  plugin = devanalyst({
    config: {
      analysis: { depth },
      ai: { enabled: true, permittedPaths: ['src/**'], timeoutMs: 8000 },
    },
    preanalysis: { claude: { executable: cli.executable } },
  });
  server = await createServer({
    root,
    configFile: false,
    plugins: [react(), plugin],
    cacheDir: join(root, 'node_modules/.vite'),
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, watch: { useFsEvents: false } },
  });
  await server.listen();
  await plugin.api.ready;
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('Missing Vite server');
  url = `http://127.0.0.1:${address.port}`;
}
async function inferenceCount() {
  return (await cli.calls()).filter((call) => call.input).length;
}
test.beforeAll(async () => {
  root = await mkdtemp(resolve('apps/playground-react/.devanalyst-analysis-ui-'));
  await mkdir(join(root, 'src'));
  cli = await claudeFixture();
  const executable = await readFile(cli.script, 'utf8');
  const marker = 'if(scenario.delay)setTimeout(finish,scenario.delay);else finish();';
  if (!executable.includes(marker)) throw new Error('Missing mock delay boundary');
  await writeFile(
    cli.script,
    executable.replace(
      marker,
      'setTimeout(finish,context.texts || context.uiText?.length ? 30 : 800);',
    ),
  );
  await writeFile(
    join(root, 'index.html'),
    '<html><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  );
  await writeFile(
    join(root, 'src/main.tsx'),
    'import {createRoot} from "react-dom/client";import App from "./App";createRoot(document.getElementById("root")!).render(<App/>);',
  );
  await writeFile(join(root, 'src/App.tsx'), app);
  await writeFile(
    join(root, 'src/service.ts'),
    'export function postOrder(){return request()} function request(){return fetch("/api/orders",{method:"POST"})}',
  );
  await writeFile(
    join(root, 'src/Private.tsx'),
    'export default function Private(){return <section data-private><button id="private">PRIVATE_RUNTIME_TEXT</button><input id="password" type="password" defaultValue="PRIVATE_PASSWORD"/></section>}',
  );
  await start();
});
test.afterAll(async () => {
  await server?.close();
  if (root) await rm(root, { recursive: true, force: true });
  if (cli) await rm(cli.root, { recursive: true, force: true });
});
test.beforeEach(async ({ page }) => {
  await page.goto(url);
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  // The screen is translated when it opens, so later inference counts belong to the test.
  await expect
    .poll(
      () => page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().translations?.state),
      { timeout: 15000 },
    )
    .toBe('READY');
});

test('hover shows prepared translations and component flow without starting AI and preserves ordinary host interaction', async ({
  page,
}) => {
  const before = await inferenceCount();
  await page.locator('#save').hover();
  await expect(panel(page)).toHaveAttribute('role', 'tooltip');
  await expect(panel(page).locator('#heading')).toHaveText('App');
  const row = (text: string) =>
    panel(page).locator('[data-testid="translation-row"]').filter({ hasText: text });
  await expect(row('保存')).toHaveText('保存Lưu');
  await expect(row('日本語の注文画面')).toHaveText('日本語の注文画面VI 日本語の注文画面');
  await expect(panel(page).locator('[data-section="conditions"]')).toContainText('visible');
  await expect(panel(page).locator('[data-section="conditions"]')).toContainText('busy');
  await expect(panel(page).locator('[data-section="actions"]')).toContainText('POST /api/orders');
  await expect(panel(page).locator('[data-section="actions"]')).toContainText('/orders');
  await expect(panel(page).locator('.analysis-content')).toBeHidden();
  const bounds = await panel(page).boundingBox();
  if (!bounds) throw new Error('Hover preview has no layout');
  await page.mouse.move(bounds.x + 12, bounds.y + 12);
  await expect(panel(page)).toHaveAttribute('role', 'region');
  await page.getByRole('button', { name: 'Open source in editor', exact: true }).focus();
  await page.mouse.wheel(0, 180);
  expect(await inferenceCount()).toBe(before);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count 1');
  expect(await inferenceCount()).toBe(before);
});

test('drafts only on explicit QA requests and keeps manual results out of Claude', async ({
  page,
}) => {
  const before = await inferenceCount();
  await page.locator('#save').hover();
  const card = panel(page);
  await card.locator('[data-tool="qa"]').waitFor();
  const rect = await card.boundingBox();
  if (!rect) throw Error('Missing preview');
  await page.mouse.move(rect.x + 12, rect.y + 12);
  await expect(card).toHaveAttribute('role', 'region');
  await card.getByRole('button', { name: 'Pin', exact: true }).click();
  await card.locator('[data-tool="qa"]').click();
  const first = card.locator('[data-case="QA-001"]');
  await first.locator('textarea').fill('private-manual-comment');
  await first.locator('select').selectOption('1');
  expect(await inferenceCount()).toBe(before);
  const draft = first.locator('.case-actions button');
  await draft.click();
  await expect(first).toContainText('Review the selected action', { timeout: 12000 });
  await expect(first).toContainText('INFERRED');
  await expect(first.locator('textarea')).toHaveValue('private-manual-comment');
  await draft.click();
  await expect(first).not.toContainText('Review the selected action');
  const calls = (await cli.calls()).filter((c) => c.input?.includes('"qaCase"'));
  expect(calls).toHaveLength(1);
  expect(calls[0]?.input).not.toMatch(
    /private-manual-comment|PRIVATE_RUNTIME_TEXT|PRIVATE_PASSWORD|src\/|Passed/,
  );
});
test('choosing English in the popup translates the screen, applies to details and survives a reload', async ({
  page,
}, testInfo) => {
  const row = (text: string) =>
    panel(page).locator('[data-testid="translation-row"]').filter({ hasText: text });
  const target = page.getByLabel('Translate to', { exact: true });
  await page.locator('#save').hover();
  await expect(target).toHaveValue('vi');
  await expect(row('日本語の注文画面')).toContainText('VI 日本語の注文画面');
  const bounds = await panel(page).boundingBox();
  if (!bounds) throw new Error('Hover preview has no layout');
  await page.mouse.move(bounds.x + 12, bounds.y + 12);
  await target.selectOption('en');
  await expect(row('保存')).toHaveText('保存Save');
  await expect(row('日本語の注文画面')).toHaveText('日本語の注文画面EN 日本語の注文画面', {
    timeout: 15000,
  });
  await expect(row('保存').locator('.translated')).toHaveAttribute('lang', 'en');
  await page.screenshot({ path: testInfo.outputPath('popup-english.png') });
  const before = await inferenceCount();
  await target.selectOption('vi');
  await expect(row('日本語の注文画面')).toContainText('VI 日本語の注文画面');
  await target.selectOption('en');
  await expect(row('日本語の注文画面')).toContainText('EN 日本語の注文画面');
  await page.reload();
  await page.locator('h1').hover();
  await expect(target).toHaveValue('en');
  await expect(panel(page)).toContainText('EN 日本語の注文画面');
  expect(await inferenceCount()).toBe(before);
  await page.keyboard.press('Escape');
  await open(page, '#unknown');
  await expect(page.getByRole('heading', { name: 'English translation' })).toBeVisible();
  const text = panel(page).locator('[data-testid="translation-text"]');
  await expect(text).toHaveText('EN 確認処理', { timeout: 15000 });
  await target.selectOption('vi');
  await expect(page.getByRole('heading', { name: 'Vietnamese translation' })).toBeVisible();
  await expect(text).toHaveText('VI 確認処理', { timeout: 15000 });
  await page.screenshot({ path: testInfo.outputPath('details-vietnamese.png') });
});

test('a screen is translated once from source texts only and reloads reuse the result', async ({
  page,
}) => {
  const requests = (await cli.calls()).flatMap((call) =>
    call.input?.includes('"to":"vi"') && call.input.includes('日本語の注文画面')
      ? [call.input]
      : [],
  );
  expect(requests).toHaveLength(1);
  expect(requests[0]).toContain('日本語の注文画面');
  expect(requests[0]).not.toMatch(/PRIVATE_|useState|onClick|src\/|Count/);
  const before = await inferenceCount();
  await page.reload();
  await page.locator('h1').hover();
  await expect(panel(page)).toContainText('VI 日本語の注文画面');
  await expect(panel(page)).not.toContainText('PRIVATE_');
  expect(await inferenceCount()).toBe(before);
});

test('turning analysis off clears an in-flight AI selection and ignores late results until explicitly re-enabled', async ({
  page,
}) => {
  await open(page, '#analysis-switch');
  await expect
    .poll(async () => (await state(page))?.ai.state, { timeout: 15000 })
    .toBe('ANALYZING');
  await page.getByRole('button', { name: 'Turn off analysis', exact: true }).click();
  await expect.poll(() => state(page)).toBeNull();
  await expect(panel(page)).toBeHidden();
  const calls = await inferenceCount();
  // The owned provider's result normally arrives after 800 ms.
  await page.waitForTimeout(1000);
  expect(await inferenceCount()).toBe(calls);
  expect(await state(page)).toBeNull();
  await expect(panel(page)).toBeHidden();
  await page.locator('#counter').click({ modifiers: ['Alt'] });
  await expect(page.locator('#counter')).toHaveText('Count 1');
  await page.getByRole('button', { name: 'Turn on analysis', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  await open(page, '#analysis-switch');
  await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
  await expect(panel(page)).toBeVisible();
});

test('Alt+Click progressively displays scoped evidence, call chains and independent copy actions', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await expect
    .poll(async () => (await state(page))?.analysis.state, { timeout: 15000 })
    .toBe('READY');
  expect((await state(page))?.ai.state).not.toBe('READY');
  await expect(panel(page).locator('#hint')).toContainText('App · src/App.tsx');
  await expect(panel(page).locator('.technical-details')).not.toHaveAttribute('open');
  await expect(panel(page).locator('[data-flow="visibility"]')).toContainText('visible');
  await expect(panel(page).locator('[data-flow="interaction"]')).toContainText('/orders');
  await expect(panel(page).locator('[data-flow="interaction"]')).toContainText('/api/orders');
  await expect(panel(page).locator('.inspection-filters')).toBeHidden();
  for (const group of ['handler', 'call', 'api', 'navigation', 'state', 'visibility', 'disabled'])
    await expect(panel(page).locator(`[data-group="${group}"] .finding`).first()).toBeAttached();
  await expect(panel(page).locator('[data-group="api"]')).toContainText('/api/orders');
  await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
  await expect(panel(page).locator('[data-group="purpose"]')).toContainText('INFERRED');
  await expect(panel(page).locator('#details')).toHaveText('保存');
  await panel(page).locator('.more-options > summary').click();
  await page.getByRole('button', { name: 'Copy original', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('保存');
  await page.getByRole('button', { name: 'Copy translation', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Lưu');
  await page.getByRole('button', { name: 'Copy analysis', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('not-evaluated');
  const sourceLink = panel(page).locator('[data-group="handler"] .source-link').first();
  const originalUrl = page.url();
  await panel(page).locator('.technical-details > summary').click();
  await sourceLink.click();
  await expect(sourceLink).toHaveAttribute('aria-expanded', 'true');
  await expect(panel(page).locator('[data-group="handler"] .source-code').first()).toContainText(
    'onClick',
  );
  expect(page.url()).toBe(originalUrl);
  await page.getByRole('searchbox', { name: 'Filter call chains' }).fill('does-not-match');
  await expect(panel(page).locator('[data-group="call"] .finding')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Filter call chains' }).fill('request');
  await expect(panel(page).locator('[data-group="call"] .finding').first()).toBeAttached();
  await page.getByLabel('All findings', { exact: true }).selectOption('INFERRED');
  await expect(panel(page).locator('.technical-details .confidence.verified')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('#counter')).toHaveText('Count 0');
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count 1');
});

test('answers explicit follow-up questions from selected source evidence without page text', async ({
  page,
}, testInfo) => {
  const frames: string[] = [];
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => frames.push(String(payload))),
  );
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  await open(page);
  await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
  const before = await inferenceCount();
  const input = panel(page).getByRole('textbox', { name: 'Follow-up question', exact: true });
  const ask = panel(page).getByRole('button', { name: 'Ask', exact: true });
  await expect(panel(page).locator('.followup')).toContainText('Claude Code');
  await input.fill('Khi nào nút này bị vô hiệu hóa?');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(ask).toBeDisabled();
  await expect
    .poll(async () => (await state(page))?.followups[0]?.lane.state, { timeout: 15000 })
    .toBe('READY');
  await expect(ask).toBeEnabled();
  const turn = panel(page).locator('.followup-turn').first();
  await expect(turn).toContainText('Khi nào nút này bị vô hiệu hóa?');
  // Model prose never exceeds INFERRED and keeps a source link.
  await expect(turn.locator('.confidence').first()).toHaveText('INFERRED');
  await expect(turn.locator('.source-link').first()).toContainText('src/App.tsx');
  expect(await inferenceCount()).toBe(before + 1);
  await input.fill('Còn khi nào thì nút này bị ẩn?');
  await ask.click();
  await expect
    .poll(async () => (await state(page))?.followups[1]?.lane.state, { timeout: 15000 })
    .toBe('READY');
  await panel(page).locator('.followup').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('inspector-followup.png') });
  const prompts = (await cli.calls()).flatMap((call) => (call.input ? [call.input] : []));
  const last = JSON.parse(prompts.at(-1) ?? '{}') as { question?: string };
  expect(last.question).toContain('Question: Còn khi nào thì nút này bị ẩn?');
  expect(last.question).toContain('Earlier question: Khi nào nút này bị vô hiệu hóa?');
  // Only the typed question leaves the page; rendered text stays local.
  expect(frames.join('')).toContain('Còn khi nào thì nút này bị ẩn?');
  expect(frames.join('')).not.toContain('保存');
  await page.keyboard.press('Escape');
  await open(page);
  expect((await state(page))?.followups).toEqual([]);
  await expect(panel(page).locator('.followup-turn')).toHaveCount(0);
  await expect(page.locator('#counter')).toHaveText('Count 0');
});

test('shows displayed state provenance and keeps source details collapsed for a new selection', async ({
  page,
}) => {
  await open(page, '#counter');
  await expect
    .poll(async () => (await state(page))?.analysis.state, { timeout: 15000 })
    .toBe('READY');
  await expect(panel(page).locator('[data-flow="value"]')).toContainText('n');
  await expect(panel(page).locator('[data-flow="value"]')).toContainText('useState(0)');
  await expect(panel(page).locator('[data-flow="interaction"]')).toContainText('setN(n+1)');
  await expect(panel(page).locator('.technical-details')).not.toHaveAttribute('open');
  await expect(panel(page).locator('.flow-summary [data-group="purpose"]')).toHaveCount(0);
  await expect(page.locator('#counter')).toHaveText('Count 0');
});

test('uncached source translation completes before deeper AI and repeated inspection avoids provider calls', async ({
  page,
}) => {
  await open(page, '#rare');
  await expect
    .poll(async () => (await state(page))?.translation.state, { timeout: 15000 })
    .toBe('READY');
  expect((await state(page))?.ai.state).not.toBe('READY');
  await expect(panel(page).locator('#details')).toHaveText('申請内容を承認する');
  await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
  const calls = await inferenceCount();
  await page.keyboard.press('Escape');
  await open(page, '#rare');
  await expect.poll(async () => (await state(page))?.ai.cache).toBe('fresh');
  await expect.poll(async () => (await state(page))?.translation.cache).toBe('fresh');
  expect(await inferenceCount()).toBe(calls);
  await expect(panel(page).locator('[data-testid="translation-status"]')).toContainText('Cached');
  const previous = (await state(page))?.requestId;
  await page.evaluate(() => history.pushState({}, '', '/orders/42?token=PRIVATE_QUERY'));
  await expect.poll(async () => (await state(page))?.requestId).not.toBe(previous);
  await expect.poll(async () => (await state(page))?.ai.cache).toBe('fresh');
  expect(await inferenceCount()).toBe(calls);
});

test('supports locales, themes, compact mode and keyboard access within a mobile viewport', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#save').focus();
  await page.keyboard.press('Alt+Shift+KeyI');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await state(page))?.analysis.state, { timeout: 15000 })
    .toBe('READY');
  await panel(page).locator('.more-options > summary').click();
  await page.getByLabel('Theme', { exact: true }).selectOption('dark');
  await page.getByLabel('Display language', { exact: true }).selectOption('vi');
  await expect(page.getByRole('heading', { name: 'Bản dịch tiếng Việt' })).toBeVisible();
  const bounds = await panel(page).boundingBox();
  expect(bounds).not.toBeNull();
  if (!bounds) throw new Error('Panel has no layout');
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: testInfo.outputPath('inspector-dark-mobile.png') });
  await page.getByLabel('Ngôn ngữ giao diện', { exact: true }).selectOption('ja');
  await expect(page.getByRole('heading', { name: 'ベトナム語訳' })).toBeVisible();
  await page.getByLabel('表示言語', { exact: true }).selectOption('en');
  await page.getByLabel('Theme', { exact: true }).selectOption('light');
  await page.getByRole('button', { name: 'Compact view', exact: true }).click();
  await expect(panel(page).locator('.analysis-content')).toBeHidden();
  await page.getByRole('button', { name: 'Show details', exact: true }).click();
  await expect(panel(page).locator('.analysis-content')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('inspector-light-mobile.png') });
  await page.keyboard.press('Escape');
  await expect(page.locator('#save')).toBeFocused();
});

test('private runtime data stays local and dynamic unsupported behavior is UNKNOWN', async ({
  page,
}) => {
  const frames: string[] = [];
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => frames.push(String(payload))),
  );
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  await open(page, '#unknown');
  await expect
    .poll(async () => (await state(page))?.analysis.state, { timeout: 15000 })
    .toBe('READY');
  await expect(panel(page).locator('.confidence.unknown').first()).toBeAttached();
  await page.keyboard.press('Escape');
  const before = await inferenceCount();
  await page.locator('#private').click({ modifiers: ['Alt'] });
  await expect(panel(page).locator('#details')).toHaveText('Private content omitted');
  expect(await state(page)).toBeNull();
  expect(frames.join('')).not.toMatch(/PRIVATE_RUNTIME_TEXT|PRIVATE_PASSWORD|確認処理/);
  expect(await inferenceCount()).toBe(before);
  expect(JSON.stringify(await cli.calls())).not.toMatch(/PRIVATE_RUNTIME_TEXT|PRIVATE_PASSWORD/);
});

test('source changes downgrade old results, preserve React state and revalidate before reuse', async ({
  page,
}) => {
  await page.locator('#counter').click();
  await open(page);
  await expect
    .poll(async () => (await state(page))?.analysis.state, { timeout: 15000 })
    .toBe('READY');
  const revision = (await state(page))?.revision;
  await page.evaluate(() => {
    window.inspectionTransitions = [];
    window.addEventListener('devanalyst:inspection', () => {
      const snapshot = window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection;
      if (snapshot)
        window.inspectionTransitions.push({
          state: snapshot.analysis.state,
          confident: snapshot.analysis.items.some((item) => item.confidence !== 'UNKNOWN'),
        });
    });
  });
  try {
    await writeFile(join(root, 'src/App.tsx'), app.replace('保存</button>', '更新</button>'));
    await expect(page.locator('#save')).toHaveText('更新');
    await expect.poll(async () => (await state(page))?.revision).not.toBe(revision);
    await expect
      .poll(async () => (await state(page))?.translation.state, { timeout: 15000 })
      .toBe('READY');
    await expect(panel(page).locator('[data-testid="translation-text"]')).toHaveText('Cập nhật');
    expect(
      await page.evaluate(() =>
        window.inspectionTransitions.some((item) => item.state === 'STALE' && !item.confident),
      ),
    ).toBe(true);
    await expect(page.locator('#counter')).toHaveText('Count 1');
  } finally {
    await writeFile(join(root, 'src/App.tsx'), app);
    await expect(page.locator('#save')).toHaveText('保存');
  }
});

test('provider failure keeps deterministic findings and browser rendering available', async ({
  page,
}, testInfo) => {
  const executable = await readFile(cli.script, 'utf8');
  const marker = 'const scenario = {};';
  if (!executable.includes(marker)) throw new Error('Missing owned mock scenario');
  await writeFile(cli.script, executable.replace(marker, 'const scenario = {mode:"malformed"};'));
  try {
    await open(page, '#failure');
    const frames = await page.evaluate(async () => {
      const samples: number[] = [];
      let previous = performance.now();
      for (let index = 0; index < 30; index++)
        await new Promise<void>((resolve) =>
          requestAnimationFrame((now) => {
            samples.push(now - previous);
            previous = now;
            resolve();
          }),
        );
      return samples;
    });
    await writeFile(
      testInfo.outputPath('analysis-ui-frame-observations.json'),
      JSON.stringify(
        {
          frames: frames.length,
          maxFrameMs: Math.max(...frames),
          meanFrameMs: frames.reduce((a, b) => a + b, 0) / frames.length,
        },
        null,
        2,
      ),
    );
    await expect
      .poll(async () => (await state(page))?.analysis.state, { timeout: 15000 })
      .toBe('READY');
    await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('FAILED');
    await expect
      .poll(async () => (await state(page))?.translation.state, { timeout: 15000 })
      .toBe('FAILED');
    await expect(panel(page).locator('[data-testid="analysis-status"]')).toContainText(
      'Unavailable',
    );
    await expect(panel(page).locator('[data-group="api"]')).toContainText('/api/orders');
    await expect(panel(page).locator('#details')).toHaveText('失敗を試す');
    expect(frames).toHaveLength(30);
    await page.keyboard.press('Escape');
    await page.locator('#counter').click();
    await expect(page.locator('#counter')).toHaveText('Count 1');
  } finally {
    await writeFile(cli.script, executable);
  }
});

test('translation and selected analysis survive a dev server restart without more inference', async ({
  page,
}) => {
  await open(page, '#rare');
  await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
  const before = await inferenceCount();
  await server.close();
  await start();
  await page.goto(url);
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  await open(page, '#rare');
  await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
  expect((await state(page))?.translation.cache).toBe('fresh');
  expect((await state(page))?.ai.cache).toBe('fresh');
  expect(await inferenceCount()).toBe(before);
});

test('changing configured analysis depth invalidates selected AI persistence', async ({ page }) => {
  await open(page, '#rare');
  await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
  const before = await inferenceCount();
  await server.close();
  await start('shallow');
  await page.goto(url);
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  await open(page, '#rare');
  await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
  expect((await state(page))?.ai.cache).toBe('miss');
  expect(await inferenceCount()).toBeGreaterThan(before);
});
