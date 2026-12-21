import { clientEventSchema } from '@devanalyst/core';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { devanalyst } from '@devanalyst/vite-plugin';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import type { ElementInspectorHandle } from '../../packages/inspector/src/browser.js';

let root: string;
let server: ViteDevServer;
let url: string;
const app = `import {useState} from 'react';
function Card({children}){return <section id="card" style={{width:260,padding:30}}>{children}</section>}
function Row({label}){return <div className="row" style={{width:420,padding:'14px 30px',display:'flex',gap:60}}><span>{label}</span><button onClick={()=>fetch('/api/rows',{method:'POST'})}>確認</button></div>}
function Library(props){return <button {...props}/>}
export default function App(){
 const [count,setCount]=useState(0);const [shown,setShown]=useState(false);const [submitted,setSubmitted]=useState(false);
 return <main style={{padding:40}}>
 <h1>Inspector fixture</h1><button id="counter" onClick={()=>setCount(count+1)}>Count: {count}</button>
 <p><button id="nested" aria-label="Save order"><span id="inner">注文を保存</span></button></p>
 <a id="link" href="#/orders">Orders link</a>
 <form onSubmit={e=>{e.preventDefault();setSubmitted(true)}}><label>Password<input id="password" type="password" defaultValue="secret-password" aria-label="secret-label"/></label>
 <label>Account<input id="account" defaultValue="secret-account"/></label><textarea defaultValue="secret-notes"/><div contentEditable suppressContentEditableWarning>secret-editable</div>
 <button type="submit">Submit</button><output>{submitted?'Submitted':'Ready'}</output></form>
 <div id="text">表示テキスト <span hidden>hidden-secret</span><span style={{display:'none'}}>hidden-style</span><span data-devanalyst-private>secret-private</span><script type="application/json">secret-script</script></div>
 <svg id="vector" width="100" height="60" role="img" aria-label="Chart"><title>Chart title</title><rect id="shape" x="5" y="5" width="80" height="40" fill="blue"/></svg>
 <button id="toggle" onClick={()=>setShown(!shown)}>Toggle dynamic</button>{shown&&<button id="dynamic">動的な要素</button>}
 <div id="blank" style={{height:60}}/><Card><p id="slotted">カード内</p></Card><Row label="一"/><Row label="二"/><Library id="library">外部</Library>
 <div style={{height:1000}}/><button id="bottom">Bottom element</button>
 </main>;
}`;
async function snapshot(
  page: Page,
): Promise<ReturnType<ElementInspectorHandle['getSnapshot']> | null> {
  return page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot() ?? null);
}
async function select(page: Page, selector: string): Promise<void> {
  await page.locator(selector).click({ modifiers: ['Alt'], position: { x: 1, y: 1 } });
  await expect.poll(async () => (await snapshot(page))?.pinned).toBe(true);
  await expect.poll(async () => (await snapshot(page))?.metadata).not.toBeNull();
}
const panel = (page: Page) => page.locator('devanalyst-inspector #panel');
const section = (page: Page, name: string) => panel(page).locator(`[data-section="${name}"]`);
const moreOptions = (page: Page) => panel(page).locator('.more-options > summary').click();

