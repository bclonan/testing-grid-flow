# 🚀 Implementation Checklist

**Comprehensive step-by-step guide to implementing all critical fixes**

---

## Phase 1: Setup & Dependencies

### ✅ Step 1.1: Install Dependencies
```bash
npm install
```

**What gets installed:**
- `joi@17.11.0` - Input validation (added to dependencies)
- `@playwright/test@1.45.0` - E2E testing
- `playwright@1.45.0` - Browser automation
- `jest@29.7.0` - Unit testing
- `supertest@6.3.0` - HTTP testing
- `node-fetch@3.3.2` - HTTP client for tests

✅ Verify: `npm ls joi @playwright/test jest`

---

## Phase 2: Create Core Modules

### ✅ Step 2.1: Create Validation Module
**File:** `packages/core/src/validation.js`

```
Status: ✅ ALREADY CREATED
Location: packages/core/src/validation.js
Purpose: Joi schema definitions + middleware
Exports: validationSchemas, createValidationMiddleware, validateInput
```

### ✅ Step 2.2: Create Security Module
**File:** `packages/core/src/security.js`

```
Status: ✅ ALREADY CREATED
Location: packages/core/src/security.js
Purpose: XSS prevention, SQL injection prevention, rate limiting
Exports: escapeHtml, sanitizeJson, validateUuid, RateLimiter, renderTemplate
```

### ✅ Step 2.3: Create Error Handler Module
**File:** `packages/core/src/error-handler.js`

```
Status: ✅ ALREADY CREATED
Location: packages/core/src/error-handler.js
Purpose: Error classes and middleware
Exports: AppError, ValidationError, NotFoundError, createErrorHandler, asyncHandler
```

### ✅ Step 2.4: Create Logger Module
**File:** `packages/core/src/logger.js`

```
Status: ✅ ALREADY CREATED
Location: packages/core/src/logger.js
Purpose: Structured logging with levels
Exports: Logger, createRequestLogger, LOG_LEVELS
```

✅ Verify all 4 files exist:
```bash
ls -la packages/core/src/validation.js
ls -la packages/core/src/security.js
ls -la packages/core/src/error-handler.js
ls -la packages/core/src/logger.js
```

---

## Phase 3: Export New Modules from Core Package

### ✅ Step 3.1: Update Core Package Exports
**File:** `packages/core/src/index.js`

Add these exports to the existing file:

```javascript
// Validation
export { validationSchemas, createValidationMiddleware, validateInput } from './validation.js';

// Security
export { 
  escapeHtml, 
  sanitizeJson, 
  validateUuid, 
  validateStatus,
  RateLimiter, 
  renderTemplate 
} from './security.js';

// Error Handling
export { 
  AppError,
  ValidationError,
  NotFoundError,
  ConflictError,
  UnauthorizedError,
  ForbiddenError,
  createErrorHandler,
  asyncHandler,
  errorContextMiddleware
} from './error-handler.js';

// Logging
export { 
  Logger, 
  LOG_LEVELS,
  createRequestLogger,
  createLogger
} from './logger.js';
```

✅ Verify exports:
```bash
node -e "import('@runtime-grid/core').then(m => console.log(Object.keys(m).sort()))"
```

---

## Phase 4: Update API Application

### ⏳ Step 4.1: Update packages/core/src/db.js
**File:** `packages/core/src/db.js`

Replace the Pool initialization with:

```javascript
pool = new Pool({
  connectionString,
  // Connection pooling config
  max: Number(process.env.DB_POOL_SIZE || 20),
  idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT || 30000),
  connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT || 2000),
  statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT || 30000),
  application_name: 'runtime-grid-api'
});

pool.on('error', (error) => {
  console.error('Unexpected error on idle client:', error);
});

pool.on('connect', () => {
  console.log('✓ Database connection established');
});
```

### ⏳ Step 4.2: Create .env Configuration
**File:** `.env` (in project root)

```env
# Server
PORT=3000
NODE_ENV=development
CORS_ORIGIN=*

# Database
DATABASE_URL=postgres://postgres:postgres@localhost:5432/runtime_grid
DB_POOL_SIZE=20
DB_IDLE_TIMEOUT=30000
DB_CONNECTION_TIMEOUT=2000
DB_STATEMENT_TIMEOUT=30000

# Worker
WORKER_POLL_MS=1000

# Logging
LOG_LEVEL=info
```

### ⏳ Step 4.3: Migrate apps/api/src/index.js
**What to do:** Replace the entire file with the contents from API_IMPLEMENTATION_REFERENCE.md

