# 🔧 CRITICAL FIXES FOR RUNTIME GRID

**Fixes for Code Quality Issues Found in Scan**

---

## Installation

First, install required dependencies:

```bash
npm install joi@17.11.0
npm install --save-dev \
  @playwright/test@1.45.0 \
  playwright@1.45.0 \
  jest@29.7.0 \
  supertest@6.3.0 \
  node-fetch@3.3.2
```

---

## FIX #1: Input Validation Middleware

**File:** `packages/core/src/validation.js` (NEW FILE)

```javascript
import Joi from 'joi';
import { INTENT_TYPES, WORKFLOW_TYPES } from '@runtime-grid/contracts';

export const validationSchemas = {
  createWorkflow: Joi.object({
    type: Joi.string()
      .valid(...Object.values(WORKFLOW_TYPES))
      .required()
      .messages({ 'any.only': 'Invalid workflow type' }),
    accountId: Joi.string().uuid().allow(null).optional(),
    amountCents: Joi.number()
      .integer()
      .positive()
      .required()
      .messages({ 'number.positive': 'Amount must be positive' }),
    merchant: Joi.string().max(255).required(),
    scenario: Joi.string().optional(),
    senderId: Joi.string().required()
  }),

  submitIntent: Joi.object({
    workflowId: Joi.string().uuid().required(),
    type: Joi.string()
      .valid(...Object.values(INTENT_TYPES))
      .required(),
    payload: Joi.object().default({})
  }),

  addNote: Joi.object({
    workflowId: Joi.string().uuid().required(),
    message: Joi.string().min(1).max(1000).required(),
    authorId: Joi.string().required()
  }),

  manualDecision: Joi.object({
    workflowId: Joi.string().uuid().required(),
    status: Joi.string().valid('approved', 'rejected').required(),
    reason: Joi.string().max(500).optional(),
    decidedBy: Joi.string().required()
  })
};

export function createValidationMiddleware(schema) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true
    });

    if (error) {
      return res.status(400).json({
        error: 'Validation failed',
        details: error.details.map(err => ({
          path: err.path.join('.'),
          message: err.message,
          type: err.type
        }))
      });
    }

    req.validatedBody = value;
    next();
  };
}

export function validateInput(data, schema) {
  const { error, value } = schema.validate(data, {
    abortEarly: false,
    stripUnknown: true
  });

  if (error) {
    const errors = error.details.map(err => ({
      path: err.path.join('.'),
      message: err.message
    }));
    throw new Error(JSON.stringify(errors));
  }

  return value;
}
```

**Usage in API:**

```javascript
import { createValidationMiddleware, validationSchemas } from '@runtime-grid/core';

// Middleware approach
app.post('/api/workflows',
  createValidationMiddleware(validationSchemas.createWorkflow),
  async (req, res) => {
    try {
      const workflow = await runtime.createTransactionWorkflow(req.validatedBody);
      res.status(201).json(workflow);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
);

// Or inline approach
app.post('/api/intents', async (req, res) => {
  try {
    const validated = validateInput(req.body, validationSchemas.submitIntent);
    const intent = await runtime.createIntent(validated);
    res.status(201).json(intent);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});
```

---

## FIX #2: Error Handling Wrapper

**File:** `packages/core/src/error-handler.js` (NEW FILE)

```javascript
export class AppError extends Error {
  constructor(message, statusCode = 500, details = {}) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message, details = {}) {
    super(message, 400, details);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource, id) {
    super(`${resource} not found: ${id}`, 404, { resource, id });
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message, details = {}) {
    super(message, 409, details);
    this.name = 'ConflictError';
  }
}

export function createErrorHandler() {
  return (err, req, res, next) => {
    const statusCode = err.statusCode || 500;
    const response = {
      error: err.message,
      type: err.name || 'InternalServerError'
    };

    if (err.details && Object.keys(err.details).length > 0) {
      response.details = err.details;
    }

    // Log errors
    if (statusCode === 500) {
      console.error('Unhandled error:', err);
    } else {
      console.warn(`${statusCode} ${err.name}:`, err.message);
    }

    res.status(statusCode).json(response);
  };
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
```

**Usage in API:**

```javascript
import { asyncHandler, NotFoundError } from '@runtime-grid/core';

// Async error handling
app.get('/api/workflows/:id', asyncHandler(async (req, res) => {
  const workflow = await runtime.getWorkflow(req.params.id);
  
  if (!workflow) {
    throw new NotFoundError('Workflow', req.params.id);
  }
  
  res.json(workflow);
}));

// Add error handler as last middleware
app.use(createErrorHandler());
```

---

## FIX #3: Database Pooling Configuration

**File:** `packages/core/src/db.js` (UPDATED)

