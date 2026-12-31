import { expect, test, type Locator, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { devanalyst, type DevAnalystPlugin } from '@devanalyst/vite-plugin';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { createServer as createNetServer } from 'node:net';
import { join, resolve } from 'node:path';
import { codexFixture, hasCodexSandbox } from '../active/helpers/codex-fixture.js';
import { claudeFixture } from '../active/helpers/claude-fixture.js';

let root: string, url: string, server: ViteDevServer, plugin: DevAnalystPlugin;
let cli: Awaited<ReturnType<typeof claudeFixture>>;
declare global {
  interface Window {
    inspectionTransitions: { state: string; confident: boolean }[];
  }
}
const app = `import {useState} from 'react';import {postOrder} from './service';import Private from './Private';
function Metric({title,n}){return <section><span id="metric">{title}</span><span id="total">合計: {n}</span><span id="combined">★ {title}</span></section>}
export default function App(){const [n,setN]=useState(0),[busy,setBusy]=useState(false),[visible]=useState(true);
function save(){setBusy(true);postOrder();window.location.assign('/orders')}
return <main><h1>日本語の注文画面</h1><button id="counter" onClick={()=>setN(n+1)}>Count {n}</button>
{visible&&<button id="save" disabled={busy} onClick={save}>保存</button>}
<button id="rare" onClick={save}>申請内容を承認する</button>
<button id="failure" onClick={save}>失敗を試す</button>
<button id="unknown" onClick={externalHandler}>確認処理</button><button id="analysis-switch" onClick={save}>解析の切り替え</button><Private/><Metric title="注文総数" n={n}/></main>}
const externalHandler=globalThis.unresolvedHandler;`;
const state = (page: Page) =>
  page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection ?? null);
const panel = (page: Page) => page.locator('devanalyst-inspector #panel');
/** The IDE keeps the source editor closed until it is asked for. */
async function editor(card: Locator) {
  await card
    .locator('.technical-details > button[aria-controls=devanalyst-edit-source]')
    .click({ timeout: 10000 });
  await expect(card.locator('.edit-source')).toBeVisible();
}
async function open(page: Page, selector = '#save') {
  await page.locator(selector).click({ modifiers: ['Alt'], position: { x: 1, y: 1 } });
  await expect.poll(() => state(page)).not.toBeNull();
}
// Vite 7 treats port 0 as unset and takes 5173 again. A page of the closed server would then find the
// next one, reload itself and abort the test's own navigation.
async function freePort() {
  const probe = createNetServer();
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done));
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('No port');
  await new Promise<void>((done) => probe.close(() => done()));
  return address.port;
}
async function start(
  depth: 'shallow' | 'standard' | 'deep' = 'standard',
  codex?: string,
  layout: 'classic' | 'ide' = 'classic',
  translateRuntimeText = false,
  editSource = false,
  projectChat?: 'claude' | 'codex',
  enabled = true,
  editLiterals = false,
  permittedPaths = ['src/**'],
) {
  plugin = devanalyst({
    config: {
      analysis: { depth },
      source: { editLiterals },
      inspector: { layout },
      ai: {
        enabled,
        translateRuntimeText,
        editSource,
        permittedPaths,
        timeoutMs: 8000,
        ...(codex
          ? {
              mode: 'auto-fallback',
              ...(projectChat ? { taskProviders: { chat: projectChat } } : {}),
              autoTranslate: false,
              providers: { claude: { enabled: true }, codex: { enabled: true, executable: codex } },
            }
          : {}),
      },
    },
    preanalysis: { claude: { executable: cli.executable } },
  });
  server = await createServer({
    root,
    configFile: false,
    plugins: [react(), plugin],
    cacheDir: join(root, 'node_modules/.vite'),
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: await freePort(), watch: { useFsEvents: false } },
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
      'setTimeout(finish,context.instruction==="Cancel this edit" ? 30000 : context.texts?.some(({text})=>text==="本日の受付は終了しました") ? 800 : context.texts || context.uiText?.length ? 30 : 800);',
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

test('IDE shares cached screen labels with AI off and reveals the original without changing the selected step', async ({
  page,
}) => {
  // beforeEach prepared the screen only. No selected-element result exists.
  await server.close();
  try {
    await start('standard', undefined, 'ide', false, false, undefined, false);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    const calls = await inferenceCount();
    const card = panel(page);
    const original = '申請内容を承認する';
    const translated = 'VI ' + original;
    await page.locator('#rare').hover({ modifiers: ['Alt'] });
    await expect(card.locator('.quick-title')).toContainText(translated, { timeout: 15000 });
    await expect(card.locator('.quick-edit')).toBeHidden();
    await open(page, '#rare');
    await expect.poll(async () => (await state(page))?.translation.error).toBe('AI_DISABLED');
    const value = card.locator('[data-testid=translation-text]');
    await expect(value).toHaveText(translated);
    await expect(card.locator('[data-testid=translation-status]')).toContainText(
      'Cached screen translation',
    );
    await card.locator('.ide-tabs [data-icon=business]').click();
    const action = card.locator('.business-diagram [data-kind=action]');
    await expect(action).toContainText(translated);
    await action.click();
    const proof = card.locator('.business-proof');
    await expect(proof).toBeVisible();
    const reveal = card.locator('.business-original');
    const raw = card.locator('.business-original-text');
    await expect(raw).toBeHidden();
    await expect(reveal).toHaveAccessibleName('Original Japanese text');
    await reveal.press('Enter');
    await expect(raw).toBeVisible();
    await expect(raw).toHaveText(original);
    await expect(reveal).toHaveAttribute('aria-expanded', 'true');
    await expect(action).toHaveAttribute('aria-pressed', 'true');
    await expect(proof).toBeVisible();
    await reveal.press('Space');
    await expect(raw).toBeHidden();
    await card.getByRole('button', { name: 'Zoom in' }).click();
    const target = card.getByLabel('Translate to', { exact: true });
    await card.locator('.ide-prefs').click();
    await target.selectOption('en');
    await card.locator('.ide-tabs [data-icon=business]').click();
    await expect(action.locator('.business-name')).toHaveText('Click “' + original + '”');
    await expect(reveal).toBeHidden();
    await expect(action).toHaveAttribute('aria-pressed', 'true');
    await expect(card.getByRole('button', { name: 'Reset zoom' })).toHaveText('120%');
    await expect(proof).toBeVisible();
    await card.locator('.ide-tabs [data-icon=overview]').click();
    await expect(value).toHaveText('No translation yet.');
    await expect(card.locator('[data-testid=translation-status]')).toHaveText('AI: off');
    await card.locator('.ide-prefs').click();
    await target.selectOption('vi');
    await card.locator('.ide-tabs [data-icon=overview]').click();
    await expect(value).toHaveText(translated);
    expect(await inferenceCount()).toBe(calls);
  } finally {
    await server.close();
    await start();
  }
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

test('component tools expose developer actions only and do not request QA drafts', async ({
  page,
}) => {
  const before = await inferenceCount();
  await page.locator('#save').hover();
  const card = panel(page);
  await expect(card.locator('[data-tool]')).toHaveText([
    'Visibility',
    'Business flow',
    'API impact',
  ]);
  await expect(card.locator('[data-case], [data-result=qa]')).toHaveCount(0);
  expect(await inferenceCount()).toBe(before);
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
  await expect(row('日本語の注文画面')).toBeVisible();
  await expect(row('日本語の注文画面')).toContainText('EN 日本語の注文画面');
  await target.selectOption('vi');
  await expect(page.getByRole('heading', { name: 'Vietnamese translation' })).toBeVisible();
  await expect(text).toHaveText('VI 確認処理', { timeout: 15000 });
  await expect(row('日本語の注文画面')).toContainText('VI 日本語の注文画面');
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
  const ai = panel(page).locator('.finding-sections [data-origin=ai]');
  const ast = panel(page).locator('.finding-sections [data-origin=ast]');
  await expect(ai).toHaveCount(0);
  await expect(ast.locator('h3')).toHaveText('Technical details (AST)');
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
  await expect(ai.locator('h3')).toHaveText('Business explanation (AI)');
  await expect(ai.locator('.confidence').first()).toHaveText('INFERRED');
  await expect(ai).toContainText('nút đăng ký một callback');
  await expect(ai.locator('.source-link').first()).toBeAttached();
  await expect(ai.locator('[data-group]')).toHaveCount(0);
  await expect(ast).not.toContainText('nút đăng ký một callback');
  await expect(ast.locator('[data-group=purpose] h4')).toHaveText(
    'Components, props and JSX relationships',
  );
  await expect(ast.locator('[data-group=api]')).toContainText('/api/orders');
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
  const handler = panel(page).locator('[data-group="handler"] .code-frame').first();
  const copyCode = handler.getByRole('button', { name: 'Copy code' });
  await copyCode.press('Enter');
  await expect(handler.getByRole('status')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    (await handler.locator('pre').textContent())?.trimEnd(),
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: () => Promise.reject(new Error('denied')),
    });
  });
  await copyCode.click();
  await expect(handler.getByRole('status')).toContainText('Copy unavailable');
  await sourceLink.click();
  await expect(handler).toBeHidden();
  await sourceLink.click();
  await expect(copyCode).toBeVisible();
  expect(page.url()).toBe(originalUrl);
  await page.getByRole('searchbox', { name: 'Filter call chains' }).fill('does-not-match');
  await expect(panel(page).locator('[data-group="call"] .finding')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Filter call chains' }).fill('request');
  await expect(panel(page).locator('[data-group="call"] .finding').first()).toBeAttached();
  await page.getByLabel('All findings', { exact: true }).selectOption('VERIFIED');
  await expect(ai.locator('.finding')).toHaveCount(0);
  await expect(ai).toContainText('No findings match the filters.');
  await expect(ast.locator('.confidence.verified').first()).toBeVisible();
  await page.getByLabel('All findings', { exact: true }).selectOption('INFERRED');
  await expect(ai).toContainText('nút đăng ký một callback');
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
  const pending = panel(page).locator('.followup-turn [role=status]');
  await expect(pending).toHaveText('AI is preparing an answer…');
  await expect(pending).toBeVisible();
  await expect(ask).toHaveAttribute('aria-busy', 'true');
  await expect
    .poll(async () => (await state(page))?.followups[0]?.lane.state, { timeout: 15000 })
    .toBe('READY');
  await expect(ask).toBeEnabled();
  await expect(ask).toHaveAttribute('aria-busy', 'false');
  await expect(pending).toHaveCount(0);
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
  await expect(panel(page).locator('.finding-sections h3')).toHaveText([
    'Giải thích nghiệp vụ (AI)',
    'Thông tin kỹ thuật (AST)',
  ]);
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
  await expect(panel(page).locator('[data-testid=translation-row]:visible')).toHaveCount(0);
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
    await expect(panel(page).locator('.finding-sections [data-origin=ai]')).toHaveCount(0);
    await expect(panel(page).locator('[data-origin=ast] [data-group=api]')).toContainText(
      '/api/orders',
    );
    await expect(panel(page).locator('#details')).toHaveText('失敗を試す');
    const input = panel(page).locator('.followup textarea');
    await input.fill('Which handler runs?');
    await input.press('Enter');
    const failedTurn = panel(page).locator('.followup-turn');
    await expect(failedTurn).toHaveAttribute('data-state', 'FAILED', { timeout: 15000 });
    await expect(failedTurn.locator('.ai-message')).toHaveCount(0);
    await expect(failedTurn).toContainText('Unavailable');
    await expect(panel(page).locator('.followup .followup-form button')).toBeEnabled();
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
  expect((await state(page))?.ai.destination).toEqual({ provider: 'claude', model: 'sonnet' });
  expect((await state(page))?.translation.destination).toEqual({
    provider: 'claude',
    model: 'haiku',
  });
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

test('recovers from quota and switches providers in the same tab without resetting React', async ({
  page,
}) => {
  test.skip(!hasCodexSandbox, 'Codex execution requires OS isolation');
  await server.close();
  const script = await readFile(cli.script, 'utf8');
  const profile = process.env['USERPROFILE'];
  const codexHome = process.env['CODEX_HOME'];
  try {
    if (process.platform === 'win32') {
      process.env['USERPROFILE'] = cli.root;
      process.env['CODEX_HOME'] = join(cli.root, '.codex');
    }
    await writeFile(
      cli.script,
      script.replace('const scenario = {};', 'const scenario = {mode:"quota"};'),
    );
    await start('standard', await codexFixture(cli.root));
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.state))
      .toBe('ready');
    await page.locator('#counter').click();
    await open(page);
    const menu = panel(page).locator('#ai-provider');
    const line = panel(page).locator('#ai-status');
    await expect(menu).toHaveValue('auto');
    await expect(line).toContainText('AI_QUOTA_EXHAUSTED', { timeout: 15000 });
    await expect(page.locator('#ai-switch')).toContainText('Claude Code → Codex');
    await expect(page.locator('#ai-switch')).toContainText('Quota exhausted');
    await expect(line).toContainText('Codex inference verified');
    await expect
      .poll(async () => (await state(page))?.ai.items.map((item) => item.description).join(' '), {
        timeout: 15000,
      })
      .toContain('Codex response');
    expect((await state(page))?.ai.destination?.provider).toBe('codex');
    await page.keyboard.press('Escape');
    await open(page);
    await expect.poll(async () => (await state(page))?.ai.cache).toBe('fresh');
    expect((await state(page))?.ai.destination?.provider).toBe('codex');
    await menu.selectOption('claude');
    await expect(menu).toHaveValue('claude');
    await expect(line).toContainText('no remaining Claude quota', { timeout: 12000 });
    await expect.poll(async () => (await state(page))?.analysis.state).toBe('READY');
    await menu.selectOption('codex');
    await expect(menu).toHaveValue('codex');
    // Restoring the matching cached answer does not prove a new inference.
    await expect(line).toContainText('Codex login detected', { timeout: 12000 });
    await expect.poll(async () => (await state(page))?.ai.cache).toBe('fresh');
    await page.keyboard.press('Escape');
    await open(page, '#rare');
    await expect(line).toContainText('Codex inference verified', { timeout: 12000 });
    await expect.poll(async () => (await state(page))?.ai.state, { timeout: 12000 }).toBe('READY');
    await expect(page.locator('#counter')).toHaveText('Count 1');
  } finally {
    await writeFile(cli.script, script);
    await server.close();
    if (profile === undefined) delete process.env['USERPROFILE'];
    else process.env['USERPROFILE'] = profile;
    if (codexHome === undefined) delete process.env['CODEX_HOME'];
    else process.env['CODEX_HOME'] = codexHome;
    await start();
  }
});

test('IDE localizes source evidence and keeps full details without changing the inspection', async ({
  page,
}, testInfo) => {
  await page.goto('about:blank');
  await server.close();
  try {
    await start('standard', undefined, 'ide');
    const sideEffects: string[] = [];
    page.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => {
        const type = String(payload).match(
          /"type":"(editor\.open|edit\.context|inspector\.(?:explain|ask|translate))"/,
        )?.[1];
        if (type) sideEffects.push(type);
      }),
    );
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (
        path.startsWith('/api/') ||
        (request.method() === 'POST' && path.startsWith('/__devanalyst/'))
      )
        sideEffects.push('request');
    });
    await page.goto(url);
    await expect
      .poll(
        () =>
          page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().translations?.state),
        { timeout: 15000 },
      )
      .toBe('READY');
    await open(page);
    await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
    const card = panel(page),
      hint = card.locator('#hint'),
      info = card.locator('.technical-info');
    const before = await inferenceCount();
    const current = await state(page);
    const original = await readFile(join(root, 'src/App.tsx'), 'utf8');
    sideEffects.length = 0;
    await expect(hint.locator('button')).toHaveText(/^App\.tsx:\d+:\d+$/);
    await expect(hint.locator('button')).toHaveAttribute('title', /src\/App\.tsx:\d+:\d+/);
    await expect(hint).not.toContainText('src/');
    await expect(info).not.toHaveAttribute('open');
    await expect(info.locator('[data-testid=analysis-status]')).toBeHidden();
    await card.locator('.ide-prefs').click();
    await card.getByLabel('Display language', { exact: true }).selectOption('vi');
    await card.locator('.ide-tabs [data-icon=overview]').click();
    await expect(hint.locator('.jsx-verified')).toHaveText('Đã xác minh');
    const bridge = await page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot());
    expect(bridge?.status).toBe('connected');
    if (bridge?.lastErrorScope === 'cache') {
      await expect(card.locator('#status')).toContainText('Vẫn có thể phân tích trực tiếp');
    }
    await expect(card.locator('#status')).not.toContainText('Lỗi bridge');
    await expect(card.locator('.selection-overview')).toContainText('/api/orders');
    const infoSummary = info.locator(':scope > summary');
    await expect(infoSummary).toHaveText('Chẩn đoán');
    await infoSummary.press('Enter');
    await expect(info.locator('.raw-facts')).toBeHidden();
    await expect(info.locator(':scope > code')).toHaveText(/^src\/App\.tsx:\d+:\d+$/);
    await expect(info).toContainText('Vị trí JSX');
    await expect(info.locator('[data-testid=analysis-status]')).toBeInViewport();
    for (const line of await info.locator(':scope > p').all())
      await expect(line).not.toContainText(/VERIFIED|INFERRED|UNKNOWN|Cached/);
    await card.screenshot({ path: testInfo.outputPath('localized-info.png') });
    await card.locator('.ide-tabs [data-icon=source]').click();
    const reader = card.locator('.src-reader');
    const marked = reader.locator('[data-selected]');
    await marked.getByRole('link', { name: / · save$/ }).press('Enter');
    await expect(marked.first()).toContainText('function save');
    await page.keyboard.press('Control+f');
    await reader.getByRole('textbox').fill('postOrder');
    await expect(reader.locator('output')).toHaveText('1 / 1');
    await page.keyboard.press('Escape');
    await card.locator('.ide-top [data-icon=maximize]').press('Enter');
    await reader.getByRole('button', { name: 'Quay lại', exact: true }).press('Enter');
    await expect(reader.locator('pre')).toContainText('id="save"');
    await card.locator('.ide-top [data-icon=restore]').press('Enter');
    await expect(info).toHaveAttribute('open');
    // Raw findings carry no actions of their own. The selected position has one of each.
    await expect(info.locator('.raw-findings li').first()).toBeVisible();
    await expect(info.locator('.raw-findings button')).toHaveCount(0);
    await expect(card.locator('.src-editor')).toHaveCount(1);
    await info.locator('.raw-findings [data-group=handler] a.source-link').first().click();
    await expect(reader.locator('pre')).toBeFocused();
    await expect(reader.locator('pre')).toContainText('save');
    const filter = card.locator('.inspection-filters select');
    await expect(filter.locator('option')).toHaveText([
      'Tất cả phát hiện',
      'Đã xác minh',
      'Suy luận',
      'Chưa xác định',
    ]);
    await filter.selectOption('VERIFIED');
    await expect(
      card.locator('.finding-sections [data-origin=ast] .confidence').first(),
    ).toHaveText('Đã xác minh');
    await card.locator('.ide-tabs [data-icon=business]').click();
    await expect(card.locator('.business-flow .confidence')).toHaveText('Suy luận');
    await card.locator('.ide-prefs').click();
    await card.getByLabel('Ngôn ngữ giao diện', { exact: true }).selectOption('ja');
    await card.locator('.ide-tabs [data-icon=source]').click();
    await expect(filter).toHaveValue('VERIFIED');
    await expect(
      card.locator('.finding-sections [data-origin=ast] [data-group=handler]'),
    ).toHaveAttribute('title', /このハンドラー/);
    await card.screenshot({ path: testInfo.outputPath('localized-source.png') });
    await expect(filter.locator('option')).toHaveText(['すべての結果', '確認済み', '推定', '不明']);
    await expect(hint).toContainText('確認済み');
    await card.locator('.ide-tabs [data-icon=overview]').click();
    await expect(info).toHaveAttribute('open');
    await infoSummary.press('Space');
    await expect(info).not.toHaveAttribute('open');
    expect((await state(page))?.requestId).toBe(current?.requestId);
    expect(await inferenceCount()).toBe(before);
    expect(sideEffects).toEqual([]);
    expect(await readFile(join(root, 'src/App.tsx'), 'utf8')).toBe(original);
    await infoSummary.press('Enter');
    await page.keyboard.press('Escape');
    await open(page, '#metric');
    await expect(info).not.toHaveAttribute('open');
  } finally {
    await server.close();
    await start();
  }
});

