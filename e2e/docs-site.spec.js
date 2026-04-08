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
        await expect(page.getByRole('link', { name: /Grid Storage Demo/i }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: /Platform Handbook/i }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: /Research Ledger/i }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: /Runtime Metrics/i }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: /Universal Substrate/i }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: /Grid Collapse Demo/i }).first()).toBeVisible();
        await expect(page.getByText('Read the handbook')).toBeVisible();
        await expect(page.getByText('Secondary Reference Guides')).toBeVisible();
    });

    test('should load platform handbook page', async ({ page }) => {
        await page.goto('/platform-handbook.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'The complete view of Runtime Grid: platform summary, architecture, core objects, substrate model, demos, and usage.' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'What Runtime Grid Is' })).toBeVisible();
        await expect(page.locator('#architecture > h2')).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Math, Grid, And Substrate Model' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Hardening And Production Boundary' })).toBeVisible();
    });

    test('should load session kernel demo page', async ({ page }) => {
        await page.goto('/session-kernel.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Observer-Relative Tunnel Runtime' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Independent Subscribe Commands' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Canonical State And Observer Snapshot' })).toBeVisible();
    });

    test('should load observer backend studio page', async ({ page }) => {
        await page.goto('/observer-backend.html', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('body')).toContainText('Observer Backend');
    });

    test('should load storage manager page', async ({ page }) => {
        await page.goto('/storage-manager.html', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('body')).toContainText('Runtime Storage Manager');
        await expect(page.locator('body')).toContainText('Workflow Storage');
        await expect(page.getByRole('heading', { name: 'Grid Encode / Decode Inspector' })).toBeVisible();
    });

    test('should load grid storage substrate page', async ({ page }) => {
        await page.goto('/grid-storage-substrate.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Grid Storage Substrate Demo' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Store Representable State' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Replay Or Retrieve By Storage Key' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Visual Artifact' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Raw File / Media Preview' })).toBeVisible();
        await expect(page.getByText('Representation Economics')).toBeVisible();
    });

    test('should load machine runner page', async ({ page }) => {
        await page.goto('/machine-runner.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Idempotent Machine Runner' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Submit Machine Run' })).toBeVisible();
        await expect(page.getByText('Re-submit Same Run Key')).toBeVisible();
    });

    test('should load runtime metrics page', async ({ page }) => {
        await page.goto('/runtime-metrics.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Runtime Metrics And Grid Topology' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'How The Grid Communicates' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Live Stream Connections' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Independent Subscribe Commands' })).toBeVisible();
    });

    test('should load universal substrate page', async ({ page }) => {
        await page.goto('/universal-substrate.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Universal Substrate For Document Unification' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Canonical Envelope' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'IRS-Style Domain Coverage' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Observer-Relative Views Over The Same Record' })).toBeVisible();
    });

    test('should load grid collapse and expansion page', async ({ page }) => {
        await page.goto('/grid-collapse-expansion.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Grid Collapse And Expansion Demo' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'How To Read It' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Expanded Grid Surface' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Collapsed DB Core' })).toBeVisible();
    });

    test('should load grid frontier page', async ({ page }) => {
        await page.goto('/grid-frontier.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Grid Frontier And Remaining Gaps' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Zero-Copy Streamed Chunking' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Format-Aware Diffs' })).toBeVisible();
    });

    test('should load grid research ledger page', async ({ page }) => {
        await page.goto('/grid-research-ledger.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('heading', { name: 'Grid Research Ledger' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Domain Taxonomy' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Experiments' })).toBeVisible();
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

    test('should allow two browser pages to run independent channel demos concurrently', async ({ browser }, testInfo) => {
        const pageA = await browser.newPage();
        const pageB = await browser.newPage();
        const docsUrl = 'http://localhost:3003/';

        const channelA = `pw-channel-a-${testInfo.project.name}-${Date.now()}`.replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();
        const channelB = `pw-channel-b-${testInfo.project.name}-${Date.now()}`.replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();

        await pageA.goto(docsUrl, { waitUntil: 'domcontentloaded' });
        await pageB.goto(docsUrl, { waitUntil: 'domcontentloaded' });

        await pageA.locator('#channelIdentityKey').fill('browser-a');
        await pageB.locator('#channelIdentityKey').fill('browser-b');
        await pageA.locator('#channelName').fill(channelA);
        await pageB.locator('#channelName').fill(channelB);

        await pageA.getByRole('button', { name: /Bootstrap channel demo/i }).click({ force: true });
        await pageB.getByRole('button', { name: /Bootstrap channel demo/i }).click({ force: true });

        await expect.poll(async () => (await pageA.locator('#channelMeta').textContent()) || '', { timeout: 15000 }).toContain(channelA);
        await expect.poll(async () => (await pageB.locator('#channelMeta').textContent()) || '', { timeout: 15000 }).toContain(channelB);

        const workflowA = await pageA.locator('#channelExistingWorkflowId').inputValue();
        const workflowB = await pageB.locator('#channelExistingWorkflowId').inputValue();
        expect(workflowA).not.toBe(workflowB);

        await pageA.locator('#channelMsg').fill('message from browser a');
        await pageB.locator('#channelMsg').fill('message from browser b');
        await pageA.getByRole('button', { name: /Publish scoped message/i }).click({ force: true });
        await pageB.getByRole('button', { name: /Publish scoped message/i }).click({ force: true });

        await expect(pageA.locator('#subRaw')).toContainText('message from browser a', { timeout: 15000 });
        await expect(pageB.locator('#subRaw')).toContainText('message from browser b', { timeout: 15000 });
        await expect(pageA.locator('#subRaw')).not.toContainText('message from browser b');
        await expect(pageB.locator('#subRaw')).not.toContainText('message from browser a');

        await pageA.close();
        await pageB.close();
    });

    test('should keep a shared channel workflow in sync across two browser pages', async ({ browser }, testInfo) => {
        const pageA = await browser.newPage();
        const pageB = await browser.newPage();
        const docsUrl = 'http://localhost:3003/';
        const channelName = `pw-shared-${testInfo.project.name}-${Date.now()}`.replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();

        await pageA.goto(docsUrl, { waitUntil: 'domcontentloaded' });
        await pageB.goto(docsUrl, { waitUntil: 'domcontentloaded' });

        await pageA.locator('#channelIdentityKey').fill('shared-actor');
        await pageA.locator('#channelConnectionKey').fill('tab-a');
        await pageA.locator('#channelName').fill(channelName);
        await pageA.getByRole('button', { name: /Bootstrap channel demo/i }).click({ force: true });

        await expect.poll(async () => (await pageA.locator('#channelMeta').textContent()) || '', { timeout: 15000 }).toContain(channelName);
        const workflowId = await pageA.locator('#channelExistingWorkflowId').inputValue();

        await pageB.locator('#channelIdentityKey').fill('shared-actor');
        await pageB.locator('#channelConnectionKey').fill('tab-b');
        await pageB.locator('#channelExistingWorkflowId').fill(workflowId);
        await pageB.getByRole('button', { name: /Open existing workflow/i }).click({ force: true });

        await expect.poll(async () => (await pageB.locator('#channelMeta').textContent()) || '', { timeout: 15000 }).toContain(workflowId);

        await pageA.locator('#channelMsg').fill('shared message from tab a');
        await pageA.getByRole('button', { name: /Publish scoped message/i }).click({ force: true });

        await expect(pageA.locator('#subRaw')).toContainText('shared message from tab a', { timeout: 15000 });
        await expect(pageB.locator('#subRaw')).toContainText('shared message from tab a', { timeout: 15000 });

        await pageA.close();
        await pageB.close();
    });

    test('should store and replay graph substrate content from the docs demo', async ({ page }, testInfo) => {
        await page.goto('/grid-storage-substrate.html', { waitUntil: 'domcontentloaded' });
        const payload = `grid substrate playwright ${testInfo.project.name} ${Date.now()}`;

        await page.locator('#storeText').fill(payload);
        await page.locator('#visibility').selectOption('public');
        await page.getByRole('button', { name: 'Store In Grid Substrate' }).click();

        await expect(page.locator('#storeResult')).toContainText('storageKey', { timeout: 15000 });

        await page.getByRole('button', { name: 'Replay From Graph' }).click();
        await expect(page.locator('#replayBox')).toContainText(payload, { timeout: 15000 });

        await page.getByRole('button', { name: 'Retrieve Stored Content' }).click();
        await expect(page.locator('#contentBox')).toContainText(payload, { timeout: 15000 });
        await expect(page.locator('#visualArtifact')).toHaveAttribute('src', /visual\.svg/, { timeout: 15000 });
        await expect(page.locator('#representationSummary')).toContainText('canonical replay bytes', { timeout: 15000 });
        await expect(page.locator('#stateCards')).toContainText('Overlay', { timeout: 15000 });
        await page.locator('#bindingName').fill(`binding-${testInfo.project.name}`);
        await page.getByRole('button', { name: 'Create Binding' }).click();
        await expect(page.locator('#bindingResult')).toContainText('bindingKey', { timeout: 15000 });
        const storageKey = await page.locator('#retrieveKey').inputValue();
        await page.locator('#compareLeftKey').fill(storageKey);
        await page.locator('#compareRightKey').fill(storageKey);
        await page.getByRole('button', { name: 'Compare Versions' }).click();
        await expect(page.locator('#compareResult')).toContainText('"sameContent": true', { timeout: 15000 });
        await expect(page.locator('#compareSummary')).toContainText('same content: yes', { timeout: 15000 });
    });

    test('should auto-fill file metadata and upload binary media through the docs demo', async ({ page }, testInfo) => {
        await page.goto('/grid-storage-substrate.html', { waitUntil: 'domcontentloaded' });

        const fileName = `playwright-${testInfo.project.name}.mp4`;
        const uniqueTail = Buffer.from(`${testInfo.project.name}-${Date.now()}`, 'utf8');
        await page.locator('#fileInput').setInputFiles({
            name: fileName,
            mimeType: 'video/mp4',
            buffer: Buffer.concat([
                Buffer.from([
                0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
                0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00,
                0x6d, 0x70, 0x34, 0x32, 0x69, 0x73, 0x6f, 0x6d
                ]),
                uniqueTail
            ])
        });

        await expect(page.locator('#fileName')).toHaveValue(fileName);
        await expect(page.locator('#contentType')).toHaveValue('video/mp4');
        await expect(page.locator('#fileSelectionMeta')).toContainText('transport: multipart');

        await page.locator('#visibility').selectOption('public');
        await page.getByRole('button', { name: 'Store In Grid Substrate' }).click();

        await expect(page.locator('#storeResult')).toContainText(fileName, { timeout: 15000 });
        await expect(page.locator('#blobPreview video')).toBeVisible({ timeout: 15000 });
        await expect(page.locator('#blobCommand')).toContainText('/blob');
    });

    test('should keep homepage readable on mobile', async ({ page }) => {
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.getByRole('heading', { name: /Runtime Grid/i }).first()).toBeVisible();
    });
});
