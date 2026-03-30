# 🛠️ DEVELOPMENT GUIDE

**Complete Guide to Developing Runtime Grid**

---

## Table of Contents

1. [Setup](#setup)
2. [Project Structure](#project-structure)
3. [Development Workflow](#development-workflow)
4. [Architecture Decisions](#architecture-decisions)
5. [Coding Standards](#coding-standards)
6. [Testing](#testing)
7. [Debugging](#debugging)
8. [Common Tasks](#common-tasks)
9. [Contributing](#contributing)

---

## Setup

### System Requirements

```
✓ Node.js 20+ LTS
✓ npm 10+
✓ PostgreSQL 16+
✓ Git
✓ Visual Studio Code (recommended)
```

### Initial Setup

```bash
# 1. Clone repository
git clone <repo-url>
cd runtime-grid

# 2. Install root dependencies
npm install

# 3. Install workspace dependencies
npm install --workspaces

# 4. Setup database
createdb runtime_grid
psql runtime_grid < infra/db/001_schema.sql
psql runtime_grid < infra/db/002_seed.sql

# 5. Create environment file
cp .env.example .env

# 6. Verify setup
npm test
```

### Database Setup

```bash
# Create database
createdb runtime_grid

# Apply schema
psql runtime_grid < infra/db/001_schema.sql

# Load seed data
psql runtime_grid < infra/db/002_seed.sql

# Connect and verify
psql runtime_grid
\dt  -- list tables
SELECT COUNT(*) FROM intents;  -- verify data
```

### Environment Variables

**File:** `.env`

```bash
# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/runtime_grid

# Server
NODE_ENV=development
PORT=3000
API_HOST=http://localhost:3000

# Logging
LOG_LEVEL=debug

# Workers
WORKER_POLL_MS=1000
WORKER_BATCH_SIZE=10

# Grid
GRID_ENCODING=base64
GRID_MAX_SIZE=1000
```

---

## Project Structure

### Workspaces

**Root:** `package.json` with workspace configuration

```
.
├── apps/                    # User-facing applications
│   ├── api/                # REST API server (Express)
│   ├── worker/             # Background job processor
│   ├── docs-site/          # Documentation portal
│   ├── bank-ops-web/       # Banking operations UI
│   ├── customer-web/       # Customer-facing UI
│   └── workflow-builder-web/ # Workflow designer UI
├── packages/               # Shared libraries
│   ├── contracts/          # Type definitions & interfaces
│   ├── core/               # Core runtime & database layer
│   ├── grid-engine/        # Grid processing engine
│   ├── observers/          # Event observers
│   ├── projector/          # Workflow projector
│   └── benchmark-kit/      # Performance benchmarking
├── infra/                  # Infrastructure & deployment
│   ├── docker-compose.yml  # Container orchestration
│   ├── db/                 # Database schemas
│   └── k8s/                # Kubernetes manifests
├── docs/                   # Architecture & decisions
```

### Key Files

| File | Purpose |
|------|---------|
| `package.json` | Root workspace configuration |
| `.env` | Environment variables (local) |
| `Dockerfile` | Container image definition |
| `docker-compose.yml` | Local development containers |
| `infra/db/001_schema.sql` | Database schema |
| `infra/db/002_seed.sql` | Sample data |

---

## Development Workflow

### Local Development Loop

```bash
# Terminal 1: Database
createdb runtime_grid
psql runtime_grid < infra/db/001_schema.sql

# Terminal 2: API
cd apps/api
npm install
npm run dev

# Terminal 3: Worker
cd apps/worker
npm install
npm run dev

# Terminal 4: Web UI (optional)
cd apps/docs-site
npm install
npm start

# Watch for changes: npm run watch (in each workspace)
```

### Git Workflow

```bash
# 1. Create feature branch
git checkout -b feature/intent-processor-v2

# 2. Make changes, commit
git add .
git commit -m "feat(processor): add enhanced intent matching"

# 3. Push to remote
git push origin feature/intent-processor-v2

# 4. Create pull request
# ... via GitHub UI

# 5. After approval, merge
git checkout main
git pull
git merge feature/intent-processor-v2
git push
```

### Code Review Checklist

**Before submitting PR:**
- [ ] Tests passing (`npm test`)
- [ ] Linting passes (`npm run lint`)
- [ ] No console errors
- [ ] Database migrations applied
- [ ] Documentation updated
- [ ] Commits have clear messages
- [ ] No secrets committed

---

## Architecture Decisions

See `docs/architecture/decisions/` for detailed ADRs:

- **ADR-001:** Foundation & technology stack
- **ADR-002:** Grid artifact encoding & storage
- **ADR-003:** Multi-subscription architecture
- **ADR-004:** Grid encoding format (base64/binary)
- **ADR-005:** Builder & channel separation

### Architecture Overview

```
┌─────────────────────────────────────────────────────┐
│                    Client Applications              │
│  (Banking, Customer, Workflow Builder UIs)         │
└────────────────┬────────────────────────────────────┘
                 │ HTTP/REST
                 ▼
┌─────────────────────────────────────────────────────┐
│                REST API Server                      │
│         (Express.js, apps/api/src/index.js)         │
└────────────────┬────────────────────────────────────┘
                 │ Query/Insert
                 ▼
┌─────────────────────────────────────────────────────┐
│           Core Runtime Engine                       │
│  (packages/core/src/runtime.js, processor.js)       │
└────┬─────────────────────────━━━────────────────────┘
     │ Process intents
     │ Update workflows
     │ Emit events
     ▼
┌─────────────────────────────────────────────────────┐
│         PostgreSQL Database                         │
│  (Workflows, Intents, Artifacts, Subscriptions)    │
└──────────────────────────────────────────────────────┘
     ▲
     │ Poll for work
     │
┌────┴──────────────────────────────────────────────────┐
│     Background Worker Pool                           │
│  (apps/worker/src/index.js)                         │
│  - Polls database for pending intents                │
│  - Executes grid operations                          │
│  - Updates workflow state                            │
└──────────────────────────────────────────────────────┘
```

### Key Concepts

#### Intent

A user action or system event that triggers workflow processing.

```javascript
{
  id: "intent_123",
  workflowId: "workflow_456",
  subscriptionId: "sub_789",
  type: "DEPOSIT",
  payload: { amount: 100, currency: "USD" },
  status: "PENDING",
  createdAt: "2024-01-15T10:30:00Z"
}
```

#### Workflow

A state machine that processes intents through defined steps.

```javascript
{
  id: "workflow_456",
  subscriptionId: "sub_789",
  name: "Payment Processing",
  currentStep: "VALIDATE",
  state: { balance: 500, pending: 100 },
  grid: "base64encodedgrid",
  status: "ACTIVE"
}
```

#### Grid

Encoded workflow topology and execution rules.

```
Grid Format (base64):
- Nodes: workflow steps
- Edges: transitions
- Rules: execution conditions
- Artifacts: data transformations
```

---

## Coding Standards

### JavaScript Style

```javascript
// ✓ Good
const processIntent = async (intent) => {
  const workflow = await db.getWorkflow(intent.workflowId);
  if (!workflow) {
    throw new Error(`Workflow not found: ${intent.workflowId}`);
  }
  
  const result = await executeWorkflow(workflow, intent);
  return result;
};

// ✗ Avoid
function processIntent(intent, cb) {
  db.getWorkflow(intent.workflowId, (err, workflow) => {
    if (err) cb(err);
    else cb(null, executeWorkflow(workflow, intent));
  });
}
```

### Naming Conventions

| Type | Convention | Example |
|------|-----------|---------|
| **Variables** | camelCase | `intentId`, `workflowState` |
| **Functions** | camelCase, verb prefix | `processIntent()`, `validatePayload()` |
| **Classes** | PascalCase | `WorkflowProcessor`, `IntentQueue` |
| **Constants** | UPPER_SNAKE_CASE | `MAX_GRID_SIZE`, `DB_TIMEOUT_MS` |
| **Files** | kebab-case | `intent-processor.js` |

### Database Queries

```javascript
// ✓ Use prepared statements
const intent = await db.query(
  'SELECT * FROM intents WHERE id = $1',
  [intentId]
);

// ✗ Avoid string interpolation (SQL injection risk)
const intent = await db.query(
  `SELECT * FROM intents WHERE id = '${intentId}'`
);
```

### Error Handling

```javascript
// ✓ Good
try {
  const workflow = await db.getWorkflow(id);
  if (!workflow) {
    throw new Error(`Workflow not found: ${id}`);
  }
  return workflow;
} catch (error) {
  logger.error('Failed to get workflow', { id, error });
  throw error;
}

// ✗ Avoid
try {
  return await db.getWorkflow(id);
} catch (e) {
  console.log(e);
}
```

### Comments

```javascript
// ✓ Explain WHY, not WHAT
// Grid nodes are processed in reverse order to handle
// dependencies correctly when multiple operations modify state
const nodes = grid.nodes.reverse();

// ✗ State the obvious
// Get the nodes from the grid
const nodes = grid.nodes;
```

---

## Testing

### Unit Tests

```bash
# Run all tests
npm test

# Run specific test file
npm test -- intent-processor.test.js

# Run with coverage
npm test -- --coverage

# Watch mode
npm test -- --watch
```

### Test Structure

```javascript
describe('ProcessIntent', () => {
  beforeEach(() => {
    // Setup
  });

  afterEach(() => {
    // Cleanup
  });

  test('should process valid intent', async () => {
    // Arrange
    const intent = createMockIntent();
    
    // Act
    const result = await processIntent(intent);
    
    // Assert
    expect(result.status).toBe('COMPLETED');
  });

  test('should handle missing workflow', async () => {
    // Arrange
    const intent = createMockIntent({ workflowId: 'nonexistent' });
    
    // Act & Assert
    await expect(processIntent(intent)).rejects.toThrow();
  });
});
```

### Database Tests

```javascript
beforeEach(async () => {
  // Setup test database
  await db.query('DELETE FROM intents');
  await db.query('DELETE FROM workflows');
});

test('should store intent', async () => {
  const intent = { workflowId: '123', type: 'TEST' };
  const stored = await db.storeIntent(intent);
  expect(stored.id).toBeDefined();
});
```

### Integration Tests

```bash
# Run with real database
DATABASE_URL=postgresql://... npm run test:integration

# With Docker containers
docker compose -f docker-compose.test.yml up -d
npm run test:integration
docker compose -f docker-compose.test.yml down
```

---

## Debugging

### Logging

```javascript
// Use logger with context
logger.info('Intent received', { intentId, workflowId });
logger.warn('Workflow not found', { workflowId });
logger.error('Processing failed', { intentId, error: err.message });
logger.debug('Grid encoding', { grid: grid.substring(0, 50) });
```

### Debug Mode

```bash
# Run with debugging enabled
NODE_ENV=development DEBUG=runtime-grid:* npm run dev

# Node inspector (Chrome DevTools)
node --inspect-brk apps/api/src/index.js
# Open chrome://inspect

# VS Code debugging
# .vscode/launch.json:
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "API",
      "cwd": "${workspaceFolder}/apps/api",
      "program": "${workspaceFolder}/apps/api/src/index.js",
      "restart": true,
      "console": "integratedTerminal"
    }
  ]
}
```

### Common Issues

#### Database Connection Error

```bash
# 1. Check if PostgreSQL is running
psql --version
psql postgres -c "SELECT 1"

# 2. Verify DATABASE_URL
echo $DATABASE_URL

# 3. Check connection
psql $DATABASE_URL -c "SELECT COUNT(*) FROM workflows;"
```

#### Memory Leaks

```bash
# Monitor memory usage
node --expose-gc apps/worker/src/index.js

# Generate heap snapshots
# In code:
const heapdump = require('heapdump');
setTimeout(() => heapdump.writeSnapshot(), 60000);
```

#### Slow Queries

```sql
-- Enable query logging
SET log_statement TO 'all';

-- Find slow queries
SELECT * FROM pg_stat_statements 
ORDER BY mean_exec_time DESC LIMIT 10;

-- Analyze query plan
EXPLAIN ANALYZE SELECT * FROM intents WHERE status = 'PENDING';
```

---

## Common Tasks

### Add a New Intent Type

1. **Update contracts**
   ```typescript
   // packages/contracts/src/index.ts
   export type IntentType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER' | 'NEW_TYPE';
   ```

2. **Update processor**
   ```javascript
   // packages/core/src/processor.js
   const handlers = {
     DEPOSIT: handleDeposit,
     WITHDRAWAL: handleWithdrawal,
     TRANSFER: handleTransfer,
     NEW_TYPE: handleNewType
   };
   ```

3. **Add test**
   ```javascript
   // test/processor.test.js
   test('should process NEW_TYPE intent', async () => {
     const intent = createMockIntent({ type: 'NEW_TYPE' });
     const result = await processor.process(intent);
     expect(result.success).toBe(true);
   });
   ```

### Add a Database Migration

1. **Create migration file**
   ```bash
   cat > infra/db/003_migration.sql << EOF
   -- Migration description
   ALTER TABLE workflows ADD COLUMN new_field VARCHAR(100);
   EOF
   ```

2. **Apply migration**
   ```bash
   psql runtime_grid < infra/db/003_migration.sql
   ```

3. **Test migration**
   ```bash
   psql runtime_grid -c "\d workflows"
   ```

### Add a New API Endpoint

1. **Define route**
   ```javascript
   // apps/api/src/index.js
   app.post('/api/intents', async (req, res) => {
     const intent = req.body;
     const result = await processIntent(intent);
     res.json(result);
   });
   ```

2. **Add test**
   ```javascript
   test('POST /api/intents', async () => {
     const res = await request(app)
       .post('/api/intents')
       .send({ type: 'DEPOSIT', amount: 100 });
     expect(res.status).toBe(200);
   });
   ```

### Performance Profiling

```javascript
// Measure function execution time
const start = Date.now();
const result = await heavyOperation();
console.log(`Took ${Date.now() - start}ms`);

// Using console.time
console.time('operation');
// ... code to measure
console.timeEnd('operation');

// Using performance API
import { performance } from 'perf_hooks';
const start = performance.now();
// ... code
console.log(`Duration: ${performance.now() - start}ms`);
```

---

## Contributing

### Pull Request Process

1. Create feature branch: `git checkout -b feature/description`
2. Make changes and commit with clear messages
3. Write tests for new functionality
4. Run: `npm test`, `npm run lint`
5. Push: `git push origin feature/description`
6. Create pull request via GitHub UI
7. Address review feedback
8. Merge after approval

### Commit Message Format

```
type(scope): subject

body

footer
```

**Types:** feat, fix, refactor, test, docs, chore

**Example:**
```
feat(processor): add intent validation

- Added schema validation for intent payload
- Added test coverage for edge cases
- Updated documentation

Closes #123
```

### Code Review Guidelines

- [ ] Tests pass
- [ ] Code follows standards
- [ ] No console errors
- [ ] Documentation updated
- [ ] No security issues
- [ ] PR description clear

---

## Resources

- [Node.js Documentation](https://nodejs.org/docs/)
- [Express.js Guide](https://expressjs.com/)
- [PostgreSQL Documentation](https://www.postgresql.org/docs/)
- [Jest Testing Framework](https://jestjs.io/)
- Architecture Decisions: `docs/architecture/decisions/`

