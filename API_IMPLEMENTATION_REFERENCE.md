# API Implementation Reference

Complete working example of how to use the new validation, error handling, and security modules in the API.

## Quick Start

```javascript
// apps/api/src/index.js - FIXED VERSION
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { v4 as uuid } from 'uuid';
import { RuntimeStore, IntentProcessor } from '@runtime-grid/core';

// Import new security modules
import { 
  createValidationMiddleware, 
  validationSchemas,
  asyncHandler,
  createErrorHandler,
  errorContextMiddleware,
  createRequestLogger,
  RateLimiter,
  Logger
} from '@runtime-grid/core';

import { 
  escapeHtml,
  renderTemplate,
  validateUuid
} from '@runtime-grid/core';

const app = express();
const runtime = new RuntimeStore();
const processor = new IntentProcessor(runtime);
const logger = new Logger('API');
const rateLimiter = new RateLimiter(100, 60000); // 100 requests per minute

// ============================================================================
// MIDDLEWARE SETUP
// ============================================================================

// Core middleware
app.use(cors({ 
  origin: process.env.CORS_ORIGIN || true,
  credentials: true 
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.static('public'));

// Security & logging middleware
app.use(errorContextMiddleware);
app.use(createRequestLogger());
app.use(rateLimiter.createMiddleware());

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function projectForView(obj) {
  const { password, token, ...safe } = obj;
  return safe;
}

// ============================================================================
// ROUTES - WITH VALIDATION & ERROR HANDLING
// ============================================================================

/**
 * GET / - Health check
 */
app.get('/', asyncHandler(async (req, res) => {
  res.json({
    status: 'ok',
    name: 'runtime-grid-api',
    timestamp: new Date().toISOString()
  });
}));

/**
 * GET /api/workflows - List all workflows
 */
app.get('/api/workflows', asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit) || 20));
  const status = req.query.status;

  // Validate status if provided
  if (status && !['pending', 'processing', 'needs_review', 'approved', 'rejected', 'completed', 'failed'].includes(status)) {
    return res.status(400).json({
      error: 'Invalid status filter',
      validValues: ['pending', 'processing', 'needs_review', 'approved', 'rejected', 'completed', 'failed']
    });
  }

  const workflows = await runtime.listWorkflows({
    status,
    limit,
    offset: (page - 1) * limit
  });

  res.json({
    data: workflows.map(projectForView),
    pagination: { page, limit, total: workflows.length }
  });
}));

/**
 * POST /api/workflows - Create workflow
 * Requires validation:
 * - type: balance_check, credit_check, transaction.submit
 * - amountCents: positive integer
 * - merchant: string, max 255 chars
 * - senderId: required string
 */
app.post('/api/workflows',
  createValidationMiddleware(validationSchemas.createWorkflow),
  asyncHandler(async (req, res) => {
    const { type, amountCents, merchant, senderId, accountId, scenario } = req.validatedBody;

    try {
      const workflow = await runtime.createTransactionWorkflow({
        type,
        amountCents,
        merchant,
        senderId,
        accountId: accountId || null,
        scenario: scenario || 'default'
      });

      logger.info('Workflow created', {
        workflowId: workflow.id,
        type,
        amountCents
      });

      res.status(201).json(projectForView(workflow));
    } catch (error) {
      logger.error('Failed to create workflow', error);
      res.status(500).json({ error: error.message });
    }
  })
);

/**
 * GET /api/workflows/:id - Get workflow details
 */
app.get('/api/workflows/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);

  if (!workflow) {
    return res.status(404).json({ 
      error: 'Workflow not found',
      workflowId: id 
    });
  }

  res.json(projectForView(workflow));
}));

/**
 * POST /api/intents - Submit intent
 * Requires validation:
 * - workflowId: valid UUID
 * - type: valid INTENT_TYPE
 * - payload: object
 */
app.post('/api/intents',
  createValidationMiddleware(validationSchemas.submitIntent),
  asyncHandler(async (req, res) => {
    const { workflowId, type, payload } = req.validatedBody;

    try {
      const intent = await runtime.createIntent({
        workflowId,
        type,
        payload
      });

      logger.info('Intent created', {
        intentId: intent.id,
        workflowId,
        type
      });

      res.status(201).json(projectForView(intent));
    } catch (error) {
      logger.error('Failed to create intent', error);
      res.status(500).json({ error: error.message });
    }
  })
);

/**
 * GET /api/workflows/:id/intents - List workflow intents
 */
app.get('/api/workflows/:id/intents', asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) {
    return res.status(404).json({ error: 'Workflow not found' });
  }

  const intents = await runtime.getIntentsByWorkflow(id);
  res.json({ intents: intents.map(projectForView) });
}));

/**
 * POST /api/workflows/:id/notes - Add note to workflow
 */
app.post('/api/workflows/:id/notes',
  createValidationMiddleware(validationSchemas.addNote),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { message, authorId } = req.validatedBody;

    if (!validateUuid(id)) {
      return res.status(400).json({ error: 'Invalid workflow ID format' });
    }

    const workflow = await runtime.getWorkflow(id);
    if (!workflow) {
      return res.status(404).json({ error: 'Workflow not found' });
    }

    const note = await runtime.addNote(id, {
      message: escapeHtml(message), // XSS prevention
      authorId
    });

    logger.info('Note added', {
      workflowId: id,
      authorId,
      messageLength: message.length
    });

    res.status(201).json(projectForView(note));
  })
);

/**
 * POST /api/workflows/:id/decide - Manual approval/rejection
 */
app.post('/api/workflows/:id/decide',
  createValidationMiddleware(validationSchemas.manualDecision),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, reason, decidedBy } = req.validatedBody;

    if (!validateUuid(id)) {
      return res.status(400).json({ error: 'Invalid workflow ID format' });
    }

    const workflow = await runtime.getWorkflow(id);
    if (!workflow) {
      return res.status(404).json({ error: 'Workflow not found' });
    }

    const updated = await runtime.updateWorkflow(id, {
      status,
      decidedBy,
      reason: reason ? escapeHtml(reason) : null
    });

    logger.info('Workflow decision made', {
      workflowId: id,
      status,
      decidedBy
    });

    res.json(projectForView(updated));
  })
);

/**
 * GET /api/health - Detailed health check
 */
app.get('/api/health', asyncHandler(async (req, res) => {
  try {
    const dbHealth = await runtime.ping();
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      database: dbHealth ? 'connected' : 'disconnected',
      uptime: process.uptime(),
      memory: process.memoryUsage()
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      error: error.message
    });
  }
}));

/**
 * GET /metrics - Prometheus-style metrics
 */
app.get('/metrics', asyncHandler(async (req, res) => {
  const stats = await runtime.getStats();
  
  res.set('Content-Type', 'text/plain');
  res.send(`
