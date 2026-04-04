# Contributing to Runtime Grid

Thank you for your interest in contributing to Runtime Grid! This guide walks you through extending the system with new features and workflows.

## Overview

Runtime Grid is built on an event-sourced, intent-based architecture. Every operation creates an intent, progresses through states, and generates events. All new features follow this same pattern.

**Architecture:** PostgreSQL (event storage) → Express API (orchestration) → Runtime (business logic)

## Quick Start

1. **Understand the system:** Read [`docs/README.md`](docs/README.md)
2. **Review architecture:** Read ADRs in [`docs/architecture/decisions/`](docs/architecture/decisions/)
3. **Check current features:** Review [`packages/contracts/src/index.js`](packages/contracts/src/index.js)
4. **Pick your extension:** Add workflow type, intent type, or builder step

---

## Adding Features

### Pattern 1: New Workflow Type

Example: Adding a `notification_workflow` type

**Step 1:** Update contracts

```javascript
// packages/contracts/src/index.js

const WORKFLOW_TYPES = {
  // ... existing types
  notification_workflow: 'notification_workflow'
};

const INTENT_TYPES = {
  // ... existing types
  notification_send: 'notification_send',
  notification_batch: 'notification_batch'
};

const EVENT_TYPES = {
  // ... existing types
  notification_sent: 'notification_sent',
  notification_failed: 'notification_failed'
};
```

**Step 2:** Implement runtime handler

```javascript
// packages/core/src/runtime.js

async createNotificationWorkflow(accountId, channels, message) {
  const workflow = {
    id: this.generateId(),
    type: WORKFLOW_TYPES.notification_workflow,
    account_id: accountId,
    status: 'active',
    context_json: {
      channels,
      message,
      sentCount: 0,
      failedCount: 0
    }
  };

  // Insert workflow
  const result = await this.db.query(
    'INSERT INTO workflows (id, type, account_id, status, context_json) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [workflow.id, workflow.type, workflow.account_id, workflow.status, JSON.stringify(workflow.context_json)]
  );

  // Emit event
  await this.createEvent(
    workflow.id,
    EVENT_TYPES.notification_sent,
    { channels, message }
  );

  return result.rows[0];
}

async processNotificationIntent(intent) {
  const workflow = await this.getWorkflow(intent.workflow_id);
  const { channels, message } = intent.payload_json;

  try {
    // Send notifications
    for (const channel of channels) {
      await this.sendViaChannel(channel, message);
    }

    // Update context
    const updated = {
      ...workflow.context_json,
      sentCount: workflow.context_json.sentCount + channels.length
    };

    await this.updateWorkflowContext(workflow.id, updated);

    // Commit
    await this.updateIntentStatus(intent.id, 'done');
    return { success: true, channels_notified: channels.length };
  } catch (error) {
    await this.updateIntentStatus(intent.id, 'failed');
    throw error;
  }
}
```

**Step 3:** Add API endpoint

```javascript
// apps/api/src/index.js

app.post('/api/notifications/send', async (req, res) => {
  try {
    const { accountId, channels, message } = req.body;
    if (!accountId || !channels || !message) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const workflow = await runtime.createNotificationWorkflow(
      accountId,
      channels,
      message
    );

    // Create intent to process
    const intent = await runtime.createIntent(
      workflow.id,
      req.body.senderId || 'api',
      INTENT_TYPES.notification_send,
      { channels, message }
    );

    res.status(201).json({ workflowId: workflow.id, intentId: intent.id });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/notifications/:workflowId', async (req, res) => {
  try {
    const workflow = await runtime.getWorkflow(req.params.workflowId);
    res.json(workflow);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
```

**Step 4:** Add tests

```javascript
// scripts/api-smoke-test.js

async function testNotificationWorkflow() {
  const { workflowId } = await post('/api/notifications/send', {
    accountId: testAccountId,
    channels: ['email', 'sms'],
    message: 'Hello from Runtime Grid',
    senderId: 'api'
  });

  const workflow = await get(`/api/notifications/${workflowId}`);
  assert(workflow.status === 'active', 'Notification workflow should be active');
  console.log('✓ Test 21: Notification workflow created');
}
```

**Step 5:** Document

Add section to [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md):
```markdown
### Notification Workflows

**Create notification workflow:**
```
POST /api/notifications/send
Content-Type: application/json

{
  "accountId": "acc-123",
  "channels": ["email", "sms"],
  "message": "Alert message"
}

Response: 201 Created
{
  "workflowId": "wf-456",
  "intentId": "int-789"
}
```
```

---

### Pattern 2: New Builder Transform Step

Example: Adding a `transform.http` step to call external APIs

**Step 1:** Implement in API

