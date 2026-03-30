# 🧪 TESTING GUIDE

**Comprehensive Testing Strategy for Runtime Grid**

---

## Table of Contents

1. [Overview](#overview)
2. [Test Types](#test-types)
3. [Setup](#setup)
4. [Unit Testing](#unit-testing)
5. [Integration Testing](#integration-testing)
6. [End-to-End Testing](#end-to-end-testing)
7. [Performance Testing](#performance-testing)
8. [Coverage Goals](#coverage-goals)
9. [CI/CD Integration](#cicd-integration)
10. [Troubleshooting Tests](#troubleshooting-tests)

---

## Overview

Testing strategy for Runtime Grid follows the **testing pyramid**:

```
         ▲
        /|\
       / | \
      /  |  \    E2E Tests (5%)
     /   |   \   - Full workflow scenarios
    /    |    \  - User experience validation
   /═════════════\ Integration Tests (15%)
  /      |        \ - Component interaction
 /       |         \ - Database operations
/════════════════════\ Unit Tests (80%)
        /            \ - Individual functions
       /              \ - Business logic
      /                \ - Pure functions
```

### Testing Goals

✓ **Reliability** — Catch bugs before production  
✓ **Maintainability** — Easy to read, update, extend  
✓ **Speed** — Fast feedback loop for developers  
✓ **Coverage** — Critical paths protected  

---

## Test Types

### Unit Tests

**What:** Test individual functions in isolation

**When:** Every business logic function

**Tools:** Jest, Sinon (for mocking)

```javascript
// Test a single function
test('should validate valid intent payload', () => {
  const payload = { amount: 100, type: 'DEPOSIT' };
  expect(isValidPayload(payload)).toBe(true);
});
```

### Integration Tests

**What:** Test components working together (e.g., API + Database)

**When:** Database queries, API endpoints, service interactions

**Tools:** Jest, Supertest (for HTTP), node-postgres

```javascript
// Test API endpoint with database
test('POST /api/intents should store and return intent', async () => {
  const response = await request(app)
    .post('/api/intents')
    .send({ type: 'DEPOSIT', amount: 100 });
  
  expect(response.status).toBe(201);
  const stored = await db.getIntent(response.body.id);
  expect(stored.amount).toBe(100);
});
```

### End-to-End Tests

**What:** Test complete user workflows through UI

**When:** Critical user paths, before releases

**Tools:** Playwright, Cypress, Puppeteer

```javascript
// Test complete workflow
test('User can create and execute workflow', async () => {
  await page.goto('http://localhost:3003');
  await page.click('[data-test="new-workflow"]');
  await page.fill('[name="name"]', 'Test Workflow');
  await page.click('[data-test="save"]');
  await expect(page.locator('[data-test="success"]')).toBeVisible();
});
```

### Performance Tests

**What:** Measure speed, throughput, resource usage

**When:** Before major releases, after optimization

**Tools:** Apache JMeter, k6, autocannon

```bash
# Load test API
npm run test:load -- --users 100 --duration 60s
```

### Security Tests

**What:** Identify vulnerabilities, injection flaws

**When:** Regular audits, before deployment

**Tools:** OWASP ZAP, npm audit, Snyk

```bash
# Check dependencies
npm audit

# Security scan
npm run test:security
```

---

## Setup

### Installation

```bash
# Testing dependencies
npm install --save-dev \
  jest \
  supertest \
  @testing-library/react \
  @testing-library/node

# Mock database
npm install --save-dev node-mocks-http
```

### Configuration

**File:** `jest.config.js`

```javascript
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js', '**/*.test.js'],
  collectCoverageFrom: [
    'apps/**/*.js',
    'packages/**/*.js',
    '!**/*.config.js',
    '!**/node_modules/**'
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70
    }
  },
  setupFilesAfterEnv: ['./jest.setup.js']
};
```

**File:** `jest.setup.js`

```javascript
// Setup test database
process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/runtime_grid_test';
process.env.NODE_ENV = 'test';

// Global test timeout
jest.setTimeout(10000);

// Mock console methods
global.console = {
  ...console,
  error: jest.fn(),
  warn: jest.fn()
};
```

---

## Unit Testing

### Function Tests

```javascript
// packages/core/src/db.test.js

describe('Database Module', () => {
  describe('storeIntent', () => {
    test('should store valid intent', async () => {
      // Arrange
      const intent = {
        workflowId: '123',
        type: 'DEPOSIT',
        payload: { amount: 100 }
      };

      // Act
      const stored = await db.storeIntent(intent);

      // Assert
      expect(stored.id).toBeDefined();
      expect(stored.type).toBe('DEPOSIT');
    });

    test('should reject invalid intent', async () => {
      const invalid = { type: 'INVALID_TYPE' };
      await expect(db.storeIntent(invalid)).rejects.toThrow();
    });
  });
});
```

### Mock Objects

```javascript
// test/mocks.js

export const createMockIntent = (overrides = {}) => ({
  id: 'intent_123',
  workflowId: 'workflow_456',
  subscriptionId: 'sub_789',
  type: 'DEPOSIT',
  payload: { amount: 100 },
  status: 'PENDING',
  createdAt: new Date(),
  ...overrides
});

export const createMockWorkflow = (overrides = {}) => ({
  id: 'workflow_456',
  subscriptionId: 'sub_789',
  name: 'Test Workflow',
  state: {},
  grid: 'base64grid',
  status: 'ACTIVE',
  ...overrides
});
```

### Mocking Dependencies

```javascript
describe('ProcessIntent', () => {
  let mockDb;
  let mockLogger;

  beforeEach(() => {
    // Mock database
    mockDb = {
      getWorkflow: jest.fn(),
      updateWorkflow: jest.fn(),
      storeResult: jest.fn()
    };

    // Mock logger
    mockLogger = {
      info: jest.fn(),
      error: jest.fn()
    };
  });

  test('should process intent successfully', async () => {
    // Setup
    const intent = createMockIntent();
    const workflow = createMockWorkflow();
    
    mockDb.getWorkflow.mockResolvedValue(workflow);
    mockDb.updateWorkflow.mockResolvedValue({ ...workflow, state: { updated: true } });

    // Act
    const result = await processIntent(intent, mockDb, mockLogger);

    // Assert
    expect(mockDb.getWorkflow).toHaveBeenCalledWith(intent.workflowId);
    expect(result.success).toBe(true);
  });
});
```

### Testing Async Code

```javascript
test('should handle async operations', async () => {
  const promise = asyncOperation();
  await expect(promise).resolves.toEqual({ success: true });
});

test('should handle async errors', async () => {
  const promise = failingOperation();
  await expect(promise).rejects.toThrow('Expected error');
});

test('should handle promises with then/catch', () => {
  return asyncOperation()
    .then(result => expect(result.success).toBe(true));
});
```

---

## Integration Testing

### Database Integration

```javascript
// apps/api/tests/database.integration.test.js

describe('Database Integration', () => {
  let client;

  beforeAll(async () => {
    // Setup test database
    client = new Client({ connectionString: process.env.DATABASE_URL_TEST });
    await client.connect();
    
    // Run migrations
    await client.query(`
      DROP TABLE IF EXISTS intents CASCADE;
      DROP TABLE IF EXISTS workflows CASCADE;
      CREATE TABLE workflows (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL
      );
      CREATE TABLE intents (
        id SERIAL PRIMARY KEY,
        workflow_id INTEGER REFERENCES workflows(id),
        status VARCHAR(50)
      );
    `);
  });

  afterAll(async () => {
    await client.end();
  });

  test('should insert and retrieve intent', async () => {
    const insertResult = await client.query(
      'INSERT INTO intents (workflow_id, status) VALUES ($1, $2) RETURNING *',
      [1, 'PENDING']
    );
    
    const intent = insertResult.rows[0];
    expect(intent.status).toBe('PENDING');
  });
});
```

### API Integration

```javascript
// apps/api/tests/api.integration.test.js

const request = require('supertest');
const app = require('../src/index');

describe('API Integration', () => {
  test('GET /api/workflows should return workflows', async () => {
    const response = await request(app)
      .get('/api/workflows');
    
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });

  test('POST /api/intents should create intent', async () => {
    const newIntent = {
      workflowId: '123',
      type: 'DEPOSIT',
      payload: { amount: 100 }
    };

    const response = await request(app)
      .post('/api/intents')
      .send(newIntent);
    
    expect(response.status).toBe(201);
    expect(response.body.id).toBeDefined();
  });

  test('POST /api/intents with invalid data should return 400', async () => {
    const response = await request(app)
      .post('/api/intents')
      .send({ invalid: 'data' });
    
    expect(response.status).toBe(400);
  });
});
```

### Worker Integration

```javascript
// apps/worker/tests/worker.integration.test.js

describe('Worker Integration', () => {
  test('should process pending intents', async () => {
    // Setup: Insert pending intent
    await db.storeIntent({
      workflowId: '123',
      type: 'DEPOSIT',
      status: 'PENDING'
    });

    // Act: Run worker batch
    await worker.processBatch();

    // Assert: Intent should be processed
    const intent = await db.getIntent('123');
    expect(intent.status).toBe('COMPLETED');
  });

  test('should handle processing errors gracefully', async () => {
    // Setup: Insert intent that will fail
    await db.storeIntent({
      workflowId: 'nonexistent',
      type: 'DEPOSIT',
      status: 'PENDING'
    });

    // Act
    await worker.processBatch();

    // Assert: Intent should be marked as failed
    const intent = await db.getIntent('nonexistent');
    expect(intent.status).toBe('FAILED');
  });
});
```

---

## End-to-End Testing

### Playwright Setup

```javascript
// e2e/config.js
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  use: {
    baseURL: 'http://localhost:3003',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3003',
    reuseExistingServer: !process.env.CI,
  },
});
```

### Workflow Tests

```javascript
// e2e/workflow.spec.js
import { test, expect } from '@playwright/test';

test.describe('Workflow Builder', () => {
  test('should create new workflow', async ({ page }) => {
    // Navigate
    await page.goto('/workflows');
    
    // Create workflow
    await page.click('[data-test="btn-new"]');
    await page.fill('[name="name"]', 'E2E Test Workflow');
    
    // Add step
    await page.click('[data-test="btn-add-step"]');
    await page.selectOption('[name="stepType"]', 'VALIDATE');
    
    // Save
    await page.click('[data-test="btn-save"]');
    
    // Verify
    await expect(page.locator('[data-test="success"]')).toBeVisible();
    await expect(page.locator('text=E2E Test Workflow')).toBeVisible();
  });

  test('should execute workflow', async ({ page }) => {
    // Navigate to workflow
    await page.goto('/workflows/test-workflow-123');
    
    // Click execute
    await page.click('[data-test="btn-execute"]');
    
    // Wait for result
    await page.waitForSelector('[data-test="result"]', { timeout: 5000 });
    
    // Verify result
    const result = await page.locator('[data-test="result"]').textContent();
    expect(result).toContain('COMPLETED');
  });
});
```

---

## Performance Testing

### Load Testing with k6

```javascript
// performance/load-test.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export let options = {
  stages: [
    { duration: '5m', target: 100 },    // Ramp up
    { duration: '10m', target: 100 },   // Stay
    { duration: '5m', target: 0 }       // Ramp down
  ],
};

export default function () {
  // Create intent
  const createRes = http.post(__ENV.BASE_URL + '/api/intents', {
    workflowId: '123',
    type: 'DEPOSIT',
    payload: { amount: 100 }
  });

  check(createRes, {
    'status is 201': (r) => r.status === 201,
    'response time < 200ms': (r) => r.timings.duration < 200,
  });

  // List workflows
  const listRes = http.get(__ENV.BASE_URL + '/api/workflows');
  
  check(listRes, {
    'status is 200': (r) => r.status === 200,
    'response time < 100ms': (r) => r.timings.duration < 100,
  });

  sleep(1);
}
```

**Run:**
```bash
k6 run --vus 10 --duration 30s performance/load-test.js
```

### Benchmark Suite

```javascript
// packages/benchmark-kit/src/cli.js

const Benchmark = require('benchmark');
const suite = new Benchmark.Suite;

suite
  .add('Intent validation', () => {
    validateIntent(createMockIntent());
  })
  .add('Grid encoding', () => {
    encodeGrid(createMockGrid());
  })
  .add('Workflow processing', () => {
    processWorkflow(createMockWorkflow(), createMockIntent());
  })
  .on('complete', function() {
    console.log('Fastest: ' + this.filter('fastest').map('name'));
  })
  .run({ 'async': true });
```

**Run:**
```bash
npm run benchmark
```

---

## Coverage Goals

### Coverage Targets

| Category | Target |
|----------|--------|
| Line coverage | 80%+ |
| Branch coverage | 75%+ |
| Function coverage | 80%+ |
| Statement coverage | 80%+ |

### Coverage Report

```bash
# Generate coverage report
npm test -- --coverage

# Generate HTML report
npm test -- --coverage --coverageReporters=html

# View report
open coverage/index.html
```

### Coverage by Module

```
packages/core ............... 85%  ✓
packages/grid-engine ........ 82%  ✓
apps/api .................... 78%  ✓
apps/worker ................. 75%  ✓
```

---

## CI/CD Integration

### GitHub Actions

**File:** `.github/workflows/test.yml`

```yaml
name: Test

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: runtime_grid_test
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
    
    - name: Install
      run: npm ci
    
    - name: Lint
      run: npm run lint
    
    - name: Unit Tests
      run: npm test -- --coverage
      env:
        DATABASE_URL: postgresql://postgres:postgres@localhost:5432/runtime_grid_test
    
    - name: Upload coverage
      uses: codecov/codecov-action@v3
      with:
        files: ./coverage/lcov.info
    
    - name: Integration Tests
      run: npm run test:integration
    
    - name: E2E Tests
      run: npm run test:e2e
```

---

## Troubleshooting Tests

### Common Issues

#### Test Database Connection Error

```bash
# 1. Check PostgreSQL is running
pg_isready

# 2. Verify TEST_DATABASE_URL
echo $TEST_DATABASE_URL

# 3. Manually test connection
psql $TEST_DATABASE_URL -c "SELECT 1;"

# 4. Clear and recreate test database
dropdb runtime_grid_test
createdb runtime_grid_test
```

#### Flaky Tests

```javascript
// Increase timeout for flaky tests
test('should process large workflow', async () => {
  // ...
}, 30000); // 30 second timeout

// Use retry logic
test.retries(2);

// Add delays for timing issues
await new Promise(r => setTimeout(r, 100));
```

#### Memory Leaks in Tests

```bash
# Run tests with memory leak detection
node --expose-gc node_modules/.bin/jest --detectOpenHandles

# Fix: Clean up resources
afterEach(async () => {
  await db.close();
  await cache.clear();
});
```

#### Tests Pass Locally but Fail in CI

```yaml
# Add diagnostics to CI
- name: Debug Info
  run: |
    node --version
    npm --version
    psql --version
    env | grep DATABASE
```

### Debug Test Execution

```bash
# Verbose output
npm test -- --verbose

# Stop on first failure
npm test -- --bail

# Run specific test
npm test -- --testNamePattern="should process intent"

# Debug mode
node --inspect-brk node_modules/.bin/jest
# Then open chrome://inspect
```

---

## Best Practices

✓ Write tests alongside code  
✓ Follow AAA pattern (Arrange, Act, Assert)  
✓ Use descriptive test names  
✓ Mock external dependencies  
✓ Test edge cases and error paths  
✓ Keep tests focused and isolated  
✓ Use factories for complex test data  
✓ Avoid testing implementation details  
✓ Run tests before commit  

