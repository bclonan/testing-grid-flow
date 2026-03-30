# Documentation Index

Complete guide to all Runtime Grid documentation and getting started resources.

## Quick Links

| Need | Link |
|------|------|
| **First time setup** | [Getting Started](#getting-started) |
| **Run all tests** | `node scripts/api-smoke-test.js` |
| **API endpoints** | [API Reference](#api-reference) |
| **Frontend connector package** | [Frontend Connectors And Plugins](#frontend-connectors-and-plugins) |
| **Builder transforms** | [Builder Transforms](#builder-transforms) |
| **AI scenarios** | [AI Scenarios](#ai-scenarios) |
| **Codebase analysis** | [Codebase Analysis](#codebase-analysis) |
| **Troubleshooting** | [Troubleshooting](#troubleshooting) |
| **Architecture decisions** | [ADRs](#architecture-decisions) |

---

## Getting Started

**File:** [`GETTING_STARTED.md`](GETTING_STARTED.md)

Everything you need to start building with Runtime Grid:
- Feature overview with integration patterns
- 6 common workflow patterns with code examples
- Step-by-step integration guides
- Multi-level monitoring and real-time subscriptions
- Performance characteristics
- Error handling strategies
- Best practices and next steps

**Read this first if you're:**
- New to Runtime Grid
- Building multi-feature workflows
- Integrating components together

---

## API Reference

**File:** [`API_REFERENCE.md`](API_REFERENCE.md)

Complete endpoint documentation organized by feature:
- Workflows and transactions
- Builder chains and templates
- AI scenarios and context storage
- Codebase analysis with ID-to-ID linking
- GitHub repository integration
- Grid encoding/compression
- Benchmarking and performance testing
- Real-time event streaming with SSE
- Error responses and rate limiting

**Read this for:**
- Every endpoint and its parameters
- Request/response examples
- Status codes and error handling
- Pagination, sorting, filtering

---

## Frontend Connectors And Plugins

**File:** [`FRONTEND_CONNECTORS_AND_PLUGIN.md`](FRONTEND_CONNECTORS_AND_PLUGIN.md)

Frontend-facing integration guide for the connector package:
- Session-scoped store for workflow IDs, nested IDs, refs, and hashes
- Relative route helpers for `/:id/:id` paths
- Scoped SSE subscription helpers
- Plugin hooks for request, response, event, and store interception
- Examples for customer, ops, and builder-style frontends
- Guidance on what belongs in local session state versus durable workflow context

**Read this for:**
- Building frontend apps on top of Runtime Grid
- Managing per-session scoped IDs and refs
- Reusing a connector package instead of hand-rolled fetch/SSE code
- Extending the client cleanly with plugins

---

## Core System Documentation

### 📊 Data Models Reference

**File:** [`DATA_MODELS.md`](./DATA_MODELS.md)

Comprehensive database schema documentation:
- **14 core tables** with complete field descriptions
- **Data relationships and entity diagrams**
- **JSONB flexible storage patterns**
- Quick reference queries for common operations
- Event log architecture (immutable, ordered source of truth)

**Read this for:**
- Understanding database structure
- Writing efficient queries
- Understanding table relationships
- Quick lookup of field meanings

---

### 🎁 Artifacts Guide

**File:** [`ARTIFACTS_GUIDE.md`](./ARTIFACTS_GUIDE.md)

Learn how artifacts bridge backend and frontend:
- **7 artifact types** (state_summary, ui_state, decision_tree, audit_trail, performance_metrics, overlays, custom)
- **How artifacts are generated** from workflow state
- **Frontend consumption patterns** with React examples
- **Caching and versioning** strategies
- **Best practices** for artifact design

**Read this for:**
- Building frontend UIs that consume artifacts
- Creating new artifact types
- Understanding state immutability patterns
- Type-safe UI state management

---

### 📡 Events & Scenarios Guide

**File:** [`EVENTS_SCENARIOS.md`](./EVENTS_SCENARIOS.md)

Master the event architecture and workflow patterns:
- **Complete event type reference** (25+ event types)
- **4 detailed workflow scenarios** (approval, rejection with retry, escalation, time-based)
- **State transition diagrams**
- **Event patterns and correlation**
- **Error event handling**

**Read this for:**
- Understanding event sourcing
- Designing workflow scenarios
- Handling multi-path workflows
- Building audit trails

---

### 🔔 Subscriptions Guide

**File:** [`SUBSCRIPTIONS_GUIDE.md`](./SUBSCRIPTIONS_GUIDE.md)

Real-time event streaming and filtering:
- **6 subscription types** (workflow, event type, scoped, user/actor, time-based, temporal)
- **How subscriptions work** (SSE, WebSocket, polling)
- **Event filtering and complex filters**
- **Reconnection and reliability patterns**
- **Performance optimization** tips
- **Code examples** (React components, WebSocket, etc.)

**Read this for:**
- Implementing real-time updates
- Choosing delivery mechanisms (SSE vs WebSocket)
- Handling disconnections gracefully
- High-performance event processing

---

### ⚙️ Creating Custom Actions

**File:** [`CREATING_ACTIONS.md`](./CREATING_ACTIONS.md)

Build custom workflow actions:
- **Action architecture** and registry system
- **3 built-in actions** (approve, reject, escalate)
- **Custom action creation** (payment processing, notifications, reports)
- **Action lifecycle** and state transitions
- **Comprehensive error handling**
- **Unit and integration tests**

**Read this for:**
- Extending workflow capabilities
- Building domain-specific actions
- Error handling in actions
- Testing custom code

---

### 👥 Scoped Sessions Guide

**File:** [`SCOPED_SESSIONS.md`](./SCOPED_SESSIONS.md)

Multi-user workflow session management:
- **Session architecture** and components
- **4 session scopes** (user, workflow, team, device)
- **Context isolation** between users
- **User state management** (form state, selections)
- **Multi-user concurrent access** patterns
- **Presence tracking** for awareness
- **Complete lifecycle** management

**Read this for:**
- Managing multiple users on same workflow
- Implementing collaborative features
- Handling session timeouts
- Building presence indicators

---

### 🏗️ Architecture Diagrams

**File:** [`ARCHITECTURE_DIAGRAMS.md`](./ARCHITECTURE_DIAGRAMS.md)

Visual system architecture using Mermaid diagrams:
- **System architecture** (clients, API, runtime, storage)
- **Workflow state machine**
- **Intent to HEAD transition** flow
- **Event flow architecture**
- **HEAD DAG** (commit-like state chain)
- **Artifact generation pipeline**
- **Subscription and event delivery**
- **Multi-user session isolation**
- **Error recovery flow**
- **Grid system architecture**

**Read this for:**
- Understanding system design
- Data flow between components
- State transition patterns
- Error handling flows

---

### ⚠️ Deprecations & Migration Guide

**File:** [`DEPRECATIONS.md`](./DEPRECATIONS.md)

Track deprecated features and areas needing updates:
- **Deprecated tables** (patch_bundles, exploratory grid tables)
- **Deprecated patterns** (direct grid encoding, polling)
- **Areas requiring updates** (sessions, actions, grid system, metrics)
- **Migration guides** with step-by-step instructions
- **Timeline** for removal/implementation
- **Removal checklist** before deprecation

**Read this for:**
- Avoiding deprecated patterns
- Planning migrations
- Understanding future direction
- Contributing to improvements

---

## Feature Documentation

### Builder Transforms

**File:** [`BUILDER_TRANSFORMS.md`](BUILDER_TRANSFORMS.md)

Advanced data transformation and workflow chaining:
- **db.read** - Database queries with context carry
- **transform.math** - Mathematical expressions with variables
- **transform.conditional** - Branching logic with context
- **transform.regex** - Pattern extraction and replacement
- **transform.template** - Variable interpolation
- **file.write_text** - Persist data to files

Features:
- Context carrying between steps
- Variable naming and access patterns
- Pre-built templates (7 examples)
- Error handling strategies
- Full usage examples

**Use when:**
- Building multi-step workflows
- Combining data from different sources
- Making decisions based on context
- Transforming and extracting data

---

### AI Scenarios

**File:** [`AI_SCENARIOS.md`](AI_SCENARIOS.md)

Store, retrieve, and learn from AI assistant scenarios:
- Store instructions and expertise profiles
- Query by unique key (`:scenarioKey`)
- Code analysis workflows
- GitHub repository learning
- Intent-based orchestration
- Pre-seeded scenarios (code reviewer, REST API design, etc.)

**Use when:**
- Building AI-guided workflows
- Storing expertise/instructions
- Context-aware decision making
- Multi-agent scenarios

---

### Codebase Analysis

**File:** [`CODEBASE_ANALYSIS.md`](CODEBASE_ANALYSIS.md)

Analyze complete project directories with hierarchical linking:
- Full codebase analysis (multiple files)
- ID-to-ID hierarchical pattern: `/api/codebase/{projectId}/{fileId}`
- Per-file metadata extraction
- Project-level summaries
- Supported languages (JS/TS, Python, SQL, Java, C#, Go, Ruby, PHP)
- Pre-seeded codebases (3 examples)

**Use when:**
- Analyzing full projects
- Extracting code metrics
- Making routing decisions based on complexity
- Learning from project structure

---

### Scenario Implementation

**File:** [`SCENARIO_IMPLEMENTATION.md`](SCENARIO_IMPLEMENTATION.md)

Implementation details and architecture overview:
- New workflow types (4)
- New intent types (6)
- New event types (3)
- Runtime methods added
- API endpoints
- Seeding scripts
- Integration examples

**Use when:**
- Understanding system internals
- Contributing to the codebase
- Extending scenario functionality

---

## Integration Guide

**File:** [`GETTING_STARTED.md`](GETTING_STARTED.md#integration-patterns)

Six complete integration patterns with code:
1. **Scenario-Driven Workflow** - Use stored scenarios to guide decisions
2. **Full Codebase Analysis** - Analyze and route by complexity
3. **Context-Rich Code Review** - Review using scenario + codebase
4. **Multi-Step Data Pipeline** - Query, transform, analyze, report
5. **Scenario Learning** - Update scenarios from analysis
6. **Real-Time Multi-Subscriber** - Different views for different stakeholders

Each includes:
- Complete working code
- Step-by-step flow diagram
- API calls
- Response examples

---

## Architecture Decisions

**Directory:** `architecture/decisions/`

### ADR-001: Foundation
PostgreSQL event-sourcing with JSONB context storage.

### ADR-002: Artifacts  
Immutable snapshots for UI boundaries.

### ADR-003: Subscriptions
7-mode SSE for flexible event filtering.

### ADR-004: Grid Encoding
Dictionary-based reversible text compression.

### ADR-005: Builder & Channel
Multi-subscriber scoped projections.

**Read these to understand:**
- Why each technology was chosen
- Trade-offs considered
- Alternative approaches evaluated

---

## Troubleshooting

**File:** [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md)

Solutions for common problems:

**Container & Docker:**
- Container won't start
- Port conflicts
- Database connection failures

**API Issues:**
- Empty responses
- Builder workflow stuck
- Scenario retrieval failures
- Codebase analysis issues

**Performance:**
- High CPU/memory usage
- Slow API responses
- Database optimization

**Testing:**
- Intermittent test failures
- Test-specific issues

**Development:**
- VS Code debugging setup
- Adding custom step types
- Adding new endpoints

**Database:**
- Connection pool management
- Disk space issues
- Schema changes

**Getting Help:**
- Log inspection
- Database queries
- Direct debugging

---

## Main README

**File:** [`../README.md`](../README.md)

System overview and quick start:
- Feature list
- App ports and access
- Docker quick start
- Core API reference
- Pre-seeded data
- Project structure
- 20 passing tests
- Development guide

**Start here for:**
- Project overview
- Quick start
- Feature comparison table

---

## Testing

### Comprehensive Test Suite

**File:** `scripts/api-smoke-test.js`

20 end-to-end tests covering all features:

**Tests 1-7:** Core Infrastructure
1. Health check
2. Account enumeration
3. Grid encode/decode
4. Benchmarks
5. Transaction workflows
6. Builder templates
7. Simple transforms

**Tests 8-13:** Builder Transforms
8. Database read
9. Conditional logic
10. Math expressions
11. Regex extraction
12. File writing
13. Channel demo

**Tests 14-17:** AI Scenarios
14. Scenario storage
15. Scenario retrieval by key
16. Code analysis
17. GitHub repo ingestion

**Tests 18-20:** Codebase Analysis
18. Multi-file codebase analysis
19. Query codebase by projectId
20. Query file by projectId/fileId (ID-to-ID)

**Run all tests:**
```bash
node scripts/api-smoke-test.js
# Expected output: All 20 tests pass
```

---

## Code Examples

### Example 1: Store & Query Scenario
```bash
# Store
curl -X POST http://localhost:3000/api/scenarios/store \
  -H "Content-Type: application/json" \
  -d '{
    "scenarioKey": "my-reviewer",
    "type": "ai_assistant",
    "context": { "expertise": ["Node.js", "JavaScript"] },
    "instructions": "Review code for security."
  }'

# Query
curl http://localhost:3000/api/scenarios/my-reviewer
```

### Example 2: Analyze Codebase
```bash
curl -X POST http://localhost:3000/api/codebase/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "projectId": "my-app",
    "projectName": "My App",
    "files": [
      { "path": "src/index.js", "content": "..." },
      { "path": "src/db.js", "content": "..." }
    ]
  }'

# Query
curl http://localhost:3000/api/codebase/my-app
curl http://localhost:3000/api/codebase/my-app/file-0
```

### Example 3: Builder Chain
```bash
curl -X POST http://localhost:3000/api/builder/run \
  -H "Content-Type: application/json" \
  -d '{
    "name": "my-chain",
    "steps": [
      {
        "type": "db.read",
        "query": "SELECT COUNT(*) as total FROM accounts",
        "outputKey": "stats"
      },
      {
        "type": "transform.conditional",
        "condition": "stats.total > 10",
        "ifTrue": "Many",
        "ifFalse": "Few",
        "outputKey": "result"
      }
    ]
  }'
```

---

## File Structure

```
docs/
├── README.md                          # This file
├── GETTING_STARTED.md                 # Integration patterns & workflows
├── API_REFERENCE.md                   # Complete endpoint documentation
├── BUILDER_TRANSFORMS.md              # Transform step types
├── AI_SCENARIOS.md                    # Scenarios & context storage
├── CODEBASE_ANALYSIS.md               # Full codebase analysis
├── SCENARIO_IMPLEMENTATION.md         # Implementation details
├── TROUBLESHOOTING.md                 # Common issues & solutions
└── architecture/decisions/
    ├── ADR-001-foundation.md          # PostgreSQL event sourcing
    ├── ADR-002-artifacts.md           # Artifact storage
    ├── ADR-003-subscriptions.md        # Event subscription modes
    ├── ADR-004-grid-encoding.md        # Grid compression
    └── ADR-005-builder-and-channel.md  # Builder & channel features
```

---

## Learning Path

**Beginner:**
1. Read [`README.md`](../README.md)
2. Run `node scripts/api-smoke-test.js`
3. Read [`GETTING_STARTED.md`](GETTING_STARTED.md)

**Intermediate:**
1. Read feature docs ([Builder](BUILDER_TRANSFORMS.md), [Scenarios](AI_SCENARIOS.md), [Codebase](CODEBASE_ANALYSIS.md))
2. Read [`API_REFERENCE.md`](API_REFERENCE.md)
3. Modify tests or try custom builds

**Advanced:**
1. Read [Architecture Decisions](architecture/decisions/)
2. Review source code: `packages/`, `apps/`
3. Extend system with custom step types or workflows
4. Deploy to production with [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md#deployment-checklist)

---

## Quick Reference

### Key Endpoints

```bash
# Store scenario
POST /api/scenarios/store

# Query scenario
GET /api/scenarios/:scenarioKey

# Analyze codebase
POST /api/codebase/analyze

# Query codebase
GET /api/codebase/:projectId
GET /api/codebase/:projectId/:fileId

# Builder chain
POST /api/builder/run

# Events stream
GET /api/events/stream?subscriptionType=firehose
```

### Pre-Seeded Data

**Scenarios:**
- code-reviewer-assistant
- implementation-guide
- database-schema-guide
- rest-api-design
- workflow-builder-templates
- runtime-grid-core (GitHub)
- runtime-grid-contracts (GitHub)
- runtime-grid-engine (GitHub)

**Codebases:**
- express-api-demo
- pg-utils-lib
- workflow-builder-sdk

### Test Suite Status

✅ **20/20 tests passing**
- Tests 1-7: Core infrastructure
- Tests 8-13: Builder transforms
- Tests 14-17: AI scenarios
- Tests 18-20: Codebase analysis

---

## Support

### Checking System Health
```bash
# API health
curl http://localhost:3000/health

# Container status
docker compose ps

# Database
docker compose logs db
```

### Debugging

1. **Check logs:** `docker compose logs -f <service>`
2. **Run tests:** `node scripts/api-smoke-test.js`
3. **Query database:** `docker compose exec db psql -U postgres`
4. **Review troubleshooting:** [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md)

---

## Contributing

To extend Runtime Grid:

1. **Add Feature:**
   - Update contracts (`packages/contracts/src/index.js`)
   - Implement in runtime (`packages/core/src/runtime.js`)
   - Add API endpoint (`apps/api/src/index.js`)
   - Add test case (`scripts/api-smoke-test.js`)
   - Document in appropriate file

2. **Update Documentation:**
   - Main feature docs
   - API_REFERENCE.md
   - This index (if adding new section)

3. **Test Thoroughly:**
   - Run all 20+ tests
   - Add integration tests
   - Check containers don't crash

---

## Version Info

- **PostgreSQL:** 16
- **Node.js:** 20 (Alpine)
- **Express.js:** Latest
- **System Status:** ✅ Production-ready with 20/20 passing tests

---

Last updated: March 29, 2026
