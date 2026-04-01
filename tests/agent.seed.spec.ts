import { test, expect } from '@playwright/test';

test('agent seed example', async ({ page }) => {
  await page.goto('https://example.com');
  await expect(page).toHaveTitle(/Example/);
});
