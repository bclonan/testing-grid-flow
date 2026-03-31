import { test, expect } from '@playwright/test';

test.describe('Docs Site', () => {
    test('should load homepage with navigation links to core demos', async ({ page }) => {
        await page.goto('/', { waitUntil: 'domcontentloaded' });

        await expect(page.getByRole('heading', { name: /Runtime Grid/i }).first()).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Start Here', exact: true })).toBeVisible();
        await expect(page.getByRole('link', { name: /AI Task Bot/i }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: /Workflow Builder/i }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: /Session Kernel Demo/i }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: /Storage Manager/i }).first()).toBeVisible();
    });

    test('should load session kernel demo page', async ({ page }) => {
        await page.goto('/session-kernel.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Observer-Relative Tunnel Runtime' })).toBeVisible();
        await expect(page.getByText('Intent surfaces')).toBeVisible();
    });

    test('should load observer backend studio page', async ({ page }) => {
        await page.goto('/observer-backend.html', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('body')).toContainText('Observer Backend');
    });

    test('should load storage manager page', async ({ page }) => {
        await page.goto('/storage-manager.html', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('body')).toContainText('Runtime Storage Manager');
        await expect(page.locator('body')).toContainText('Workflow Storage');
    });

    test('should load machine runner page', async ({ page }) => {
        await page.goto('/machine-runner.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Idempotent Machine Runner' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Submit Machine Run' })).toBeVisible();
        await expect(page.getByText('Re-submit Same Run Key')).toBeVisible();
    });

    test('should render scoped channel demo outputs for all panes', async ({ page }, testInfo) => {
        await page.goto('/', { waitUntil: 'domcontentloaded' });

        const channelName = `playwright-channel-${testInfo.project.name}-${Date.now()}`.replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();
        const bootstrapButton = page.getByRole('button', { name: /Bootstrap channel demo/i });
        const publishButton = page.getByRole('button', { name: /Publish scoped message/i });

        await page.locator('#channelName').fill(channelName);
        await bootstrapButton.scrollIntoViewIfNeeded();
        await expect(bootstrapButton).toBeVisible();
        await bootstrapButton.click({ force: true });
        await expect.poll(async () => (await page.locator('#channelMeta').textContent()) || '', { timeout: 15000 }).toContain(channelName);

        await page.locator('#channelMsg').fill('Playwright channel demo message');
        await publishButton.scrollIntoViewIfNeeded();
        await expect(publishButton).toBeVisible();
        await publishButton.click({ force: true });

        await expect(page.locator('#subRaw')).toContainText('Playwright channel demo message', { timeout: 15000 });
        await expect(page.locator('#subCustomer')).toContainText('Playwright channel demo message', { timeout: 15000 });
        await expect(page.locator('#subOps')).toContainText('Playwright channel demo message', { timeout: 15000 });
        await expect(page.locator('#subAudit')).toContainText('redactedBody', { timeout: 15000 });
    });

    test('should keep homepage readable on mobile', async ({ page }) => {
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.getByRole('heading', { name: /Runtime Grid/i }).first()).toBeVisible();
    });
});