test.beforeAll(async () => {
  root = await mkdtemp(resolve('apps/playground-react/.devanalyst-inspector-'));
  await mkdir(join(root, 'src'));
  await writeFile(
    join(root, 'index.html'),
    '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  );
  await writeFile(
    join(root, 'src/main.tsx'),
    'import {createRoot} from "react-dom/client";import App from "./App";createRoot(document.getElementById("root")!).render(<App/>);',
  );
  await writeFile(join(root, 'src/App.tsx'), app);
  await writeFile(
    join(root, 'terms.json'),
    JSON.stringify({ 保存: { vi: 'Ghi đơn', en: 'Record order' } }),
  );
  // Adding HTML entry points once Vite is watching can reload a page during the first hover.
  await writeToolsFixture();
  await writeCheckoutFixture();
  server = await createServer({
    root,
    cacheDir: join(root, 'node_modules/.vite'),
    configFile: false,
    plugins: [react(), devanalyst({ config: { translation: { glossary: './terms.json' } } })],
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('Vite did not bind');
  url = `http://127.0.0.1:${address.port}`;
});
test.afterAll(async () => {
  await server?.close();
  if (root) await rm(root, { recursive: true, force: true });
});
test.beforeEach(async ({ page }) => {
  await page.goto(url);
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
});

async function writeToolsFixture() {
  await writeFile(
    join(root, 'tools.html'),
    '<div id="root"></div><script type="module" src="/src/tools.tsx"></script>',
  );
  await writeFile(
    join(root, 'src/tools.tsx'),
    `import {createRoot} from 'react-dom/client';
    import {useState} from 'react';
    function Dialog({open,onConfirm}){
      if(!open)return null;
      return <button onClick={onConfirm}>確認</button>
    }
    function Orders({pending,admin,busy}){
      const [open,setOpen]=useState(false);
      async function save(){
        try{await fetch('/api/orders',{method:'POST',body:JSON.stringify({pending})});window.location.assign('/done')}
        catch(error){alert('Failed')}
      }
      return <main><h1 id="title" style={{width:180}}>Orders</h1>
      <button onClick={()=>setOpen(true)}>保存</button>
      {pending&&<div>{admin&&<button disabled={busy} onClick={()=>alert('shipped')}>発送</button>}</div>}
      <Dialog open={open} onConfirm={save}/></main>
    }
    createRoot(document.getElementById('root')).render(<Orders/>);`,
  );
}

test('source tools expose unmounted actions, offline terms, dialog flow and local API impact', async ({
  page,
}) => {
  await page.goto(url + '/tools.html');
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  await page.locator('#title').hover({ position: { x: 12, y: 10 } });
  const card = panel(page);
  await expect(card).toContainText(/Ghi đơn|Record order/);
  await expect(page.getByRole('button', { name: '発送' })).toHaveCount(0);
  const rect = await card.boundingBox();
  if (!rect) throw Error('Missing popup');
  await page.mouse.move(rect.x + 20, rect.y + 16, { steps: 8 });
  await card.getByRole('button', { name: 'Pin', exact: true }).click();
  const tool = async (key: string) => {
    await card.locator('[data-tool="' + key + '"]').click();
    const view = card.locator('[data-result="' + key + '"]');
    await expect(view).toBeVisible();
    return view;
  };
  const controls = await tool('controls');
  const ship = controls.locator('details').filter({ hasText: '発送' });
  await expect(ship).toContainText('(pending) && (admin)');
  await expect(ship).toContainText('busy');
  await expect(ship).toContainText('src/tools.tsx:');
  await expect(card.locator('[data-tool=qa]')).toHaveCount(0);
  const flow = await tool('flow');
  const start = flow.locator(':scope > details').first();
  await expect(start).toContainText('setOpen(true)');
  await expect(start).toContainText('INFERRED');
  await expect(start).toContainText('POST /api/orders');
  await expect(start).toContainText('/done');
  await expect(start).toContainText('Failed');
  const impact = await tool('impact');
  const search = impact.getByRole('searchbox');
  await search.fill('post /api/orders');
  await expect(impact).toContainText('Orders → Dialog');
  await expect(impact).toContainText('Actions that may call the API');
  await search.fill('delete /api/orders');
  await expect(impact).not.toContainText('Orders → Dialog');
  await expect(page.locator('#title')).toHaveText('Orders');
});

async function writeCheckoutFixture() {
  await writeFile(
    join(root, 'checkout.html'),
    '<div id="root"></div><script type="module" src="/src/checkout.tsx"></script>',
  );
  await writeFile(
    join(root, 'src/checkout.tsx'),
    `import {createRoot} from 'react-dom/client';
    import {useState} from 'react';
    function useCheckout() {
      async function handleCheckout(){
        await fetch('/api/orders',{method:'POST'});
        window.location.assign('/receipt');
      }
      return {handleCheckout};
    }
    function Confirm({onConfirm,caption,busy}) {
      return <div><button id="confirm" onClick={onConfirm}>{busy?'処理中…':caption}</button></div>
    }
    function Cart({soldOut,limit}) {
      return <button disabled={soldOut||limit} onClick={()=>alert('add')}>
        {soldOut?'在庫切れ':limit?'在庫上限です':'カートに追加'}
      </button>
    }
    function Shop(){
      const [cart,setCart]=useState(false);
      const {handleCheckout}=useCheckout();
      if(cart) return <main><Confirm onConfirm={handleCheckout} caption="確定する"/></main>;
      return <main><button id="open" onClick={()=>{history.pushState({},'', '/cart');setCart(true)}}>Open</button>
      <Cart soldOut/><Cart limit/><Cart/></main>
    }
    createRoot(document.getElementById('root')).render(<Shop/>);`,
  );
}

test('immediate SPA hover follows hook callbacks and labels the mapped button instance', async ({
  page,
}) => {
  await page.goto(url + '/checkout.html');
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  const hover = async (name: string) => {
    await page.keyboard.down('Alt');
    try {
      await page.getByRole('button', { name, exact: true }).hover();
    } finally {
      await page.keyboard.up('Alt');
    }
    await expect(section(page, 'summary')).toContainText('「' + name + '」');
    await expect(section(page, 'actions')).toContainText('「' + name + '」');
  };
  for (const name of ['カートに追加', '在庫上限です', '在庫切れ']) {
    await hover(name);
    await expect(section(page, 'conditions')).toContainText('<button> ' + name);
    await expect(section(page, 'conditions')).toContainText('!soldOut && !limit');
    await page.keyboard.press('Escape');
  }
  await page.locator('#open').click();
  await hover('確定する');
  await expect(section(page, 'summary')).toContainText('POST /api/orders');
  await expect(section(page, 'summary')).toContainText('/receipt');
  await expect(section(page, 'summary')).not.toContainText('処理中…');
  const changeLabel = (label: string) =>
    page.locator('#confirm').evaluate((button, text) => {
      button.textContent = text;
    }, label);
  await changeLabel('処理中…');
  await expect(section(page, 'actions')).toContainText('「処理中…」');
  await changeLabel('runtime-only');
  await expect(section(page, 'actions')).toContainText('<button>');
  await expect(section(page, 'actions')).not.toContainText('runtime-only');
});

test('passive hover and Alt hover detect the deepest element without blocking normal controls, links, forms or text', async ({
  page,
}) => {
  const original = await page.locator('main').textContent();
  await page.locator('#inner').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.tag).toBe('span');
  await expect(panel(page)).toHaveAttribute('role', 'tooltip');
  await expect(page.locator('devanalyst-inspector #details')).toHaveAttribute('tabindex', '-1');
  await page.keyboard.down('Alt');
  await page.locator('#nested').hover();
  await page.keyboard.up('Alt');
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count: 1');
  await page.locator('#link').click();
  await expect(page).toHaveURL(/#\/orders$/);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.locator('output')).toHaveText('Submitted');
  expect(
    (await page.locator('main').textContent())
      ?.replace('Count: 1', 'Count: 0')
      .replace('Submitted', 'Ready'),
  ).toBe(original);
  const prevented = await page
    .locator('#link')
    .evaluate(
      (node) =>
        !node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    );
  expect(prevented).toBe(false);
  await expect(page.locator('devanalyst-inspector #menu')).toBeHidden();
});

test('the floating switch leaves the order action clickable and can move or get out of the way', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const toggle = page.locator('devanalyst-inspector #analysis-toggle');
  const counter = page.locator('#counter');
  await counter.evaluate((el) => {
    el.style.cssText = 'position:fixed;bottom:10px;right:79px;width:57px;height:31px';
  });
  await page.mouse.click(1258, 742);
  await expect(counter).toHaveText('Count: 1');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const box = await toggle.boundingBox();
  if (!box) throw Error('Missing switch');
  expect(box.width).toBeLessThanOrEqual(36);
  await page.mouse.move(box.x + 16, box.y + 16);
  await page.mouse.down();
  await page.mouse.move(20, 20, { steps: 6 });
  await page.mouse.up();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await toggle.boundingBox()).toMatchObject({ x: 6, y: 6 });
  await toggle.press('ArrowRight');
  await toggle.press('ArrowDown');
  expect(await toggle.boundingBox()).toEqual(box);
  await toggle.click({ button: 'right' });
  await expect(toggle).toHaveCSS('pointer-events', 'none');
  await counter.evaluate((el) => {
    el.style.right = '4px';
  });
  await page.mouse.click(box.x + 16, box.y + 16);
  await expect(counter).toHaveText('Count: 2');
  await page.keyboard.press('Alt+Shift+KeyI');
  await expect(toggle).toHaveCSS('pointer-events', 'auto');
  await page.keyboard.press('Alt+Shift+KeyI');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.press('Escape');
  await expect(toggle).toHaveCSS('pointer-events', 'none');
  await toggle.focus();
  await expect(toggle).toHaveCSS('pointer-events', 'auto');
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
});

test('pinned disabled notice follows Boolean attribute changes without reselecting', async ({
  page,
}) => {
  await select(page, '#counter');
  const counter = page.locator('#counter');
  const notice = panel(page).getByText(/DOM control is currently disabled/);
  await expect(notice).toBeHidden();
  for (const disabled of [true, false, true, false]) {
    await counter.evaluate((node, value) => node.toggleAttribute('disabled', value), disabled);
    await expect(notice).toBeVisible({ visible: disabled });
    expect((await snapshot(page))?.pinned).toBe(true);
  }
  await counter.evaluate((node) => node.setAttribute('aria-disabled', 'true'));
  await expect(notice).toBeVisible();
  await counter.evaluate((node) => node.setAttribute('aria-disabled', 'false'));
  await expect(notice).toBeHidden();
});

test('one floating switch disables every hover and selection, preserves native cursors, and restores passive hover', async ({
  page,
}) => {
  const toggle = page.locator('devanalyst-inspector #analysis-toggle');
  await expect(page.locator('devanalyst-inspector #tools').getByRole('button')).toHaveCount(1);
  const cursorStyles = () =>
    page
      .locator('h1, #link, #account')
      .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).cursor));
  const cursors = await cursorStyles();
  await page.locator('#inner').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('注文を保存');
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Alt+Shift+KeyI');
  await expect.poll(async () => (await snapshot(page))?.inspecting).toBe(true);
  await toggle.click();
  await expect(toggle).toHaveAccessibleName('Turn on analysis');
  await expect(panel(page)).toBeHidden();
  expect(await snapshot(page)).toMatchObject({
    analysisEnabled: false,
    inspecting: false,
    pinned: false,
    metadata: null,
  });
  // New content loaded while off must remain native, then become inspectable on enable.
  await page.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.id = 'switch-frame';
    frame.srcdoc = '<button onclick="this.textContent=\'Frame clicked\'">Frame button</button>';
    document.querySelector('main')?.prepend(frame);
  });
  const frameButton = page.frameLocator('#switch-frame').getByRole('button');
  for (const element of [page.locator('h1'), page.locator('#inner'), frameButton]) {
    await element.hover();
    // Observe longer than the hover dwell timer: off must not produce any preview.
    await page.waitForTimeout(300);
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('devanalyst-inspector .box')).toHaveCount(0);
    expect((await snapshot(page))?.metadata).toBeNull();
  }
  await frameButton.click({ modifiers: ['Alt'] });
  await expect(frameButton).toHaveText('Frame clicked');
  await page.locator('#counter').click({ modifiers: ['Alt'] });
  await expect(page.locator('#counter')).toHaveText('Count: 1');
  await page.locator('#account').fill('ordinary typing');
  await expect(page.locator('#account')).toHaveValue('ordinary typing');
  await page.locator('#link').click();
  await expect(page).toHaveURL(/#\/orders$/);
  expect(await cursorStyles()).toEqual(cursors);
  await expect(panel(page)).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAccessibleName('Turn off analysis');
  await frameButton.hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('Frame clicked');
  await expect(panel(page)).toHaveAttribute('role', 'tooltip');
  await page.locator('#inner').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('注文を保存');
  await expect(panel(page)).toBeVisible();
  expect((await snapshot(page))?.inspecting).toBe(false);
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count: 2');
});

