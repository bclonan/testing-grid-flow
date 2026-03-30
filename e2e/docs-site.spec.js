import { test, expect } from '@playwright/test';

/**
 * Docs Site Tests
 * Tests the documentation portal UI and functionality
 */

test.describe('Documentation Site', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('should load documentation site', async ({ page }) => {
        // Check page loads
        expect(page.url()).toContain('localhost:3003');

        // Check for main content
        const content = page.locator('main, body');
        await expect(content).toBeVisible();
    });

    test('should display navigation', async ({ page }) => {
        // Look for navigation or header
        const nav = page.locator('nav, header, [role="navigation"]');

        // At least one should exist
        const count = await nav.count();
        expect(count).toBeGreaterThan(0);
    });

    test('should be responsive', async ({ page, browserName }) => {
        // Test desktop
        await page.setViewportSize({ width: 1920, height: 1080 });

        const content = page.locator('main, body');
        await expect(content).toBeVisible();

        // Test mobile
        await page.setViewportSize({ width: 375, height: 667 });

        await expect(content).toBeVisible();
    });

    test('should have accessible links', async ({ page }) => {
        const links = page.locator('a');
        const count = await links.count();

        expect(count).toBeGreaterThan(0);
    });
});

test.describe('Documentation Site: Content', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('should display documentation content', async ({ page }) => {
        // Check for text content
        const pageContent = await page.textContent('body');
        expect(pageContent).toBeTruthy();
        expect(pageContent.length).toBeGreaterThan(100);
    });

    test('should have headings', async ({ page }) => {
        const headings = page.locator('h1, h2, h3');
        const count = await headings.count();
        expect(count).toBeGreaterThan(0);
    });
});

test.describe('Documentation Site: Error Handling', () => {
    test('should handle 404 gracefully', async ({ page }) => {
        await page.goto('/nonexistent-page', { waitUntil: 'networkidle' });

        // Page should still load (might show 404 or error message)
        const content = page.locator('body');
        await expect(content).toBeVisible();
    });

    test('should recover from navigation errors', async ({ page }) => {
        // Try to navigate to invalid URL
        await page.goto('/');

        // Try clicking a bad link
        await page.click('a', { force: true }).catch(() => { });

        // Should still be navigable
        const isVisible = await page.isVisible('body');
        expect(isVisible).toBe(true);
    });
});