```javascript
// apps/api/src/index.js
// Inside builder.run endpoint, add to transform handlers:

if (step.type === 'transform.http') {
  // step.url: URL template with {variable} syntax
  // step.method: GET, POST, etc.
  // step.headers: optional
  // step.body: optional, treated as template
  // step.timeout: optional, default 5000
  
  let url = step.url;
  let body = step.body;
  
  // Substitute variables
  for (const [key, value] of Object.entries(contextVariables)) {
    url = url.replace(new RegExp(`{${key}}`, 'g'), value);
    if (body) body = body.replace(new RegExp(`{${key}}`, 'g'), value);
  }

  try {
    const response = await fetch(url, {
      method: step.method || 'GET',
      headers: step.headers || {},
      body: step.method !== 'GET' ? body : undefined,
      timeout: step.timeout || 5000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const result = await response.json();
    contextVariables[step.outputKey || `step${stepIndex}`] = result;
  } catch (error) {
    throw new Error(`HTTP request failed: ${error.message}`);
  }
}
```

**Step 2:** Update documentation

Add to [`docs/BUILDER_TRANSFORMS.md`](docs/BUILDER_TRANSFORMS.md):

```markdown
### transform.http - External API Calls

Make HTTP requests to external services.

**Parameters:**
- `url` - URL with {variable} substitution
- `method` - GET, POST, PUT, DELETE (default: GET)
- `headers` - Optional request headers
- `body` - Optional request body
- `timeout` - Request timeout in ms (default: 5000)
- `outputKey` - Store result with this key (default: stepN)

**Example:**
```json
{
  "type": "transform.http",
  "url": "https://api.example.com/data?id={userId}",
  "method": "GET",
  "outputKey": "apiResponse"
}
```
```

**Step 3:** Add test

```javascript
// scripts/api-smoke-test.js

async function testHttpTransform() {
  const result = await post('/api/builder/run', {
    name: 'http-test',
    steps: [
      {
        type: 'transform.template',
        template: 'https://jsonplaceholder.typicode.com/users/1'
      },
      {
        type: 'transform.http',
        url: '{step0}',
        method: 'GET',
        outputKey: 'userData'
      }
    ]
  });

  assert(result.userData.id === 1, 'Should fetch user data');
  console.log('✓ Test 22: HTTP transform works');
}
```

---

### Pattern 3: New Entity Storage

Example: Adding `entity_store` workflow for flexible key-value storage

**Step 1:** Update contracts

```javascript
const WORKFLOW_TYPES = {
  // ... existing
  entity_store: 'entity_store'
};

const INTENT_TYPES = {
  // ... existing
  entity_put: 'entity_put',
  entity_delete: 'entity_delete',
  entity_query: 'entity_query'
};

const EVENT_TYPES = {
  // ... existing
  entity_stored: 'entity_stored',
  entity_deleted: 'entity_deleted'
};
```

**Step 2:** Add table (if needed)

Most use cases can store in workflow `context_json`. If you need more structure:

```sql
CREATE TABLE IF NOT EXISTS entities (
  id VARCHAR(36) PRIMARY KEY,
  account_id VARCHAR(36) NOT NULL,
  entity_type VARCHAR(100),
  key VARCHAR(255) NOT NULL,
  value JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(account_id, entity_type, key)
);
```

**Step 3:** Implement handlers

```javascript
// packages/core/src/runtime.js

async storeEntity(accountId, entityType, key, value) {
  const id = this.generateId();
  
  // Insert into entities or workflows
  await this.db.query(
    'INSERT INTO entities (id, account_id, entity_type, key, value) VALUES ($1, $2, $3, $4, $5)',
    [id, accountId, entityType, key, JSON.stringify(value)]
  );

  return { id, key, value };
}

async queryEntity(accountId, entityType, key) {
  const result = await this.db.query(
    'SELECT * FROM entities WHERE account_id=$1 AND entity_type=$2 AND key=$3',
    [accountId, entityType, key]
  );

  return result.rows[0];
}
```

**Step 4:** Add endpoints and tests**

---

## Code Organization

```
packages/
  contracts/         # Types and constants (WORKFLOW_TYPES, INTENT_TYPES, EVENT_TYPES)
  core/              # Runtime business logic (createWorkflow, processIntent)
    db.js            # Database utilities
    runtime.js       # Main orchestration
    processor.js     # Intent processor
    utils.js         # Helpers

apps/
  api/               # HTTP endpoints and Express setup
    index.js         # All routes, validation, response formatting
```

## Guidelines

### 1. Always Follow Event-Sourcing Pattern

```
Request → Create Intent (pending)
       → Claim Intent (claimed)
       → Process (claimed)
       → Commit or Rollback (done/failed)
       → Emit Event
```

### 2. Use Context for State

Store business data in `context_json`, not new tables (unless necessary):

```javascript
workflow.context_json = {
  paramA: 'value',
  paramB: 123,
  intermediate: { nested: 'result' }
};
```

### 3. Always Handle Errors

```javascript
try {
  // operation
  await this.updateIntentStatus(intent.id, 'done');
} catch (error) {
  await this.updateIntentStatus(intent.id, 'failed');
  throw error;
}
```

### 4. Use Consistent Naming

- Workflow types: `snake_case` (e.g., `notification_workflow`)
- Intent types: `action_object` (e.g., `notification_send`)
- Events: `past_tense` (e.g., `notification_sent`)
- Output keys: preserve step number or use meaningful names

### 5. Document Thoroughly

- Add JSDoc comments to new runtime methods
- Document all parameters and return values
- Add examples to API docs
- Update troubleshooting guide if error-prone