test('Alt click pins, preserves host handlers and extracts bounded DOM evidence without source claims', async ({
  page,
}) => {
  await select(page, '#counter');
  await expect(page.locator('#counter')).toHaveText('Count: 0');
  await expect.poll(async () => (await snapshot(page))?.inspection?.ai.error).toBe('AI_DISABLED');
  await expect(panel(page).locator('[data-testid="analysis-status"]')).toContainText(
    'AI is disabled',
  );
  expect((await snapshot(page))?.metadata).toMatchObject({
    tag: 'button',
    text: 'Count: 0',
    sourceStatus: 'VERIFIED',
    source: { file: 'src/App.tsx' },
    cache: 'none',
  });
  await page.locator('#text').hover();
  expect((await snapshot(page))?.metadata?.tag).toBe('button');
  await page.getByRole('button', { name: 'Unpin', exact: true }).click();
  await page.locator('#inner').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('注文を保存');
  expect((await snapshot(page))?.metadata?.japaneseText).toContain('注文を保存');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await select(page, '#nested');
  expect((await snapshot(page))?.metadata?.accessibleLabel).toBe('Save order');
  await page.keyboard.press('Alt+KeyP');
  expect((await snapshot(page))?.pinned).toBe(false);
  await page.keyboard.press('Alt+KeyP');
  expect((await snapshot(page))?.pinned).toBe(true);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(panel(page)).toBeHidden();
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count: 1');
});

test('Pin enables dragging without changing the selection or following the page', async ({
  page,
}) => {
  const card = panel(page);
  const grip = card.getByRole('button', { name: /Move panel/ });
  await page.locator('#counter').hover();
  await expect(card).toHaveAttribute('role', 'tooltip');
  await expect(card.locator('#move-panel')).toBeHidden();
  const preview = await card.boundingBox();
  if (!preview) throw Error('Missing hover preview');
  await page.mouse.move(preview.x + 24, preview.y + 16, { steps: 8 });
  await card.getByRole('button', { name: 'Pin', exact: true }).click();
  await expect(grip).toHaveCSS('cursor', 'grab');
  const origin = await card.boundingBox(),
    handle = await grip.boundingBox();
  if (!origin || !handle) throw Error('Missing pinned card');
  await page.mouse.move(handle.x + 10, handle.y + 10);
  await page.mouse.down();
  await expect(grip).toHaveCSS('cursor', 'grabbing');
  await page.mouse.move(690 + handle.x - origin.x + 10, 40 + handle.y - origin.y + 10, {
    steps: 10,
  });
  await page.mouse.up();
  await expect(grip).toHaveCSS('cursor', 'grab');
  const moved = await card.boundingBox();
  if (!moved) throw Error('Missing moved card');
  expect(Math.abs(moved.x - 690)).toBeLessThan(2);
  expect(Math.abs(moved.y - 40)).toBeLessThan(2);
  const first = page.locator('.row').first().locator('span');
  await first.click();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('一');
  await expect(card.locator('#heading')).toHaveText('Row · Pinned');
  const second = page.locator('.row').nth(1).locator('span');
  await second.click();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('二');
  expect(await card.boundingBox()).toMatchObject({ x: moved.x, y: moved.y });
  await page.mouse.click(2, 2);
  expect((await snapshot(page))?.pinned).toBe(true);
  expect((await snapshot(page))?.metadata?.text).toBe('二');
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count: 1');
  await expect(card.locator('#heading')).toHaveText('App · Pinned');
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300);
  await card.getByRole('button', { name: 'Show details', exact: true }).click();
  await expect(card).toHaveCSS('width', '520px');
  expect(await card.boundingBox()).toMatchObject({ x: moved.x, y: moved.y });
  expect((await snapshot(page))?.metadata?.tag).toBe('button');
  await grip.press('ArrowLeft');
  expect((await card.boundingBox())?.x).toBe(moved.x - 16);
  await card.getByRole('button', { name: 'Unpin', exact: true }).click();
  await expect(grip).toBeHidden();
  await expect.poll(async () => (await card.boundingBox())?.x).toBeLessThan(200);
});

test('Alt-click supports bounded movement, resize and Escape during a drag', async ({ page }) => {
  await select(page, '#counter');
  const card = panel(page);
  const grip = card.getByRole('button', { name: /Move panel/ });
  await grip.hover();
  await page.mouse.down();
  await page.mouse.move(1279, 719, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const box = await card.boundingBox();
      return box && [box.x + box.width, box.y + box.height];
    })
    .toEqual([1272, 712]);
  await page.setViewportSize({ width: 390, height: 580 });
  await expect
    .poll(async () => {
      const box = await card.boundingBox();
      return box && [box.x, box.y + box.height];
    })
    .toEqual([8, 572]);
  await grip.hover();
  await page.mouse.down();
  await page.mouse.move(1, 1);
  expect(await card.boundingBox()).toMatchObject({ x: 8, y: 8 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(card).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 720 });
  await select(page, '#counter');
  await expect(grip).toHaveCSS('cursor', 'grab');
  expect((await card.boundingBox())?.y).toBeGreaterThan(8);
});

