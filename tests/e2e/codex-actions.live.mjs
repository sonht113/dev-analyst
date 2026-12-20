import process from 'node:process';
import console from 'node:console';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { join, resolve } from 'node:path';
import { cp, writeFile, mkdir, rm, mkdtemp, symlink, realpath } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
// Deliberately excluded from the automatic Playwright suite. Uses the signed-in Codex account.
const suite = process.argv[2];
if (!['react', 'ja', 'placement'].includes(suite))
  throw Error('Choose react, ja or placement to run live Codex checks.');
const ja = suite === 'ja';
const base = resolve(ja ? 'examples/react-ja' : 'apps/playground-react');
const root = await mkdtemp(join(base, '.devanalyst-e2e-live-'));
let browser, server;
let stage = 'setup';
try {
  const api = ja ? 'mockApi' : 'demoApi';
  const apiFile = ja ? 'mock-api.ts' : 'demo-api.ts';
  for (const f of ['package.json', 'index.html', 'src', apiFile, 'tsconfig.json'])
    await cp(join(base, f), join(root, f), { recursive: true });
  if (!ja)
    await writeFile(
      join(root, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          jsx: 'react-jsx',
          strict: true,
          skipLibCheck: true,
        },
        include: ['src/**/*'],
      }),
    );
  await mkdir(join(root, 'node_modules/@devanalyst'), { recursive: true });
  await symlink(
    await realpath(resolve('node_modules/@devanalyst/vite-plugin')),
    join(root, 'node_modules/@devanalyst/vite-plugin'),
  );
  const files = ja
    ? [
        'features/catalog/components/AddToCartButton.tsx',
        'features/catalog/components/ProductResults.tsx',
        'features/catalog/components/ProductCard.tsx',
        'features/catalog/hooks/useProductCatalog.ts',
        'pages/ProductListPage.tsx',
        'context/CartContext.tsx',
        'features/checkout/components/CouponForm.tsx',
        'features/checkout/components/CheckoutSummary.tsx',
        'features/checkout/hooks/useCheckout.ts',
        'components/ConfirmDialog.tsx',
        'pages/CartPage.tsx',
        'services/coupons.ts',
        'services/orders.ts',
        'features/orders/components/OrderActions.tsx',
        'layouts/Sidebar.tsx',
        'utils/pricing.ts',
        'App.tsx',
        'components/ProtectedRoute.tsx',
        'pages/OrderListPage.tsx',
        'features/orders/components/OrderTable.tsx',
        'features/orders/hooks/useOrderList.ts',
      ]
    : [
        'App.tsx',
        'components/InspectorLab.tsx',
        'services/orders.ts',
        'components/BulkActions.tsx',
        'components/OrderRow.tsx',
        'components/OrderTable.tsx',
        'components/OrderDrawer.tsx',
      ];
  if (!ja)
    files.push(
      ...[
        'ActivityPanel',
        'DemoOptions',
        'ErrorBanner',
        'OrderFilters',
        'PageHeading',
        'Pagination',
        'Sidebar',
        'StatsCards',
        'StatusBreakdown',
        'Topbar',
      ].map((v) => 'components/' + v + '.tsx'),
      'services/demo-data.ts',
      'main.tsx',
    );
  const parent = (endpoint, id) => `import {Action} from './Action';
 export default function App(){
 function first(){return fetch('/left')}
 function second(){return fetch('${endpoint}')}
 return <main><Action id="first" go={first}/><Action id="${id}" go={second}/></main>
 }`;
  if (suite === 'placement') {
    files.splice(0, files.length, 'App.tsx', 'Action.tsx');
    await writeFile(
      join(root, 'src/Action.tsx'),
      'export function Action({id,go:run}){return <button id={id} onClick={run}>Action</button>}',
    );
    await writeFile(join(root, 'src/App.tsx'), parent('/right', 'second'));
  }
  const config = {
    analysis: { depth: 'deep' },
    inspector: { layout: 'ide', language: 'en' },
    cache: { enabled: false },
    ai: {
      enabled: true,
      provider: 'codex',
      providers: { codex: { enabled: true, model: 'gpt-6.3-astra' } },
      autoTranslate: false,
      translateRuntimeText: false,
      editSource: false,
      timeoutMs: 90000,
      permittedPaths: files.map((f) => 'src/' + f),
    },
  };
  await writeFile(
    join(root, 'vite.config.ts'),
    'import {' +
      api +
      "} from './" +
      apiFile +
      "';import react from '@vitejs/plugin-react';import {devanalyst} from '@devanalyst/vite-plugin';export default {plugins:[" +
      api +
      '(),react(),devanalyst({preanalysis:{backgroundAI:false},config:' +
      JSON.stringify(config) +
      '})]}',
  );
  server = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  const url = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(15000);
  const card = page.locator('devanalyst-inspector #panel');
  const button = (name) => page.getByRole('button', { name, exact: true }).first();
  stage = 'connect';
  await page.goto(url + (ja ? '/login' : '/'));
  await page.waitForFunction(
    () => globalThis.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.state === 'ready',
  );
  const status = await page.evaluate(() => globalThis.__DEVANALYST_BRIDGE__.getSnapshot().ai);
  assert.equal(status.routing.active, 'codex');
  assert.equal(status.routing.switchable, false);
  const close = () => card.locator('.ide-top [data-icon=close]').click();
  async function answer(name, follow = false) {
    const start = Date.now();
    await page.waitForFunction(
      (f) => {
        const i = globalThis.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection;
        const lane = f ? i?.followups.at(-1)?.lane : i?.ai;
        return (
          (['READY', 'FAILED', 'STALE'].includes(lane?.state) ||
            (lane?.state === 'NOT_ANALYZED' && !!lane?.error)) &&
          (!f ? i?.analysis.state === 'READY' : true)
        );
      },
      follow,
      { timeout: 150000 },
    );
    const r = await page.evaluate((f) => {
      const i = globalThis.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection;
      const a = f ? i.followups.at(-1).lane : i.ai;
      return {
        state: a.state,
        error: a.error,
        cache: a.cache,
        provider: globalThis.__DEVANALYST_BRIDGE__.getSnapshot().ai.verification,
        findings: a.items.map((x) => [
          x.confidence,
          x.evidence?.source.file,
          x.evidence?.source.start?.line,
          x.description,
        ]),
      };
    }, follow);
    assert.equal(r.state, 'READY', r.error ?? 'Unexpected state');
    assert.equal(r.provider, 'inference-verified');
    assert.equal(r.cache, 'miss');
    assert.ok(r.findings.every(([confidence]) => ['INFERRED', 'UNKNOWN'].includes(confidence)));
    assert.ok(
      r.findings.some(([confidence, file, line]) => confidence === 'INFERRED' && file && line),
    );
    console.log(name, 'READY', Date.now() - start, 'ms');
    return r.findings.map((item) => item[3]).join(' ');
  }
  async function inspect(name, target, question) {
    stage = name;
    await target.click({ modifiers: ['Alt'], position: { x: 4, y: 4 } });
    let result = await answer(name);
    if (question) {
      stage = name + '-follow';
      await card.locator('.ide-tabs [data-icon=chat]').click();
      const input = card.locator('.followup textarea');
      await input.fill(question);
      await input.press('Enter');
      result += ' ' + (await answer(stage, true));
    }
    stage = name + ' evidence';
    const cart = [
      /ProductCard/i,
      /table|bảng/i,
      /useProductCatalog/i,
      /dispatch/i,
      /cartReducer/i,
      /add/i,
    ];
    const checks = {
      approve: [
        /reviewer/i,
        /pending/i,
        /busy|bận/i,
        /selectedIds/,
        /execute/,
        /saveOrder/,
        /react-orders/,
      ],
      lab: [/refresh/, /3/, /4/, /5/],
      detail: [/setEditing/, /OrderDrawer/],
      card: cart,
      table: cart,
      coupon: [/404/, /findCoupon/, /setCoupon/, /calculateTotals|tổng tiền/i],
      open: [/setConfirming\(true\)/, /ConfirmDialog/],
      cancel: [/setConfirming\(false\)/],
      confirm: [/handleCheckout/, /createOrder/, /post/i, /orders/, /clear/, /navigate|chuyển/i],
      shipping: [/admin/i, /staff/i, /reports/, /pending/i, /máy chủ|backend|server/i],
      first: [/\/left/],
      second: [/\/right/],
      updated: [/\/updated/],
    };
    for (const marker of checks[name]) assert.ok(marker.test(result));
    if (['first', 'second', 'updated'].includes(name)) {
      const expected = { first: '/left', second: '/right', updated: '/updated' }[name];
      for (const other of ['/left', '/right', '/updated'])
        if (other !== expected) assert.ok(!result.includes(other));
    }
    if (name === 'approve') {
      stage = 'qa';
      await card.getByRole('button', { name: 'Tester', exact: true }).click();
      const id = await card
        .locator('[data-result=qa] [data-case]')
        .filter({ hasText: 'POST' })
        .first()
        .getAttribute('data-case');
      const qa = card.locator('[data-result=qa] [data-case=' + id + ']').first();
      if (!(await qa.locator('.case-actions button').isVisible()))
        await qa.locator('summary').first().click();
      await qa.locator('.case-actions button').click();
      await qa.locator('.case-actions button:enabled').waitFor({ timeout: 100000 });
      assert.ok(await qa.locator('.section-note').filter({ hasText: 'INFERRED' }).count());
      const draft = await qa.locator('div').first().innerText();
      for (const marker of [/reviewer/i, /pending/i, /POST/i]) assert.ok(marker.test(draft));
      console.log('qa', 'INFERRED');
      await card.getByRole('button', { name: 'Developer', exact: true }).click();
    }
    await close();
  }
  if (suite === 'placement') {
    await inspect('first', page.locator('#first'));
    await inspect('second', page.locator('#second'));
    await writeFile(join(root, 'src/App.tsx'), parent('/updated', 'updated'));
    await inspect('updated', page.locator('#updated'));
  } else if (!ja) {
    await page.getByLabel('ステータスで絞り込み', { exact: true }).selectOption('pending');
    await page.getByLabel('注文を選択: 42', { exact: true }).check();
    await inspect(
      'approve',
      page.locator('.bulk button'),
      'Liệt kê từng điều kiện duyệt, guard trong handler, payload và API mà mã chứng minh. Phần nào chưa xác định được?',
    );
    await inspect(
      'detail',
      page.locator('[data-testid="order-row-42"] button.order-number'),
      'Bấm vào đây tác động state và hiển thị giao diện nào?',
    );
    await inspect(
      'lab',
      page.locator('#save'),
      'Khi không bận, nút ở các mốc 3, 4, 5 khác nhau thế nào? Đọc đúng payload.',
    );
  } else {
    await button('管理者で入力').click();
    await button('ログイン').click();
    await page.getByRole('link', { name: '商品一覧', exact: true }).first().click();
    const add = button('カートに追加');
    const q =
      'Nút đang thuộc bố cục nào? Đổi bố cục có giữ chức năng không? Hãy truy tới hook, Context, dispatch, reducer và nhánh xử lý nếu có.';
    await inspect('card', add, q);
    await button('テーブル表示').click();
    await page.getByRole('table').waitFor();
    await inspect('table', add, q);
    await add.click();
    await page
      .locator('.nav')
      .getByRole('link', { name: /カート/ })
      .click();
    await page.getByRole('textbox', { name: 'クーポンコード' }).fill('WELCOME10');
    await inspect(
      'coupon',
      button('適用'),
      'Phân biệt mã không hợp lệ và lỗi request. Việc cập nhật mã ảnh hưởng tổng tiền ra sao?',
    );
    await inspect('open', button('注文を確定する'));
    await button('注文を確定する').click();
    await inspect('cancel', button('キャンセル'));
    await inspect(
      'confirm',
      button('確定する'),
      'Sau khi bấm, hàm nào gọi API gì, thành công và lỗi khác nhau thế nào?',
    );
    await button('キャンセル').click();
    await page.goto(url + '/orders?status=pending');
    await inspect(
      'shipping',
      button('発送済みにする'),
      'So sánh admin và staff với route báo cáo, menu, nút giao hàng. Có thể kết luận gì về quyền phía máy chủ?',
    );
  }
} catch (e) {
  console.error('Failed', stage, e.name, /^[A-Z_]+$/.test(e.message) ? e.message : '');
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
