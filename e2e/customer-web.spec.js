import { test, expect } from '@playwright/test';

test.describe('Customer Web UI', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded' });
    });

    test('should load customer app with account and transaction sections', async ({ page }) => {
        await expect(page.getByRole('heading', { name: 'Customer App' }).first()).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Create Transaction' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Accounts' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Transactions' })).toBeVisible();
    });

    test('should be responsive on mobile', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.getByRole('heading', { name: 'Customer App' }).first()).toBeVisible();
        await expect(page.locator('#submitBtn')).toBeVisible();
    });

    test('should allow submitting a transaction and show it in the workflow list', async ({ page }) => {
        await page.locator('#merchant').fill('Playwright Merchant');
        await page.locator('#amount').fill('19.99');
        await page.locator('#submitBtn').click();

        await expect(page.locator('#queueState')).toContainText('Local queued actions');
        await expect(page.locator('#workflows')).toContainText('Playwright Merchant');
    });
});