test.describe('touch dragging', () => {
  test.use({ hasTouch: true, reducedMotion: 'reduce' });
  test('moves only from the grip and releases capture after a cancelled touch', async ({
    page,
  }) => {
    await select(page, '#counter');
    const card = panel(page);
    const grip = card.getByRole('button', { name: /Move panel/ });
    const start = await grip.boundingBox(),
      before = await card.boundingBox();
    if (!start || !before) throw Error('Missing grip');
    const session = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', dx?: number) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: dx === undefined ? [] : [{ x: start.x + 12 + dx, y: start.y + 12 }],
      });
    await touch('touchStart', 0);
    await touch('touchMove', 210);
    await touch('touchCancel');
    await expect(grip).toHaveCSS('cursor', 'grab');
    expect((await card.boundingBox())?.x).toBeCloseTo(before.x + 210, 0);
    await touch('touchStart', 210);
    await touch('touchMove', 380);
    await touch('touchEnd');
    expect((await card.boundingBox())?.x).toBeCloseTo(before.x + 380, 0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await session.detach();
  });
});

test('privacy excludes all control values, editable/private/hidden content, URLs and arbitrary attributes from snapshots and copy', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const sent: string[] = [];
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => sent.push(String(payload))),
  );
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().status))
    .toBe('connected');
  await page.locator('#text').evaluate((node) => {
    node.setAttribute('data-token', 'secret-token');
    node.setAttribute('onclick', 'void 0');
  });
  await select(page, '#text');
  const metadata = (await snapshot(page))?.metadata;
  expect(metadata?.text).toBe('表示テキスト');
  expect(JSON.stringify(metadata)).not.toMatch(/secret|hidden/);
  await page.keyboard.press('Alt+KeyC');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('表示テキスト');
  expect(await page.evaluate(() => navigator.clipboard.readText())).not.toMatch(/secret|hidden/);
  await page.keyboard.press('Escape');
  await select(page, '#password');
  expect((await snapshot(page))?.metadata).toMatchObject({
    redacted: true,
    text: '',
    accessibleLabel: 'Password',
    attributes: { type: 'password' },
  });
  expect(JSON.stringify(await snapshot(page))).not.toContain('secret');
  await page.keyboard.press('Escape');
  await select(page, 'form');
  expect(JSON.stringify(await snapshot(page))).not.toContain('secret');
  await page.keyboard.press('Escape');
  await select(page, '#link');
  expect((await snapshot(page))?.metadata?.attributes).not.toHaveProperty('href');
  expect(sent.length).toBeGreaterThan(0);
  for (const frame of sent) {
    const message = clientEventSchema.parse(JSON.parse(frame));
    expect([
      'route.changed',
      'page.index',
      'page.priority',
      'inspector.request',
      'inspector.cancel',
      'component.request',
      'translation.language',
    ]).toContain(message.type);
    if (message.type === 'translation.language')
      expect(message.payload).toEqual({ language: 'vi' });
  }
  expect(sent.join('')).not.toMatch(/secret|表示テキスト|password/);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    document.documentElement.tabIndex = 0;
    document.documentElement.focus();
  });
  await page.keyboard.press('Alt+Shift+KeyI');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await snapshot(page))?.metadata?.tag).toBe('html');
  expect((await snapshot(page))?.metadata?.text).toContain('Inspector fixture');
  expect((await snapshot(page))?.metadata?.text).not.toMatch(/DevAnalyst|UNKNOWN|secret/);
});

test('keyboard inspection, context menu navigation, focus restoration and editable shortcut preservation', async ({
  page,
}) => {
  await page.locator('#counter').focus();
  await page.keyboard.press('Alt+Shift+KeyI');
  await expect.poll(async () => (await snapshot(page))?.inspecting).toBe(true);
  await page.keyboard.press('Enter');
  await expect(panel(page).locator('#hover-help')).toContainText('Inspecting (Esc)');
  await moreOptions(page);
  await expect(page.getByRole('button', { name: /DevAnalyst · Inspecting/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(async () => (await snapshot(page))?.pinned).toBe(true);
  await expect(page.locator('#counter')).toHaveText('Count: 0');
  await page.keyboard.press('Escape');
  await expect(page.locator('#counter')).toBeFocused();
  await page.locator('#nested').click({ button: 'right', modifiers: ['Alt'] });
  const menu = page.getByRole('menu', { name: 'DevAnalyst inspection' });
  await expect(menu).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Inspect element', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Copy DOM metadata' })).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await select(page, '#counter');
  await page.locator('#account').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#account')).toBeFocused();
  await page.locator('#account').fill('normal typing');
  await page.keyboard.press('Alt+Shift+KeyI');
  expect((await snapshot(page))?.inspecting).toBe(false);
  await expect(page.locator('#account')).toHaveValue('normal typing');
});

test('highlight follows scrolling, resizing and layout shifts; SVG and removed selections recover', async ({
  page,
}) => {
  await select(page, '#shape');
  expect((await snapshot(page))?.metadata?.namespace).toBe('http://www.w3.org/2000/svg');
  async function matchesBox(): Promise<void> {
    await expect
      .poll(async () => {
        const element = await page.locator('#shape').boundingBox();
        const box = await page.locator('devanalyst-inspector .box').first().boundingBox();
        return element && box
          ? Math.abs(element.x - box.x) +
              Math.abs(element.y - box.y) +
              Math.abs(element.width - box.width) +
              Math.abs(element.height - box.height)
          : 999;
      })
      .toBeLessThan(2);
  }
  await matchesBox();
  await page.evaluate(() => window.scrollBy(0, 80));
  await matchesBox();
  await page.setViewportSize({ width: 640, height: 500 });
  await matchesBox();
  await page.locator('#vector').evaluate((node) => {
    node.style.marginLeft = '100px';
  });
  await matchesBox();
  const tooltip = await panel(page).boundingBox();
  expect(tooltip && tooltip.x >= 0 && tooltip.x + tooltip.width <= 640).toBe(true);
  await page.locator('#shape').evaluate((node) => node.remove());
  await expect(panel(page)).toBeHidden();
  await select(page, '#counter');
  await expect(panel(page)).toBeVisible();
});

