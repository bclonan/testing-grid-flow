import { test, expect } from '@playwright/test';

test.describe('Bank Ops UI', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('http://localhost:3002', { waitUntil: 'domcontentloaded' });
    });

    test('should load bank ops dashboard', async ({ page }) => {
        await expect(page.getByRole('heading', { name: 'Bank Ops' }).first()).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Queue' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Detail' })).toBeVisible();
    });

    test('should be responsive on mobile', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.getByRole('heading', { name: 'Bank Ops' }).first()).toBeVisible();
    });

    test('should render deterministic launch controls for a selected workflow', async ({ page }) => {
        const accounts = await page.request.get('http://localhost:3000/api/accounts');
        const accountData = await accounts.json();
        await page.request.post('http://localhost:3000/api/transactions', {
            data: {
                accountId: accountData[0].id,
                amount: 55.25,
                merchant: 'Playwright Review Workflow',
                scenario: 'low_credit',
                senderId: 'playwright-bank-ops'
            }
        });
        await page.reload({ waitUntil: 'domcontentloaded' });

        const firstQueueItem = page.locator('#queue .item').first();
        await expect(firstQueueItem).toBeVisible();
        await firstQueueItem.click();

        await expect(page.locator('#detail')).toContainText('Launch Action Tray');
        await expect(page.locator('#detail')).toContainText('Approve Workflow');
        await expect(page.locator('#detail')).toContainText('Add Review Note');
    });
});
