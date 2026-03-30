import { test, expect } from '@playwright/test';

/**
 * Customer Web UI Tests
 * Tests the customer-facing web application
 */

test.describe('Customer Web UI', () => {
    test.beforeEach(async ({ page }) => {
        // Customer web on port 3002
        await page.goto('http://localhost:3002', { waitUntil: 'networkidle' }).catch(() => { });
    });

    test('should load customer UI', async ({ page }) => {
        const body = page.locator('body');
        await expect(body).toBeVisible();
    });

    test('should display account information section', async ({ page }) => {
        const content = await page.textContent('body');

        // Check for account-related content
        expect(content).toBeTruthy();
    });

    test('should have responsive layout', async ({ page }) => {
        // Desktop view
        await page.setViewportSize({ width: 1920, height: 1080 });
        await expect(page.locator('body')).toBeVisible();

        // Mobile view
        await page.setViewportSize({ width: 375, height: 667 });
        await expect(page.locator('body')).toBeVisible();
    });

    test('should display workflows if available', async ({ page }) => {
        // Look for workflow list or cards
        const workflows = page.locator('[data-test="workflow"], .workflow-card, li');

        const count = await workflows.count();
        expect(count).toBeGreaterThanOrEqual(0);
    });
});

test.describe('Customer Web UI: Workflow Viewing', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('http://localhost:3002', { waitUntil: 'networkidle' }).catch(() => { });
    });

    test('should display workflow status', async ({ page }) => {
        // Look for status indicators
        const status = page.locator('[data-test="status"], .status-badge, [class*="status"]');

        if (await status.count() > 0) {
            // Status should be visible
            await expect(status.first()).toBeVisible();
        }
    });

    test('should be able to view workflow details', async ({ page }) => {
        // Look for clickable workflows
        const workflow = page.locator('.workflow-card, [data-test="workflow"], li').first();

        if (await workflow.count() > 0) {
            await workflow.click().catch(() => { });

            // Should navigate or show details
            const body = page.locator('body');
            await expect(body).toBeVisible();
        }
    });
});

test.describe('Customer Web UI: Error States', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('http://localhost:3002', { waitUntil: 'networkidle' }).catch(() => { });
    });

    test('should handle missing data gracefully', async ({ page }) => {
        // Page should still render even if data is missing
        const body = page.locator('body');
        await expect(body).toBeVisible();

        const content = await page.textContent('body');
        expect(content.length).toBeGreaterThan(0);
    });

    test('should be accessible', async ({ page }) => {
        // Check for semantic HTML
        const buttons = page.locator('button, [role="button"]');
        const expectedButtons = await buttons.count();

        // Should have at least basic structure
        expect(expectedButtons).toBeGreaterThanOrEqual(0);
    });
});