test('handles same-origin nested frames, accessible shadow content and opaque boundaries without mutating host DOM', async ({
  page,
}) => {
  await page.evaluate(() => {
    const wrapper = document.createElement('div');
    wrapper.id = 'shadow-host';
    const root = wrapper.attachShadow({ mode: 'open' });
    root.innerHTML = '<button id="shadow-button">影のボタン</button>';
    document.querySelector('main')?.prepend(wrapper);
    const frame = document.createElement('iframe');
    frame.id = 'same-frame';
    frame.style.cssText =
      'width:400px;height:120px;border:5px solid;transform:scale(.8);transform-origin:top left';
    frame.srcdoc =
      '<button id="frame-button">Frame button</button><iframe srcdoc="&lt;button id=deep&gt;Deep button&lt;/button&gt;"></iframe>';
    document.querySelector('main')?.prepend(frame);
    const closed = document.createElement('div');
    closed.id = 'closed-host';
    closed.attachShadow({ mode: 'closed' }).innerHTML = '<button>Closed boundary</button>';
    document.querySelector('main')?.prepend(closed);
    const opaque = document.createElement('iframe');
    opaque.id = 'opaque';
    opaque.setAttribute('sandbox', '');
    opaque.srcdoc = '<button>Opaque</button>';
    document.querySelector('main')?.prepend(opaque);
  });
  await select(page, '#shadow-button');
  expect((await snapshot(page))?.metadata?.context).toBe('shadow-root');
  await page.keyboard.press('Escape');
  const frameButton = page.frameLocator('#same-frame').locator('#frame-button');
  await frameButton.click({ modifiers: ['Alt'] });
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('Frame button');
  expect((await snapshot(page))?.metadata?.context).toBe('iframe');
  // Progress/resize renders replace highlight nodes. Reacquire geometry until
  // both samples are available, retaining the exact transformed-frame check.
  await expect
    .poll(async () => {
      const target = await frameButton.boundingBox();
      const highlight = await page.locator('devanalyst-inspector .box').first().boundingBox();
      return target && highlight
        ? Math.abs(target.x - highlight.x) +
            Math.abs(target.y - highlight.y) +
            Math.abs(target.width - highlight.width) +
            Math.abs(target.height - highlight.height)
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
  await page.keyboard.press('Escape');
  await page
    .frameLocator('#same-frame')
    .frameLocator('iframe')
    .locator('#deep')
    .click({ modifiers: ['Alt'] });
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('Deep button');
  await page.keyboard.press('Escape');
  await select(page, '#closed-host');
  expect((await snapshot(page))?.metadata?.tag).toBe('div');
});

test('captures the first inspection inside a dynamically loaded frame without waiting for discovery', async ({
  page,
}) => {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const frame = document.createElement('iframe');
        frame.id = 'immediate-frame';
        frame.addEventListener(
          'load',
          () => {
            const doc = frame.contentDocument;
            if (!doc?.body) {
              reject(new Error('Missing same-origin frame document'));
              return;
            }
            const button = doc.createElement('button');
            button.textContent = 'Immediate frame button';
            doc.body.append(button);
            button.dispatchEvent(
              new MouseEvent('click', { bubbles: true, composed: true, altKey: true }),
            );
            resolve();
          },
          { once: true },
        );
        document.querySelector('main')?.prepend(frame);
      }),
  );
  await expect
    .poll(async () => (await snapshot(page))?.metadata?.text)
    .toBe('Immediate frame button');
  expect((await snapshot(page))?.metadata?.context).toBe('iframe');
});

test('survives SPA navigation, dynamic React rendering, HMR, disconnects, copy failures and teardown', async ({
  page,
}) => {
  const origin = await page.evaluate(() => performance.timeOrigin);
  await page.locator('#toggle').click();
  await select(page, '#dynamic');
  expect((await snapshot(page))?.metadata?.text).toBe('動的な要素');
  await page.evaluate(() => history.pushState({}, '', '/next'));
  await expect(panel(page)).toBeVisible();
  const file = join(root, 'src/App.tsx');
  const original = await readFile(file, 'utf8');
  try {
    await writeFile(file, original.replace('動的な要素', '更新した要素'));
    await expect(page.locator('#dynamic')).toHaveText('更新した要素');
    await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('更新した要素');
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
  } finally {
    await writeFile(file, original);
  }
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })),
  );
  await select(page, '#counter');
  await expect(page.locator('devanalyst-inspector #status')).toContainText('Disconnected');
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
  );
  await expect(page.locator('devanalyst-inspector #status')).toBeHidden();
  await expect(page.locator('devanalyst-inspector #diagnostics')).toContainText('Connected');
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: () => Promise.reject(new Error('denied')),
    });
  });
  await moreOptions(page);
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.locator('devanalyst-inspector #status')).toContainText('Copy unavailable');
  await page.evaluate(() => window.__DEVANALYST_BRIDGE__?.stop());
  await expect(page.locator('devanalyst-inspector')).toHaveCount(0);
  expect(await snapshot(page)).toBeNull();
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count: 1');
});

test('disabled controls remain selectable, Shadow DOM isolates host styles and inspector actions do not bubble into host handlers', async ({
  page,
}) => {
  await page.evaluate(() => {
    const button = document.createElement('button');
    button.id = 'disabled';
    button.disabled = true;
    button.textContent = 'Disabled action';
    document.querySelector('main')?.prepend(button);
    const css = document.createElement('style');
    css.textContent = 'section,pre,h2{display:none!important}';
    document.head.append(css);
    document.addEventListener('click', () => {
      document.body.dataset['documentClicks'] = String(
        Number(document.body.dataset['documentClicks'] ?? '0') + 1,
      );
    });
  });
  const bounds = await page.locator('#disabled').boundingBox();
  if (!bounds) throw new Error('Missing control');
  await page.keyboard.down('Alt');
  await page.mouse.click(bounds.x + 2, bounds.y + 2);
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('Disabled action');
  expect((await snapshot(page))?.metadata?.attributes).toHaveProperty('disabled');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(panel(page)).toHaveCSS('background-color', 'rgb(25, 35, 53)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(panel(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(panel(page)).toBeVisible();
  const before = await page.locator('body').getAttribute('data-document-clicks');
  await page.getByRole('button', { name: 'Unpin', exact: true }).click();
  expect(await page.locator('body').getAttribute('data-document-clicks')).toBe(before);
  await page.screenshot({ path: test.info().outputPath('inspector-preview.png') });
});

test('bounds metadata and coalesces hover bursts; selected text remains copyable across geometry updates', async ({
  page,
}) => {
  await page.evaluate(() => {
    const container = document.createElement('div');
    container.id = 'large';
    for (let i = 0; i < 2000; i++) {
      const span = document.createElement('span');
      span.textContent = '日本語 ' + i + ' ';
      container.append(span);
    }
    document.querySelector('main')?.prepend(container);
  });
  // Keyboard selection deliberately targets the parent of the repeated text nodes.
  await page.locator('#large').evaluate((node) => {
    node.tabIndex = 0;
    node.focus();
  });
  await page.keyboard.press('Alt+Shift+KeyI');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await snapshot(page))?.metadata?.truncated).toBe(true);
  const metadata = (await snapshot(page))?.metadata;
  expect(metadata?.text.length).toBeLessThanOrEqual(2000);
  expect(metadata?.text).toContain('日本語');
  expect(metadata?.japaneseText.length).toBeLessThanOrEqual(32);
  await page.locator('devanalyst-inspector #details').evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString().length ?? 0))
    .toBeGreaterThan(0);
  const selectedText = await page.evaluate(() => window.getSelection()?.toString());
  await page.setViewportSize({ width: 900, height: 700 });
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString()))
    .toBe(selectedText);
  await page.keyboard.press('Escape');
  await page.locator('#counter').scrollIntoViewIfNeeded();
  const measurement = await page.evaluate(async () => {
    const element = document.getElementById('counter');
    if (!element) throw new Error('Missing target');
    let reads = 0;
    const original = element.getClientRects.bind(element);
    element.getClientRects = () => {
      reads++;
      return original();
    };
    const rect = element.getBoundingClientRect();
    const started = performance.now();
    for (let i = 0; i < 1000; i++)
      element.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          composed: true,
          clientX: rect.x + 1,
          clientY: rect.y + 1,
        }),
      );
    const dispatchMs = performance.now() - started;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    element.getClientRects = original;
    return { events: 1000, geometryReads: reads, dispatchMs };
  });
  // The burst only restarts the wait; one popup opens after the pointer rests.
  await expect(panel(page)).toBeHidden();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('Count: 0');
  expect(measurement.geometryReads).toBeLessThan(12);
  const artifact = test.info().outputPath('hover-measurement.json');
  await writeFile(artifact, JSON.stringify(measurement, null, 2));
  await test
    .info()
    .attach('hover-measurement.json', { path: artifact, contentType: 'application/json' });
});