test('IDE static fields preserve redaction and links show their own destination', async ({
  page,
}) => {
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  try {
    await writeFile(
      file,
      `import {useState} from 'react';
      export default function App(){
        const [query,setQuery]=useState('');
        return <main>
          <h1>検索</h1>
          <input id="search" value={query} required maxLength={80} onChange={e=>setQuery(e.target.value)} />
          <input id="secret" type="password" />
          <div data-private><textarea id="private" /></div>
          <a id="nav" href="/orders">Orders</a>
        </main>
      }`,
    );
    await start('standard', undefined, 'ide');
    await page.goto(url);
    await expect
      .poll(
        () =>
          page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().translations?.state),
        { timeout: 15000 },
      )
      .toBe('READY');
    const before = await inferenceCount();
    const summary = panel(page).locator('.selection-overview');
    for (const id of ['search', 'secret', 'private']) {
      const input = page.locator('#' + id);
      await input.fill('PRIVATE_TYPED_VALUE');
      await input.click({ modifiers: ['Alt'] });
      await expect(panel(page)).toBeVisible();
      if (id === 'search') {
        await expect(summary).toContainText('query');
        await expect(summary).toContainText('state');
        await expect(summary).toContainText('requiredtrue');
        await expect(summary).toContainText('maxLength80');
      } else await expect(summary).toBeHidden();
      expect(await state(page)).toBeNull();
      await expect(panel(page)).not.toContainText('PRIVATE_TYPED_VALUE');
      await page.keyboard.press('Escape');
    }
    expect(await inferenceCount()).toBe(before);
    await open(page, '#nav');
    await expect(summary).toHaveAttribute('data-kind', 'link');
    await expect(summary).toContainText('/orders');
    await expect(summary).not.toContainText('setQuery');
    expect(new URL(page.url()).pathname).toBe('/');
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('IDE compact preview follows the exact control, shows state dependencies and opens the same chat', async ({
  page,
}, testInfo) => {
  test.setTimeout(60000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  try {
    await writeFile(
      file,
      `import {useState} from 'react';
      function Child(){return <a href="/child">Profile</a>}
      export default function App(){
        const [count,setCount]=useState(0),[busy]=useState(false);
        function save(){return fetch('/api/save',{method:'POST'})}
        return <main style={{padding:20}}>
          <button id="counter" onClick={()=>setCount(n=>n+1)}>Count</button>
          {count<5&&<button id="save" disabled={count>3 || busy} onClick={save}>保存</button>}
          <Child/><div data-private><button onClick={save}>NEVER_IN_PREVIEW</button></div>
        </main>
      }`,
    );
    await start('standard', undefined, 'ide');
    await page.goto(url);
    await expect
      .poll(
        () =>
          page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().translations?.state),
        { timeout: 15000 },
      )
      .toBe('READY');
    const before = await inferenceCount();
    const card = panel(page);
    const quick = card.locator('.quick-summary');
    const hover = async (selector: string) =>
      page.locator(selector).hover({ modifiers: ['Alt'], position: { x: 3, y: 3 } });
    await hover('#save');
    await expect(quick.locator('.quick-title')).toContainText('Lưu');
    await expect(card.locator('.quick-edit')).toBeHidden();
    await expect(quick.locator(':scope > .quick-flow')).toContainText('POST /api/save');
    await expect(quick.locator('.quick-gate li')).toHaveText([
      'Count is less than 5',
      'Count is at most 3',
      'No action in progress',
    ]);
    await expect(quick.locator('.quick-gate details')).not.toHaveAttribute('open');
    await expect(quick.locator('.quick-gate code')).toHaveText(['count<5', 'count>3 || busy']);
    await expect(quick).not.toContainText('NEVER_IN_PREVIEW');
    const line = await card.locator('.quick-file').innerText();
    // Clicking another control in the same mounted App keeps the open preview.
    await page.locator('#counter').click();
    await page.waitForTimeout(300);
    await expect(card.locator('.quick-file')).toHaveText(line);
    await expect(quick.locator('.quick-title')).toContainText('Lưu');
    const child = page.getByRole('link', { name: 'Profile', exact: true });
    await child.evaluate((node) =>
      node.addEventListener('click', (event) => event.preventDefault()),
    );
    await child.click();
    await expect(card.locator('#heading')).toContainText('Child');
    await expect(quick.locator('.quick-title')).toContainText('Profile');
    await expect(quick).not.toContainText('/api/save');
    await page.locator('#counter').click();
    await expect(quick.locator('.quick-title')).toContainText('Count');
    await expect(card).toHaveAttribute('role', 'tooltip');
    expect(await inferenceCount()).toBe(before);
    await hover('#counter');
    await expect(quick.locator('.quick-title')).toContainText('Count');
    await expect(quick.locator('.quick-impact')).toContainText('Lưu');
    await expect(quick.locator('.quick-impact code')).toHaveText(['count<5', 'count>3']);
    await expect(quick).not.toContainText('/api/save');
    await hover('main');
    await expect(quick.locator('.quick-type')).toHaveText('Page');
    await expect(quick).toContainText('Child');
    await expect(quick).not.toContainText('NEVER_IN_PREVIEW');
    await hover('#save');
    await expect(quick.locator(':scope > .quick-flow')).toContainText('POST /api/save');
    await expect(card).toHaveAttribute('role', 'tooltip');
    const bounds = await card.boundingBox();
    if (!bounds) throw Error('Missing compact preview');
    await page.mouse.move(bounds.x + 12, bounds.y + 12);
    await card.locator('#actions [data-icon=pin]').click();
    const pinnedBox = await card.boundingBox();
    if (!pinnedBox) throw Error('Missing pinned preview');
    await child.hover();
    await expect(quick.locator('.quick-title')).toContainText('Lưu');
    await child.click();
    await expect(quick.locator('.quick-title')).toContainText('Profile');
    await expect(card.locator('#actions [data-icon=pin]')).toHaveAttribute('aria-pressed', 'true');
    expect(await card.boundingBox()).toMatchObject({ x: pinnedBox.x, y: pinnedBox.y });
    await page
      .locator('#save')
      .evaluate((el) =>
        el.addEventListener('click', (event) => event.stopPropagation(), { once: true }),
      );
    await page.locator('#save').click();
    await expect(card.locator('.quick-file')).toHaveText(line);
    await expect(quick.locator('.quick-title')).toContainText('Lưu');
    await expect(card.locator('#ai-status')).toBeHidden();
    await card.locator('.quick-config').click();
    await expect(card.locator('#ai-status')).toBeVisible();
    await card.locator('.quick-config').click();
    const result = quick.locator('summary').filter({ hasText: 'Outcomes and errors' });
    await result.press('Enter');
    await expect(quick.locator('.quick-phase').first()).toBeVisible();
    await result.press('Space');
    await expect(quick.locator('.quick-phase').first()).toBeHidden();
    expect(await inferenceCount()).toBe(before);
    await card.locator('.quick-chat').click();
    await expect(card.locator('.followup textarea')).toBeVisible();
    await expect(card.locator('#hint')).toContainText(line);
    await expect.poll(async () => (await state(page))?.ai.state, { timeout: 15000 }).toBe('READY');
    const calls = await inferenceCount();
    await card.locator('.ide-tabs [data-icon=overview]').click();
    const overview = card.locator('.selection-overview');
    await expect(overview.locator('.overview-rules li span')).toHaveText([
      'Count is at most 3',
      'No action in progress',
    ]);
    await expect(overview).toContainText('/api/save');
    await expect(overview).not.toContainText('/child');
    await expect(card.locator('.overview-tree')).not.toHaveAttribute('open');
    await card.locator('.overview-tree summary').press('Enter');
    await card.locator('.overview-evidence>summary').press('Enter');
    expect(await inferenceCount()).toBe(calls);
    await card.locator('.ide-tabs [data-icon=business]').click();
    await expect(card.locator('.business-diagram [data-kind=action]')).toContainText('Lưu');
    await card.locator('.business-scope').selectOption('component');
    const index = card.locator('.business-index');
    await index.locator(':scope > summary').click();
    const search = index.getByRole('searchbox');
    await search.fill('保存');
    await expect(index.getByRole('button', { name: 'Click “Lưu”' })).toBeVisible();
    await search.fill('lưu');
    await expect(index.getByRole('button', { name: 'Click “Lưu”' })).toBeVisible();
    await search.fill('unmatched');
    await expect(index.getByText('No matches')).toBeVisible();
    await search.fill('Child');
    await expect(index.getByRole('button')).toHaveCount(1);
    await index.getByRole('button').click();
    await expect(card.locator('.business-diagram')).toContainText('/child');
    expect(await inferenceCount()).toBe(calls);
    await card.locator('[data-icon=compact]').click();
    await expect(quick.locator('.quick-purpose')).toContainText('nút đăng ký một callback');
    await expect(card.locator('.quick-file')).toHaveText(line);
    await page.setViewportSize({ width: 375, height: 740 });
    await expect.poll(() => card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await card.screenshot({ path: testInfo.outputPath('compact-mobile.png') });
    await page.keyboard.press('Escape');
    await hover('#counter');
    await expect(quick.locator('.quick-title')).toContainText('Count');
    await expect(quick.locator('.quick-purpose')).toHaveCount(0);
    expect(await inferenceCount()).toBe(calls);
    await page.keyboard.press('Escape');
    await page.locator('#counter').click();
    await expect(page.locator('#save')).toBeEnabled();
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('Business tab separates selected AI, scopes a page diagram and opens guarded source steps', async ({
  page,
}, testInfo) => {
  test.setTimeout(60000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  try {
    await writeFile(
      file,
      `import {useState} from 'react';
function Child(){return <button onClick={()=>window.location.assign('/profile')}>Profile</button>}
export default function App(){
 const [busy,setBusy]=useState(false),[error,setError]=useState(false),[notice,setNotice]=useState('');
 async function send(){
${('  // ' + 'prepare request '.repeat(6) + '\n').repeat(24)}  setBusy(true);setError(false);setNotice('');
  try {await fetch('/api/submit',{method:'POST'});window.location.assign('/done')}
  catch {setError(true)}
  finally {setBusy(false)}
${('  // ' + 'finish request '.repeat(6) + '\n').repeat(24)} }
 return <main style={{padding:20}}>
 <section style={{padding:15}}>{!error && <button disabled={busy} id="send" onClick={send}>Submit</button>}</section>
 <button id="cancel" onClick={()=>window.location.assign('/cancel')}>Cancel</button>
 <div contentEditable suppressContentEditableWarning><button onClick={()=>window.location.assign('/PRIVATE_ON_CLICK')}>Private</button></div>
 <article id="shell" style={{padding:12}}><Child/></article></main>}`,
    );
    await start('standard', undefined, 'ide');
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    const card = panel(page);
    const business = card.locator('.ide-tabs [data-icon=business]');
    const pane = card.locator('.business-pane');
    const diagram = pane.locator('.business-diagram');
    const actions = pane.locator('.business-actions');
    await open(page, 'main');
    await business.click();
    const loading = pane.locator('.business-message[role=status]');
    await expect(loading).toHaveText('AI is analyzing the business logic…', { timeout: 15000 });
    const status = pane.locator('.business-status');
    await expect(status).toBeVisible();
    await expect(status).toHaveText('Analyzing…');
    await expect(pane.locator('.business-results')).toHaveAttribute('aria-busy', 'true');
    const explanation = pane.locator('.finding-sections .business-section');
    const flow = pane.locator('.business-flow');
    await expect(explanation).not.toHaveAttribute('open');
    await expect(loading).toBeHidden();
    await expect(pane.locator('.business-flow + .finding-sections')).toHaveCount(1);
    await expect(diagram).toBeVisible();
    const scroll = pane.locator('.business-viewport');
    const startY = await scroll.evaluate((el) => {
      el.scrollTop = 42;
      return el.scrollTop;
    });
    await expect(pane.locator('[data-origin=ai]')).toContainText('nút đăng ký một callback', {
      timeout: 15000,
    });
    await expect(loading).toBeHidden();
    await expect(pane.locator('.business-results')).toHaveAttribute('aria-busy', 'false');
    await expect(explanation).not.toHaveAttribute('open');
    await expect(explanation.locator('.finding').first()).toBeHidden();
    await expect(diagram).toBeVisible();
    await expect(status).toHaveText('Ready');
    expect(await scroll.evaluate((el) => el.scrollTop)).toBe(startY);
    await explanation.locator('summary').press('Enter');
    await expect(explanation.locator('.finding').first()).toBeVisible();
    await expect(pane.locator('[data-origin=ast]')).toHaveCount(0);
    await expect(actions.locator('option')).toHaveCount(3);
    await expect(actions).toContainText('Profile');
    await expect(pane.locator('.business-index')).toContainText('Cancel');
    await expect(pane).not.toContainText('PRIVATE_ON_CLICK');
    const prompts = (await cli.calls()).flatMap((call) => (call.input ? [call.input] : []));
    const prompt = prompts.reverse().find((input) => input.includes('deterministicFindings'));
    expect(prompt).toContain('onClick={send}');
    expect(prompt).not.toContain('PRIVATE_ON_CLICK');
    const before = await inferenceCount();
    await expect(diagram.locator('[data-kind=disabled]')).toContainText(
      'Another action is in progress',
    );
    await expect(diagram.locator('[data-moment=after]')).toContainText('/done');
    await expect(diagram.locator('[data-moment=error]')).toContainText('Record the error');
    await expect(diagram.locator('[data-moment=always]')).toContainText('End the busy state');
    const proof = pane.locator('.business-proof');
    const divider = pane.getByRole('separator', { name: 'Resize diagram' });
    const sources = proof.locator('.business-sources');
    await expect(proof).toBeHidden();
    await expect(divider).toBeHidden();
    const primary = proof.locator('.business-code pre');
    const selected = primary.locator('.code-line[data-selected]');
    const setup = diagram.locator('.business-setup');
    await expect(setup).not.toHaveAttribute('open');
    await expect(setup.locator('summary')).toHaveText('Preparation · 3 steps');
    await setup.locator('summary').press('Enter');
    await setup.locator('button').nth(1).click();
    await expect(selected).toHaveAttribute('data-line', '30');
    await expect(selected).toContainText('setError(false)');
    await expect(divider).toHaveAttribute('aria-orientation', 'horizontal');
    await expect(divider).toHaveAttribute('aria-valuenow', '45');
    await divider.press('ArrowDown');
    await expect(divider).toHaveAttribute('aria-valuenow', '50');
    await expect(scroll).toBeInViewport();
    await expect(selected).toBeInViewport();
    await proof.getByRole('button', { name: 'Close code pane' }).click();
    await expect(proof).toBeHidden();
    await expect(setup.locator('button').nth(1)).toBeFocused();
    await expect(diagram.locator('[aria-pressed=true]')).toHaveCount(0);
    await setup.locator('summary').click();
    await diagram.locator('[data-kind=visible]').click();
    await expect(primary).toContainText('!error && <button');
    await diagram.locator('[data-kind=disabled]').click();
    await expect(primary).toContainText('<button disabled={busy}');
    await expect(primary).toContainText('Submit</button>');
    await expect(primary).not.toContainText('Cancel');
    await expect(proof.locator('.business-full')).toHaveCount(0);
    await diagram.locator('[data-kind=action]').click();
    await expect(proof.locator('.business-related pre').first()).toContainText(
      'async function send()',
    );
    const handler = proof.locator('.business-related').first();
    await handler.getByRole('button', { name: 'Show full code (54 lines)' }).click();
    await expect(handler.locator('.code-line')).toHaveCount(54);
    await expect(handler).toContainText('finish request');
    await diagram.locator('[data-moment=error] button').click();
    await expect(selected).toContainText('catch {setError(true)}');
    await diagram.locator('[data-kind=api]').press('Enter');
    await expect(pane.locator('.business-proof')).toContainText('src/App.tsx');
    const toggle = proof.locator('.business-code .business-full');
    await expect(toggle).toHaveText('Show full code (54 lines)');
    await expect(primary.locator('.code-line')).toHaveCount(32);
    await expect(primary).not.toContainText('async function send()');
    await toggle.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(primary.locator('.code-line')).toHaveCount(54);
    await expect(primary).toContainText('async function send()');
    await expect(primary).toContainText('setBusy(true)');
    await expect(primary).toContainText('finally {setBusy(false)}');
    await expect(selected).toHaveAttribute('data-line', '31');
    await expect(divider).toHaveAttribute('aria-valuenow', '50');
    await expect(diagram.locator('[data-kind=api]')).toHaveAttribute('aria-pressed', 'true');
    await card.screenshot({ path: testInfo.outputPath('split-long.png') });
    const outer = card.locator('#panel-body');
    const bodyY = await outer.evaluate((el) => {
      el.scrollTop = 45;
      return el.scrollTop;
    });
    expect(bodyY).toBeGreaterThan(0);
    await card.locator('.ide-tabs [data-icon=chat]').click();
    await business.click();
    await expect.poll(() => outer.evaluate((el) => el.scrollTop)).toBe(bodyY);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const maximize = pane.locator('.business-expand');
    await maximize.click();
    await expect(selected).toBeInViewport();
    await page.setViewportSize({ width: 836, height: 780 });
    await expect(card).toHaveCSS('width', '820px');
    await expect(divider).toHaveAttribute('aria-orientation', 'vertical');
    await expect(selected).toBeInViewport();
    await page.setViewportSize({ width: 835, height: 780 });
    await expect(divider).toHaveAttribute('aria-orientation', 'horizontal');
    await expect(selected).toBeInViewport();
    await page.setViewportSize({ width: 1280, height: 720 });
    await maximize.click();
    await expect(selected).toBeInViewport();
    await expect(selected).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(selected).toContainText("fetch('/api/submit'");
    const reading = primary.locator('[data-line="12"]');
    await reading.evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await expect(reading).toBeInViewport();
    await expect(selected).not.toBeInViewport();
    await maximize.click();
    await expect(reading).toBeInViewport();
    await maximize.click();
    await expect(reading).toBeInViewport();
    await expect(proof).not.toContainText(/Cancel|PRIVATE_ON_CLICK/);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(primary.locator('.code-line')).toHaveCount(32);
    await expect(selected).toContainText("fetch('/api/submit'");
    await pane.getByRole('button', { name: 'Zoom in' }).click();
    await expect(pane.getByRole('button', { name: 'Reset zoom' })).toHaveText('120%');
    await flow.locator(':scope > summary').click();
    await expect(diagram).toBeHidden();
    await expect(explanation.locator('.finding').first()).toBeVisible();
    await card.locator('.ide-tabs [data-icon=chat]').click();
    await business.click();
    await expect(flow).not.toHaveAttribute('open');
    await flow.locator(':scope > summary').press('Space');
    await expect(diagram).toBeVisible();
    await expect(primary).toContainText("fetch('/api/submit'");
    await expect(pane.getByRole('button', { name: 'Reset zoom' })).toHaveText('120%');
    const viewport = pane.locator('.business-viewport');
    const panAnchor = diagram.locator('[data-kind=action]');
    await panAnchor.scrollIntoViewIfNeeded();
    await expect(panAnchor).toBeInViewport();
    // At 120% the condition cards can extend beyond the viewport edges.
    // Drag the background beside the centered action, clear of both cards.
    const box = await viewport.boundingBox();
    const actionBox = await panAnchor.boundingBox();
    if (!box || !actionBox) throw new Error('No diagram viewport or action');
    const left = await viewport.evaluate((node) => node.scrollLeft);
    const y = actionBox.y + actionBox.height / 2;
    await page.mouse.move(box.x + 6, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 70, y, { steps: 5 });
    await page.mouse.up();
    expect(await viewport.evaluate((node) => node.scrollLeft)).toBeLessThan(left);
    await pane.getByRole('button', { name: 'Reset zoom' }).click();
    await pane.locator('.business-expand').click();
    await expect(card).toHaveAttribute('data-window', 'max');
    await expect(divider).toHaveAttribute('aria-orientation', 'vertical');
    await expect(divider).toHaveAttribute('aria-valuenow', '45');
    const handle = await divider.boundingBox();
    if (!handle) throw new Error('Missing vertical divider');
    const x = handle.x + handle.width / 2;
    const mid = handle.y + handle.height / 2;
    const width = await viewport.evaluate((el) => el.clientWidth);
    await page.mouse.move(x, mid);
    await page.mouse.down();
    await page.mouse.move(x + 75, mid, { steps: 5 });
    await page.mouse.up();
    expect(await viewport.evaluate((el) => el.clientWidth)).toBeGreaterThan(width + 55);
    await divider.press('Home');
    await expect(divider).toHaveAttribute('aria-valuenow', '35');
    await divider.press('ArrowRight');
    await expect(divider).toHaveAttribute('aria-valuenow', '40');
    await diagram.locator('[data-kind=api]').click();
    await expect(selected).toHaveAttribute('data-line', '31');
    await expect(primary.locator('.code-line')).toHaveCount(32);
    await expect(selected).toBeInViewport();
    const pos = await viewport.evaluate((el) => el.scrollTop);
    await expect
      .poll(() =>
        sources.evaluate((el) => {
          el.scrollTop = 120;
          return el.scrollTop;
        }),
      )
      .toBeGreaterThan(0);
    await sources.evaluate((el) => {
      el.scrollTop = 0;
    });
    expect(await viewport.evaluate((el) => el.scrollTop)).toBe(pos);
    await viewport.evaluate((el) => {
      el.scrollTop = 32;
    });
    expect(await sources.evaluate((el) => el.scrollTop)).toBe(0);
    await pane.locator('.business-expand').click();
    await expect(card).toHaveAttribute('data-window', 'normal');
    await expect(divider).toHaveAttribute('aria-valuenow', '50');
    await divider.press('Escape');
    await expect(proof).toBeHidden();
    await expect(diagram.locator('[data-kind=api]')).toBeFocused();
    await expect(card).toBeVisible();
    await diagram.locator('[data-kind=api]').press('Enter');
    await expect(selected).toHaveAttribute('data-line', '31');
    await actions.selectOption({ index: 1 });
    await expect(diagram).toContainText('/cancel');
    await flow.locator(':scope > summary').click();
    await flow.locator(':scope > summary').click();
    await expect(diagram).toContainText('/cancel');
    await expect(diagram.locator('[data-moment=error]')).toHaveCount(0);
    await expect(pane.locator('.business-proof pre')).toHaveCount(0);
    await flow.locator(':scope > summary').click();
    await card.locator('.ide-tabs [data-icon=source]').click();
    await expect(pane).toBeHidden();
    await expect(card.locator('.technical-details [data-origin=ai]')).toHaveCount(0);
    const reader = card.locator('.src-reader');
    const sourceApi = card.locator('.src-row[data-kind=api]').first();
    await expect(reader.locator('pre')).toContainText('<main');
    await sourceApi.press('Enter');
    await expect(reader.locator('[data-selected]').first()).toHaveAttribute('data-line', '31');
    const expandSource = reader.getByRole('button', { name: /Show full block/ });
    await expandSource.click();
    await expect(reader.locator('.src-more')).toHaveAttribute('aria-expanded', 'true');
    await expect(reader.locator('pre')).toContainText('async function send');
    await expect(reader.locator('pre')).not.toContainText(/Cancel|PRIVATE_ON_CLICK/);
    await reader.locator('.src-more').press('Enter');
    await expect(reader.locator('.code-line')).toHaveCount(32);
    // A late preview must never replace a new JSX selection.
    await card.locator('.src-index').evaluate((index) => {
      index.querySelector<HTMLButtonElement>('button[data-kind=api]')?.click();
      index.querySelector<HTMLButtonElement>('button[data-kind=jsx]')?.click();
    });
    await expect(reader.locator('pre')).toContainText('<main');
    await card.locator('.technical-info > summary').click();
    await expect(card.locator('.technical-info [data-origin=ast]')).toBeVisible();
    await expect(card.locator('.technical-details [data-origin=ast]')).toHaveCount(0);
    expect(await inferenceCount()).toBe(before);
    await page.keyboard.press('Escape');
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page, '#shell');
    await business.click();
    await expect(flow).toHaveAttribute('open');
    await expect(explanation).toHaveAttribute('open');
    await explanation.locator('summary').press('Space');
    await expect(pane.locator('.business-scope')).toHaveValue('component');
    await diagram.locator('[data-kind=action]').click();
    await expect(divider).toHaveAttribute('aria-valuenow', '50');
    await pane.locator('.business-expand').click();
    await expect(divider).toHaveAttribute('aria-valuenow', '40');
    await pane.locator('.business-expand').click();
    await expect(actions).toContainText('Profile');
    await pane.locator('.business-scope').selectOption('selected');
    await expect(pane).toContainText('No action flow found in this scope.');
    await expect(proof).toBeHidden();
    await expect(diagram).toHaveCount(0);
    await page.keyboard.press('Escape');
    await open(page, 'main > section');
    await business.click();
    await expect(actions.locator('option')).toHaveCount(1);
    await expect(explanation).not.toHaveAttribute('open');
    await expect(actions).toContainText('Submit');
    await page.keyboard.press('Escape');
    await open(page, '#send');
    await business.click();
    await expect(actions.locator('option')).toHaveCount(1);
    await expect(diagram).toContainText('/api/submit');
    await pane.locator('.business-scope').selectOption('component');
    await expect(actions.locator('option')).toHaveCount(3);
    await page.setViewportSize({ width: 390, height: 780 });
    await expect.poll(() => card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect
      .poll(() => viewport.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      .toBe(true);
    await card.screenshot({ path: testInfo.outputPath('business-mobile.png') });
    const index = pane.locator('.business-index');
    await index.locator(':scope > summary').press('Enter');
    await expect(index.getByRole('searchbox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(index).not.toHaveAttribute('open');
    await expect(diagram).toBeVisible();
    await actions.selectOption({ index: 1 });
    await diagram.locator('[data-kind=navigation]').click();
    await expect(primary).toContainText('/cancel');
    await pane.locator('.business-scale button').nth(2).click();
    await card.locator('.ide-prefs').click();
    await card.locator('.inspection-controls select').first().selectOption('ja');
    await business.click();
    await expect(pane.locator('.business-scope')).toHaveValue('component');
    await expect(actions).toHaveValue('1');
    await expect(primary).toContainText('/cancel');
    await expect(pane.locator('.business-reset')).toHaveText('120%');
    await expect(diagram.locator('[aria-pressed=true]')).toHaveAttribute('data-kind', 'navigation');
    expect(
      await page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().lastError),
    ).toBeNull();
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('IDE ignores a legacy Tester preference, resizes, docks, restores preferences and releases the main switch', async ({
  page,
}) => {
  await server.close();
  try {
    await start('standard', undefined, 'ide');
    await page.goto(url);
    await page.evaluate(() =>
      localStorage.setItem('devanalyst.ide.v1', JSON.stringify({ tester: true, dock: 'right' })),
    );
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page);
    const card = panel(page);
    const icon = (key: string) => card.locator('[data-icon="' + key + '"]');
    const role = (name: string) => card.getByRole('button', { name, exact: true });
    const tabs = card.locator('.ide-tabs button:visible');
    const box = async () =>
      card.evaluate((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return { x, y, width, height };
      });
    await expect(card.locator('.ide-role,[data-icon=qa]')).toHaveCount(0);
    await expect(role('Tester')).toHaveCount(0);
    await expect(role('Developer')).toHaveCount(0);
    await expect(icon('right')).toHaveAttribute('aria-pressed', 'true');
    await icon('float').click();
    await expect(tabs).toHaveText(['Overview', 'Business', 'Source', 'Unit Test', 'AI Chat']);
    await expect(card.locator('[data-result=qa]')).toBeHidden();
    await expect(card.locator('.flow-summary')).toContainText('save');
    const before = await box();
    const se = card.locator('[data-edge=se]');
    await se.hover({ position: { x: 13, y: 13 } });
    await page.mouse.down();
    await page.mouse.move(before.x + before.width - 83, before.y + before.height - 73);
    await page.mouse.up();
    expect((await box()).width).toBeLessThan(before.width - 65);
    expect((await box()).height).toBeLessThan(before.height - 55);
    const resized = await box();
    await icon('settings').click();
    await expect(card.getByRole('button', { name: 'Reset window layout' })).toBeVisible();
    await expect(card.getByLabel('Translate to', { exact: true })).toBeVisible();
    await icon('settings').click();
    await expect(tabs).toHaveText(['Overview', 'Business', 'Source', 'Unit Test', 'AI Chat']);
    await icon('chat').click();
    const question = card.locator('.followup textarea');
    await expect(question).toBeVisible();
    await question.fill('What happens when I save?');
    await question.press('Enter');
    await expect(card.locator('.followup-turn .ai-message')).toBeVisible();
    await expect(card.locator('.followup .followup-form button')).toBeDisabled();
    await expect(card.locator('.followup-answer').first()).toBeVisible({ timeout: 15000 });
    await expect(card.locator('.followup-turn .ai-message')).toHaveCount(0);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await card.locator('.technical-info > summary').click();
    await expect(card.locator('.inspection-filters input')).toBeVisible();
    await icon('left').click();
    expect((await box()).x).toBe(8);
    await icon('right').click();
    const dock = await box();
    expect(dock.x + dock.width).toBe(1272);
    await card.locator('[data-edge=w]').press('ArrowLeft');
    expect((await box()).width).toBe(dock.width + 16);
    const docked = await box();
    const title = card.locator('.ide-title');
    await icon('minimize').click();
    await title.press('ArrowLeft');
    await title.press('ArrowDown');
    expect(await box()).toMatchObject({ x: 1272 - 360 - 16, y: 24 });
    await icon('restore').click();
    expect(await box()).toEqual(docked);
    await expect(title).toBeDisabled();
    await icon('float').click();
    expect(await box()).toEqual(resized);
    await icon('minimize').click();
    const minimized = await box();
    expect(minimized.height).toBeLessThan(60);
    await title.hover({ position: { x: 12, y: 12 } });
    await page.mouse.down();
    await page.mouse.move(1, 719, { steps: 5 });
    await page.mouse.up();
    expect(await box()).toEqual({ ...minimized, x: 8, y: 720 - minimized.height - 8 });
    await title.press('ArrowRight');
    expect((await box()).x).toBe(24);
    await icon('restore').click();
    expect(await box()).toEqual(resized);
    await icon('maximize').click();
    expect((await box()).width).toBe(1264);
    await icon('restore').click();
    await icon('close').click();
    await expect(page.locator('devanalyst-inspector #analysis-toggle')).toBeVisible();
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await page.locator('#save').click({ modifiers: ['Alt'], position: { x: 1, y: 1 } });
    await expect(card).toHaveAttribute('data-tab', 'overview');
    await expect(tabs).toHaveText(['Overview', 'Business', 'Source', 'Unit Test', 'AI Chat']);
    expect(await page.evaluate(() => localStorage.getItem('devanalyst.ide.v1'))).not.toContain(
      'tester',
    );
    expect(await box()).toEqual(resized);
    await page.setViewportSize({ width: 375, height: 580 });
    await expect.poll(async () => (await box()).width).toBe(359);
    await expect.poll(() => card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await icon('settings').click();
    await role('Reset window layout').click();
    await card.locator('#analysis-toggle').click();
    await expect(card).toBeHidden();
    await expect(page.locator('devanalyst-inspector #analysis-toggle')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  } finally {
    await server.close();
    await start();
  }
});

test('Overview navigates the live component tree in both directions and keeps repeated elements distinct', async ({
  page,
}) => {
  test.setTimeout(60000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  try {
    const labels = Array.from(
      { length: 14 },
      (_, index) => '<span>見出し' + index + '</span>',
    ).join('');
    await writeFile(
      file,
      `
      function Row({id}) {return <button onClick={()=>window.location.assign('/row')}>明細{id}</button>}
      function Table() {return <section>{[1,2].map(id=><Row key={id} id={id}/>)}</section>}
      function Empty() {return <span>空</span>}
      export default function App(){
        return <main style={{padding: 12}}><Table/>{false && <Empty/>}
          <div data-private><Row id={3}/></div>${labels}</main>
      }`,
    );
    await start('standard', undefined, 'ide');
    // A busy page reports `toggle` late. The panel must already know which group was opened.
    await page.addInitScript(() => {
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (type, listener, options) {
        const late =
          type === 'toggle' &&
          this instanceof HTMLDetailsElement &&
          typeof listener === 'function' &&
          ((event: Event) => setTimeout(() => listener.call(this, event), 1500));
        add.call(this, type, late || listener, options);
      };
    });
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page, 'main');
    const card = panel(page);
    const tree = card.locator('.overview-tree');
    const node = (name: string) => tree.getByRole('button', { name, exact: true });
    const row = tree.locator('[data-depth="2"]').getByRole('button', { name: 'Row', exact: true });
    const translations = card.locator('details[data-section=translation]');
    await expect(row).toBeVisible();
    await expect(card.locator('.inspection-details [data-section]')).toHaveCount(2);
    await expect(tree.locator('xpath=following-sibling::*[1]')).toHaveClass('component-view');
    await expect(translations).not.toHaveAttribute('open');
    await translations.locator(':scope > summary').click();
    await expect(translations).toHaveAttribute('open');
    await expect(node('App')).toHaveAttribute('aria-current', 'true');
    await node('Toggle children of Table').press('Enter');
    await expect(row).toBeHidden();
    await page.locator('section button').nth(1).click();
    await expect(row).toHaveAttribute('aria-current', 'true');
    await expect(tree.locator('.tree-instance')).toHaveText('#2');
    await expect(translations).toHaveAttribute('open');
    await expect(page).toHaveURL(url + '/');
    await node('App').click();
    await expect(node('App')).toHaveAttribute('aria-current', 'true');
    await node('Empty').click();
    await expect(tree.getByRole('status')).toContainText('No matching element');
    await expect(node('App')).toHaveAttribute('aria-current', 'true');
    await tree
      .locator('[data-depth="1"] > .tree-row')
      .getByRole('button', { name: 'Row', exact: true })
      .click();
    await expect(tree.getByRole('status')).toContainText('No matching element');
    await expect(node('App')).toHaveAttribute('aria-current', 'true');
    const boxes = page.locator('devanalyst-inspector #boxes .tree-preview');
    await row.hover();
    await expect(boxes).toHaveCount(2);
    await expect(node('App')).toHaveAttribute('aria-current', 'true');
    await row.click();
    await expect(tree.locator('.tree-picker button')).toHaveCount(2);
    const first = node('Row 1');
    await first.focus();
    await expect(boxes).toHaveCount(1);
    await expect
      .poll(() => boxes.first().boundingBox())
      .toEqual(await page.locator('section button').first().boundingBox());
    await first.press('Enter');
    await expect(row).toHaveAttribute('aria-current', 'true');
    await expect(tree.locator('.tree-instance')).toHaveText('#1');
    await expect(card.locator('#details')).toHaveText('明細 1');
    await expect(boxes).toHaveCount(0);
    await card.locator('.ide-tabs [data-icon=business]').click();
    await expect(tree).toBeHidden();
    await expect(card.locator('.business-diagram')).toContainText('/row');
    await card.locator('.ide-tabs [data-icon=overview]').click();
    await expect(row).toHaveAttribute('aria-current', 'true');
    await node('Table').click();
    await expect(card.locator('#heading')).toContainText('Table');
    await expect(node('Table')).toHaveAttribute('aria-current', 'true');
    await expect(node('App')).toBeVisible();
    await page.setViewportSize({ width: 375, height: 700 });
    await expect.poll(() => tree.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(page).toHaveURL(url + '/');
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('IDE overview shows component structure and reuses translations for props, separate text nodes and numeric labels', async ({
  page,
}) => {
  await server.close();
  try {
    await start('standard', undefined, 'ide');
    await page.goto(url);
    await expect
      .poll(
        () =>
          page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().translations?.state),
        { timeout: 15000 },
      )
      .toBe('READY');
    const card = panel(page);
    const text = card.locator('[data-testid="translation-text"]');
    const status = card.locator('[data-testid="translation-status"]');
    await page.locator('#metric').hover({ modifiers: ['Alt'] });
    await expect(
      card.locator('[data-testid=translation-row]').filter({ hasText: '注文総数' }),
    ).toContainText('VI 注文総数');
    const rows = card.locator('[data-testid=translation-row]');
    const compact = await rows.allTextContents();
    expect(compact.length).toBeGreaterThan(1);
    await open(page, '#metric');
    await expect.poll(async () => (await state(page))?.translation.error).toBe('NO_STATIC_TEXT');
    await expect(text).toHaveText('VI 注文総数');
    await expect(status).toContainText('INFERRED');
    const group = card.locator('.inspection-details [data-section=translation]');
    const structure = card.locator('.inspection-details [data-section=structure]');
    await expect(group).toBeVisible();
    await expect(group).not.toHaveAttribute('open');
    await expect(group.locator('[data-testid=translation-row]')).toHaveText(
      compact.filter((row) => row !== '注文総数VI 注文総数'),
    );
    await expect(group.locator('[aria-current=true]')).toHaveCount(0);
    await expect(structure.locator('summary')).toHaveText('Structure');
    await expect(structure).not.toHaveAttribute('open');
    await structure.locator('summary').click();
    await expect(structure.getByRole('listitem')).toHaveText(['Metric']);
    await group.locator(':scope > summary').click();
    const total = rows.filter({ hasText: '合計' });
    await expect(total).toBeVisible();
    await group.locator(':scope > summary').click();
    await expect(total).toBeHidden();
    await expect(text).toBeVisible();
    await group.locator(':scope > summary').click();
    await card.locator('.ide-prefs').click();
    await expect(group).toBeHidden();
    await expect(structure).toBeHidden();
    await card.getByLabel('Translate to', { exact: true }).selectOption('en');
    await card.locator('.ide-tabs [data-icon=overview]').click();
    await expect(text).toHaveText('EN 注文総数', { timeout: 15000 });
    await expect(total).toContainText('EN 合計');
    const original = card.locator('#details');
    const outline = page.locator('devanalyst-inspector #boxes .text-selection');
    const active = page.locator('devanalyst-inspector #boxes .active-selection');
    await page.locator('#total').click();
    await expect(original).toHaveText(/合計:\s*0/);
    await expect(text).toHaveText('EN 合計: 0');
    await expect(structure.getByRole('listitem')).toHaveText(['Metric']);
    async function expectOutline(boxes: typeof outline, selector: string) {
      const fragments = await page
        .locator(selector)
        .evaluate((el) =>
          [...el.getClientRects()].map(({ x, y, width, height }) => [x, y, width, height]),
        );
      await expect
        .poll(() =>
          boxes.evaluateAll((nodes) =>
            nodes.map((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return [x, y, width, height];
            }),
          ),
        )
        .toEqual(fragments);
    }
    await expectOutline(outline, '#total');
    await expect(outline.first()).toHaveCSS('border-top-style', 'dashed');
    await expect(active).toHaveCSS('border-top-style', 'solid');
    await expectOutline(active, '#metric');
    await page.locator('#combined').click();
    await expect(original).toHaveText('★ 注文総数');
    await expect(text).toHaveText('EN 注文総数');
    await expectOutline(active, '#metric');
    await expectOutline(outline, '#combined');
    await expect(status).toContainText('Partial result');
    await expect(group.locator('[data-testid=translation-row]')).toHaveCount(compact.length);
    await page.locator('#counter').click();
    await expect(page.locator('#counter')).toHaveText('Count 1');
    await expect(original).toHaveText('Count 1');
    await expect(card.locator('#heading')).toContainText('App');
    await expect(active).toHaveCount(0);
    await expect(outline).toHaveCount(0);
    await expect(card).toHaveAttribute('data-tab', 'overview');
    await page.locator('#metric').click();
    await expect(card.locator('#heading')).toContainText('Metric');
    await expect(original).toHaveText('注文総数');
    await expect(active).toHaveCount(0);
    await expect(outline).toHaveCount(0);
    await page.locator('#combined').click();
    await expectOutline(active, '#metric');
    await expectOutline(outline, '#combined');
    await page.locator('#metric').click();
    await expectOutline(outline, '#metric');
    await expect(active).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Escape');
    await expect(outline).toHaveCount(0);
    await expect(active).toHaveCount(0);
    await page.locator('section:has(> #metric)').evaluate((el) => {
      el.style.padding = '12px';
    });
    await open(page, 'section:has(> #metric)');
    await page.locator('#total').click();
    await expect(text).toHaveText('EN 合計: 1');
    await expectOutline(active, 'section:has(> #metric)');
    await expectOutline(outline, '#total');
    await page.keyboard.press('Escape');
    await open(page, '#total');
    await expect(text).toHaveText('EN 合計: 1');
    const english = await rows.allTextContents();
    expect(english.length).toBe(compact.length);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await page.locator('#metric').click();
    await card.locator('.ide-tabs [data-icon=overview]').click();
    await expect(text).toHaveText('EN 合計: 1');
    await expect(group.locator('[data-testid=translation-row]')).toHaveText(english);
    await expect(structure.locator('li')).toHaveText(['Metric']);
    await card.getByRole('button', { name: 'Compact view', exact: true }).click();
    await expect(rows).toHaveText(english);
    await card.locator('[data-icon=details]').click();
    await expect(group).toBeVisible();
    await page.locator('#total').evaluate((el) => {
      el.textContent = '動的な未登録文字列';
    });
    await expect(text).toHaveText('No translation yet.');
    await expect(status).toContainText('UNKNOWN');
    await expect(card.getByRole('button', { name: 'Translate this text' })).toHaveCount(0);
    expect(JSON.stringify(await cli.calls())).not.toContain('動的な未登録文字列');
    await page.keyboard.press('Escape');
    await open(page, 'h1');
    await expect(structure.locator('.tree-root')).toHaveText('App');
    await structure.locator('summary').press('Enter');
    await expect(structure.locator('[data-depth="1"]').filter({ hasText: 'Metric' })).toBeVisible();
  } finally {
    await server.close();
    await start();
  }
});

test('runtime text is sent only by the translate button and the answer stays with its selection', async ({
  page,
}) => {
  await server.close();
  const text = '本日の受付は終了しました';
  const other = '明日の受付は準備中です';
  const sent: string[] = [];
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string') return;
      const frame: { type?: string; payload?: { text?: string } } = JSON.parse(payload);
      if (frame.type === 'runtime.text' && frame.payload?.text) sent.push(frame.payload.text);
    }),
  );
  try {
    await start('standard', undefined, 'ide', true);
    await page.goto(url);
    await expect
      .poll(() =>
        page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().translations?.state),
      )
      .toBe('READY');
    await page.locator('#total').evaluate((el, value) => {
      el.textContent = value;
    }, text);
    await page.locator('#combined').evaluate((el, value) => {
      el.textContent = value;
    }, other);
    await open(page, '#total');
    const card = panel(page);
    const result = card.locator('[data-testid=translation-text]');
    const status = card.locator('[data-testid=translation-status]');
    const action = card.getByRole('button', { name: 'Translate this text', exact: true });
    await expect(action).toBeVisible();
    await expect(result).toHaveText('No translation yet.');
    expect(sent).toEqual([]);
    await action.click();
    await expect(status).toContainText('Translating');
    await page.locator('#combined').click();
    await expect(card.locator('#details')).toHaveText(other);
    await expect(action).toBeVisible();
    await expect(result).toHaveText('No translation yet.');
    await expect(action).toBeEnabled();
    expect(sent).toEqual([text]);
    await page.locator('#total').click();
    await expect(result).toHaveText('VI ' + text);
    await expect(action).toBeHidden();
    await page.locator('#metric').click();
    await expect(result).toHaveText('VI 注文総数');
    await expect(action).toBeHidden();
    expect(sent).toEqual([text]);
    await page.keyboard.press('Escape');
    await page.locator('#private').click({ modifiers: ['Alt'] });
    await expect(card.locator('#details')).toHaveText('Private content omitted');
    await expect(action).toBeHidden();
    expect(sent).toEqual([text]);
  } finally {
    await server.close();
    await start();
  }
});

for (const layout of ['ide', 'classic'] as const) {
  test(
    'Quick edit ' +
      layout +
      ' defers a translation miss until requested and reuses the source cache',
    async ({ page }) => {
      test.setTimeout(50000);
      await server.close();
      const file = join(root, 'src/App.tsx');
      const original = await readFile(file, 'utf8');
      const text = 'Run action ' + layout;
      const source =
        'export default function App(){const busy=false,visible=true;return <><button id="act" disabled={busy}>' +
        text +
        '</button><button id="save">保存</button></>}';
      try {
        await writeFile(file, source);
        await start('standard', undefined, layout, false, true);
        const card = panel(page);
        const action = card.getByRole('button', { name: 'Translate with AI', exact: true });
        const result = card.locator('[data-testid=translation-text]');
        async function quick(selector = '#act') {
          await page.goto(url);
          await expect
            .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
            .toBe('connected');
          await page.locator(selector).hover();
          await expect(card.locator('.quick-edit')).toBeVisible({ timeout: 10000 });
          const box = await card.boundingBox();
          if (!box) throw new Error('Missing compact panel');
          await page.mouse.move(box.x + 12, box.y + 12);
          await card.locator('.quick-edit').click();
          await expect(card.locator('.edit-source textarea')).toBeVisible();
          await expect.poll(async () => (await state(page))?.ai.error).toBe('EXPLAIN_DEFERRED');
        }
        const overview = async () => {
          if (layout === 'ide') await card.locator('.ide-tabs [data-icon=overview]').click();
        };
        const before = await inferenceCount();
        await quick();
        await expect
          .poll(async () => (await state(page))?.translation.error)
          .toBe('TRANSLATION_DEFERRED');
        expect(await inferenceCount()).toBe(before);
        const input = card.locator('.edit-source textarea');
        await input.fill('Disable when !visible too');
        await expect(
          card.locator('.edit-source').getByRole('button', { name: 'Review diff' }),
        ).toBeEnabled();
        await input.press('Enter');
        const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
        await expect(frame.locator('.inline .new').first()).toContainText('!visible', {
          timeout: 12000,
        });
        await frame.getByRole('button', { name: 'Reject' }).press('Enter');
        await expect(page.locator('devanalyst-inspector .edit-dialog:modal')).toBeHidden();
        expect(await inferenceCount()).toBe(before + 1);
        await overview();
        await expect(action).toBeVisible();
        await action.evaluate((node) => node.dispatchEvent(new MouseEvent('click')));
        await expect(action).toBeVisible();
        await action.press('Enter');
        await expect(result).toHaveText('VI ' + text, { timeout: 10000 });
        await expect(action).toBeHidden();
        expect((await state(page))?.ai.error).toBe('EXPLAIN_DEFERRED');
        expect(await inferenceCount()).toBe(before + 2);
        if (layout === 'ide') {
          await server.close();
          await start('standard', undefined, layout, false, true);
        }
        await quick();
        await overview();
        await expect(result).toHaveText('VI ' + text);
        await expect.poll(async () => (await state(page))?.translation.cache).toBe('fresh');
        await expect(action).toBeHidden();
        expect(await inferenceCount()).toBe(before + 2);
        await quick('#save');
        await overview();
        await expect(result).toHaveText('Lưu');
        await expect
          .poll(async () => (await state(page))?.translation.items[0]?.description)
          .toBe('Lưu');
        await expect(action).toBeHidden();
        expect(await inferenceCount()).toBe(before + 2);
        expect(await readFile(file, 'utf8')).toBe(source);
      } finally {
        await server.close();
        await writeFile(file, original);
        await start();
      }
    },
  );
}

test('Quick edit defers Explain and preserves an oversized refinement without spending another AI request', async ({
  page,
}) => {
  test.setTimeout(45000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const source = app.replace('id="save"', 'id="save" data-note="' + 'order '.repeat(1290) + '"');
  try {
    await writeFile(file, source);
    await start('standard', undefined, 'ide', false, true);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    const card = panel(page);
    const quick = card.locator('.quick-edit');
    await page.locator('#save').hover();
    await expect(quick).toBeVisible({ timeout: 10000 });
    const bounds = await card.boundingBox();
    if (!bounds) throw new Error('Missing panel');
    await page.mouse.move(bounds.x + 12, bounds.y + 12);
    const before = (await cli.calls()).length;
    const explanations = async () =>
      (await cli.calls())
        .slice(before)
        .filter((call) => call.input?.includes('Explain the selected UI'));
    await quick.click();
    const composer = card.locator('.edit-source');
    await expect(composer.locator('.edit-budget')).toContainText('smaller target');
    await composer.locator('textarea').fill('Rename');
    await composer.locator('textarea').press('Enter');
    const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
    await expect(frame.locator('#requests')).toHaveText('7', { timeout: 15000 });
    await expect(frame.getByRole('status')).toContainText('Input budget exceeded');
    const draft = await frame.locator('[name=key]').inputValue();
    const calls = await inferenceCount();
    await frame.locator('textarea').fill('Add a title');
    await frame.locator('textarea').press('Enter');
    await expect(frame.locator('#send')).toBeDisabled();
    await expect(frame.locator('#requests')).toHaveText('7');
    await expect(frame.locator('[name=key]')).toHaveValue(draft);
    await expect(frame.locator('#version')).toHaveText('v1');
    await expect(frame.getByRole('button', { name: 'Apply' })).toBeEnabled();
    expect(await inferenceCount()).toBe(calls);
    expect(await explanations()).toHaveLength(0);
    await frame.getByRole('button', { name: 'Reject' }).click();
    await card.locator('.ide-tabs [data-icon=business]').click();
    await card.locator('.finding-sections .business-section > summary').click({ timeout: 5000 });
    await expect.poll(async () => (await explanations()).length, { timeout: 15000 }).toBe(1);
    await expect(card.locator('.business-status')).toHaveText('Ready', { timeout: 15000 });
    expect(await readFile(file, 'utf8')).toBe(source);
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('Quick edit local permission with AI off reviews one quoted value and undoes without a CLI', async ({
  page,
}) => {
  test.setTimeout(45000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const fixture = `export default function App(){return <main><button id="save" title='Save'>Save</button>{[1,2].map(n=><button key={n} className="row">Repeat</button>)}</main>}`;
  try {
    await writeFile(file, fixture);
    await start('standard', undefined, 'ide', false, false, undefined, false, true);
    const before = await cli.calls();
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page);
    const card = panel(page);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await editor(card);
    const composer = card.locator('.edit-source');
    const menu = composer.locator('.edit-picker select');
    await expect(menu).toBeVisible({ timeout: 10000 });
    await expect(menu.locator('option')).toHaveCount(3);
    await menu.selectOption({
      label: await menu.locator('option').filter({ hasText: 'Attribute' }).innerText(),
    });
    await expect(composer.locator('.coding-options')).toBeHidden();
    await expect(composer.locator('textarea')).toBeHidden();
    await expect(composer.locator('.coding-preview pre')).toHaveText("title='Save'");
    const value = "  注文 ' & {safe}  ";
    await composer.locator('.literal-value').fill(value);
    await composer.getByRole('button', { name: 'Review local diff' }).click();
    const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
    const apply = frame.getByRole('button', { name: 'Apply' });
    await expect(apply).toBeEnabled();
    await expect(frame.locator('.refine')).toBeHidden();
    await expect(frame.locator('.summary')).toContainText('No AI request');
    expect(await readFile(file, 'utf8')).toBe(fixture);
    await apply.click();
    await expect(page.locator('#save')).toHaveAttribute('title', value);
    expect(await readFile(file, 'utf8')).toBe(
      fixture.replace("title='Save'", "title='  注文 &#39; &#38; &#123;safe&#125;  '"),
    );
    const toast = page.frameLocator('devanalyst-inspector .edit-dialog.toast iframe');
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(toast.locator('h1')).toHaveText('Change undone');
    expect(await readFile(file, 'utf8')).toBe(fixture);
    await page.keyboard.press('Escape');
    await open(page, 'main button:nth-child(2)');
    await card.locator('.ide-tabs [data-icon=source]').click();
    await expect(composer).toBeHidden();
    await editor(card);
    await expect(composer.locator('.edit-picker')).toBeHidden();
    await expect(composer.getByRole('button', { name: 'Review local diff' })).toBeDisabled();
    expect(await cli.calls()).toEqual(before);
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('Draft checks warn without blocking approval and send only selected numeric diagnostics', async ({
  page,
}) => {
  test.setTimeout(60000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const fixture = 'export default function App(){return <button id="save">Save</button>}';
  try {
    await writeFile(file, fixture);
    await start('standard', undefined, 'ide', false, true);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page);
    const card = panel(page);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await editor(card);
    const composer = card.locator('.edit-source');
    await composer.locator('textarea').fill('Introduce two errors');
    await composer.getByRole('button', { name: 'Review diff' }).click();
    const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
    const checks = frame.locator('#checks');
    await expect(checks.locator('summary')).toContainText('2 new', { timeout: 15000 });
    await expect(frame.getByRole('button', { name: 'Apply' })).toBeEnabled();
    await checks.locator('summary').click();
    const boxes = checks.locator('input');
    await expect(boxes).toHaveCount(2);
    await expect(boxes.first()).toBeVisible();
    await boxes.first().check();
    const follow = frame.getByRole('textbox', { name: 'Request further changes' });
    await follow.fill('Fix selected error');
    await follow.press('Enter');
    await expect(frame.locator('#version')).toHaveText('v2', { timeout: 15000 });
    await expect(checks.locator('summary')).toContainText('0 new');
    const calls = (await cli.calls()).filter((call) => call.input?.includes('Fix selected error'));
    const draft =
      '<button disabled={typeof unknownOne === typeof unknownTwo} id="save">Save</button>';
    expect(JSON.parse(calls.at(-1)?.input ?? 'null')).toEqual({
      fragment: '<button id="save">Save</button>',
      draft,
      instruction: 'Fix selected error',
      diagnostics: [{ code: 2304, line: 1, column: draft.indexOf('unknownOne') + 1 }],
    });
    await frame.locator('#baseline').selectOption('1');
    await frame.locator('#use-draft').click();
    await expect(frame.locator('#version')).toHaveText('v1');
    await expect(checks.locator('summary')).toContainText('2 new');
    await expect(checks.locator('input:checked')).toHaveCount(0);
    expect(await readFile(file, 'utf8')).toBe(fixture);
    await frame.getByRole('button', { name: 'Apply' }).click();
    const toast = page.frameLocator('devanalyst-inspector .edit-dialog.toast iframe');
    await expect(toast.locator('h1')).toHaveText('File updated');
    expect(await readFile(file, 'utf8')).toBe(
      fixture.replace('<button id="save">Save</button>', draft),
    );
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(toast.locator('h1')).toHaveText('Change undone');
    expect(await readFile(file, 'utf8')).toBe(fixture);
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});
test('Structured Edit reviews only the selected attributes and applies and undoes them together', async ({
  page,
}) => {
  test.setTimeout(50000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const fixture =
    'export default function App(){return <button title="Save" id="save" aria-label="Send" className="plain">Save</button>}';
  try {
    await writeFile(file, fixture);
    await start('standard', undefined, 'ide', false, true);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page);
    const card = panel(page);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await editor(card);
    const composer = card.locator('.edit-source');
    const menu = composer.locator('.edit-picker select');
    await expect(menu).toBeVisible({ timeout: 10000 });
    await menu.selectOption({
      label: await menu.locator('option').filter({ hasText: '· title' }).innerText(),
    });
    await composer.locator('.edit-method select').selectOption('attribute');
    await composer.locator('textarea').fill('Update both attributes');
    const extras = composer.locator('.additional-attributes');
    await expect(extras.locator('input:checked')).toHaveCount(0);
    await extras.getByRole('checkbox', { name: /aria-label/ }).check();
    const payload = await composer.locator('.coding-payload').textContent();
    expect(payload).not.toContain('className');
    await composer.getByRole('button', { name: 'Review diff' }).click();
    const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
    await expect(frame.locator('.inline .new')).toHaveCount(2, { timeout: 15000 });
    expect(
      (await cli.calls()).filter((call) => call.input?.includes('Update both attributes')).at(-1)
        ?.input,
    ).toBe(payload);
    await expect(frame.locator('.diff')).not.toContainText('id="save"');
    await frame.getByRole('button', { name: 'Side by side' }).click();
    await expect(frame.locator('.split .new')).toHaveCount(2);
    expect(await readFile(file, 'utf8')).toBe(fixture);
    await frame.getByRole('button', { name: 'Apply' }).click();
    const toast = page.frameLocator('devanalyst-inspector .edit-dialog.toast iframe');
    await expect(toast.locator('h1')).toHaveText('File updated');
    expect(await readFile(file, 'utf8')).toBe(
      fixture
        .replace('title="Save"', 'title="確認"')
        .replace('aria-label="Send"', 'aria-label="Updated"'),
    );
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(toast.locator('h1')).toHaveText('Change undone');
    expect(await readFile(file, 'utf8')).toBe(fixture);
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('Structured Edit reviews and undoes a caller prop and a shared attribute across files', async ({
  page,
}) => {
  test.setTimeout(50000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const other = join(root, 'src/SharedLabel.tsx');
  const fixture =
    'import {Label} from "./SharedLabel";export default function App(){return <main><Label label="Send"/></main>}';
  const shared =
    'export function Label({label}){return <button title="Save" id="save">{label}</button>}';
  try {
    await writeFile(other, shared);
    await writeFile(file, fixture);
    await start('standard', undefined, 'ide', false, true);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page);
    const card = panel(page);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await editor(card);
    const composer = card.locator('.edit-source');
    const menu = composer.locator('.edit-picker select');
    await expect(menu).toBeVisible({ timeout: 10000 });
    await menu.selectOption({
      label: await menu.locator('option').filter({ hasText: '· title' }).innerText(),
    });
    await composer.locator('.edit-method select').selectOption('attribute');
    await composer.locator('textarea').fill('Update both attributes');
    const extras = composer.locator('.additional-attributes');
    await expect(extras.locator('input:checked')).toHaveCount(0);
    await extras.getByRole('checkbox', { name: /App\.tsx.*label=/ }).check();
    const payload = await composer.locator('.coding-payload').textContent();
    expect(payload).not.toContain('src/App.tsx');
    await composer.getByRole('button', { name: 'Review diff' }).click();
    const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
    await expect(frame.locator('.inline .new')).toHaveCount(2, { timeout: 15000 });
    expect(
      (await cli.calls()).filter((call) => call.input?.includes('Update both attributes')).at(-1)
        ?.input,
    ).toBe(payload);
    await expect(frame.locator('.diff')).not.toContainText('id="save"');
    await expect(frame.locator('.diff .inline')).toContainText('src/SharedLabel.tsx');
    await expect(frame.locator('.diff .inline')).toContainText('src/App.tsx');
    await frame.getByRole('button', { name: 'Side by side' }).click();
    await expect(frame.locator('.split .new')).toHaveCount(2);
    expect(await readFile(file, 'utf8')).toBe(fixture);
    await frame.getByRole('button', { name: 'Apply' }).click();
    const toast = page.frameLocator('devanalyst-inspector .edit-dialog.toast iframe');
    await expect(toast.locator('h1')).toHaveText('File updated');
    expect(await readFile(file, 'utf8')).toBe(fixture.replace('label="Send"', 'label="Updated"'));
    expect(await readFile(other, 'utf8')).toBe(shared.replace('title="Save"', 'title="確認"'));
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(toast.locator('h1')).toHaveText('Change undone');
    expect(await readFile(file, 'utf8')).toBe(fixture);
    expect(await readFile(other, 'utf8')).toBe(shared);
  } finally {
    await server.close();
    await rm(other, { force: true });
    await writeFile(file, original);
    await start();
  }
});

test('Quick edit keeps local values out of AI even with both permissions enabled', async ({
  page,
}) => {
  test.setTimeout(60000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const fixture =
    'export default function App(){return <button id="save" title="Old">Save</button>}';
  try {
    await writeFile(file, fixture);
    for (const allowed of [true, false]) {
      await start(
        'standard',
        undefined,
        'ide',
        false,
        true,
        undefined,
        true,
        true,
        allowed ? ['src/**'] : ['src/service.ts'],
      );
      await page.goto(url);
      await expect
        .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
        .toBe('connected');
      await open(page);
      const card = panel(page);
      await card.locator('.ide-tabs [data-icon=source]').click();
      await editor(card);
      const composer = card.locator('.edit-source');
      const menu = composer.locator('.edit-picker select');
      await expect(menu).toBeVisible({ timeout: 10000 });
      await menu.selectOption({
        label: await menu.locator('option').filter({ hasText: 'Attribute' }).innerText(),
      });
      const method = composer.locator('.edit-method select');
      if (allowed) {
        await composer.locator('textarea').fill('AI draft');
        await method.selectOption('local');
      } else {
        await expect(method).toBeHidden();
        await expect(method.locator('option')).toHaveCount(1);
      }
      const local = composer.locator('.literal-value');
      await local.fill('LOCAL_SENTINEL');
      if (allowed) {
        await method.selectOption('ai');
        await expect(composer.locator('textarea')).toHaveValue('AI draft');
        await expect(composer.locator('.coding-payload')).toContainText('AI draft');
        await expect(composer.locator('.coding-payload')).not.toContainText('LOCAL_SENTINEL');
        await method.selectOption('local');
      }
      await composer.getByRole('button', { name: 'Review local diff' }).click();
      const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
      await expect(frame.locator('.inline .new')).toContainText('LOCAL_SENTINEL');
      await frame.getByRole('button', { name: 'Reject' }).click();
      expect((await cli.calls()).some((call) => call.input?.includes('LOCAL_SENTINEL'))).toBe(
        false,
      );
      expect(await readFile(file, 'utf8')).toBe(fixture);
      await server.close();
    }
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});
test('Quick edit separates prop, caller, shared JSX, component and handler before approving one title', async ({
  page,
}) => {
  test.setTimeout(45000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const fixture = `
  function Card({title}){
    function activate(){return title}
    return <article style={{padding:12}}><h2 onClick={activate}>{title}</h2></article>
  }
  export default function App(){return <main><Card title="入力"/><Card title="保存"/><Card title="送信"/></main>}
  `;
  try {
    await writeFile(file, fixture);
    await start('standard', undefined, 'ide', false, true);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    const card = panel(page);
    const quick = card.locator('.quick-edit');
    const composer = card.locator('.edit-source');
    const menu = composer.locator('.edit-picker select');
    const impact = composer.locator('.edit-impact');
    const code = composer.locator('.coding-preview pre').first();
    const headings = page.locator('article h2');
    await headings.nth(1).hover({ position: { x: 12, y: 12 } });
    await expect(quick).toBeVisible({ timeout: 10000 });
    const bounds = await card.boundingBox();
    if (!bounds) throw new Error('Missing hover panel');
    await page.mouse.move(bounds.x + 12, bounds.y + 12);
    await quick.click({ timeout: 4000 });
    await expect(card).toHaveAttribute('data-tab', 'source');
    await expect(composer.locator('textarea')).toBeFocused();
    await expect(menu).toBeVisible({ timeout: 10000 });
    await expect(impact).toContainText('3 mapped instances');
    await expect(composer.locator('.edit-budget')).toContainText('Refine (same sizes)');
    await expect(card.locator('.request-explanation')).toHaveCount(1);
    await composer.locator('.coding-preview > summary').click();
    await expect(code.locator('.tok-property')).toHaveText('onClick');
    await expect(code.locator('.code-line')).toHaveAttribute('data-line', '4');
    expect(await code.textContent()).toBe('<h2 onClick={activate}>{title}</h2>');
    const choose = async (name: string) => {
      const option = menu.locator('option').filter({ hasText: name });
      await expect(option).toHaveCount(1);
      await menu.selectOption({ label: await option.innerText() });
    };
    await expect(impact).toContainText('JSX calls');
    await composer.locator('textarea').fill('Rename only this card');
    await composer.locator('.edit-suggestion').click();
    await expect(code).toHaveText('title="保存"');
    await expect(composer.locator('textarea')).toHaveValue('Rename only this card');
    await composer.locator('textarea').fill('');
    await menu.selectOption('element');
    await composer.locator('textarea').fill('');
    await choose('Component definition');
    await expect(code).toContainText('function Card');
    await expect(code.locator('.tok-keyword').first()).toHaveText('function');
    expect(await code.textContent()).toBe(
      fixture.slice(fixture.indexOf('function Card'), fixture.indexOf('\n  export')),
    );
    await choose('Handler');
    await expect(code).toContainText('function activate');
    await choose('Component call');
    await expect(code).toContainText('<Card title="保存"/>');
    const colors = () =>
      code
        .locator('.tok-tag,.tok-property,.tok-string,.tok-operator')
        .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).color));
    const light = await colors();
    expect(new Set(light).size).toBeGreaterThanOrEqual(4);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(colors).not.toEqual(light);
    expect(new Set(await colors()).size).toBeGreaterThanOrEqual(4);
    await choose('Prop value');
    await expect(code).toHaveText('title="保存"');
    await expect(impact).toContainText('INFERRED');
    const instruction = composer.locator('textarea');
    await instruction.fill('Rename only this card');
    await menu.selectOption('element');
    await expect(instruction).toHaveValue('');
    await choose('Prop value');
    await expect(instruction).toHaveValue('Rename only this card');
    await expect(composer.locator('.edit-method option[value=local]')).toHaveCount(0);
    await composer.locator('.edit-method select').selectOption('attribute');
    await expect(composer.locator('.coding-payload')).toContainText('targetId');
    const payload = await composer.locator('.coding-payload').textContent();
    await composer.getByRole('button', { name: 'Review diff' }).click();
    const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
    const apply = frame.getByRole('button', { name: 'Apply' });
    await expect(apply).toBeEnabled({ timeout: 15000 });
    expect(
      (await cli.calls()).filter((call) => call.input?.includes('Rename only this card')).at(-1)
        ?.input,
    ).toBe(payload);
    await expect(frame.locator('.refine')).toBeHidden();
    expect(await readFile(file, 'utf8')).toBe(fixture);
    await apply.click();
    await expect
      .poll(() => readFile(file, 'utf8'))
      .toBe(fixture.replace('title="保存"', 'title="確認"'));
    await expect(headings).toHaveText(['入力', '確認', '送信']);
    await page.keyboard.press('Escape');
    await open(page, 'article:nth-child(2) h2');
    await card.getByRole('button', { name: 'Compact view', exact: true }).click();
    await expect(card).toBeVisible();
    await expect(quick).toBeVisible();
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('editing a filter toolbar previews its JSX without runtime values and keeps password wrappers blocked', async ({
  page,
}) => {
  test.setTimeout(45000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const toolbar = `<div id="toolbar" style={{padding:20}}>
    <h2>保存</h2>
    <input value={query} onChange={e=>setQuery(e.target.value)}/>
    <select value={sort} onChange={()=>{}}>
      <option value="id">ID</option>
      {Object.entries(labels).map(([value,name])=><option key={value} value={value}>{name}</option>)}
    </select>
  </div>`;
  const fixture = `import {useState} from 'react';
    export default function App(){
      const [query,setQuery]=useState(''), sort='id', labels={amount:'Amount'};
      return <main><section id="blocked" style={{padding:20}}><input type="password"/></section>${toolbar}</main>
    }`;
  try {
    await writeFile(file, fixture);
    await start('standard', undefined, 'ide', false, true);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    const card = panel(page);
    const composer = card.locator('.edit-source');
    const review = composer.getByRole('button', { name: 'Review diff' });
    await open(page, '#blocked');
    await card.locator('.ide-tabs [data-icon=source]').click();
    await editor(card);
    await expect(composer).toContainText('Source policy blocks this range');
    await expect(composer.locator('.edit-impact')).toBeHidden();
    await expect(review).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.locator('#toolbar input').fill('RUNTIME_FILTER_SENTINEL');
    await open(page, '#toolbar');
    await card.locator('.ide-tabs [data-icon=source]').click();
    await editor(card);
    await expect(review).toBeEnabled({ timeout: 10000 });
    await composer.locator('.coding-preview > summary').click();
    await expect(composer.locator('.coding-preview pre').first()).toHaveText(toolbar);
    await composer.locator('textarea').fill('Rename the toolbar title');
    const scope = composer.getByLabel('Context', { exact: true });
    await scope.selectOption('component');
    // The enclosing App includes a password. Only the selected toolbar can be sent.
    await expect(scope).toHaveValue('selection');
    await expect(composer).toContainText('Switched to Selection');
    await expect(composer.locator('textarea')).toHaveValue('Rename the toolbar title');
    await expect(review).toBeEnabled();
    await review.click();
    const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
    const apply = frame.getByRole('button', { name: 'Apply' });
    await expect(apply).toBeEnabled({ timeout: 15000 });
    const calls = await cli.calls();
    expect(calls.some((call) => call.input?.includes('RUNTIME_FILTER_SENTINEL'))).toBe(false);
    const edit = calls.find((call) => call.input?.includes('Rename the toolbar title'));
    expect(JSON.parse(edit?.input ?? 'null')).toEqual({
      fragment: toolbar,
      instruction: 'Rename the toolbar title',
    });
    expect(await readFile(file, 'utf8')).toBe(fixture);
    await apply.click();
    await expect.poll(() => readFile(file, 'utf8')).toBe(fixture.replace('保存', '確認'));
    await expect(page.locator('#toolbar h2')).toHaveText('確認');
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('form definitions support reviewed edits and missing related code falls back to the selected target', async ({
  page,
}) => {
  test.setTimeout(45000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const form = `<form id="order-form" style={{padding:20}}>
      <h2>保存</h2>
      <label><input type="checkbox" checked={selected} onChange={e=>setSelected(e.target.checked)}/>Priority</label>
      <input type="number" min="1" max="99" value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/>
      <textarea value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/>
    </form>`;
  const definition = `export default function OrderForm(){
    const [selected,setSelected]=useState(false), [quantity,setQuantity]=useState(1), [note,setNote]=useState('');
    return ${form}
  }`;
  const fixture = "import {useState} from 'react';\n" + definition;
  try {
    await writeFile(file, fixture);
    await start('standard', undefined, 'ide', false, true);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await page.locator('#order-form textarea').fill('NOTE_RUNTIME_SENTINEL');
    await open(page, '#order-form');
    const card = panel(page);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await editor(card);
    const composer = card.locator('.edit-source');
    const review = composer.getByRole('button', { name: 'Review diff' });
    await expect(review).toBeEnabled({ timeout: 10000 });
    const scope = composer.getByLabel('Context', { exact: true });
    const snippets = composer.locator('.coding-preview pre');
    await scope.selectOption('related');
    await expect(scope).toHaveValue('selection');
    await expect(composer).toContainText('Switched to Selection');
    await expect(snippets).toHaveCount(1);
    await expect(snippets.first()).toHaveText(form);
    await expect(review).toBeEnabled();
    await scope.selectOption('component');
    await expect(snippets).toHaveCount(2);
    await expect(snippets.last()).toHaveText(definition);
    const picker = composer.locator('.edit-picker select');
    const option = picker.locator('option').filter({ hasText: 'Component definition' });
    await picker.selectOption({ label: await option.innerText() });
    // The target now contains the whole component so no duplicate reference is needed.
    await expect(scope).toHaveValue('selection');
    await expect(snippets).toHaveCount(1);
    await expect(snippets.first()).toHaveText(definition);
    await expect(review).toBeEnabled();
    await composer.locator('textarea').fill('Rename the order form title');
    await review.click();
    const frame = page.frameLocator('devanalyst-inspector .edit-dialog:modal iframe');
    const apply = frame.getByRole('button', { name: 'Apply' });
    await expect(apply).toBeEnabled({ timeout: 15000 });
    const calls = await cli.calls();
    expect(calls.some((call) => call.input?.includes('NOTE_RUNTIME_SENTINEL'))).toBe(false);
    const edit = calls.find((call) => call.input?.includes('Rename the order form title'));
    expect(JSON.parse(edit?.input ?? 'null')).toEqual({
      fragment: definition,
      instruction: 'Rename the order form title',
    });
    expect(await readFile(file, 'utf8')).toBe(fixture);
    await apply.click();
    await expect.poll(() => readFile(file, 'utf8')).toBe(fixture.replace('保存', '確認'));
    await expect(page.locator('#order-form h2')).toHaveText('確認');
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});

test('task models apply across tabs, reach the chat CLI and reset to project defaults', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(60000);
  await server.close();
  const other = await context.newPage();
  try {
    // Keep this routing fixture independent of the private password cache rejection.
    await writeFile(
      join(root, 'src/App.tsx'),
      app.replace("import Private from './Private';", '').replace('<Private/>', ''),
    );
    await start('standard', await codexFixture(cli.root), 'ide', false, true, 'codex');
    for (const tab of [page, other]) {
      await tab.goto(url);
      await expect
        .poll(() => tab.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
        .toBe('connected');
      await open(tab);
      await panel(tab).locator('.ide-prefs').click();
    }
    const card = panel(page);
    const controls = card.locator('.task-models');
    const field = (task: string) => controls.locator('select[data-task=' + task + ']:visible');
    expect(
      await page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().lastError),
    ).toBeNull();
    await card.screenshot({ path: testInfo.outputPath('task-settings.png') });
    await expect(field('background')).toHaveCount(0);
    await expect(controls.locator('select[data-task=qa]')).toHaveCount(0);
    await expect(field('translate')).toHaveValue('haiku');
    await expect(field('coding')).toHaveValue('opus');
    await expect(controls.locator('[data-provider-task=chat]')).toHaveValue('codex');
    await controls.locator('[data-provider-task=chat]').selectOption('claude');
    await controls.locator('[data-provider-task=coding]').selectOption('codex');
    await field('coding').selectOption('haiku');
    await field('chat').selectOption('opus');
    await controls.getByRole('button', { name: 'Codex' }).click();
    await expect(field('translate')).toHaveValue('gpt-6-luna');
    await expect(field('explain')).toHaveValue('gpt-6.2-sol');
    await field('coding').selectOption('gpt-5.6-luna');
    await controls.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(controls.getByRole('status')).toHaveText('Applied');
    await expect(panel(other).locator('select[data-task=chat]:visible')).toHaveValue('opus');
    await other.reload();
    await expect
      .poll(() =>
        other.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.models?.revision),
      )
      .toBe(1);
    await open(other);
    await panel(other).locator('.ide-prefs').click();
    await expect(panel(other).locator('select[data-task=chat]:visible')).toHaveValue('opus');
    await card.locator('.ide-tabs [data-icon=source]').click();
    await editor(card);
    const edit = card.locator('.edit-source');
    await expect(edit.getByLabel('Provider', { exact: true })).toHaveValue('codex');
    await expect(edit.getByLabel('Model', { exact: true })).toHaveValue('gpt-5.6-luna');
    await expect(
      edit.locator('summary').filter({ hasText: 'No automatic fallback' }),
    ).toContainText('Codex');
    await edit.getByLabel('Provider', { exact: true }).selectOption('claude');
    await expect(edit.getByLabel('Model', { exact: true })).toHaveValue('haiku');
    await edit.getByLabel('Provider', { exact: true }).selectOption('codex');
    await expect(edit.getByLabel('Model', { exact: true })).toHaveValue('gpt-5.6-luna');
    await card.locator('.ide-tabs [data-icon=chat]').click();
    const chat = card.locator('.followup textarea');
    await card.screenshot({ path: testInfo.outputPath('task-chat.png') });
    await chat.fill('Explain this action with my chosen model');
    await chat.press('Enter');
    await expect(card.locator('.followup-answer').first()).toBeVisible({ timeout: 15000 });
    const call = (await cli.calls()).find((entry) =>
      entry.input?.includes('Explain this action with my chosen model'),
    );
    expect(call?.args[call.args.indexOf('--model') + 1]).toBe('opus');
    await expect(card.locator('.followup-turn small').first()).toHaveText('Claude Code · opus');
    const quick = card.locator('[data-quick-provider=chat]');
    await expect(quick).toHaveValue('claude');
    await quick.selectOption('codex');
    await expect(panel(other).locator('[data-provider-task=chat]')).toHaveValue('codex');
    await expect(quick).toHaveValue('codex');
    await expect(card.locator('.followup-turn small').first()).toHaveText('Claude Code · opus');
    await expect(card.locator('.followup .source-notice').first()).toContainText(
      'Codex · gpt-6.2-sol → Claude Code · opus',
    );
    await card.locator('.ide-prefs').click();
    await controls.getByRole('button', { name: 'Project defaults' }).click();
    await controls.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(panel(other).locator('select[data-task=chat]:visible')).toHaveValue('sonnet');
    await expect(panel(other).locator('[data-provider-task=chat]')).toHaveValue('codex');
    await expect(panel(other).locator('[data-provider-task=coding]')).toHaveValue('');
    await card.locator('.ide-tabs [data-icon=source]').click();
    await expect(edit.getByLabel('Provider', { exact: true })).toHaveValue('claude');
    await expect(edit.getByRole('button', { name: 'Review diff · Claude Code' })).toBeEnabled();
    const script = await readFile(cli.script, 'utf8');
    try {
      await writeFile(
        cli.script,
        script.replace('const scenario = {};', 'const scenario = {mode:"quota"};'),
      );
      await edit.locator('textarea').fill('Update this label');
      await edit.locator('textarea').press('Enter');
      const frame = page.frameLocator('devanalyst-inspector .edit-dialog iframe');
      await expect(frame.locator('h1')).toContainText('Edits never switch automatically', {
        timeout: 15000,
      });
      await expect(page.locator('#ai-switch')).toBeHidden();
      expect(
        await page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.routing?.active),
      ).toBe('claude');
    } finally {
      await writeFile(cli.script, script);
    }
  } finally {
    await other.close();
    await server.close();
    await writeFile(join(root, 'src/App.tsx'), app);
    await start();
  }
});

test('AI source edit requires isolated approval, applies only the selected JSX and allows guarded undo', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  test.setTimeout(60000);
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = app + '\n// local work\n';
  await writeFile(file, original);
  try {
    await start('standard', await codexFixture(cli.root), 'ide', false, true);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page);
    const card = panel(page);
    await card.locator('.ide-tabs button').filter({ hasText: 'Source' }).click();
    await editor(card);
    const composer = card.locator('.edit-source');
    await expect(composer).toBeVisible();
    await expect(card.locator('.technical-details [data-origin=ai]')).toHaveCount(0);
    await card.locator('.ide-tabs [data-icon=business]').click();
    const ai = card.locator('.business-pane [data-origin=ai]');
    await expect(ai.locator('h3')).toBeVisible();
    await expect(ai.getByRole('button', { name: 'Edit with AI' })).toHaveCount(0);
    await card.locator('.ide-tabs [data-icon=source]').click();
    await card.locator('.src-row[data-kind=disabled]').first().click();
    const edit = card.locator('.technical-details > button[aria-controls=devanalyst-edit-source]');
    await expect(edit).toHaveText(/^Edit with AI · App\.tsx:\d+$/);
    await edit.click();
    await expect(composer.locator('textarea')).toBeFocused();
    const dialog = page.locator('devanalyst-inspector .edit-dialog:modal');
    const toast = page.frameLocator('devanalyst-inspector .edit-dialog.toast iframe');
    const progress = composer.locator('.edit-progress');
    const submit = composer.getByRole('button', { name: 'Review diff' });
    const textarea = composer.locator('textarea');
    await textarea.fill('Cancel this edit');
    await expect(submit).toBeEnabled();
    await textarea.press('Enter');
    await expect(progress).toContainText('Waiting for provider');
    await expect(progress.locator('time')).toHaveText(/\d+\.\d+s/);
    await expect(submit).toBeDisabled();
    await expect
      .poll(async () =>
        (await cli.calls()).some((call) => call.input?.includes('Cancel this edit')),
      )
      .toBe(true);
    await progress.getByRole('button', { name: 'Stop' }).click();
    await expect(progress).toBeHidden();
    await expect(submit).toBeEnabled();
    await expect(textarea).toHaveValue('Cancel this edit');
    await expect(dialog).toHaveCount(0);
    async function review(instruction: string) {
      await textarea.fill(instruction);
      await submit.click();
      await expect(dialog).toBeVisible();
      const frame = dialog.frameLocator('iframe');
      await expect(frame.locator('.inline .new').first()).toContainText(
        'disabled={busy || !visible}',
      );
      expect(context.pages()).toHaveLength(1);
      expect(
        await dialog
          .locator('iframe')
          .evaluate((node) => node instanceof HTMLIFrameElement && node.contentDocument === null),
      ).toBe(true);
      expect(await readFile(file, 'utf8')).toBe(original);
      return frame;
    }
    const model = composer.getByLabel('Model', { exact: true });
    const effort = composer.getByLabel('Effort', { exact: true });
    const scope = composer.getByLabel('Context', { exact: true });
    await expect(model).toHaveValue('opus');
    await expect(effort).toHaveValue('medium');
    await expect(scope).toHaveValue('selection');
    const codingProvider = composer.getByLabel('Provider', { exact: true });
    await codingProvider.selectOption('codex');
    await expect(model).toHaveValue('gpt-6.3-astra');
    await expect(model.locator('option')).toHaveCount(9);
    for (const luna of ['gpt-6-luna', 'gpt-5.6-luna']) {
      await model.selectOption(luna);
      await expect(model).toHaveValue(luna);
      await expect(effort).toHaveValue('medium');
    }
    await model.selectOption('gpt-6.3-astra');
    await effort.selectOption('xhigh');
    await model.selectOption('gpt-6.1-terra');
    await expect(effort).toHaveValue('medium');
    await expect(effort.locator('option[value=xhigh]')).toHaveCount(0);
    await codingProvider.selectOption('claude');
    await model.selectOption('opus');
    await effort.selectOption('high');
    await scope.selectOption('component');
    const snippets = composer.locator('.coding-preview pre');
    await expect(snippets).toHaveCount(2);
    await expect(snippets.last()).toContainText('function App');
    const copyButtons = composer.getByRole('button', { name: 'Copy code' });
    await expect(copyButtons).toHaveCount(2);
    for (const index of [1, 0]) {
      const snippet = await snippets.nth(index).textContent();
      // Chromium writes native CRLF line endings to the Windows clipboard.
      const expected = process.platform === 'win32' ? snippet?.replace(/\r?\n/g, '\r\n') : snippet;
      await copyButtons.nth(index).click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
    const reference = composer.locator('.coding-preview input:enabled');
    await expect(reference).toBeChecked();
    await reference.uncheck();
    await expect(composer.getByRole('button', { name: 'Review diff' })).toBeDisabled();
    await reference.check();
    const priorCalls = (await cli.calls()).length;
    const rejected = await review('Disable when !visible too');
    await expect(rejected.locator('.summary small')).toContainText(
      'claude · opus · high · component',
    );
    const invocation = (await cli.calls())
      .slice(priorCalls)
      .find((call) => call.input?.includes('Disable when !visible too'));
    expect(invocation?.args).toContain('opus');
    expect(invocation?.args).toContain('high');
    expect(JSON.parse(invocation?.input ?? 'null')).toMatchObject({
      fragment: 'disabled={busy}',
      context: [expect.stringContaining('function App')],
    });
    await expect(rejected.locator('.inline .old code')).toHaveText('- disabled={busy}');
    await expect(rejected.getByRole('button', { name: 'Apply' })).toBeEnabled();
    const apply = rejected.getByRole('button', { name: 'Apply' });
    await apply.evaluate((button) => {
      if (button instanceof HTMLButtonElement) button.click();
    });
    await expect(dialog).toBeVisible();
    await dialog.locator('iframe').evaluate((node) => {
      node.style.opacity = '0';
    });
    await expect(apply).toBeDisabled();
    await dialog.locator('iframe').evaluate((node) => {
      node.style.opacity = '1';
    });
    await expect(apply).toBeEnabled();
    await rejected.getByRole('button', { name: 'Full screen' }).click();
    await expect(dialog).toHaveClass(/large/);
    await rejected.getByRole('button', { name: 'Restore' }).press('Enter');
    await expect(dialog).not.toHaveClass(/large/);
    const decision = new URL(
      '/__devanalyst/decision',
      await rejected.locator('body').evaluate(() => location.href),
    );
    expect(decision.origin).not.toBe(url);
    const key = await rejected.locator('input[name=key]').inputValue();
    async function attempt(origin: string) {
      const response = await context.request.post(decision.href, {
        headers: { Origin: origin, 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-User': '?1' },
        form: { key, action: 'apply', parent: url },
      });
      return response;
    }
    expect((await attempt(url)).status()).toBe(404);
    await rejected.getByRole('button', { name: 'Reject' }).press('Enter');
    await expect(toast.locator('h1')).toHaveText('Proposal discarded');
    await expect(dialog).toHaveCount(0);
    await toast.getByRole('button', { name: 'Close' }).press('Enter');
    expect(await (await attempt(decision.origin)).text()).toContain('session expired');
    expect(await readFile(file, 'utf8')).toBe(original);
    await card.locator('.src-row[data-kind=jsx]').click();
    await card.getByRole('button', { name: 'Edit with AI · JSX' }).click();
    await scope.selectOption('related');
    await expect(composer.locator('.coding-preview')).toContainText('src/service.ts');
    const checks = composer.locator('.coding-preview input:enabled');
    await checks.last().uncheck();
    const selected = await composer
      .locator('.coding-preview label:has(input:enabled:checked) + .code-frame pre')
      .allTextContents();
    expect(selected.length).toBeGreaterThan(0);
    const approved = await review('Change 保存 to 確認 and disable when !visible');
    const sent = (await cli.calls()).find((call) =>
      call.input?.includes('Change 保存 to 確認 and disable when !visible'),
    );
    expect(JSON.parse(sent?.input ?? 'null')).toMatchObject({ context: selected });
    await expect(approved.locator('#countdown')).toHaveText(/^[45]:[0-5][0-9]$/);
    await expect(approved.locator('#requests')).toHaveText('5');
    await expect(approved.locator('#local-left')).toHaveText('13');
    await expect(approved.locator('#input-budget')).toHaveText(/^2\/\d+$/);
    for (const phase of [
      'queued',
      'context',
      'startup',
      'provider',
      'validating',
      'diff',
      'display',
    ]) {
      await expect(approved.locator('[data-stage=' + phase + ']')).toHaveText(/^\d+\.\d$/);
    }
    await expect(approved.locator('#baseline')).toBeHidden();
    await expect(approved.locator('.inline .old')).toContainText('保存');
    await expect(approved.locator('.inline .new')).toContainText('確認');
    const follow = approved.getByRole('textbox', { name: 'Request further changes' });
    const before = await approved.locator('[name=key]').inputValue();
    const count = (await cli.calls()).filter((call) => call.input).length;
    await follow.fill('Keep the label');
    await follow.press('Shift+Enter');
    await follow.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
    await expect(follow).toHaveValue('Keep the label\n');
    await approved.getByRole('button', { name: 'Side by side' }).press('Enter');
    await expect(approved.locator('.split')).toBeVisible();
    await expect(approved.locator('.split .old')).toContainText('保存');
    await expect(approved.locator('.split .new')).toContainText('確認');
    await expect(follow).toHaveValue('Keep the label\n');
    await expect(approved.locator('[name=key]')).toHaveValue(before);
    expect((await cli.calls()).filter((call) => call.input)).toHaveLength(count);
    const confirm = approved.getByRole('button', { name: 'Apply' });
    await follow.fill('Cancel this edit');
    await follow.press('Enter');
    await expect(approved.getByRole('status')).toContainText('Refining');
    await expect(confirm).toBeDisabled();
    await expect(approved.locator('.split .new')).toBeVisible();
    await expect
      .poll(
        async () =>
          (await cli.calls()).filter((call) => call.input?.includes('Cancel this edit')).length,
      )
      .toBe(2);
    await approved.getByRole('button', { name: 'Stop' }).click();
    await expect(approved.getByRole('status')).toContainText('Stopped');
    await expect(approved.locator('[name=key]')).toHaveValue(before);
    await follow.fill('Invalid syntax');
    await follow.press('Enter');
    await expect(approved.getByRole('status')).toContainText('AI_INVALID_OUTPUT');
    await expect(confirm).toBeEnabled();
    await follow.fill('Keep the label and add title');
    await follow.press('Enter');
    await expect(approved.locator('#version')).toHaveText('v2');
    await expect(approved.locator('.split .new')).toContainText('title="確定"');
    await expect(approved.locator('.split .new')).toContainText('確認');
    await expect(approved.locator('.split .old')).toContainText('保存');
    const compare = approved.getByRole('combobox', { name: 'Compare with' });
    await expect(approved.locator('#requests')).toHaveText('2');
    const v2Key = await approved.locator('[name=key]').inputValue();
    const callsAtV2 = await inferenceCount();
    await follow.fill('unsent');
    await compare.selectOption('1');
    await expect(approved.locator('.columns span')).toHaveText(['v1', 'v2']);
    await expect(approved.locator('.split .old')).toContainText('確認');
    await expect(approved.locator('.split .old')).not.toContainText('title=');
    await expect(approved.locator('.split .new')).toContainText('title="確定"');
    await expect(confirm).toBeDisabled();
    await expect(follow).toBeDisabled();
    await approved.getByRole('button', { name: 'Use draft v1' }).click();
    await expect(approved.locator('#version')).toHaveText('v1');
    await expect(approved.locator('[name=key]')).not.toHaveValue(v2Key);
    await expect(approved.locator('.split .old')).toContainText('保存');
    await expect(approved.locator('.split .new')).not.toContainText('title=');
    await expect(follow).toHaveValue('unsent');
    await expect(confirm).toBeEnabled();
    await compare.selectOption('2');
    await approved.getByRole('button', { name: 'Use draft v2' }).click();
    await expect(approved.locator('#version')).toHaveText('v2');
    await expect(approved.locator('#requests')).toHaveText('2');
    await expect(approved.locator('.split .new')).toContainText('title="確定"');
    expect(await inferenceCount()).toBe(callsAtV2);
    expect(await readFile(file, 'utf8')).toBe(original);
    await page.setViewportSize({ width: 375, height: 720 });
    await expect(approved.locator('.inline')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(approved.locator('.split')).toBeVisible();
    const last = (await cli.calls()).find((call) =>
      call.input?.includes('Keep the label and add title'),
    );
    const fragment = '<button id="save" disabled={busy} onClick={save}>保存</button>';
    expect(JSON.parse(last?.input ?? 'null')).toEqual({
      fragment,
      context: selected,
      instruction: 'Keep the label and add title',
      draft: fragment
        .replace('保存', '確認')
        .replace('disabled={busy}', 'disabled={busy || !visible}'),
    });
    const replay = await context.request.post(decision.href, {
      headers: { Origin: decision.origin, 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-User': '?1' },
      form: { key: before, action: 'apply', parent: url },
    });
    expect(await replay.text()).toContain('session expired');
    expect(await readFile(file, 'utf8')).toBe(original);
    await approved.getByRole('button', { name: 'Inline' }).press('Enter');
    await expect(approved.locator('.inline .new')).toContainText('title="確定"');
    const current = await approved.locator('[name=key]').inputValue();
    const denied = await context.request.post(new URL('/__devanalyst/refine', decision).href, {
      headers: { Origin: url, 'Sec-Fetch-Dest': 'empty' },
      form: { key: current, action: 'refine', sequence: '4', instruction: 'denied' },
    });
    expect(denied.status()).toBe(404);
    await follow.fill('Quota test');
    await follow.press('Enter');
    await expect(approved.getByRole('status')).toContainText('AI_QUOTA_EXHAUSTED');
    const beforeSecret = await inferenceCount();
    await follow.fill('token = "private-value"');
    await follow.press('Enter');
    await expect(approved.getByRole('status')).toContainText('AI_CONTEXT_REJECTED');
    await expect(approved.locator('#requests')).toHaveText('1');
    await expect(follow).toBeEnabled();
    expect(await inferenceCount()).toBe(beforeSecret);
    await follow.fill('Quota test');
    await follow.press('Enter');
    await expect(approved.getByRole('status')).toContainText('8 requests used');
    await expect(follow).toBeDisabled();
    await expect(approved.locator('[name=key]')).toHaveValue(current);
    await expect(approved.locator('#version')).toHaveText('v2');
    await confirm.click();
    await expect(toast.locator('h1')).toHaveText('File updated');
    expect(await readFile(file, 'utf8')).toBe(
      original
        .replace('保存', '確認')
        .replace('disabled={busy}', 'disabled={busy || !visible}')
        .replace('<button id="save"', '<button title="確定" id="save"'),
    );
    await expect(page.locator('#save')).toHaveText('確認');
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(toast.locator('h1')).toHaveText('Change undone');
    expect(await readFile(file, 'utf8')).toBe(original);
    await expect(page.locator('#save')).toHaveText('保存');
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    await open(page);
    await card.locator('.ide-tabs button').filter({ hasText: 'Source' }).click();
    await editor(card);
    await expect(model).toHaveValue('opus');
    await expect(effort).toHaveValue('high');
    await expect(scope).toHaveValue('related');
    const stale = await review('Change 保存 to 確認 again');
    await writeFile(file, original + '// concurrent save\n');
    await expect(stale.getByRole('status')).toContainText('source changed');
    await expect(stale.getByRole('button', { name: 'Apply' })).toBeDisabled();
    await expect(stale.locator('textarea')).toBeDisabled();
    expect(await readFile(file, 'utf8')).toBe(original + '// concurrent save\n');
  } finally {
    await server.close();
    await writeFile(file, app);
    await start();
  }
});

for (const layout of ['ide', 'classic'] as const) {
  test(
    layout + ' source edit closes independently and keeps drafts only for the selected ranges',
    async ({ page }) => {
      await server.close();
      try {
        await start('standard', undefined, layout, false, true);
        await page.goto(url);
        await expect
          .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
          .toBe('connected');
        const card = panel(page);
        const composer = card.locator('.edit-source');
        const input = composer.locator('textarea');
        const close = composer.getByRole('button', { name: 'Close AI editor' });
        const ide = layout === 'ide';
        const jsx = card.getByRole('button', { name: 'Edit with AI · JSX' });
        // The IDE has one button that follows the selected position.
        const trigger = ide
          ? card.getByRole('button', { name: /^Edit with AI · App\.tsx:\d+$/ })
          : card
              .locator('[data-group=disabled] .finding')
              .first()
              .getByRole('button', { name: 'Edit with AI', exact: true })
              .first();
        async function position(kind: 'jsx' | 'disabled') {
          if (ide)
            await card
              .locator('.src-row[data-kind=' + kind + ']')
              .first()
              .click();
        }
        async function selectSource() {
          await open(page);
          if (ide) {
            await card.locator('.ide-tabs button').filter({ hasText: 'Source' }).click();
            await editor(card);
          } else {
            const details = card.locator('.technical-details');
            if (!(await details.evaluate((node) => node.hasAttribute('open'))))
              await details.locator(':scope > summary').click();
          }
          await expect(input).toBeVisible();
        }
        await selectSource();
        await input.fill('JSX draft');
        if (ide) {
          await expect(jsx).toBeHidden();
          await position('disabled');
          await expect(input).toHaveValue('JSX draft');
          await expect(composer.locator('.edit-picker select')).toHaveValue('element');
          await expect(trigger).toBeVisible();
          await position('jsx');
          await expect(jsx).toBeHidden();
        }
        await close.click();
        await expect(composer).toBeHidden();
        await expect(jsx).toBeFocused();
        await expect(jsx).toHaveAttribute('aria-expanded', 'false');
        await position('disabled');
        if (ide)
          await expect(
            card.locator('button[aria-controls=devanalyst-edit-source]:visible'),
          ).toHaveCount(1);
        await trigger.click();
        await expect(input).toHaveValue('');
        await input.fill('Condition draft');
        if (ide) {
          await expect(trigger).toBeHidden();
          await close.click();
        } else {
          await expect(trigger).toHaveAttribute('aria-expanded', 'true');
          await trigger.click();
        }
        await expect(composer).toBeHidden();
        await expect(trigger).toBeFocused();
        await trigger.press('Enter');
        await expect(input).toHaveValue('Condition draft');
        await input.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
        await expect(input).toBeVisible();
        await input.press('Escape');
        await expect(card).toBeVisible();
        await expect(composer).toBeHidden();
        await expect(trigger).toBeFocused();
        await position('jsx');
        await jsx.click();
        await expect(input).toHaveValue('JSX draft');
        await position('disabled');
        await trigger.click();
        await expect(input).toHaveValue('Condition draft');
        await expect(composer.getByRole('button', { name: 'Review diff' })).toBeEnabled();
        await input.press('Enter');
        await expect(composer.locator('.edit-progress')).toBeVisible();
        await close.click();
        await expect(page.locator('devanalyst-inspector .edit-dialog')).toHaveCount(0);
        await expect(composer).toBeHidden();
        await trigger.click();
        await expect(input).toHaveValue('Condition draft');
        await close.click();
        await trigger.press('Escape');
        await expect(card).toBeHidden();
        await selectSource();
        await expect(input).toHaveValue('');
        await position('disabled');
        await trigger.click();
        await expect(input).toHaveValue('');
      } finally {
        await server.close();
        await start();
      }
    },
  );
}

test('IDE opens a library select from its inner element and finds the caller rule passed through props', async ({
  page,
}) => {
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  const library = join(root, 'node_modules/antd');
  try {
    // With the previous server's cache, Vite 7 finds this package late and reloads the open page.
    await rm(join(root, 'node_modules/.vite'), { recursive: true, force: true });
    await mkdir(library, { recursive: true });
    await writeFile(
      join(library, 'package.json'),
      '{"name":"antd","version":"0.0.0","type":"module","exports":"./index.js"}',
    );
    // Like the real control, the ref is a handle recreated on every render, not a DOM node.
    await writeFile(
      join(library, 'index.js'),
      `import {createElement,forwardRef,useImperativeHandle,useRef} from 'react';
      export const Select=forwardRef(({options=[],onChange,value,showSearch},ref)=>{
        const root=useRef(null);
        useImperativeHandle(ref,()=>({focus(){},nativeElement:root.current}));
        return createElement('div',{className:'select-root',ref:root,style:{position:'relative'}},
          createElement('span',{className:'inner',onClick:()=>onChange?.(options[0]?.value)},String(value)),
          // The search box of the real control covers its value.
          showSearch&&createElement('input',{className:'search',style:{position:'absolute',inset:0}}));
      });`,
    );
    await writeFile(
      join(root, 'src/rules.ts'),
      `export const isLater=(from:number,to:number):boolean=>to>from;
      export const isEven=(value:number):boolean=>value%2===0;`,
    );
    await writeFile(
      join(root, 'src/Field.tsx'),
      `import {Select} from 'antd';import {useRef,useState} from 'react';
      export function Field({value,onChange,...rest}:any){
        const own=useRef<any>(null);const [touched,setTouched]=useState(0);
        const a1=touched+1,a2=touched+2,a3=touched+3,a4=touched+4,a5=touched+5,a6=touched+6,a7=touched+7,a8=touched+8,a9=touched+9;
        const change=(next:unknown)=>{setTouched(a1);onChange(next);document.title=typeof own.current?.focus+' '+own.current?.nativeElement?.className};
        return <Select ref={own} value={value} data-a={[a2,a3,a4,a5,a6,a7,a8,a9]} onChange={change} {...rest}/>
      }`,
    );
    await writeFile(
      file,
      `import {useState} from 'react';import {Field} from './Field';import {isEven,isLater} from './rules';
      const days=[1,2,3];
      export default function App(){const [from,setFrom]=useState(1);const [to,setTo]=useState(2);
        return <main><Field value={from} onChange={setFrom} options={days.map(value=>({value,disabled:!isEven(value)}))}/>
        <Field value={to} onChange={setTo} showSearch options={days.map(value=>({value,disabled:!isLater(from,value)}))}/>
        <div data-private><Field value={to} onChange={setTo} showSearch options={[]}/></div></main>}`,
    );
    await start('standard', undefined, 'ide', false, false, undefined, false);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    // The application's own ref still receives the handle.
    await page.locator('.inner').first().click();
    await expect(page).toHaveTitle('function select-root');
    const card = panel(page);
    const metadata = () =>
      page.evaluate(() => {
        const data = window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata;
        return [data?.tag, data?.mapping.status];
      });
    await page.locator('.search').first().fill('typed search');
    for (const [inner, tag, rule, other] of [
      ['.inner', 'span', 'isEven', 'isLater'],
      ['.search', 'input', 'isLater', 'isEven'],
    ] as const) {
      await page
        .locator(inner)
        .first()
        .click({ modifiers: ['Alt'] });
      await expect.poll(metadata).toEqual([tag, 'UNKNOWN']);
      await card.locator('[data-inspect=select]').click();
      await expect.poll(metadata).toEqual(['div', 'VERIFIED']);
      await expect(card.locator('[data-inspect=select]')).toBeHidden();
      await card.locator('.ide-tabs [data-icon=tests]').click();
      const targets = card.locator('.test-pick');
      await expect(targets.first()).toHaveAttribute('aria-label', rule);
      await expect(targets.first()).toHaveAttribute('data-kind', 'unit');
      await expect(targets.filter({ hasText: other })).toHaveCount(0);
      // What was typed into the search box stays out of the Inspector.
      await expect(card).not.toContainText('typed search');
      await page.keyboard.press('Escape');
    }
    await page
      .locator('.search')
      .last()
      .click({ modifiers: ['Alt'] });
    await expect.poll(metadata).toEqual(['input', 'UNKNOWN']);
    await expect(card.locator('[data-inspect=select]')).toBeHidden();
  } finally {
    await server.close();
    await writeFile(file, original);
    for (const path of [library, join(root, 'src/rules.ts'), join(root, 'src/Field.tsx')])
      await rm(path, { recursive: true, force: true });
    await start();
  }
});

test('IDE follows nested content to its mapped button and submit form without activating them', async ({
  page,
}) => {
  await server.close();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  try {
    await writeFile(
      file,
      `export default function App(){
      function submit(e){ e.preventDefault(); document.title="submitted" }
      return <form onSubmit={submit}>
        <button type="submit"><span id="inner">Save</span></button>
        <button type="button"><span id="other">Other</span></button>
        <button type="submit"><span data-private id="private">Private</span></button>
      </form>}`,
    );
    await start('standard', undefined, 'ide', false, false, undefined, false);
    await page.goto(url);
    await expect
      .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
      .toBe('connected');
    const card = panel(page);
    const tag = () =>
      page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.tag);
    await open(page, '#inner');
    await card.locator('.ide-tabs [data-icon=tests]').click();
    await expect.poll(tag).toBe('span');
    await card.locator('[data-inspect=button]').click();
    await expect.poll(tag).toBe('button');
    await expect(card.locator('[data-inspect=button]')).toBeHidden();
    await card.locator('[data-inspect=form]').click();
    await expect.poll(tag).toBe('form');
    await expect(card).toHaveAttribute('data-tab', 'tests');
    await expect(card.locator('.ide-related')).toBeHidden();
    await expect(page).not.toHaveTitle('submitted');
    await page.keyboard.press('Escape');
    await page
      .locator('#other')
      .evaluate((node) =>
        Object.assign(node.style, { position: 'fixed', right: '80px', top: '45%' }),
      );
    await open(page, '#other');
    const selected = await page.locator('#other').boundingBox();
    if (!selected) throw Error('Missing target');
    await expect
      .poll(async () => {
        const box = await card.boundingBox();
        return (
          box &&
          (box.x + box.width <= selected.x ||
            box.y + box.height <= selected.y ||
            box.y >= selected.y + selected.height ||
            box.x >= selected.x + selected.width)
        );
      })
      .toBe(true);
    await expect(card.locator('[data-inspect=button]')).toBeVisible();
    await expect(card.locator('[data-inspect=form]')).toBeHidden();
    await page.keyboard.press('Escape');
    await page.locator('#private').click({ modifiers: ['Alt'] });
    await expect(card.locator('.ide-related')).toBeHidden();
    await expect(page).not.toHaveTitle('submitted');
  } finally {
    await server.close();
    await writeFile(file, original);
    await start();
  }
});