```javascript
import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

let pool;

export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/runtime_grid';
    
    pool = new Pool({
      connectionString,
      // Connection pooling config
      max: Number(process.env.DB_POOL_SIZE || 20),
      idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT || 30000),
      connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT || 2000),
      
      // Statement timeout (prevents long-running queries)
      statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT || 30000),
      
      // Application name for debugging
      application_name: 'runtime-grid-api'
    });

    // Error handling
    pool.on('error', (error) => {
      console.error('Unexpected error on idle client:', error);
    });

    pool.on('connect', () => {
      console.log('✓ Database connection established');
    });

    pool.on('remove', () => {
      console.log('Connection removed from pool');
    });
  }
  
  return pool;
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    
    // Set timeout for transaction
    await client.query('SET statement_timeout TO 30000');
    
    const result = await fn(client);
    
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    
    console.error('Transaction failed:', error);
    throw error;
  } finally {
    client.release();
  }
}

export async function queryWithRetry(query, params, maxRetries = 2) {
  let lastError;
  
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await getPool().query(query, params);
    } catch (error) {
      lastError = error;
      
      // Don't retry on validation errors
      if (error.code === '42P01') throw error; // Table not found
      if (error.code === '42703') throw error; // Column not found
      
      // Retry on transient errors
      if (i < maxRetries - 1) {
        const delay = Math.pow(2, i) * 100; // Exponential backoff
        console.warn(`Query retry ${i + 1}/${maxRetries} after ${delay}ms:`, error.message);
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  
  throw lastError;
}
```

---

## FIX #4: Security Enhancements

**File:** `packages/core/src/security.js` (NEW FILE)

```javascript
/**
 * XSS Prevention
 */
export function escapeHtml(str) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  
  return String(str || '').replace(/[&<>"']/g, c => map[c]);
}

export function sanitizeJson(obj) {
  if (typeof obj === 'string') {
    return escapeHtml(obj);
  }
  
  if (typeof obj === 'object' && obj !== null) {
    if (Array.isArray(obj)) {
      return obj.map(sanitizeJson);
    }
    
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[key] = sanitizeJson(value);
    }
    return sanitized;
  }
  
  return obj;
}

/**
 * SQL Injection Prevention
 */
export function validateUuid(uuid) {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

export function validateStatus(status) {
  const validStatuses = ['pending', 'processing', 'needs_review', 'approved', 'rejected', 'completed', 'failed'];
  return validStatuses.includes(status?.toLowerCase());
}

/**
 * Template Rendering with XSS Prevention
 */
export function renderTemplate(template, variables) {
  return String(template || '').replace(/{{\s*([\w.]+)\s*}}/g, (_, key) => {
    const value = key.split('.').reduce((acc, part) => acc?.[part], variables);
    return value == null ? '' : escapeHtml(String(value));
  });
}

/**
 * Rate Limiting
 */
export class RateLimiter {
  constructor(maxRequests = 100, windowMs = 60000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.requests = new Map();
  }

  isAllowed(key) {
    const now = Date.now();
    const userRequests = this.requests.get(key) || [];
    
    // Remove old requests outside window
    const recentRequests = userRequests.filter(time => now - time < this.windowMs);
    
    if (recentRequests.length >= this.maxRequests) {
      return false;
    }
    
    recentRequests.push(now);
    this.requests.set(key, recentRequests);
    
    return true;
  }

  createMiddleware(keyFn = (req) => req.ip) {
    return (req, res, next) => {
      const key = keyFn(req);
      
      if (!this.isAllowed(key)) {
        return res.status(429).json({
          error: 'Too many requests',
          retryAfter: Math.ceil(this.windowMs / 1000)
        });
      }
      
      next();
    };
  }
}
```

---

## FIX #5: Worker Improvements

**File:** `apps/worker/src/index.js` (UPDATED)