test('reports real DOM-read failures safely and recovers; label candidates and long single text nodes stay bounded', async ({
  page,
}) => {
  await select(page, '#text');
  await page.locator('#text').evaluate((node) => {
    Object.defineProperty(node, 'getAttribute', {
      configurable: true,
      get() {
        throw new Error('untrusted read failure');
      },
    });
    node.setAttribute('aria-label', 'Updated label');
  });
  await expect(page.locator('devanalyst-inspector #status')).toContainText(
    'DOM metadata unavailable',
  );
  expect((await snapshot(page))?.metadata).toBeNull();
  expect((await snapshot(page))?.error).not.toContain('untrusted');
  await page.locator('#text').evaluate((node) => {
    Reflect.deleteProperty(node, 'getAttribute');
    node.setAttribute('aria-label', 'Recovered label');
  });
  await expect
    .poll(async () => (await snapshot(page))?.metadata?.accessibleLabel)
    .toBe('Recovered label');
  await page.keyboard.press('Escape');
  await page.locator('#text').evaluate((node) => {
    node.textContent = '日本語'.repeat(100000);
    node.removeAttribute('aria-label');
  });
  await select(page, '#text');
  expect((await snapshot(page))?.metadata?.truncated).toBe(true);
  expect((await snapshot(page))?.metadata?.text.length).toBeLessThanOrEqual(2000);
  await page.keyboard.press('Escape');
  await page.locator('#nested').evaluate((node) => {
    node.setAttribute('aria-labelledby', 'text');
  });
  // Button padding targets the button rather than its text child.
  await select(page, '#nested');
  expect((await snapshot(page))?.metadata?.labelSource).toBe('aria-labelledby (visible text)');
  expect((await snapshot(page))?.metadata?.accessibleLabel.length).toBeLessThanOrEqual(512);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count: 1');
});

test('hover card stays reachable across the gap, keeps its size, and can be read, pinned and expanded without retargeting', async ({
  page,
}) => {
  await page.locator('#inner').evaluate((node) => {
    node.textContent = '説明テキスト '.repeat(300);
  });
  await page.locator('#nested').evaluate((node) => {
    node.style.cssText = 'width:200px;height:55px;overflow:hidden;white-space:nowrap';
  });
  await page.locator('#nested').hover({ position: { x: 2, y: 2 } });
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toContain('説明テキスト');
  const original = (await snapshot(page))?.metadata?.mapping;
  if (original?.status !== 'VERIFIED') throw Error('Missing test source mapping');
  const trigger = await page.locator('#nested').boundingBox(),
    card = await panel(page).boundingBox();
  if (!trigger || !card) throw Error('Missing hover geometry');
  const entryX = Math.max(card.x + 12, trigger.x + 4),
    gapY = card.y > trigger.y ? trigger.y + trigger.height + 4 : card.y + card.height + 4;
  await page.mouse.move(entryX, gapY, { steps: 5 });
  // A deliberate pause longer than retarget dwell proves that the gap itself is safe.
  await page.waitForTimeout(260);
  expect((await snapshot(page))?.metadata?.mapping).toMatchObject({
    status: 'VERIFIED',
    runtimeId: original.runtimeId,
    source: original.source,
  });
  await page.mouse.move(entryX, card.y + 20, { steps: 8 });
  await expect.poll(async () => (await snapshot(page))?.interacting).toBe(true);
  await expect(panel(page)).toHaveAttribute('role', 'region');
  // Entering reveals controls in space that was already reserved for them.
  const entered = await panel(page).boundingBox();
  expect(entered?.height).toBe(card.height);
  expect(entered?.y).toBe(card.y);
  await panel(page).locator('#heading').selectText();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toContain('App');
  await page.getByRole('button', { name: 'Show details', exact: true }).click();
  const scrollY = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 700);
  await expect.poll(() => panel(page).evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  expect((await snapshot(page))?.metadata?.text).toContain('説明テキスト');
  await expect.poll(async () => (await snapshot(page))?.pinned).toBe(true);
  await page.locator('#counter').hover();
  expect((await snapshot(page))?.metadata?.text).toContain('説明テキスト');
});

test('hover panel keeps keyboard focus and selection while reading, then Escape restores host input focus', async ({
  page,
}) => {
  await page.locator('#account').focus();
  await page.locator('#counter').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('Count: 0');
  const bounds = await panel(page).boundingBox();
  if (!bounds) throw Error('No preview');
  await page.mouse.move(bounds.x + 12, bounds.y + 18, { steps: 8 });
  await expect.poll(async () => (await snapshot(page))?.interacting).toBe(true);
  const source = page.getByRole('button', { name: 'Open source in editor', exact: true });
  await source.focus();
  await page.locator('#nested').hover();
  await expect(source).toBeFocused();
  expect((await snapshot(page))?.metadata?.text).toBe('Count: 0');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('#account')).toBeFocused();
  await page.locator('#counter').click();
  await expect(page.locator('#counter')).toHaveText('Count: 1');
});

