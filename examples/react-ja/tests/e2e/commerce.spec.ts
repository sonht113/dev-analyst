import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    __DEVANALYST_INSPECTOR__?: {
      getSnapshot(): {
        metadata: {
          mapping: {
            status: string;
            source: { file: string } | null;
            component: { name: string } | null;
          };
        } | null;
      };
    };
  }
}

async function login(page: Page, role: 'admin' | 'staff' = 'admin') {
  await page.goto('/login');
  await page
    .getByRole('button', { name: role === 'admin' ? '管理者で入力' : 'スタッフで入力' })
    .click();
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ダッシュボード', exact: true })).toBeVisible();
}

test('catalog view, shared cart state, coupon, checkout and order mutation', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: '商品一覧', exact: true }).first().click();
  await page.getByRole('button', { name: 'テーブル表示' }).click();
  const table = page.getByRole('table');
  await expect(table).toBeVisible();
  await table.getByRole('button', { name: 'カートに追加', exact: true }).first().click();
  await expect(page.getByRole('status')).toContainText('カートに追加しました');
  await page.getByRole('button', { name: 'カード表示' }).click();
  await expect(
    page
      .locator('.product-grid')
      .getByRole('button', { name: 'カートに追加', exact: true })
      .first(),
  ).toBeEnabled();
  await page
    .locator('.nav')
    .getByRole('link', { name: /カート/ })
    .click();
  const coupon = page.getByRole('textbox', { name: 'クーポンコード' });
  const apply = page.getByRole('button', { name: '適用', exact: true });
  await coupon.fill('MISSING');
  await apply.click();
  await expect(page.getByText('クーポンコードが見つかりません。')).toBeVisible();
  await page.route('**/api/coupons/*', (route) => route.fulfill({ status: 503 }));
  await coupon.fill('WELCOME10');
  await apply.click();
  await expect(page.getByText('クーポンの確認に失敗しました。')).toBeVisible();
  await expect(page.getByText('クーポン割引', { exact: true })).toHaveCount(0);
  await page.unroute('**/api/coupons/*');
  await page.getByRole('button', { name: '適用', exact: true }).click();
  await expect(page.getByText('クーポン割引', { exact: true })).toBeVisible();
  let creates = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/orders')) creates++;
  });
  const checkout = page.getByRole('button', { name: '注文を確定する' });
  await checkout.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await expect(dialog).toBeHidden();
  await checkout.click();
  await expect(dialog).toBeVisible();
  expect(creates).toBe(0);
  await page.getByRole('dialog').getByRole('button', { name: '確定する', exact: true }).click();
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  expect(creates).toBe(1);
  await expect(page.locator('.breadcrumbs')).toContainText('詳細 #');
  await page.locator('.nav').getByRole('link', { name: '注文履歴' }).click();
  await page.getByRole('button', { name: '未処理', exact: true }).click();
  await page.getByRole('button', { name: '発送済みにする', exact: true }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '発送済みにする', exact: true })
    .click();
  await expect(page.getByRole('status')).toContainText('発送済みにしました');
});

test('staff navigation and direct protected route', async ({ page }) => {
  await login(page, 'staff');
  await expect(page.locator('.nav').getByRole('link', { name: '売上レポート' })).toHaveCount(0);
  await page.goto('/reports');
  await expect(page).toHaveURL('/');
  await page.goto('/orders?status=pending');
  await expect(page.getByRole('heading', { name: '注文履歴' })).toBeVisible();
  await expect(page.getByRole('button', { name: '発送済みにする' })).toHaveCount(0);
});

test('catalog empty, failure and retry states', async ({ page }) => {
  await login(page);
  await page.goto('/products?q=does-not-exist');
  await expect(page.getByText('条件に一致する商品はありません。')).toBeVisible();
  await page.getByRole('button', { name: '条件をクリア' }).click();
  await expect(page.locator('.product-grid')).toBeVisible();
  await page.route('**/api/products?*', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'サービスを利用できません。' }),
    }),
  );
  await page.getByRole('searchbox').fill('USB');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.unroute('**/api/products?*');
  await page.getByRole('button', { name: /再/ }).click();
  await expect(page.locator('.product-grid')).toBeVisible();
});

test('mobile layout contains wide tables without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto('/products');
  await page.getByRole('button', { name: 'テーブル表示' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('inspector maps a nested catalog action to its own component', async ({ page }) => {
  await login(page);
  await page.goto('/products');
  const add = page.getByRole('button', { name: 'カートに追加', exact: true }).first();
  await expect(add).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__DEVANALYST_INSPECTOR__))).toBe(true);
  await add.click({ modifiers: ['Alt'] });
  await expect
    .poll(() =>
      page.evaluate(() => window.__DEVANALYST_INSPECTOR__?.getSnapshot().metadata?.mapping),
    )
    .toMatchObject({
      status: 'VERIFIED',
      source: { file: 'src/features/catalog/components/AddToCartButton.tsx' },
      component: { name: 'AddToCartButton' },
    });
  await expect(page.locator('.nav .badge')).toHaveCount(0);
});
