import { expect, test, type Locator } from '@playwright/test';

test('workspace evidence follows both cart layouts and separates coupon, open, cancel and confirmation', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/login');
  await page.getByRole('button', { name: '管理者で入力' }).click();
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
  await page.getByRole('link', { name: '商品一覧', exact: true }).first().click();
  const card = page.locator('devanalyst-inspector #panel');
  const evidence = card.locator('.action-evidence');
  const inspect = async (target: Locator, required: string[], forbidden: RegExp) => {
    await target.click({ modifiers: ['Alt'], position: { x: 4, y: 4 } });
    if (required.includes('AddToCartButton')) {
      await expect(card.locator('.overview-action')).toContainText("cartReducer · case 'add'", {
        timeout: 12000,
      });
      await card.locator('.ide-tabs [data-icon=business]').click();
      await expect(card.locator('.business-diagram')).toContainText("cartReducer · case 'add'");
      await card.locator('.business-step').filter({ hasText: "cartReducer · case 'add'" }).click();
      const snippet = card.locator('.business-proof .business-code pre');
      await expect(snippet.locator('[data-selected]')).toContainText("case 'add':");
      await expect(snippet).toContainText('if (product.stock === 0)');
      await expect(snippet).toContainText('return state.map');
      await expect(snippet).not.toContainText(/case '(clear|remove)'/);
      const toggle = card.locator('.business-proof .business-code .business-full');
      await expect(toggle).toContainText('39 dòng');
      await toggle.click();
      await expect(snippet).toContainText('export function cartReducer');
      await expect(snippet.locator('[data-selected]')).toContainText("case 'add':");
      await expect(snippet).toContainText("case 'clear':");
      await expect(snippet).not.toContainText('function isCartItem');
      await toggle.click();
      await expect(snippet).not.toContainText(/case '(clear|remove)'/);
      const table = await page.getByRole('table').isVisible();
      await card.getByRole('button', { name: 'Tester', exact: true }).click();
      const qa = card.locator('[data-result=qa]');
      await expect(qa).toContainText('Không hiển thị tại vị trí JSX này');
      await expect(qa).toContainText(table ? "view === 'table'" : "view !== 'table'");
      await expect(qa).not.toContainText(table ? "view !== 'table'" : "view === 'table'");
      await card.getByRole('button', { name: 'Developer', exact: true }).click();
    }
    await card.locator('.ide-tabs [data-icon=source]').click();
    for (const text of required) await expect(evidence).toContainText(text, { timeout: 12000 });
    await expect(evidence).not.toContainText(forbidden);
    await card.locator('.ide-top [data-icon=close]').click();
  };
  const add = page.getByRole('button', { name: 'カートに追加', exact: true }).first();
  const path = [
    'AddToCartButton',
    'useProductCatalog',
    'useCart',
    'CartContext.Provider',
    "dispatch({ type: 'add'",
    'INFERRED',
    "cartReducer · case 'add'",
  ];
  await inspect(add, path, /case '(clear|remove)'|POST/);
  await page.getByRole('button', { name: 'テーブル表示' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await inspect(add, path, /case '(clear|remove)'|POST/);
  await expect(page.locator('.nav .badge')).toHaveCount(0);
  await add.click();
  await page
    .locator('.nav')
    .getByRole('link', { name: /カート/ })
    .click();
  await page.getByRole('textbox', { name: 'クーポンコード' }).fill('WELCOME10');
  await inspect(
    page.getByRole('button', { name: '適用', exact: true }),
    [
      'handleApplyCoupon',
      'findCoupon',
      'setCoupon(found)',
      'calculateTotals',
      'errorMessage(error)',
    ],
    /createOrder/,
  );
  const checkout = page.getByRole('button', { name: '注文を確定する' });
  await inspect(checkout, ['setConfirming(true)'], /handleCheckout|POST/);
  await checkout.click();
  const dialog = page.getByRole('dialog');
  await inspect(
    dialog.getByRole('button', { name: 'キャンセル' }),
    ['setConfirming(false)'],
    /handleCheckout|POST/,
  );
  await inspect(
    dialog.getByRole('button', { name: '確定する', exact: true }),
    ['handleCheckout', 'createOrder', 'POST /api/orders'],
    /findCoupon/,
  );
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await page.locator('.nav').getByRole('link', { name: '売上レポート' }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await page.goto('/orders?status=pending');
  await inspect(
    page.getByRole('button', { name: '発送済みにする', exact: true }).first(),
    ["role === 'admin'", "order.status === 'pending'", 'setAction'],
    /PATCH|403/,
  );
  await page.getByRole('button', { name: '少額順に選択' }).click();
  const review = page.getByRole('button', { name: '一括発送する' });
  await inspect(review, ['reviewShipment', 'setAction'], /POST|shipOrders/);
  await review.click();
  await inspect(
    dialog.getByRole('button', { name: '発送を確定する' }),
    ['handleConfirm', 'shipOrders', 'POST /api/orders/ship'],
    /createOrder/,
  );
  await expect(dialog).toBeVisible();
});