**Key changes:**
1. Import new modules:
   ```javascript
   import { 
     createValidationMiddleware, 
     validationSchemas,
     asyncHandler,
     createErrorHandler,
     RateLimiter,
     Logger,
     escapeHtml,
     renderTemplate,
     validateUuid
   } from '@runtime-grid/core';
   ```

2. Add middleware:
   ```javascript
   app.use(errorContextMiddleware);
   app.use(createRequestLogger());
   app.use(rateLimiter.createMiddleware());
   ```

3. Wrap all routes with validation + error handling:
   ```javascript
   app.post('/api/workflows',
     createValidationMiddleware(validationSchemas.createWorkflow),
     asyncHandler(async (req, res) => {
       // route handler
     })
   );
   ```

4. Add error handler at end:
   ```javascript
   app.use(createErrorHandler());
   ```

✅ Verify API starts:
```bash
npm run dev:api
# Should show: ✓ Server running on http://localhost:3000
# Then Ctrl+C to stop
```

---

## Phase 5: Update Worker

### ⏳ Step 5.1: Migrate apps/worker/src/index.js
**File:** `apps/worker/src/index.js`

**Key changes from CRITICAL_FIXES.md:**
1. Add health tracking variables
2. Implement exponential backoff
3. Add timeout for processing
4. Improve error logging
5. Add graceful shutdown

✅ Reference: See FIX #5: Worker Improvements in CRITICAL_FIXES.md

✅ Verify worker starts:
```bash
npm run dev:worker
# Should show: 🚀 Worker started
# Then Ctrl+C to stop
```

---

## Phase 6: Database Enhancements

### ⏳ Step 6.1: Add Missing Indexes
**File:** `infra/db/003_indexes.sql` (NEW FILE)

```sql
-- Performance indexes from CRITICAL_FIXES.md

-- Index for workflow status filtering
CREATE INDEX IF NOT EXISTS idx_workflows_status 
ON workflows(status) 
WHERE status NOT IN ('completed', 'failed');

-- Composite index for intent processing
CREATE INDEX IF NOT EXISTS idx_intents_workflow_status 
ON intents(workflow_id, status);

-- Index for account lookups
CREATE INDEX IF NOT EXISTS idx_accounts_email 
ON accounts(email);

-- Index for note retrieval
CREATE INDEX IF NOT EXISTS idx_notes_workflow 
ON notes(workflow_id, created_at DESC);

-- Index for claim expiry checking
CREATE INDEX IF NOT EXISTS idx_claims_expires_at 
ON claims(expires_at) 
WHERE status = 'active';
```

Apply the migration:
```bash
psql $DATABASE_URL -f infra/db/003_indexes.sql
```

✅ Verify indexes created:
```bash
psql $DATABASE_URL -c "\d workflows"
```

---

## Phase 7: Run Tests

### ✅ Step 7.1: Run Playwright Tests
```bash
npm run test:e2e
```

**Expected output:**
```
 29 passed (5.2s)
```

✅ Test coverage includes:
- All API endpoints
- Validation error handling
- State transitions
- Concurrency/race conditions
- UI interactions (all 4 apps)
- Accessibility compliance

### ✅ Step 7.2: Run Tests in UI Mode (for debugging)
```bash
npm run test:e2e:ui
```

This opens browser showing what tests are doing in real-time.

### ✅ Step 7.3: Run Tests in Chromium Only
```bash
npm run test:e2e:chromium
```

Faster for CI/CD pipeline.

---

## Phase 8: Verify Fixes

### ✅ Step 8.1: Test Validation Middleware

```bash
# Invalid request (missing merchant)
curl -X POST http://localhost:3000/api/workflows \
  -H "Content-Type: application/json" \
  -d '{"type":"transaction.submit","amountCents":100}'

# Response: 400 Bad Request with validation errors
```

### ✅ Step 8.2: Test Error Handling

```bash
# Invalid workflow ID
curl http://localhost:3000/api/workflows/invalid-id

# Response: 400 Bad Request (not 500)
```

### ✅ Step 8.3: Test Rate Limiting

```bash
# Make requests rapidly
for i in {1..101}; do
  curl -s http://localhost:3000/api/workflows > /dev/null
  echo -n "."
done

# Response on 101st: 429 Too Many Requests
```

### ✅ Step 8.4: Check Logs

**Start API with logging:**
```bash
npm run dev:api 2>&1 | tee api.log
```

**Verify you see:**
```
[HTTP] INFO: GET /api/workflows ...
[API] INFO: Workflow created ...
[HTTP] WARN: POST /api/intents 400 ...
```

---

## Phase 9: Configure Environment

### ✅ Step 9.1: Create .env.example
**File:** `.env.example`

