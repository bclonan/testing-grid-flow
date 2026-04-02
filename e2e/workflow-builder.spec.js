import { test, expect } from '@playwright/test';

test.describe('Workflow Builder UI', () => {
    test('loads the intent-first builder surface', async ({ page }) => {
        await page.goto('http://localhost:3004', { waitUntil: 'domcontentloaded' });

        await expect(page.getByRole('heading', { name: /Submit workflow intents as blocks, not raw JSON/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /^Quick Start Recipes$/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /^Plain-Language Builder$/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /^Shared Context$/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /^Available Values And Context Carry$/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /^Block Library$/i })).toBeVisible();
        await expect(page.getByRole('button', { name: /Submit intent/i })).toBeVisible();
        await expect(page.locator('#flowPreview')).toContainText('{input}');
    });

    test('can submit a simple workflow through the builder UI', async ({ page }) => {
        await page.goto('http://localhost:3004', { waitUntil: 'domcontentloaded' });

        await page.getByRole('button', { name: /^Clear steps$/i }).click();
        await page.getByRole('button', { name: /^Build starter workflow$/i }).click();
        await page.getByRole('button', { name: /^Submit intent$/i }).click();

        await expect(page.locator('#messageBox')).toContainText(/Workflow intent accepted/i, { timeout: 15000 });
        await expect(page.locator('#statusBox')).toContainText(/pending|completed/i, { timeout: 15000 });
        await expect(page.locator('#codeConnector')).toContainText(/createRuntimeGridConnector/i, { timeout: 15000 });
    });
});