test('a cold hover reserves the space above its trigger and animates only subsequent size changes', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 980, height: 480 });
  const row = page.locator('.row').first();
  await row.evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top - 380));
  const card = panel(page);
  // Capture the loading layout even when the server replies before the next paint.
  await card.evaluate((node) => {
    const observer = new MutationObserver(() => {
      if (!node.classList.contains('loading')) return;
      const rect = node.getBoundingClientRect();
      node.dataset['initialTop'] = String(rect.top);
      node.dataset['initialHeight'] = String(rect.height);
      node.dataset['enter'] = getComputedStyle(node).animationName;
      observer.disconnect();
    });
    observer.observe(node, { attributes: true, attributeFilter: ['class'] });
  });
  await row.locator('span').hover();
  await expect(section(page, 'actions')).toContainText('POST /api/rows');
  const rect = await card.boundingBox();
  if (!rect) throw Error('Missing popup');
  expect(rect.y).toBeCloseTo(Number(await card.getAttribute('data-initial-top')), 1);
  expect(rect.height).toBeCloseTo(Number(await card.getAttribute('data-initial-height')), 1);
  expect(rect.y + rect.height).toBeCloseTo(372, 0);
  await expect(card).toHaveAttribute('data-enter', 'appear');
  await expect(card).toHaveCSS('scrollbar-gutter', 'stable');
  await expect
    .poll(() =>
      page.evaluate(async () => {
        await document.fonts.ready;
        return Array.from(document.fonts)
          .filter((face) => face.status === 'loaded')
          .map((face) => face.family);
      }),
    )
    .toEqual(
      expect.arrayContaining([
        expect.stringContaining('DevAnalyst Inter'),
        expect.stringContaining('DevAnalyst Mono'),
      ]),
    );
  await page.mouse.move(rect.x + 16, rect.y + 16);
  await expect(card).toHaveAttribute('role', 'region');
  await card.getByRole('button', { name: 'Show details' }).click();
  await expect(card).toHaveCSS('width', '520px');
  await expect(card).toHaveCSS('transition-property', /height.*width/);
  const closing = await card.evaluate((node) => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return (
      node.hasAttribute('inert') &&
      node.getAnimations().some((animation) => animation.effect?.getTiming().duration === 150)
    );
  });
  expect(closing).toBe(true);
  await expect(card).toBeHidden();
});

test('reduced motion skips progress, panel fades and size transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#counter').hover();
  const waiting = page.locator('devanalyst-inspector #waiting');
  await expect(waiting).toHaveCSS('animation-name', 'none');
  await expect(waiting.locator('.ring')).toHaveCSS('animation-name', 'none');
  const card = panel(page);
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS('animation-name', 'none');
  await expect(card).toHaveCSS('transition-duration', '0s');
  await page.keyboard.press('Escape');
  expect(await card.isHidden()).toBe(true);
});

test('hover waits before the popup opens, shows progress, and can be abandoned', async ({
  page,
}) => {
  const waiting = page.locator('devanalyst-inspector #waiting');
  await page.locator('#counter').hover();
  await expect(waiting).toBeVisible();
  expect(await waiting.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
  // Leaving every component and Escape each drop the pending popup.
  await page.mouse.move(2, 2);
  await expect(waiting).toHaveCount(0);
  await page.locator('#nested').hover();
  await expect(waiting).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(waiting).toHaveCount(0);
  await page.waitForTimeout(2300);
  await expect(panel(page)).toBeHidden();
  const started = Date.now();
  await page.locator('#counter').hover();
  await page.waitForTimeout(1000);
  await expect(panel(page)).toBeHidden();
  await expect(panel(page)).toBeVisible();
  expect(Date.now() - started).toBeGreaterThanOrEqual(1900);
  await expect(waiting).toHaveCount(0);
  // Another component closes this popup and waits again; its own content does not.
  const row = page.locator('.row').first();
  await page.keyboard.press('Escape');
  await row.locator('span').hover();
  await expect(panel(page).locator('#heading')).toHaveText('Row');
  await row.locator('button').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.tag).toBe('button');
  await expect(waiting).toHaveCount(0);
  await page.keyboard.press('Escape');
  // Alt+hover is deliberate and does not wait.
  await page.keyboard.down('Alt');
  await page.locator('#nested').hover();
  await expect(panel(page)).toBeVisible({ timeout: 900 });
  await page.keyboard.up('Alt');
});

test('plain clicks switch a live hover between mounted components and keep native clicks', async ({
  page,
}) => {
  const card = panel(page);
  const waiting = page.locator('devanalyst-inspector #waiting');
  const first = page.locator('.row').first();
  const second = page.locator('.row').nth(1);
  const library = page.locator('#library');
  await library.evaluate((node) => {
    node.style.cssText = 'position:fixed;right:100px;top:300px';
    node.addEventListener('click', () => {
      node.dataset['clicked'] = 'true';
    });
  });
  // Without an open card, a click still cancels the initial hover.
  await library.click();
  await expect(waiting).toHaveCount(0);
  await expect(card).toBeHidden();
  await library.evaluate((node) => delete node.dataset['clicked']);
  await first.locator('span').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('一');
  await card.evaluate((node) => {
    const observer = new MutationObserver(() => {
      if (node.querySelector('.ai-message.pending.placeholder'))
        node.dataset['sawLoading'] = 'true';
      if (node.hasAttribute('hidden') || node.hasAttribute('inert'))
        node.dataset['closed'] = 'true';
    });
    observer.observe(node, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['inert', 'hidden'],
    });
  });
  await first.click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(300);
  expect((await snapshot(page))?.metadata?.text).toBe('一');
  await expect(card).not.toHaveAttribute('data-saw-loading');
  // The card remains open past the pointer handoff grace period.
  await library.hover();
  await expect(waiting).toBeVisible();
  await expect(card.locator('#heading')).toHaveText('Row');
  await library.click();
  await expect(library).toHaveAttribute('data-clicked', 'true');
  await expect(library).toBeFocused();
  await expect(card).toHaveAttribute('data-saw-loading', 'true');
  await expect(waiting).toHaveCount(0);
  await expect(card.locator('#heading')).toHaveText('Library', { timeout: 1000 });
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('外部');
  await expect(card).toHaveAttribute('role', 'tooltip');
  expect((await snapshot(page))?.pinned).toBe(false);
  await first.locator('span').click();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('一');
  await second.locator('span').click();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('二');
  await expect(card).not.toHaveAttribute('data-closed');
  await page.mouse.click(2, 2);
  await expect(card).toBeHidden();
});

