import { test, expect } from '@playwright/test';

test.describe('Docs Site', () => {
    test('should load homepage with navigation links to core demos', async ({ page }) => {
        await page.goto('/', { waitUntil: 'domcontentloaded' });

        await expect(page.getByRole('heading', { name: /Runtime Grid/i }).first()).toBeVisible();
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

    test('should keep homepage readable on mobile', async ({ page }) => {
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.getByRole('heading', { name: /Runtime Grid/i }).first()).toBeVisible();
    });
});
