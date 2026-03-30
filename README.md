# Runtime Grid Real Demo — Complete System

A production-ready, event-sourced semantic runtime with AI learning, codebase analysis, and advanced workflow orchestration:

**Core Infrastructure:**
- PostgreSQL 16 event-sourced workflows with JSONB context storage
- Intent-based orchestration with claim-based concurrency
- Customer + bank ops frontends on separate ports
- Worker loop for async intent processing and schedule activation
- Real-time SSE updates with 7 subscription modes
- Grid dictionary engine with reversible encode/decode compression
- Runnable transaction benchmark harness
- Architecture decisions documented as ADRs

**Advanced Features:**
- **AI Scenarios** - Store instructions, expertise profiles, and learning data by unique key
- **Code Analysis** - Analyze single files and full codebases with auto-extracted metadata
- **Builder Transforms** - 4 advanced step types (db.read, math, conditional, regex) with context carrying
- **GitHub Integration** - Ingest repository metadata for context-aware workflows
- **Channel Demo** - Multi-subscriber scoped projections (raw, customer, ops, audit)
- **20+ Smoke Tests** - Comprehensive test suite covering all features

## Apps & Ports

| App | Port | Purpose |
|-----|------|---------|
| API | 3000 | REST endpoints for all features |
| Customer | 3001 | Customer-facing transaction UI |
| Bank Ops | 3002 | Bank operations dashboard |
| Docs Site | 3003 | Feature hub + builder UI + demos |
| Builder | 3004 | Workflow builder interface |

## Quick Start with Docker

```bash
cd infra
docker compose up --build         # First time
docker compose up -d              # Subsequent runs
sleep 10                          # Wait for DB to initialize
node ../scripts/api-smoke-test.js # Verify all 20 tests pass
```

## Feature Documentation

| Feature | Docs | API Endpoints |
|---------|------|---------------|
| **Builder Transforms** | [BUILDER_TRANSFORMS.md](docs/BUILDER_TRANSFORMS.md) | `POST /api/builder/run`, `GET /api/builder/templates` |
| **AI Scenarios** | [AI_SCENARIOS.md](docs/AI_SCENARIOS.md) | `POST /api/scenarios/store`, `GET /api/scenarios/:key` |
| **Codebase Analysis** | [CODEBASE_ANALYSIS.md](docs/CODEBASE_ANALYSIS.md) | `POST /api/codebase/analyze`, `GET /api/codebase/:projectId/:fileId` |
| **Channel Demo** | [ADR-005](docs/architecture/decisions/ADR-005-builder-and-channel.md) | `GET /api/events/stream` with subscription modes |
| **Grid Encoding** | [ADR-004](docs/architecture/decisions/ADR-004-grid-encoding.md) | `POST /api/grid/encode`, `POST /api/grid/decode` |
| **Architecture** | [ADRs](docs/architecture/decisions/) | Design decisions + foundations |

## Core API

### Workflows & Transactions

```bash
# Create transaction workflow
POST /api/transactions
Body: { accountId, amount, merchant, scenario }

# Query any workflow
GET /api/workflows/:id

# Stream real-time events
GET /api/events/stream?subscriptionType=firehose
```

### Builder Chains (Context-Carrying Transforms)

```bash
# Run workflow chain with transforms
POST /api/builder/run
Body: { 
  name: 'my-chain',
  input: 'value',
  steps: [
    { type: 'db.read', query: '...', outputKey: 'stats' },
    { type: 'transform.conditional', condition: 'stats.total > 5', ... },
    { type: 'transform.math', expression: '...', outputKey: 'result' },
    { type: 'file.write', content: '...', filename: 'output.txt' }
  ]
}

# Get available templates
GET /api/builder/templates

# Check workflow status
GET /api/builder/workflows/:id
```

### AI Scenarios (Store & Query by Key)

```bash
# Store scenario with instructions
POST /api/scenarios/store
Body: { 
  scenarioKey: 'code-reviewer-assistant',
  type: 'ai_assistant',
  context: { expertise: [...], role: '...' },
  instructions: '...'
}

# Query scenario by key (ID-to-ID pattern)
GET /api/scenarios/:scenarioKey
```

### Codebase Analysis (Full Directories)

```bash
# Analyze entire codebase
POST /api/codebase/analyze
Body: {
  projectId: 'my-project',
  projectName: 'My Project',
  files: [{ path: '...', content: '...' }, ...],
  metadata: { language: '...', framework: '...' }
}

# Query codebase by projectId
GET /api/codebase/:projectId

# Query specific file (ID-to-ID pattern)
GET /api/codebase/:projectId/:fileId
```

### Grid Encoding/Compression

