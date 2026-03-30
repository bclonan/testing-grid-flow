# Quick Reference

Runtime Grid API cheat sheet for common operations.

## Start System

```bash
# Terminal 1: Start containers
docker compose up -d

# Terminal 2: Run tests
node scripts/api-smoke-test.js

# Terminal 3: View logs
docker compose logs -f api
```

**Services:**
- API: http://localhost:3000
- Database: localhost:5432 (postgres / password)
- Docs: Browse `docs/` folder

---

## Health Check

```bash
curl http://localhost:3000/health
# Response: { "status": "ok", "timestamp": "...", "test_count": 20 }
```

---

## Workflows

### Create Workflow
```bash
curl -X POST http://localhost:3000/api/workflows \
  -H "Content-Type: application/json" \
  -d '{
    "type": "transaction_approval",
    "accountId": "acc-123",
    "context": { "amount": 100, "currency": "USD" }
  }'
# Returns: { "id": "wf-...", "status": "active", ... }
```

### Get Workflow
```bash
curl http://localhost:3000/api/workflows/wf-123
# Returns: Workflow details with context
```

### List Workflows
```bash
curl "http://localhost:3000/api/workflows?status=active&limit=10"
# Returns: Array of workflows
```

---

## Builder Chains

### Available Transform Types

| Type | Use |
|------|-----|
| `transform.math` | `{ "op": "add", "a": 5, "b": 3 }` |
| `transform.conditional` | Branch based on condition |
| `transform.regex` | Extract/replace with regex |
| `db.read` | Query database |
| `file.write_text` | Write to file |
| `transform.template` | Variable substitution |

### Run Chain
```bash
curl -X POST http://localhost:3000/api/builder/run \
  -H "Content-Type: application/json" \
  -d '{
    "name": "example-chain",
    "steps": [
      {
        "type": "transform.math",
        "op": "add",
        "a": 10,
        "b": 5,
        "outputKey": "sum"
      },
      {
        "type": "transform.conditional",
        "condition": "sum > 12",
        "ifTrue": "Large",
        "ifFalse": "Small",
        "outputKey": "size"
      }
    ]
  }'
```

### Get Templates
```bash
curl http://localhost:3000/api/builder/templates
# Returns: Array of example chains
```

---

## Scenarios (AI Context)

### Store Scenario
```bash
curl -X POST http://localhost:3000/api/scenarios/store \
  -H "Content-Type: application/json" \
  -d '{
    "scenarioKey": "my-reviewer",
    "type": "ai_assistant",
    "context": { "expertise": ["Node.js", "AWS"] },
    "instructions": "Review for security issues"
  }'
```

### Retrieve Scenario
```bash
curl http://localhost:3000/api/scenarios/my-reviewer
# Returns: Scenario with all context
```

### Query Available Scenarios
```bash
curl http://localhost:3000/api/scenarios
# Returns: List of all stored scenarios
```

---

## Codebase Analysis

### Analyze Codebase
```bash
curl -X POST http://localhost:3000/api/codebase/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "projectId": "my-app",
    "projectName": "My Application",
    "files": [
      {
        "path": "src/index.js",
        "content": "const x = 1; function foo() { return x; }"
      },
      {
        "path": "src/db.js",
        "content": "const db = require(\"pg\"); ..."
      }
    ]
  }'
```

### Query Project
```bash
curl http://localhost:3000/api/codebase/my-app
# Returns: Project summary with all files
```

### Query Specific File
```bash
curl http://localhost:3000/api/codebase/my-app/file-0
# Returns: Detailed file analysis with extracted functions
```

---

## Events & Subscriptions

### Subscribe to Events (Server-Sent Events)
```bash
# All events
curl http://localhost:3000/api/events/stream?subscriptionType=firehose

# Specific workflow
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow&workflowId=wf-123"

# By event type
curl "http://localhost:3000/api/events/stream?subscriptionType=event_type&eventType=transaction_created"
```

**Subscription Types:**
- `firehose` - All events
- `workflow` - Single workflow (requires `workflowId`)
- `event_type` - By event type (requires `eventType`)
- `schedules` - Scheduled jobs only
- `artifacts` - Versioned snapshots
- `benchmarks` - Performance metrics
- `workflow_view` - Complete workflow state

---

## Transactions

### Create Transaction
```bash
curl -X POST http://localhost:3000/api/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "accountId": "acc-123",
    "amount": 100,
    "currency": "USD",
    "description": "Payment",
    "approvalRequired": true
  }'
```

### List Transactions
```bash
curl "http://localhost:3000/api/transactions?accountId=acc-123&limit=50"
```

### Get Transaction
```bash
curl http://localhost:3000/api/transactions/tx-123
```

---

## Accounts

### List Accounts
```bash
curl http://localhost:3000/api/accounts
# Returns: All accounts
```

### Create Account
```bash
curl -X POST http://localhost:3000/api/accounts \
  -H "Content-Type: application/json" \
  -d '{
    "name": "ACME Corp",
    "email": "admin@acme.com",
    "type": "business"
  }'
```

---

## Grid Encoding (Data Compression)

