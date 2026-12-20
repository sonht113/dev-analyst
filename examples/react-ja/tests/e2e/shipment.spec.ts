import { expect, test, type Page } from '@playwright/test';
import { login } from './login';

const admin = { Authorization: 'Bearer demo-1' };
const staff = { Authorization: 'Bearer demo-2' };

function checkbox(page: Page, id: number) {
  return page.getByRole('checkbox', { name: `注文 #${id} を選択` });
}

async function newOrder(page: Page) {
  const response = await page.request.post('/api/orders', {
    headers: admin,
    data: { lines: [{ productId: 402, quantity: 1 }] },
  });
  expect(response.status()).toBe(201);
  const order: unknown = await response.json();
  if (!order || typeof order !== 'object' || !('id' in order) || typeof order.id !== 'number') {
    throw new Error('Missing order id');
  }
  return order.id;
}

test('dashboard opens pending orders, explains limits and suggests a valid batch on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole('link', { name: '発送処理へ進む' }).click();
  await expect(page).toHaveURL('/orders?status=pending');
  const panel = page.getByRole('region', { name: '一括発送' });
  const review = panel.getByRole('button', { name: '一括発送する' });
  await expect(review).toBeDisabled();
  await checkbox(page, 1007).check();
  await expect(review).toBeDisabled();
  await checkbox(page, 1006).check();
  await expect(panel).toContainText('上限を￥4,412超えています');
  await expect(review).toBeDisabled();
  await checkbox(page, 1005).check();
  await checkbox(page, 1003).check();
  await expect(panel).toContainText('あと1件外してください');
  await panel.getByRole('button', { name: '少額順に選択' }).click();
  await expect(checkbox(page, 1006)).not.toBeChecked();
  await expect(panel).toContainText('￥73,546');
  await expect(review).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await panel.getByRole('button', { name: '選択解除' }).click();
  await expect(review).toBeDisabled();
  await checkbox(page, 1007).check();
  await page.getByRole('button', { name: 'すべて', exact: true }).click();
  await expect(checkbox(page, 1007)).not.toBeChecked();
  await expect(checkbox(page, 1001)).toBeDisabled();
  await page.getByRole('button', { name: '発送済み', exact: true }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test('mock API enforces role, unique ids and actual total despite client input', async ({
  request,
}) => {
  const ship = (orderIds: number[], headers = admin) =>
    request.post('/api/orders/ship', { headers, data: { orderIds, total: 0 } });
  expect((await ship([1005, 1007], staff)).status()).toBe(403);
  expect((await ship([1005, 1005])).status()).toBe(400);
  expect((await ship([1006, 1007])).status()).toBe(400);
  expect((await ship([1005, 1001])).status()).toBe(409);
});

test('inspecting and cancelling do not ship, a failed request can be retried as one batch', async ({
  page,
}) => {
  const first = await newOrder(page);
  const second = await newOrder(page);
  await login(page);
  await page.goto('/orders');
  const review = page.getByRole('button', { name: '一括発送する' });
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: '発送を確定する' });
  let requests = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/orders/ship')) requests++;
  });
  await checkbox(page, first).check();
  await checkbox(page, second).check();
  await expect.poll(() => page.evaluate(() => Boolean(window.__DEVANALYST_INSPECTOR__))).toBe(true);
  await review.click({ modifiers: ['Alt'] });
  await expect
    .poll(() =>
      page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.mapping),
    )
    .toMatchObject({
      status: 'VERIFIED',
      source: { file: 'src/features/orders/components/ShipmentPanel.tsx' },
      component: { name: 'ShipmentPanel' },
    });
  await expect(dialog).toHaveCount(0);
  await page.locator('devanalyst-inspector #panel .ide-top [data-icon=close]').click();
  await review.click();
  await expect(dialog).toContainText(`#${second}、#${first}`);
  await expect(dialog).toContainText('2件・合計￥9,756');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(requests).toBe(0);
  await page.route(
    '**/api/orders/ship',
    (route) => route.fulfill({ status: 503, json: { message: '一時的なエラー' } }),
    { times: 1 },
  );
  await review.click();
  await confirm.click();
  await expect(page.getByRole('alert')).toContainText('一時的なエラー');
  await expect(checkbox(page, first)).toBeChecked();
  await review.click();
  await confirm.click();
  await expect(page.getByRole('status')).toContainText('2件の注文を一括発送しました');
  await expect(checkbox(page, first)).toBeDisabled();
  await expect(checkbox(page, second)).toBeDisabled();
  await expect(review).toBeDisabled();
  expect(requests).toBe(2);
});

test('a concurrent change refreshes the list without shipping the other order', async ({
  page,
}) => {
  const changed = await newOrder(page);
  const untouched = await newOrder(page);
  await login(page);
  await page.goto('/orders');
  await checkbox(page, changed).check();
  await checkbox(page, untouched).check();
  await page.getByRole('button', { name: '一括発送する' }).click();
  const response = await page.request.patch(`/api/orders/${changed}`, {
    headers: admin,
    data: { status: 'shipped' },
  });
  expect(response.ok()).toBe(true);
  await page.getByRole('button', { name: '発送を確定する' }).click();
  await expect(page.getByRole('alert')).toContainText('注文の状態が変わりました');
  await expect(checkbox(page, changed)).toBeDisabled();
  await expect(checkbox(page, untouched)).toBeEnabled();
  await expect(checkbox(page, untouched)).not.toBeChecked();
});