```bash
# Encode text to compressed tokens
POST /api/grid/encode
Body: { text: 'hello world' }
Response: { tokens: [...], compressed: [...] }

# Decode tokens back to text
POST /api/grid/decode
Body: { compressed: [...] }
Response: { text: 'hello world' }
```

### Benchmarking

```bash
# Launch benchmark run
POST /api/benchmarks/transaction
Body: { count: 100, scenarios: ['normal'], timeoutMs: 60000 }

# Get benchmark results
GET /api/benchmarks/:id
Response: { status: 'completed', results: {...} }
```

## Subscription Types for SSE

Stream events with different filters:

| Type | Description | Example |
|------|-------------|---------|
| `firehose` | All runtime events | `?subscriptionType=firehose` |
| `workflow` | Single workflow | `?subscriptionType=workflow&workflowId=UUID` |
| `event_type` | Specific event types | `?subscriptionType=event_type&types=head.updated,note.added` |
| `schedules` | Schedule-related events | `?subscriptionType=schedules` |
| `artifacts` | Artifact/head updates | `?subscriptionType=artifacts` |
| `benchmarks` | Benchmark completions | `?subscriptionType=benchmarks` |
| `workflow_view` | Scoped projections | `?subscriptionType=workflow_view&view=customer&workflowId=UUID` |

## Testing

Run comprehensive test suite:

```bash
# Run all 20 smoke tests
node scripts/api-smoke-test.js

# Test output includes:
# 1-7: Core infrastructure (health, accounts, grid, benchmarks, transactions, templates)
# 8-13: Builder transforms (db.read, math, conditional, regex, file write, channel)
# 14-17: AI scenarios (store, query, code analysis, GitHub repos)
# 18-20: Codebase analysis (analyze, query by ID, query by ID/ID pattern)
```

All tests automated and reproducible in CI/CD.

## Architecture Patterns

### Event Sourcing
- All state changes stored as immutable events
- Workflows store full context in JSONB for fast queries
- Artifacts for versioned snapshots
- Heads for state progression

### Intent-Based Orchestration
- Operations create intents (pending, claimed, done)
- Worker loop claims and processes intents
- Claim-based concurrency prevents duplicates
- Schedule support for delayed/recurring work

### ID-to-ID Hierarchical Linking
- **Scenarios**: `/api/scenarios/:scenarioKey`
- **Codebases**: `/api/codebase/:projectId`, `/api/codebase/:projectId/:fileId`
- **Workflows**: `/api/workflows/:workflowId`
- Enables context lookups and nested data queries

### Context Carrying Workflows
- Each step outputs to configurable keys
- Subsequent steps reference prior outputs
- Math/conditional expressions have full variable access
- Builder chains maintain execution timeline

## Pre-Seeded Data

System ships with demo data:

**AI Scenarios (8):**
- 5 AI assistants (code-reviewer, implementation-guide, REST API design, etc.)
- 3 GitHub repos (runtime-grid-core, contracts, engine)

**Codebases (3):**
- express-api-demo (3 files)
- pg-utils-lib (3 files)
- workflow-builder-sdk (4 files)

**Accounts & Transactions:**
- 3 demo accounts
- Auto-generated transaction histories
- Benchmark scenarios

## Project Structure

```
apps/               # Frontend + API
  api/              # Express.js REST server
  customer-web/     # Customer UI (port 3001)
  bank-ops-web/     # Bank ops UI (port 3002)
  docs-site/        # Feature hub (port 3003)
  workflow-builder/ # Builder UI (port 3004)
packages/           # Shared libraries
  core/             # RuntimeStore (workflows, intents, events)
  contracts/        # Constants, types, schemas
  grid-engine/      # Grid encoding/decoding
  observers/        # SSE subscribers
infra/              # Docker Compose setup
docs/               # Feature documentation + ADRs
scripts/            # Seeding + testing
```

## Development

### Add a Builder Transform
See [BUILDER_TRANSFORMS.md](docs/BUILDER_TRANSFORMS.md#adding-custom-transforms)

### Add an AI Scenario
See [AI_SCENARIOS.md](docs/AI_SCENARIOS.md#adding-new-scenarios)

### Analyze a Codebase
See [CODEBASE_ANALYSIS.md](docs/CODEBASE_ANALYSIS.md#codebase-analysis-api)

### Architecture Decisions
See [ADRs](docs/architecture/decisions/) for design rationale

## Key Achievements

✅ **20+ Passing Tests** - Full feature coverage  
✅ **Event-Sourced State** - Immutable, auditable workflows  
✅ **Context Queries** - ID-to-ID hierarchical pattern for scenarios/codebases  
✅ **Real-Time Streaming** - Multi-mode SSE subscriptions  
✅ **Zero Migration Scripts** - PostgreSQL schema reused across features  
✅ **Intent Orchestration** - Claim-based concurrency for safe async work  
✅ **Full Documentation** - API guides, architecture decisions, examples