### Encode
```bash
curl -X POST http://localhost:3000/api/grid/encode \
  -H "Content-Type: application/json" \
  -d '{
    "text": "AAABBBCCCDDDEEE",
    "dictionary": ["A", "B", "C", "D", "E"]
  }'
# Returns: Compressed format
```

### Decode
```bash
curl -X POST http://localhost:3000/api/grid/decode \
  -H "Content-Type: application/json" \
  -d '{
    "encoded": "...",
    "dictionary": ["A", "B", "C", "D", "E"]
  }'
```

---

## Benchmarks

### Create Benchmark
```bash
curl -X POST http://localhost:3000/api/benchmarks \
  -H "Content-Type: application/json" \
  -d '{
    "name": "API Response Time",
    "metric": "latency_ms",
    "value": 145,
    "tags": ["api", "production"]
  }'
```

### Get Results
```bash
curl "http://localhost:3000/api/benchmarks?metric=latency_ms&limit=100"
```

---

## Errors

| Code | Meaning |
|------|---------|
| 200 | Success |
| 201 | Created |
| 400 | Bad request (check your JSON) |
| 404 | Not found (check ID) |
| 500 | Server error (check logs) |

### Common Error Responses

```javascript
// Bad request (missing fields)
{ "error": "Missing required fields: accountId" }

// Not found
{ "error": "Workflow not found: wf-xyz" }

// Server error
{ "error": "Database connection failed" }
```

---

## Database Queries

```bash
# Connect to database
docker compose exec db psql -U postgres runtime_grid

# Inside psql:
\dt                              # List tables
SELECT COUNT(*) FROM workflows;  # Count workflows
SELECT * FROM workflows LIMIT 5; # View workflows
SELECT * FROM intents WHERE status='pending'; # Pending work
```

---

## Testing All Features

```bash
# Run comprehensive test suite
node scripts/api-smoke-test.js

# Expected output:
# ✓ Test 1: Health check
# ✓ Test 2: Account enumeration
# ... (18 more tests) ...
# ✓ Test 20: Query file by projectId/fileId
# All 20 tests passed!
```

---

## Debugging

### View API Logs
```bash
docker compose logs -f api
```

### View Database Logs
```bash
docker compose logs -f db
```

### Check Container Status
```bash
docker compose ps
# Should show: web/api/worker/db all "Up"
```

### Reset System
```bash
docker compose down -v  # Remove volumes
docker compose up -d     # Fresh start
```

---

## Common Operations

### Copy cURL command from tests
```bash
# Open scripts/api-smoke-test.js
# Find test number you're interested in
# Copy the curl command from the console.log
```

### Test custom workflow
```bash
# Using test-flow pattern in api-smoke-test.js
const result = await post('/api/workflows', {
  type: 'my_type',
  accountId: 'test-account-123',
  context: { key: 'value' }
});
```

### Monitor in real-time
```bash
# Terminal 1: Follow API logs
docker compose logs -f api

# Terminal 2: Make API calls
curl http://localhost:3000/api/workflows

# Terminal 3: Subscribe to events
curl "http://localhost:3000/api/events/stream?subscriptionType=firehose"
```

---

## Performance Limits

- **Max request size:** ~1MB JSON
- **Max query results:** 1000 items (use pagination)
- **Max builder chain:** 50 steps
- **Max codebase:** 1000 files
- **Event retention:** ~1GB (configurable)

---

## Pre-Seeded Data

**Scenarios:** code-reviewer-assistant, implementation-guide, database-schema-guide, rest-api-design, etc.

**Codebases:** express-api-demo, pg-utils-lib, workflow-builder-sdk

**Accounts:** test-account-123 (created by tests)

---

## File Structure

```
Root: Full system setup
├── apps/api              # HTTP endpoints
├── packages/core         # Business logic
├── scripts/              # Tests and utilities
├── docs/                 # All documentation
├── infra/               # Docker setup
└── CONTRIBUTING.md      # Extend the system
```

---

## Next Steps

1. **Read:** [`docs/GETTING_STARTED.md`](docs/GETTING_STARTED.md) for integration patterns
2. **Explore:** [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md) for all endpoints
3. **Extend:** [`CONTRIBUTING.md`](CONTRIBUTING.md) to add new features
4. **Troubleshoot:** [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) when stuck

---

## Quick Links

- 📖 [Full Documentation](docs/README.md)
- 🚀 [Getting Started](docs/GETTING_STARTED.md)
- 📚 [API Reference](docs/API_REFERENCE.md)
- 🔧 [Troubleshooting](docs/TROUBLESHOOTING.md)
- 💭 [Builder Transforms](docs/BUILDER_TRANSFORMS.md)
- 🤖 [AI Scenarios](docs/AI_SCENARIOS.md)
- 💾 [Codebase Analysis](docs/CODEBASE_ANALYSIS.md)
- 🏗️ [Architecture Decisions](docs/architecture/decisions/)
- 🤝 [Contributing](CONTRIBUTING.md)

---

**Last Updated:** March 29, 2026

**Tip:** Save this file locally for offline reference!