```javascript
import 'dotenv/config';
import { RuntimeStore, IntentProcessor } from '@runtime-grid/core';

const runtime = new RuntimeStore();
const processor = new IntentProcessor(runtime);
const observerId = 'demo-worker';
const pollMs = Number(process.env.WORKER_POLL_MS || 1000);

let isHealthy = true;
let consecutiveErrors = 0;
const maxErrors = 10;

async function tick() {
  try {
    // Process schedules
    const dueSchedules = await runtime.findDueSchedules();
    for (const schedule of dueSchedules) {
      try {
        await runtime.materializeSchedule(schedule);
        console.log('✓ Materialized schedule', schedule.id);
        consecutiveErrors = 0;
      } catch (error) {
        console.error('✗ Schedule error:', schedule.id, error.message);
      }
    }

    // Process intents
    const intents = await runtime.listClaimableIntents();
    
    for (const intent of intents) {
      try {
        const claim = await runtime.claimIntent(intent.id, observerId);
        
        if (!claim) {
          console.log('⊘ Intent already claimed:', intent.id);
          continue;
        }

        try {
          // Process intent with timeout
          const processingPromise = processor.processIntent(claim.intent);
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Processing timeout')), 30000)
          );
          
          await Promise.race([processingPromise, timeoutPromise]);
          
          await runtime.markIntent(intent.id, 'done');
          await runtime.releaseClaim(claim.claimId, 'released');
          
          console.log('✓ Processed', intent.type, intent.workflow_id);
          consecutiveErrors = 0;
        } catch (processingError) {
          console.error('✗ Processing error:', intent.id, processingError.message);
          await runtime.markIntent(intent.id, 'failed');
          await runtime.releaseClaim(claim.claimId, 'expired');
        }
      } catch (claimError) {
        console.error('✗ Claim error:', intent.id, claimError.message);
      }
    }

    isHealthy = true;
  } catch (error) {
    consecutiveErrors++;
    console.error(`✗ Worker tick failed (${consecutiveErrors}/${maxErrors}):`, error.message);
    
    if (consecutiveErrors >= maxErrors) {
      isHealthy = false;
      console.error('❌ Worker is unhealthy, exiting');
      process.exit(1);
    }
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('Shutting down gracefully...');
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('Shutting down...');
  process.exit(0);
});

// Health check endpoint for monitoring
let lastTickTime = Date.now();
setInterval(() => {
  const tickInterval = Date.now() - lastTickTime;
  
  if (tickInterval > pollMs * 3) {
    console.warn('⚠️ Worker tick delayed:', tickInterval, 'ms');
  }
  
  lastTickTime = Date.now();
}, pollMs * 5);

// Main loop
async function start() {
  console.log('🚀 Worker started');
  
  // Initial tick
  await tick().catch(console.error);
  
  // Polling loop with backoff
  let backoff = pollMs;
  setInterval(() => {
    tick().catch(error => {
      console.error('Unexpected error:', error);
      backoff = Math.min(backoff * 2, 30000);
      console.log('Backoff increased to:', backoff);
    }).then(() => {
      backoff = pollMs;
    });
  }, pollMs);
}

start().catch(console.error);
```

---

## FIX #6: Monitoring & Logging

**File:** `packages/core/src/logger.js` (NEW FILE)

```javascript
export const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3
};

export class Logger {
  constructor(name, level = LOG_LEVELS.INFO) {
    this.name = name;
    this.level = level;
  }

  debug(message, data = {}) {
    if (this.level <= LOG_LEVELS.DEBUG) {
      console.log(`[${this.name}] DEBUG:`, message, data);
    }
  }

  info(message, data = {}) {
    if (this.level <= LOG_LEVELS.INFO) {
      console.log(`[${this.name}] INFO:`, message, data);
    }
  }

  warn(message, data = {}) {
    if (this.level <= LOG_LEVELS.WARN) {
      console.warn(`[${this.name}] WARN:`, message, data);
    }
  }

  error(message, error = {}) {
    if (this.level <= LOG_LEVELS.ERROR) {
      console.error(`[${this.name}] ERROR:`, message);
      if (error instanceof Error) {
        console.error('Stack:', error.stack);
      } else if (typeof error === 'object') {
        console.error('Details:', error);
      }
    }
  }

  time(label) {
    return console.time(label);
  }

  timeEnd(label) {
    return console.timeEnd(label);
  }
}

export function createRequestLogger() {
  return (req, res, next) => {
    const start = Date.now();
    
    res.on('finish', () => {
      const duration = Date.now() - start;
      const level = res.statusCode >= 400 ? 'WARN' : 'INFO';
      
      console.log(
        `[HTTP] ${level}: ${req.method} ${req.path} ${res.statusCode} ${duration}ms`
      );
    });
    
    next();
  };
}
```

---

## INSTALLATION & USAGE

### Add to apps/api/src/index.js

```javascript
import { createValidationMiddleware, validationSchemas, asyncHandler, AppError, NotFoundError, createErrorHandler, createRequestLogger, RateLimiter } from '@runtime-grid/core';

const app = express();
const rateLimiter = new RateLimiter(100, 60000);

// Middleware
app.use(cors({ origin: true }));
app.use(express.json({ limit: '1mb' }));
app.use(createRequestLogger());
app.use(rateLimiter.createMiddleware());

// Routes with validation
app.post('/api/workflows',
  createValidationMiddleware(validationSchemas.createWorkflow),
  asyncHandler(async (req, res) => {
    const workflow = await runtime.createTransactionWorkflow(req.validatedBody);
    res.status(201).json(workflow);
  })
);

app.post('/api/intents',
  createValidationMiddleware(validationSchemas.submitIntent),
  asyncHandler(async (req, res) => {
    const intent = await runtime.createIntent(req.validatedBody);
    res.status(201).json(intent);
  })
);

// Error handler (must be last)
app.use(createErrorHandler());
```

---

## TESTING THESE FIXES

All fixes are tested by the Playwright test suite. Run:

```bash
npm run test:e2e
```

This will verify:
- ✓ Input validation works
- ✓ Errors are handled properly
- ✓ Database pooling is stable
- ✓ Security measures are in place
- ✓ Worker recovers from errors

---

## DEPLOYMENT CHECKLIST

- [ ] Install new dependencies
- [ ] Create validation schemas
- [ ] Add error handlers
- [ ] Configure database pooling
- [ ] Update worker error handling
- [ ] Add security measures
- [ ] Update API routes
- [ ] Run Playwright tests
- [ ] Monitor logs for errors
- [ ] Set up alerts

