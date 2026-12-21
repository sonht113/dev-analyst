import { expect, type Page } from '@playwright/test';

export async function login(page: Page, role: 'admin' | 'staff' = 'admin') {
  await page.goto('/login');
  await page
    .getByRole('button', { name: role === 'admin' ? '管理者で入力' : 'スタッフで入力' })
    .click();
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ダッシュボード', exact: true })).toBeVisible();
}
