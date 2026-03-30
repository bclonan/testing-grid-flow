# 🎭 PLAYWRIGHT E2E TESTING GUIDE

**Comprehensive End-to-End Testing Setup for Runtime Grid**

---

## Table of Contents

1. [Overview](#overview)
2. [Installation](#installation)
3. [Running Tests](#running-tests)
4. [Test Structure](#test-structure)
5. [Writing Tests](#writing-tests)
6. [Best Practices](#best-practices)
7. [CI/CD Integration](#cicd-integration)
8. [Troubleshooting](#troubleshooting)

---

## Overview

### What's Included

**Test Files:**
- `e2e/api.spec.js` — REST API endpoint tests
- `e2e/docs-site.spec.js` — Documentation portal tests
- `e2e/workflow-builder.spec.js` — Workflow builder UI tests
- `e2e/customer-web.spec.js` — Customer web UI tests
- `e2e/bank-ops.spec.js` — Bank operations dashboard tests

**Fixtures:**
- `e2e/fixtures/test-fixtures.js` — Reusable test utilities
- `e2e/fixtures/global-setup.js` — Setup before all tests
- `e2e/fixtures/global-teardown.js` — Cleanup after all tests

**Configuration:**
- `playwright.config.js` — Playwright configuration

### Test Coverage

```
API Tests (api.spec.js)
├── Workflows endpoint
│   ├── List workflows ✓
│   ├── Create workflow ✓
│   ├── Get workflow ✓
│   └── Handle errors ✓
├── Intents endpoint
│   ├── Submit intent ✓
│   ├── Validate intents ✓
│   └── Handle errors ✓
├── State transitions
│   ├── Workflow state changes ✓
│   ├── Insufficient funds scenario ✓
│   └── Credit check failure ✓
├── Error handling ✓
└── Concurrency & race conditions ✓

UI Tests (per application)
├── Docs Site
├── Workflow Builder
├── Customer Web
└── Bank Ops Dashboard
```

---

## Installation

### 1. Add Dependencies

```bash
npm install --save-dev \
  @playwright/test \
  playwright \
  node-fetch
```

### 2. Update package.json

```json
{
  "scripts": {
    "test:e2e": "playwright test",
    "test:e2e:debug": "playwright test --debug",
    "test:e2e:ui": "playwright test --ui",
    "test:e2e:headed": "playwright test --headed",
    "test:e2e:chromium": "playwright test --project=chromium",
    "test:e2e:firefox": "playwright test --project=firefox",
    "test:e2e:webkit": "playwright test --project=webkit"
  }
}
```

### 3. Install Browsers

```bash
npx playwright install
```

---

## Running Tests

### Basic Commands

```bash
# Run all tests (headless)
npm run test:e2e

# Run tests in UI mode (interactive)
npm run test:e2e:ui

# Run tests with visible browser
npm run test:e2e:headed

# Run specific browser
npm run test:e2e:chromium
npm run test:e2e:firefox
npm run test:e2e:webkit

# Run specific test file
npx playwright test e2e/api.spec.js

# Run specific test
npx playwright test -g "should create a transaction workflow"

# Debug mode
npm run test:e2e:debug

# Generate report
npx playwright show-report
```

### Environment Variables

```bash
# Custom API URL
API_URL=http://custom-api:3000 npm run test:e2e

# Custom base URL
BASE_URL=http://custom-ui:3003 npm run test:e2e

# Headless mode
CI=true npm run test:e2e
```

---

## Test Structure

### API Test Pattern

```javascript
import { test, expect, api } from './fixtures/test-fixtures.js';

test.describe('Feature: Workflows', () => {
  test('should do something', async ({ api }) => {
    // Arrange
    const data = { /* ... */ };
    
    // Act
    const response = await api.post('/api/workflows', data);
    
    // Assert
    expect(response.status).toBe(200);
    expect(response.data).toHaveProperty('workflowId');
  });
});
```

### UI Test Pattern

```javascript
import { test, expect } from '@playwright/test';

test.describe('Feature: Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:3001');
  });

  test('should display dashboard', async ({ page }) => {
    // Arrange & Act
    const body = page.locator('body');
    
    // Assert
    await expect(body).toBeVisible();
  });
});
```

---

## Writing Tests

### 1. API Tests

```javascript
// Test GET endpoint
test('should list workflows', async ({ api }) => {
  const response = await api.get('/api/workflows');
  
  expect(response.status).toBe(200);
  expect(Array.isArray(response.data)).toBe(true);
});

// Test POST endpoint
test('should create workflow', async ({ api }) => {
  const response = await api.post('/api/workflows', {
    type: 'transaction_approval',
    amountCents: 50000,
    merchant: 'Store'
  });
  
  expect(response.status).toBe(200);
  expect(response.data).toHaveProperty('workflowId');
});

// Test error handling
test('should return 404 for missing resource', async ({ api }) => {
  const response = await api.get('/api/workflows/invalid-id');
  
  expect(response.status).toBeGreaterThanOrEqual(400);
});
```

### 2. UI Tests

```javascript
// Test page load
test('should load page', async ({ page }) => {
  await page.goto('/');
  
  const content = page.locator('body');
  await expect(content).toBeVisible();
});

// Test user interactions
test('should click button', async ({ page }) => {
  await page.goto('/');
  
  const button = page.locator('button', { hasText: 'Click me' });
  await button.click();
  
  // Assert result
  await expect(page).toHaveURL('/new-page');
});

// Test forms
test('should fill form', async ({ page }) => {
  await page.goto('/form');
  
  await page.fill('input[name="email"]', 'test@example.com');
  await page.fill('input[name="password"]', 'password123');
  
  await page.click('button[type="submit"]');
  
  // Assert submission
  await expect(page).toHaveURL('/success');
});
```

### 3. Using Fixtures

```javascript
// Using workflow fixture
test('should process workflow', async ({ workflow }) => {
  // Create workflow
  const workflowId = await workflow.create({
    type: 'transaction_approval',
    amountCents: 50000,
    merchant: 'Store'
  });
  
  // Get workflow
  const wf = await workflow.get(workflowId);
  expect(wf.status).toBe('pending');
  
  // Submit intent
  const intent = await workflow.submitIntent(workflowId, {
    type: 'transaction.submit',
    payload: {}
  });
  
  // Wait for status change
  const updated = await workflow.waitForStatus(workflowId, 'processing');
  expect(updated.status).toBe('processing');
});
```

---

## Best Practices

### 1. Use Page Objects

```javascript
// page-objects/workflows.js
export class WorkflowsPage {
  constructor(page) {
    this.page = page;
    this.newButton = page.locator('button', { hasText: 'New' });
    this.workflowList = page.locator('.workflows li');
  }

  async createWorkflow() {
    await this.newButton.click();
    // ... fill form
  }

  async getWorkflowCount() {
    return this.workflowList.count();
  }
}

// Usage in test
test('should create workflow', async ({ page }) => {
  const workflows = new WorkflowsPage(page);
  await workflows.createWorkflow();
  
  const count = await workflows.getWorkflowCount();
  expect(count).toBeGreaterThan(0);
});
```

### 2. Data-test Attributes

Mark important elements with `data-test` for reliable selectors:

```html
<button data-test="btn-new-workflow">New Workflow</button>
<div data-test="workflow-status">Pending</div>
<form data-test="workflow-form">...</form>
```

Then select them in tests:

```javascript
const button = page.locator('[data-test="btn-new-workflow"]');
```

### 3. Waits and Timeouts

```javascript
// Wait for element
await page.waitForSelector('[data-test="success"]', { timeout: 5000 });

// Wait for navigation
await page.waitForNavigation();

// Wait for URL
await page.waitForURL('/success');

// Wait for function
await page.waitForFunction(() => {
  return document.querySelectorAll('.item').length > 5;
});
```

### 4. Assertions

```javascript
// Visibility
await expect(element).toBeVisible();
await expect(element).toBeHidden();

// Content
await expect(element).toContainText('Expected text');
await expect(element).toHaveText('Exact text');

// Attributes
await expect(element).toHaveAttribute('href', '/path');

// Values
await expect(input).toHaveValue('text');

// Count
await expect(list).toHaveCount(5);

// URL
await expect(page).toHaveURL('/path');
```

### 5. Error Handling

```javascript
// Graceful error handling
try {
  await page.click('button', { timeout: 1000 });
} catch (error) {
  console.log('Button not found, continuing...');
}

// Check if element exists
const exists = await page.locator('selector').count() > 0;

// Catch navigation errors
await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {
  // Handle error
});
```

---

## CI/CD Integration

### GitHub Actions

```yaml
name: Playwright Tests

on:
  push:
    branches: [ main, develop ]
  pull_request:
    branches: [ main ]

jobs:
  test:
    runs-on: ubuntu-latest
    
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_PASSWORD: postgres
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
        ports:
          - 5432:5432

    steps:
    - uses: actions/checkout@v3
    
    - uses: actions/setup-node@v3
      with:
        node-version: '20'
    
    - name: Install dependencies
      run: npm ci
    
    - name: Install Playwright browsers
      run: npx playwright install --with-deps
    
    - name: Start database
      run: |
        psql postgres://postgres:postgres@localhost:5432 < infra/db/001_schema.sql
        psql postgres://postgres:postgres@localhost:5432 < infra/db/002_seed.sql
    
    - name: Run tests
      run: npm run test:e2e
      env:
        API_URL: http://localhost:3000
        BASE_URL: http://localhost:3003
        CI: true
    
    - name: Upload test results
      if: always()
      uses: actions/upload-artifact@v3
      with:
        name: playwright-report
        path: test-results/
```

---

## Troubleshooting

### Tests Won't Run

```bash
# Check Playwright is installed
npx playwright --version

# Reinstall browsers
npx playwright install

# Check ports are available
lsof -i :3000 :3001 :3002 :3003
```

### API Not Responding

```bash
# Check if servers are running
curl http://localhost:3000/api/workflows
curl http://localhost:3003

# Start services manually
npm run dev:api
npm run dev:docs
```

### Tests Timeout

```bash
# Increase timeout in config
expect: { timeout: 10000 },

# Or per test
test('should complete', async ({ page }) => {
  // ...
}, { timeout: 60000 });

# Add debug info
await page.screenshot({ path: 'debug.png' });
```

### Flaky Tests

```javascript
// Retry failed tests
test.retries(2);

// Wait for stable state
await page.waitForLoadState('networkidle');

// Add delays
await page.waitForTimeout(1000);

// Use specific waits instead of generic timeouts
await page.waitForSelector('[data-test="loaded"]');
```

### Memory Issues

```bash
# Run tests with limited parallelization
npx playwright test --workers=1

# Run one browser at a time
npx playwright test --project=chromium
```

---

## Test Report

After running tests, view detailed report:

```bash
# Show HTML report
npx playwright show-report

# Or open directly
open test-results/index.html
```

Report includes:
- Test results
- Screenshots on failure
- Video recordings
- Execution timeline
- Error messages

---

## Extending Tests

### Add New Test File

```javascript
// e2e/new-feature.spec.js
import { test, expect } from '@playwright/test';

test.describe('New Feature', () => {
  test('should work', async ({ page }) => {
    // ...
  });
});
```

### Add New Fixture

```javascript
// e2e/fixtures/my-fixture.js
import { test as base } from '@playwright/test';

export const test = base.extend({
  myFixture: async ({}, use) => {
    // Setup
    const fixture = { /* ... */ };
    
    // Provide to test
    await use(fixture);
    
    // Cleanup
  }
});
```

---

## Common Patterns

### Authentication

```javascript
test('should login and access protected page', async ({ page }) => {
  await page.goto('/login');
  await page.fill('[name="email"]', 'test@example.com');
  await page.fill('[name="password"]', 'password');
  await page.click('button[type="submit"]');
  
  await page.waitForNavigation();
  await expect(page).toHaveURL('/dashboard');
});
```

### API + UI Combined

```javascript
test('should create via API and view in UI', async ({ api, page }) => {
  // Create via API
  const response = await api.post('/api/workflows', { /* ... */ });
  const workflowId = response.data.workflowId;
  
  // View in UI
  await page.goto(`/workflows/${workflowId}`);
  
  // Assert
  await expect(page.locator('h1')).toContainText('Workflow');
});
```

### Data Cleanup

```javascript
test('should cleanup after test', async ({ page, api }) => {
  // Create test data
  const response = await api.post('/api/workflows', { /* ... */ });
  const id = response.data.workflowId;
  
  // Test
  await page.goto(`/workflows/${id}`);
  
  // Cleanup (optional, auto-cleanup happens after test)
  // await api.delete(`/api/workflows/${id}`);
});
```

---

## Performance Testing

```javascript
test('should load page quickly', async ({ page }) => {
  const startTime = Date.now();
  
  await page.goto('/');
  
  const loadTime = Date.now() - startTime;
  
  expect(loadTime).toBeLessThan(3000); // 3 seconds
});
```

---

## Next Steps

1. ✅ Install Playwright
2. ✅ Review test files
3. ✅ Run `npm run test:e2e`
4. ✅ Review HTML report
5. ✅ Add to CI/CD
6. ✅ Extend with more tests