### 6. Test Everything

```javascript
// Unit tests
async function testMyFeature() {
  const input = { /* setup */ };
  const result = await runtime.myNewMethod(input);
  assert(result.property === expected, 'Error message');
  console.log('✓ Test N: My feature works');
}

// Integration tests (with API)
async function testMyFeatureIntegration() {
  const response = await post('/api/my-feature', { /* data */ });
  assert(response.status === 201, 'Should create resource');
  console.log('✓ Test N+1: My feature integration works');
}
```

---

## Common Extensions

### Pre-Seeding Data

Add to `scripts/seed.js` or create `scripts/seed-my-feature.js`:

```javascript
const data = {
  type: 'my_workflow',
  accountId: 'seed-account',
  context: { /* initial state */ }
};

await post('http://localhost:3000/api/workflows', data);
```

### Custom Subscription Type

Update `packages/core/src/runtime.js`:

```javascript
async createSubscription(subscriptionType, filter) {
  // Add case to subscriptionType switch
  // Filter events and send to subscriber
}
```

### Database Optimization

Add indexes for frequently queried fields:

```sql
CREATE INDEX idx_workflows_account_type ON workflows(account_id, type);
CREATE INDEX idx_events_workflow ON events(workflow_id);
```

---

## Pull Request Checklist

Before submitting:

- [ ] Feature follows event-sourcing pattern
- [ ] All tests pass (`npm test` or `node scripts/api-smoke-test.js`)
- [ ] Code follows naming conventions
- [ ] Error handling is complete
- [ ] Documentation is updated
- [ ] Contracts updated if needed
- [ ] No schema migrations required (unless necessary)
- [ ] Backward compatible

---

## Running Locally

```bash
# Start services
docker compose up -d

# Run all tests
node scripts/api-smoke-test.js

# Test specific feature
node scripts/api-smoke-test.js | grep "HTTP transform"

# View logs
docker compose logs -f api

# Database access
docker compose exec db psql -U postgres runtime_grid

# Stop services
docker compose down
```

---

## Performance Tips

1. **Use pagination:** `?offset=0&limit=50`
2. **Filter at source:** Query in SQL, not in JavaScript
3. **Cache scenarios:** Query by key rather than listing all
4. **Batch operations:** Use builder chains for multi-step sequences
5. **Monitor:** Use `benchmarks` workflow to measure

---

## Testing Patterns

### Testing Database Queries

```javascript
const result = await runtime.query('SELECT 1 as test');
assert(result.rows[0].test === 1);
```

### Testing API Endpoints

```javascript
const response = await fetch('http://localhost:3000/api/endpoint', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ data })
});
const json = await response.json();
assert(response.status === 201);
```

### Testing Workflows

```javascript
// Create workflow
const workflow = await runtime.createWorkflow(type, accountId, context);

// Create intent
const intent = await runtime.createIntent(
  workflow.id,
  senderId,
  intentType,
  payload
);

// Process
const result = await runtime.processIntent(intent);
assert(result.success);
```

---

## Documentation Template

When adding a new feature, create or update a doc file with:

```markdown
# Feature Name

Brief description (1-2 sentences).

## Purpose
- what problem this feature solves
- when to use it instead of adjacent features

## Main Flows
- request path
- execution path
- observer or output path

## API Or Runtime Surface

### Route Or Object Name

Describe:
- request shape or input contract
- important response fields or output artifacts
- access or policy requirements if any
- replay, metrics, or operational notes if relevant

## Example

```json
{
  "example": "replace with a real request or object shape"
}
```

## Validation

- unit, smoke, or browser tests that prove the feature
- any manual verification path operators should know about

## Performance

- State the performance expectation only when you can back it with a measured result or benchmark artifact.
- If you add a new surface, include practical load or throughput guidance in the relevant runtime or API doc instead of leaving placeholder targets.
```

---

## Getting Help

1. **Check existing docs:** All features are documented in `docs/`
2. **Search API reference:** `docs/API_REFERENCE.md`
3. **Review troubleshooting:** `docs/TROUBLESHOOTING.md`
4. **Check tests:** `scripts/api-smoke-test.js`
5. **Review source:** `packages/core/src/runtime.js`

---

## Architecture Review

Before major contributions, review:

1. **ADR-001:** Foundation and event sourcing
2. **ADR-002:** Artifacts pattern
3. **ADR-003:** Subscription modes
4. **ADR-005:** Builder and channel design

These establish patterns that new features should follow.

---

## Version Compatibility

- **PostgreSQL:** 16+
- **Node.js:** 20+
- **Express.js:** 4.18+

Breaking changes to contracts should increment WORKFLOW_TYPES, INTENT_TYPES, EVENT_TYPES version numbers.

---

## Credits

Contributors maintain system health and documentation thoroughness. Ensure your changes include:
- Type definitions
- Runtime implementation
- API endpoint(s)
- Tests (minimum 2: unit + integration)
- Documentation

Thank you for contributing to Runtime Grid.

---

**Last Updated:** April 4, 2026
**Maintained By:** Runtime Grid Team
