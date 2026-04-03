import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Playwright Configuration for Runtime Grid E2E Tests
 * 
 * Runs comprehensive end-to-end tests across all UI applications:
 * - API integration tests
 * - Workflow builder UI tests
 * - Customer web UI tests
 * - Banking ops UI tests
 * - Docs site tests
 */

const baseURL = process.env.BASE_URL || 'http://localhost:3003';
const apiURL = process.env.API_URL || 'http://127.0.0.1:3000';

export default defineConfig({
    testDir: './e2e',

    // Parallelization settings
    fullyParallel: true,
    workers: process.env.CI ? 1 : 4,

    // Retry strategy
    retries: process.env.CI ? 2 : 0,

    // Test timeout
    timeout: 30 * 1000,

    // Expect timeout
    expect: {
        timeout: 5000,
    },

    // Report settings
    reporter: [
        ['html', { open: 'never' }],
        ['json', { outputFile: 'test-results/results.json' }],
        ['junit', { outputFile: 'test-results/junit.xml' }],
        ['list'],
    ],

    // Shared settings for all browsers
    use: {
        baseURL,
        apiURL,
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        video: 'retain-on-failure',
        httpCredentials: undefined,
    },

    // Web server configuration
    webServer: {
        command: 'npm run dev:docs',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120 * 1000,
    },

    // Projects for different browsers
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
        {
            name: 'firefox',
            use: { ...devices['Desktop Firefox'] },
        },
        {
            name: 'webkit',
            use: { ...devices['Desktop Safari'] },
        },
        {
            name: 'mobile-chrome',
            use: { ...devices['Pixel 5'] },
        },
    ],

    // Global test configuration
    globalSetup: join(__dirname, './e2e/fixtures/global-setup.js'),
    globalTeardown: join(__dirname, './e2e/fixtures/global-teardown.js'),
});