test('hover describes and outlines the owning component from any of its areas and leaves elements to explicit selection', async ({
  page,
}) => {
  const component = async () => (await snapshot(page))?.component?.name ?? null;
  const outline = page.locator('devanalyst-inspector .box');
  const matches = async (selector: string, index = 0) => {
    const element = await page.locator(selector).nth(index).boundingBox(),
      box = await outline.first().boundingBox();
    return !!element && !!box && Math.abs(element.y - box.y) + Math.abs(element.x - box.x) < 2;
  };
  const row = page.locator('.row').first();
  await row.scrollIntoViewIfNeeded();
  await row.locator('span').hover();
  await expect.poll(component).toBe('Row');
  await expect(panel(page).locator('#heading')).toHaveText('Row');
  await expect(panel(page).locator('#hint')).toHaveText(/^src\/App\.tsx:\d+$/);
  await expect(panel(page).locator('.inspection-details')).toBeHidden();
  await expect(outline).toHaveClass('box component');
  await expect.poll(() => matches('.row')).toBe(true);
  await expect(section(page, 'actions')).toContainText('POST /api/rows');
  // Another element of the same component instance keeps the outline and the card in place.
  const before = await panel(page).boundingBox();
  await row.locator('button').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.tag).toBe('button');
  await expect(section(page, 'actions')).toContainText('POST /api/rows');
  // The translation line may appear, so compare the edge next to the component.
  const rowBox = await row.boundingBox(),
    after = await panel(page).boundingBox();
  if (!before || !after || !rowBox) throw new Error('Missing card geometry');
  const edge = (box: typeof before) => (box.y > rowBox.y ? box.y : box.y + box.height);
  expect(after.x).toBe(before.x);
  expect(edge(after)).toBeCloseTo(edge(before), 0);
  await page.keyboard.press('Escape');
  // Children passed through Card belong to App, the component that declared them.
  await page.locator('#slotted').hover();
  await expect.poll(component).toBe('App');
  await expect.poll(() => matches('main')).toBe(true);
  // An element written with spread props is mapped since ADR 0038; the component stays its owner.
  await page.locator('#library').hover();
  await expect.poll(async () => (await snapshot(page))?.metadata?.text).toBe('外部');
  expect((await snapshot(page))?.metadata?.mapping.status).toBe('VERIFIED');
  // Hover now names the small component that wrote the element instead of its large parent.
  expect(await component()).toBe('Library');
  await expect.poll(() => matches('#library')).toBe(true);
  await page.locator('#slotted').hover();
  await expect.poll(component).toBe('App');
  await expect(section(page, 'actions')).toBeVisible();
  // Padding of the described component leaves the card where it is.
  const settled = await panel(page).boundingBox();
  await page.locator('#blank').hover();
  await page.waitForTimeout(400);
  expect(await panel(page).boundingBox()).toEqual(settled);
  // The page outside every component closes it.
  await page.mouse.move(2, 2);
  await expect(panel(page)).toBeHidden();
  await expect(outline).toHaveCount(0);
  // Alt+hover outlines exactly what Alt+Click selects.
  await page.keyboard.down('Alt');
  await row.locator('button').hover();
  await expect(outline).toHaveClass('box');
  await expect.poll(() => matches('.row button')).toBe(true);
  await row.locator('button').click();
  await page.keyboard.up('Alt');
  await expect(panel(page).locator('#heading')).toHaveText('<button> · Row · Pinned');
  await expect(panel(page).locator('.inspection-details')).toBeVisible();
});

test('resting on empty space inside a component opens its popup next to the pointer', async ({
  page,
}) => {
  const heading = panel(page).locator('#heading');
  // Padding of a small component, far from its only text and button.
  const row = page.locator('.row').first();
  await row.scrollIntoViewIfNeeded();
  await row.hover({ position: { x: 350, y: 4 } });
  await expect(heading).toHaveText('Row');
  await page.keyboard.press('Escape');
  // One wait covers the component: moving between its parts does not start over.
  const started = Date.now();
  const second = page.locator('.row').nth(1);
  await second.hover({ position: { x: 350, y: 4 } });
  await page.waitForTimeout(1200);
  await second.locator('span').hover();
  await expect(heading).toHaveText('Row');
  expect(Date.now() - started).toBeLessThan(3000);
  await page.keyboard.press('Escape');
  // A large area places the card at the pointer, where it can be reached.
  const spacer = page.locator('main > div').last();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const area = await spacer.boundingBox();
  if (!area) throw new Error('Missing area');
  const x = area.x + 500,
    y = Math.max(area.y, 0) + 60;
  await page.mouse.move(x, y);
  await expect(heading).toHaveText('App');
  const card = await panel(page).boundingBox();
  if (!card) throw new Error('Missing card');
  expect(Math.abs(card.x - x)).toBeLessThan(60);
  expect(card.y > y ? card.y - y : y - card.y - card.height).toBeLessThan(40);
  await page.mouse.move(card.x + 30, card.y > y ? card.y + 12 : card.y + card.height - 12, {
    steps: 10,
  });
  await expect.poll(async () => (await snapshot(page))?.interacting).toBe(true);
});

test('hovering a form control shows its component without sending any control data', async ({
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
  await page.locator('#account').hover();
  await expect.poll(async () => (await snapshot(page))?.component?.name).toBe('App');
  await expect(section(page, 'actions')).toBeVisible();
  const events = frames.map(
    (frame) => JSON.parse(frame) as { type: string; payload: Record<string, unknown> },
  );
  // Hover asks for one component by its structural identity and for nothing else.
  expect(events.some((event) => event.type === 'inspector.request')).toBe(false);
  expect(events.find((event) => event.type === 'component.request')?.payload).toMatchObject({
    component: { name: 'App', file: 'src/App.tsx' },
    ancestors: [],
  });
  await expect(panel(page)).not.toContainText(/secret-/);
  expect(frames.join('')).not.toMatch(/secret-account|secret-password/);
});

test('the card explains a component in order and follows component names to its parent and children', async ({
  page,
}) => {
  const described = async () => (await snapshot(page))?.described;
  const row = page.locator('.row').first();
  await row.scrollIntoViewIfNeeded();
  await row.locator('span').hover();
  await expect.poll(described).toBe('Row');
  await expect(section(page, 'summary')).toContainText('POST /api/rows');
  // Row has neither children nor conditions, so those sections are absent.
  await expect(section(page, 'translation')).toContainText('確認');
  await expect(section(page, 'structure')).toHaveCount(0);
  await expect(section(page, 'conditions')).toHaveCount(0);
  await expect(panel(page).locator('.component-trail')).toHaveText(/App\s*›\s*Row/);
  const card = await panel(page).boundingBox();
  if (!card) throw Error('Missing card');
  await page.mouse.move(card.x + 12, card.y + 12, { steps: 4 });
  await expect.poll(async () => (await snapshot(page))?.interacting).toBe(true);
  await panel(page).getByRole('button', { name: 'App', exact: true }).click();
  await expect.poll(described).toBe('App');
  await expect(panel(page).locator('#heading')).toHaveText('App');
  await expect(section(page, 'structure')).toContainText('Row');
  expect(
    await panel(page)
      .locator('[data-section]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-section'))),
  ).toEqual(['summary', 'translation', 'structure', 'data', 'conditions', 'actions']);
  await expect(section(page, 'translation')).toContainText('表示テキスト');
  await expect(section(page, 'translation')).not.toContainText('secret-private');
  // The card stays within about 60% of the viewport and scrolls.
  const size = page.viewportSize();
  expect((await panel(page).boundingBox())?.height).toBeLessThanOrEqual((size?.height ?? 0) * 0.61);
  await section(page, 'structure').getByRole('button', { name: 'Card', exact: true }).click();
  await expect.poll(described).toBe('Card');
  await panel(page).getByRole('button', { name: '← Back', exact: true }).click();
  await expect.poll(described).toBe('App');
  // Another hovered element starts again from its own component.
  await page.keyboard.press('Escape');
  await row.locator('span').hover();
  await expect.poll(described).toBe('Row');
});
