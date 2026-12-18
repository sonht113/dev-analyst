import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

type Start = (
  bundler: 'webpack' | 'turbopack',
  configuration: string,
) => Promise<{ url: string; root: string }>;
const files = [
  'app/page.tsx',
  'app/components/*.tsx',
  'app/services/*.ts',
  'app/orders/*/OrderClient.tsx',
];
const config =
  'export default ' +
  JSON.stringify({
    analysis: { depth: 'deep' },
    cache: { enabled: false },
    ai: {
      enabled: true,
      provider: 'codex',
      providers: { codex: { enabled: true, model: 'gpt-6.3-astra' } },
      autoTranslate: false,
      translateRuntimeText: false,
      editSource: false,
      timeoutMs: 90000,
      permittedPaths: files,
    },
  });
const panel = (page: Page) => page.locator('devanalyst-inspector #panel');
const close = (page: Page) => panel(page).locator('.ide-top [data-icon=close]').click();
const endpoint = '/api/next-orders';

async function connect(page: Page, url: string) {
  await page.goto(url, { timeout: 60000 });
  await expect
    .poll(() => page.evaluate(() => window.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.state), {
      timeout: 30000,
    })
    .toBe('ready');
  const routing = await page.evaluate(
    () => window.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.routing,
  );
  expect(routing?.active).toBe('codex');
  expect(routing?.switchable).toBe(false);
}

async function answer(page: Page, follow: boolean, cache: 'miss' | 'fresh' = 'miss') {
  await page.waitForFunction(
    (f) => {
      const i = window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection;
      const lane = f ? i?.followups.at(-1)?.lane : i?.ai;
      // On reopen the client briefly presents stale findings during revalidation.
      return lane && (['READY', 'FAILED'].includes(lane.state) || !!lane.error);
    },
    follow,
    { timeout: 110000 },
  );
  const result = await page.evaluate((f) => {
    const i = window.__DEVANALYST_INSPECTOR__?.getSnapshot().inspection;
    const a = f ? i?.followups.at(-1)?.lane : i?.ai;
    return {
      state: a?.state,
      error: a?.error,
      cache: a?.cache,
      verification: window.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.verification,
      findings:
        a?.items.map((x) => ({
          confidence: x.confidence,
          file: x.evidence?.source.file,
          line: x.evidence?.source.start?.line,
          text: x.description,
        })) ?? [],
    };
  }, follow);
  expect(result.state, result.error ?? 'Missing inference').toBe('READY');
  expect(result.cache).toBe(cache);
  expect(result.verification).toBe('inference-verified');
  expect(result.findings.every((f) => f.confidence !== 'VERIFIED')).toBe(true);
  expect(result.findings.some((f) => f.confidence === 'INFERRED' && f.file && f.line)).toBe(true);
  expect(
    result.findings.some(
      (f) => f.file?.startsWith('app/api/') || f.file?.endsWith('/[id]/page.tsx'),
    ),
  ).toBe(false);
  return result.findings.map((f) => f.text).join(' ');
}

function check(text: string, ...markers: RegExp[]) {
  for (const marker of markers)
    expect(marker.test(text), 'Missing source fact ' + marker.source).toBe(true);
}
async function inspect(
  page: Page,
  selector: string,
  file: string,
  question?: string,
  cache: 'miss' | 'fresh' = 'miss',
) {
  await page.locator(selector).click({ modifiers: ['Alt'], position: { x: 4, y: 4 } });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const m = window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.mapping;
        return m?.status === 'VERIFIED' ? m.source.file : null;
      }),
    )
    .toBe(file);
  const explanation = await answer(page, false, cache);
  if (!question) return { explanation, chat: '' };
  await panel(page).locator('.ide-tabs [data-icon=chat]').click();
  const input = panel(page).locator('.followup textarea');
  await input.fill(question);
  await input.press('Enter');
  return { explanation, chat: await answer(page, true) };
}
async function post(page: Page, selector: string, action: 'refresh' | 'approve') {
  const response = page.waitForResponse(
    (r) => r.url().endsWith(endpoint) && r.request().method() === 'POST',
  );
  await page.locator(selector).click();
  const r = await response;
  expect(r.status()).toBe(200);
  expect(r.request().postDataJSON()).toEqual(
    action === 'approve' ? { action, ids: [42] } : { action },
  );
}