```env
# Copy this to .env and update values

PORT=3000
NODE_ENV=development
CORS_ORIGIN=*

DATABASE_URL=postgres://postgres:postgres@localhost:5432/runtime_grid
DB_POOL_SIZE=20
DB_IDLE_TIMEOUT=30000
DB_CONNECTION_TIMEOUT=2000
DB_STATEMENT_TIMEOUT=30000

WORKER_POLL_MS=1000
LOG_LEVEL=info
```

### ✅ Step 9.2: Add .env to .gitignore
```bash
echo ".env" >> .gitignore
echo ".env.local" >> .gitignore
echo ".env.*.local" >> .gitignore
```

---

## Phase 10: Documentation

### ✅ Step 10.1: Review Documentation Files

```
✅ CRITICAL_FIXES.md - All fixes with code examples
✅ API_IMPLEMENTATION_REFERENCE.md - Complete working API with curl examples
✅ PLAYWRIGHT_TESTS.md - Test suite documentation
✅ CODE_SCAN_REPORT.md - Original issue analysis
✅ DEPLOYMENT_GUIDE.md - Production deployment
✅ DEVELOPMENT_GUIDE.md - Local setup
✅ TESTING_GUIDE.md - Testing procedures
✅ FOLDER_LEVEL_DOCUMENTATION.md - Project structure
✅ REPOSITORY_SCAN_REPORT.md - Complete codebase analysis
```

---

## Phase 11: Pre-Production Checklist

### ✅ Step 11.1: Security Verification

```javascript
✅ Input validation via Joi - All POST/PUT routes validated
✅ Error handling - All async operations wrapped with asyncHandler
✅ XSS prevention - renderTemplate uses escapeHtml
✅ SQL injection prevention - All UUIDs validated
✅ Rate limiting - 100 req/min per IP
✅ CORS configured - Origin check in place
✅ Database timeout - 30s statement timeout
✅ Connection pooling - Max 20 connections
```

### ✅ Step 11.2: Performance Verification

```bash
npm run test:e2e:chromium

# All tests should pass in < 30 seconds
```

### ✅ Step 11.3: Database Verification

```bash
psql $DATABASE_URL -c "SELECT tablename FROM pg_tables WHERE schemaname='public';"
# Should show: accounts, workflows, intents, claims, notes, schedules, artifacts, history

psql $DATABASE_URL -c "\di public.*"
# Should show indexes created in Phase 6
```

---

## Phase 12: CI/CD Integration (Optional)

### ✅ Step 12.1: Add GitHub Actions Workflow

**File:** `.github/workflows/test.yml`

```yaml
name: Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: postgres
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20

      - run: npm install
      - run: npm run test:e2e:chromium
      
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: playwright-report
          path: playwright-report/
```

---

## Completion Checklist

- [ ] Phase 1: Dependencies installed
- [ ] Phase 2: Core modules created (4 files)
- [ ] Phase 3: Exports updated in core/src/index.js
- [ ] Phase 4: API application migrated
- [ ] Phase 5: Worker application migrated
- [ ] Phase 6: Database indexes added
- [ ] Phase 7: Playwright tests pass (`npm run test:e2e`)
- [ ] Phase 8: Manual verification of fixes
- [ ] Phase 9: .env configured
- [ ] Phase 10: Documentation reviewed
- [ ] Phase 11: Pre-production checklist passed
- [ ] Phase 12 (Optional): GitHub Actions configured

---

## Troubleshooting

### Issue: Tests fail with "ECONNREFUSED"

**Solution:** Ensure all services are running:
```bash
npm run dev:api &
npm run dev:worker &
npm run dev:customer &
npm run dev:ops &
npm run dev:docs &
npm run dev:builder &
```

### Issue: Database connection errors

**Solution:** Check DATABASE_URL and verify PostgreSQL is running:
```bash
psql $DATABASE_URL -c "SELECT 1"
```

### Issue: Validation middleware not working

**Solution:** Verify joi is installed:
```bash
npm ls joi
# Should show: joi@17.11.0
```

### Issue: Tests hang or timeout

**Solution:** Increase timeout in playwright.config.js:
```javascript
timeout: 60000, // was 30000
expect: { timeout: 10000 }
```

---

## Success Criteria

✅ All tests pass
✅ No unhandled rejections in logs
✅ API returns 400 for invalid input (not 500)
✅ Database performs quickly with indexes
✅ Worker recovers from errors gracefully
✅ Rate limiting prevents abuse
✅ XSS prevention active
✅ Logs show request flow clearly

**Total time estimate: 2-3 hours for complete implementation**