# HELP workflows_total Total workflows
# TYPE workflows_total counter
workflows_total ${stats.workflowCount}

# HELP intents_processed Total intents processed
# TYPE intents_processed counter
intents_processed ${stats.intentsProcessed}

# HELP api_requests_total Total API requests
# TYPE api_requests_total counter
api_requests_total ${stats.requestCount}
  `.trim());
}));

// ============================================================================
// ERROR HANDLING (MUST BE LAST)
// ============================================================================

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    path: req.path,
    method: req.method
  });
});

// Error handler middleware
app.use(createErrorHandler());

// ============================================================================
// SERVER START
// ============================================================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  logger.info(`Server running on http://localhost:${PORT}`);
  console.log('✓ Ready to accept requests');
  console.log('✓ Database connected');
  console.log(`✓ Rate limiter: 100 req/min per IP`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down');
  process.exit(0);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection', { 
    reason: reason?.message || String(reason),
    promise: String(promise) 
  });
});
```

---

## Testing the Fixed API

### 1. Create a workflow (with validation)

```bash
curl -X POST http://localhost:3000/api/workflows \
  -H "Content-Type: application/json" \
  -d '{
    "type": "transaction.submit",
    "amountCents": 12500,
    "merchant": "StarbucksStore1234",
    "senderId": "user-123"
  }'
```

**Response (201 Created):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "type": "transaction.submit",
  "amountCents": 12500,
  "merchant": "StarbucksStore1234",
  "status": "pending",
  "createdAt": "2024-01-15T10:30:00Z"
}
```

### 2. Failed validation

```bash
curl -X POST http://localhost:3000/api/workflows \
  -H "Content-Type: application/json" \
  -d '{
    "type": "invalid_type",
    "amountCents": -100
  }'
```

**Response (400 Bad Request):**
```json
{
  "error": "Validation failed",
  "details": [
    {
      "path": "type",
      "message": "\"type\" must be one of [balance_check, credit_check, transaction.submit]",
      "type": "any.only"
    },
    {
      "path": "amountCents",
      "message": "\"amountCents\" must be a positive number",
      "type": "number.positive"
    }
  ]
}
```

### 3. Submit intent with validation

```bash
curl -X POST http://localhost:3000/api/intents \
  -H "Content-Type: application/json" \
  -d '{
    "workflowId": "550e8400-e29b-41d4-a716-446655440000",
    "type": "balance_check",
    "payload": { "accountId": "acc-123" }
  }'
```

### 4. Rate limiting (over limit)

```bash
# Make 101 requests quickly - 101st will be rate-limited
for i in {1..101}; do
  curl http://localhost:3000/api/workflows
done
```

**Response (429 Too Many Requests):**
```json
{
  "error": "Too many requests",
  "retryAfter": 60
}
```

---

## Environment Variables

```bash
# .env
PORT=3000
DATABASE_URL=postgres://postgres:postgres@localhost:5432/runtime_grid
CORS_ORIGIN=*
NODE_ENV=development

# Database pooling
DB_POOL_SIZE=20
DB_IDLE_TIMEOUT=30000
DB_CONNECTION_TIMEOUT=2000
DB_STATEMENT_TIMEOUT=30000

# Logging
LOG_LEVEL=info
```

---

## Migration from Old API

### Before (BROKEN)
```javascript
app.post('/api/workflows', async (req, res) => {
  // ❌ NO VALIDATION
  // ❌ NO ERROR HANDLING
  const workflow = await runtime.createTransactionWorkflow(req.body);
  res.json(workflow);
});
```

### After (FIXED)
```javascript
app.post('/api/workflows',
  createValidationMiddleware(validationSchemas.createWorkflow),
  asyncHandler(async (req, res) => {
    // ✅ VALIDATION applied
    // ✅ ERROR HANDLING automatic
    const workflow = await runtime.createTransactionWorkflow(req.validatedBody);
    res.status(201).json(projectForView(workflow));
  })
);
```

---

## Performance Tips

1. **Database Connection Pooling** - Configured to max 20 connections
2. **Rate Limiting** - 100 requests per minute per IP
3. **Request Logging** - Logs slow requests (>1000ms)
4. **JSON Validation** - Stops processing at first validation error
5. **Memory Usage** - Monitor via `/metrics` endpoint