export function registerNextCodex(start: Start) {
  // Avoid saving a page snapshot containing the model's answer on failure.
  process.env['PLAYWRIGHT_NO_COPY_PROMPT'] = '1';
  test.use({ screenshot: 'off', trace: 'off', video: 'off' });
  for (const bundler of ['webpack', 'turbopack'] as const)
    test.describe('Next Codex live ' + bundler, () => {
      test('orders, drawer and QA', async ({ page }) => {
        test.setTimeout(660000);
        const app = await start(bundler, config);
        let posts = 0;
        page.on('request', (r) => {
          if (r.method() === 'POST' && r.url().endsWith(endpoint)) posts++;
        });
        await connect(page, app.url);
        await page.getByLabel('ステータスで絞り込み', { exact: true }).selectOption('pending');
        const box = page.getByLabel('注文を選択: 42', { exact: true });
        const approval = page.locator('.bulk button');
        await expect(approval).toBeDisabled();
        await box.check();
        const role = page.getByLabel('デモの権限', { exact: true });
        await role.selectOption('viewer');
        await expect(approval).toBeDisabled();
        await role.selectOption('reviewer');
        await expect(approval).toBeEnabled();
        const approved = await inspect(
          page,
          '.bulk button',
          'app/components/BulkActions.tsx',
          'Liệt kê điều kiện bật nút, các guard trong handler, hàm dịch vụ, endpoint và payload. Có thể suy ra quyền phía máy chủ không?',
        );
        check(
          approved.explanation + ' ' + approved.chat,
          /reviewer/i,
          /pending/i,
          /busy|bận/i,
          /selectedIds/,
          /execute/,
          /saveOrder/,
          /approve/,
          /POST/i,
          /\/api\/next-orders/,
          /máy chủ|backend|server/i,
        );
        const card = panel(page);
        await card.getByRole('button', { name: 'Tester', exact: true }).click();
        const rows = card.locator('[data-result=qa] [data-case]');
        const id = await rows.filter({ hasText: 'POST' }).first().getAttribute('data-case');
        const row = card.locator('[data-result=qa] [data-case=' + id + ']').first();
        const draft = row.locator('.case-actions button');
        if (!(await draft.isVisible())) await row.locator('summary').first().click();
        await draft.click();
        await expect(draft).toBeEnabled({ timeout: 100000 });
        expect(
          await row.locator('.section-note').filter({ hasText: 'INFERRED' }).count(),
        ).toBeGreaterThan(0);
        check(await row.locator('div').first().innerText(), /reviewer/i, /pending/i, /POST/i);
        await card.getByRole('button', { name: 'Developer', exact: true }).click();
        await close(page);
        const selector = '[data-testid="order-row-42"] button.order-number';
        const detail = await inspect(
          page,
          selector,
          'app/components/OrderRow.tsx',
          'Lần theo callback từ dòng được chọn. State và giao diện nào thay đổi? Có đủ căn cứ để xác định ID cụ thể hay không?',
        );
        const details = detail.explanation + ' ' + detail.chat;
        check(details, /onOpen/, /setEditing/, /OrderDrawer/);
        expect(/setEditing\(42\)/.test(details)).toBe(false);
        await close(page);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await page.locator(selector).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.getByRole('button', { name: '詳細を閉じる', exact: true }).click();
        await expect(box).toBeChecked();
        expect(posts).toBe(0);
        await post(page, '.bulk button', 'approve');
        await expect(page.getByTestId('order-row-42')).toHaveCount(0);
        expect(posts).toBe(1);
      });

      test('Inspector Lab and warm cache', async ({ page }) => {
        test.setTimeout(300000);
        const app = await start(bundler, config);
        await connect(page, app.url);
        const file = 'app/components/InspectorLab.tsx';
        const lab = await inspect(
          page,
          '#save',
          file,
          'Khi không bận, ở các mốc 3, 4, 5 nút thay đổi thế nào? Truy tới service và payload thực tế trong mã.',
        );
        check(
          lab.explanation + ' ' + lab.chat,
          /probeOrders/,
          /refresh/,
          /POST/i,
          /\/api\/next-orders/,
          /3/,
          /4/,
          /5/,
        );
        await close(page);
        const reopened = await inspect(page, '#save', file, undefined, 'fresh');
        expect(reopened.explanation === lab.explanation).toBe(true);
        await close(page);
        const count = page.locator('#counter');
        for (let i = 0; i < 3; i++) await count.click();
        await expect(page.locator('#save')).toBeEnabled();
        await post(page, '#save', 'refresh');
        await count.click();
        await expect(page.locator('#save')).toBeDisabled();
        await count.click();
        await expect(page.locator('#save')).toHaveCount(0);
      });

      test('shared JSX and parent HMR', async ({ page }) => {
        test.setTimeout(400000);
        const app = await start(bundler, config);
        const child = 'app/components/Action.tsx';
        const parent = (url: string, id: string) => `'use client';
          import {Action} from './components/Action';
          export default function Page(){
            function first(){return fetch('/left')}
            function second(){return fetch('${url}')}
            return <main><Action id="first" go={first}/><Action id="${id}" go={second}/></main>
          }`;
        await writeFile(
          join(app.root, child),
          'export function Action({id,go:run}:{id:string;go:()=>void}){return <button id={id} onClick={run}>Action</button>}',
        );
        await writeFile(join(app.root, 'app/page.tsx'), parent('/right', 'second'));
        await connect(page, app.url);
        const verify = async (id: string, expected: string) => {
          const { explanation: description } = await inspect(page, '#' + id, child);
          for (const path of ['/left', '/right', '/updated'])
            expect(
              description.includes(path),
              'Unexpected endpoint evidence for ' + id + ' at ' + path,
            ).toBe(path === expected);
          await close(page);
        };
        await verify('first', '/left');
        await verify('second', '/right');
        const origin = await page.evaluate(() => performance.timeOrigin);
        await writeFile(join(app.root, 'app/page.tsx'), parent('/updated', 'updated'));
        await expect(page.locator('#updated')).toBeVisible({ timeout: 30000 });
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
        await verify('updated', '/updated');
      });
      test('dynamic route and server boundary', async ({ page }) => {
        test.setTimeout(300000);
        const app = await start(bundler, config);
        let inspections = 0;
        page.on('websocket', (socket) =>
          socket.on('framesent', ({ payload }) => {
            if (String(payload).includes('inspector.request')) inspections++;
          }),
        );
        await connect(page, app.url);
        await page.getByRole('link', { name: '注文42', exact: true }).click();
        await expect(page.locator('#route-action')).toBeVisible({ timeout: 30000 });
        await expect(page).toHaveURL(/\/orders\/42$/);
        await page.locator('#server-heading').click({ modifiers: ['Alt'] });
        await expect
          .poll(() =>
            page.evaluate(
              () => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.mapping.status,
            ),
          )
          .toBe('UNKNOWN');
        await page.keyboard.press('Escape');
        expect(inspections).toBe(0);
        const result = await inspect(
          page,
          '#route-action',
          'app/orders/[id]/OrderClient.tsx',
          'Truy từ nút qua handler tới state, hàm dịch vụ và payload mặc định. Điều gì chưa thể kết luận?',
        );
        expect(inspections).toBeGreaterThan(0);
        check(
          result.explanation + ' ' + result.chat,
          /setCount/,
          /saveOrder/,
          /refresh/,
          /next-orders/,
          /POST/i,
        );
        await close(page);
        await expect(page.locator('#route-action + p')).toHaveText('0');
        await post(page, '#route-action', 'refresh');
        await expect(page.locator('#route-action + p')).toHaveText('1');
      });
    });
}
