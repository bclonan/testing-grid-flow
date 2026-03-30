# 📁 FOLDER-LEVEL DOCUMENTATION

**Complete Folder Structure Guide for Runtime Grid**

---

## Quick Navigation

- [apps/](#apps) — User-facing applications
- [packages/](#packages) — Shared libraries
- [infra/](#infra) — Infrastructure & deployment
- [docs/](#docs) — Architecture & decisions
- [runtime-data/](#runtime-data) — Application outputs
- [scripts/](#scripts) — Utility scripts

---

## apps/

### Purpose

User-facing applications that provide REST APIs, background job processing, and web user interfaces.

```
apps/
├── api/              REST API server
├── worker/           Background job processor
├── docs-site/        Documentation portal
├── bank-ops-web/     Banking operations UI
├── customer-web/     Customer-facing UI
└── workflow-builder-web/  Workflow designer UI
```

### apps/api

**Purpose:** Express.js REST API server for workflow management

**Key Responsibilities:**
- Expose HTTP endpoints for workflow CRUD
- Handle intent submission
- Serve workflow status queries
- Process incoming requests
- Return JSON responses

**Structure:**
```
api/
├── package.json      Dependencies
├── src/
│   └── index.js     Express app & routes
├── tests/           Test suite
└── README.md        API documentation
```

**Key Files:**
- `src/index.js` — Main Express application

**Environment Variables:**
```bash
PORT=3000            # API listen port
DATABASE_URL=...     # PostgreSQL connection
NODE_ENV=production  # Runtime environment
LOG_LEVEL=info       # Logging level
```

**Quick Start:**
```bash
cd apps/api
npm install
npm start            # Starts on http://localhost:3000
```

**Common Tasks:**
```bash
npm run dev          # Development mode with hot reload
npm test             # Run tests
npm run lint         # Check code style
```

**API Endpoints:**
- `GET /api/workflows` — List all workflows
- `POST /api/workflows` — Create workflow
- `GET /api/workflows/:id` — Get workflow
- `POST /api/intents` — Submit intent
- `GET /api/intents/:id` — Get intent status

---

### apps/worker

**Purpose:** Background job processor for executing intents

**Key Responsibilities:**
- Poll database for pending intents
- Execute workflow steps
- Update workflow state
- Emit events
- Handle failures

**Structure:**
```
worker/
├── package.json      Dependencies
├── src/
│   └── index.js     Worker loop & logic
├── tests/           Test suite
└── README.md        Worker documentation
```

**Key Files:**
- `src/index.js` — Worker main loop

**Environment Variables:**
```bash
DATABASE_URL=...     # PostgreSQL connection
NODE_ENV=production  # Runtime environment
WORKER_POLL_MS=1000  # Poll interval
WORKER_BATCH_SIZE=10 # Intents per batch
LOG_LEVEL=info       # Logging level
```

**Quick Start:**
```bash
cd apps/worker
npm install
npm start            # Starts processing
```

**How It Works:**
1. Connect to database
2. Poll for `PENDING` intents (every WORKER_POLL_MS)
3. Fetch up to WORKER_BATCH_SIZE intents
4. Process each intent through workflow engine
5. Update database with results
6. Repeat

---

### apps/docs-site

**Purpose:** Documentation portal for Runtime Grid

**Key Responsibilities:**
- Serve documentation
- Display architecture diagrams
- Host API reference
- Provide user guides

**Structure:**
```
docs-site/
├── package.json      Dependencies
├── server.js         Express server
├── public/
│   ├── index.html   Main page
│   ├── css/         Stylesheets
│   └── js/          Client scripts
└── README.md        Site documentation
```

**Quick Start:**
```bash
cd apps/docs-site
npm install
npm start            # Starts on http://localhost:3003
```

**How to Update Docs:**
1. Edit markdown files in project root (DEPLOYMENT_GUIDE.md, etc.)
2. Changes auto-discovered by docs-site
3. Rebuild and reload

---

### apps/bank-ops-web

**Purpose:** Web UI for banking operations

**Key Responsibilities:**
- Display workflow dashboard
- Create/manage workflows
- View intent history
- Monitor accounts
- Process transactions

**Structure:**
```
bank-ops-web/
├── package.json      Dependencies
├── server.js         Express server for SSR
├── public/
│   ├── index.html   Main page
│   ├── css/         Stylesheets
│   └── js/          Client-side code
└── README.md        UI documentation
```

**Quick Start:**
```bash
cd apps/bank-ops-web
npm install
npm start            # Starts on http://localhost:3001
```

---

### apps/customer-web

**Purpose:** Customer-facing web UI

**Key Responsibilities:**
- Display account information
- View transaction history
- Submit intents
- Check workflow status
- Download statements

**Structure:**
```
customer-web/
├── package.json      Dependencies
├── server.js         Express server
├── public/
│   ├── index.html   Main page
│   └── ...          Assets
└── README.md        UI documentation
```

**Quick Start:**
```bash
cd apps/customer-web
npm install
npm start            # Starts on http://localhost:3002
```

---

### apps/workflow-builder-web

**Purpose:** Workflow designer UI for creating workflows

**Key Responsibilities:**
- Visual workflow builder
- Drag-and-drop step creation
- Save/load workflows
- Preview execution
- Deploy workflows

**Structure:**
```
workflow-builder-web/
├── package.json      Dependencies
├── server.js         Express server
├── public/
│   ├── index.html   Main page
│   └── ...          Assets
└── README.md        Builder documentation
```

**Quick Start:**
```bash
cd apps/workflow-builder-web
npm install
npm start            # Starts on http://localhost:3004
```

---

## packages/

### Purpose

Shared libraries and frameworks used by multiple applications

```
packages/
├── contracts/        Type definitions & interfaces
├── core/            Core runtime engine
├── grid-engine/     Grid encoding/execution
├── observers/       Event observation system
├── projector/       Workflow state projector
└── benchmark-kit/   Performance benchmarking
```

### packages/contracts

**Purpose:** Shared type definitions and interfaces

**Key Exports:**
```javascript
// IntentType, WorkflowStatus, GridNode, etc.
export const INTENT_TYPES = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'];
export const WORKFLOW_STATUSES = ['ACTIVE', 'PAUSED', 'ARCHIVED'];
```

**Usage:**
```javascript
import { Intent, Workflow, Grid } from '@runtime-grid/contracts';
```

**Files:**
```
contracts/
├── package.json
└── src/
    └── index.js     Exports all types
```

---

### packages/core

**Purpose:** Core runtime engine for executing workflows

**Key Modules:**
- `db.js` — Database operations
- `runtime.js` — Workflow execution engine
- `processor.js` — Intent processing
- `utils.js` — Utility functions
- `index.js` — Main exports

**Key Functions:**
```javascript
// Create runtime instance
const runtime = new Runtime(db);

// Process workflow
await runtime.executeWorkflow(workflow, intent);

// Update state
await runtime.updateState(workflowId, newState);
```

**Files:**
```
core/
├── package.json
└── src/
    ├── db.js           Database layer
    ├── runtime.js      Execution engine
    ├── processor.js    Intent processor
    ├── utils.js        Utilities
    └── index.js        Exports
```

**Usage:**
```javascript
import { Runtime, Processor } from '@runtime-grid/core';
```

---

### packages/grid-engine

**Purpose:** Grid encoding and execution engine

**Key Functions:**
```javascript
// Encode grid
const encoded = encodeGrid(gridObject);

// Decode grid
const grid = decodeGrid(encoded);

// Execute grid
const result = executeGrid(grid, context);
```

**Grid Format:**
- Nodes (workflow steps)
- Edges (transitions)
- Rules (execution conditions)
- Artifacts (data transformations)

**Files:**
```
grid-engine/
├── package.json
└── src/
    └── index.js     Grid operations
```

**Usage:**
```javascript
import { encodeGrid, decodeGrid, executeGrid } from '@runtime-grid/grid-engine';
```

---

### packages/observers

**Purpose:** Event observation system for workflow events

**Key Features:**
- Subscribe to workflow events
- Emit custom events
- Event filtering
- Event history

**Files:**
```
observers/
└── src/            Event handlers & observers
```

**Usage:**
```javascript
observer.on('intent:completed', (intent) => {
  console.log('Intent completed:', intent);
});

observer.emit('workflow:created', workflow);
```

---

### packages/projector

**Purpose:** Project workflow state for analysis/reporting

**Key Functions:**
```javascript
// Get workflow projection
const projection = projector.project(workflow);

// Get state at point in time
const pastState = projector.projectAt(workflow, timestamp);

// Calculate statistics
const stats = projector.getStats(workflow);
```

**Files:**
```
projector/
├── package.json
└── src/
    └── index.js     Projection logic
```

---

### packages/benchmark-kit

**Purpose:** Performance benchmarking tools

**Key Commands:**
```bash
npm run benchmark            # Run all benchmarks
npm run benchmark -- intent  # Specific benchmark
```

**Files:**
```
benchmark-kit/
├── package.json
└── src/
    ├── cli.js       CLI interface
    └── index.js     Benchmark suite
```

---

## infra/

### Purpose

Infrastructure, configuration, and deployment files

```
infra/
├── docker-compose.yml   Local development orchestration
├── db/                  Database schemas
│   ├── 001_schema.sql   Initial schema
│   └── 002_seed.sql     Sample data
└── k8s/                 Kubernetes manifests (recommended)
```

### infra/docker-compose.yml

**Purpose:** Define containers and services for local development

**Services Typically Included:**
- PostgreSQL database
- API server
- Worker process
- Web UIs
- Optional: Redis, Nginx

**Quick Commands:**
```bash
cd infra
docker compose up -d          # Start all services
docker compose logs -f        # View logs
docker compose ps             # Status
docker compose down           # Stop all
```

**Configuration:**
- Volumes for data persistence
- Networks for service communication
- Environment variables
- Health checks

---

### infra/db/001_schema.sql

**Purpose:** PostgreSQL database schema

**Tables:**
```sql
CREATE TABLE workflows (...)
CREATE TABLE intents (...)
CREATE TABLE subscriptions (...)
CREATE TABLE artifacts (...)
CREATE TABLE processed_intents (...)
```

**Usage:**
```bash
psql runtime_grid < infra/db/001_schema.sql
```

---

### infra/db/002_seed.sql

**Purpose:** Sample data for testing and development

**Contents:**
- Sample workflows
- Test intents
- Example subscriptions
- Reference data

**Usage:**
```bash
psql runtime_grid < infra/db/002_seed.sql
```

---

## docs/

### Purpose

Architecture documentation and design decisions

```
docs/
└── architecture/
    └── decisions/
        ├── ADR-001-foundation.md        Technology stack
        ├── ADR-002-artifacts.md         Grid artifacts
        ├── ADR-003-subscriptions.md     Multi-tenancy
        ├── ADR-004-grid-encoding.md     Grid format
        └── ADR-005-builder-and-channel.md Builder architecture
```

### Architecture Decisions

**ADR-001:** Foundation

- Stack: Node.js, Express, PostgreSQL
- Rationale: Proven, scalable, open-source

**ADR-002:** Artifacts

- Encoded as base64
- Stored in database
- Versioned per workflow

**ADR-003:** Subscriptions

- Multi-tenant support
- Row-level security
- Cost tracking

**ADR-004:** Grid Encoding

- Base64 encoding
- Supports complex topologies
- Human-readable when decoded

**ADR-005:** Builder & Channel

- Separate UI for building workflows
- Channel for publishing
- Draft/published workflow states

---

## runtime-data/

### Purpose

Application outputs and runtime artifacts

```
runtime-data/
└── outputs/         Processed results, exports
```

**Contents:**
- Processed intent results
- Exported workflows
- Generated reports
- Audit logs

**Typical Files:**
- `intent_results_*.json` — Processed intents
- `workflow_exports_*.json` — Exported workflows
- `reports_*.csv` — Analysis reports

---

## scripts/

### Purpose

Utility scripts for common operations

```
scripts/
└── seed.js          Database seeding script
```

### scripts/seed.js

**Purpose:** Populate database with test data

**Usage:**
```bash
node scripts/seed.js
```

**What It Does:**
1. Connect to database
2. Clear existing test data (optional)
3. Insert sample workflows
4. Insert sample intents
5. Insert test subscriptions

**Typical Output:**
```
✓ Cleared existing data
✓ Created 5 workflows
✓ Created 20 intents
✓ Created 2 subscriptions
✓ Seeding complete
```

---

## Root Level Files

### Root package.json

**Purpose:** Define workspace and root dependencies

```json
{
  "name": "runtime-grid",
  "version": "1.0.0",
  "workspaces": ["apps/*", "packages/*"],
  "scripts": {
    "install": "npm ci --workspaces",
    "test": "npm test --workspaces",
    "lint": "npm run lint --workspaces",
    "build": "npm run build --workspaces"
  }
}
```

**Common Commands:**
```bash
npm install          # Install all dependencies
npm test             # Run tests in all workspaces
npm run lint         # Lint all code
npm run build        # Build all packages
```

---

### Dockerfile

**Purpose:** Build container image for production

**Multi-stage build:**
1. Base Node.js image
2. Install dependencies
3. Copy source code
4. Build application
5. Final minimal image

**Usage:**
```bash
docker build -t runtime-grid:latest .
docker run -p 3000:3000 runtime-grid:latest
```

---

### README.md

**Purpose:** Project overview and quick start

**Contains:**
- Project description
- Technology stack
- Quick start guide
- Architecture overview
- Contributing guidelines

---

### Additional Documentation Files

#### DEPLOYMENT_GUIDE.md
- Local development setup
- Docker Compose deployment
- Kubernetes deployment
- CI/CD pipeline
- Scaling strategies
- Backup & recovery

#### DEVELOPMENT_GUIDE.md
- Development environment setup
- Project structure details
- Architecture concepts
- Coding standards
- Common development tasks
- Debugging techniques

#### TESTING_GUIDE.md
- Test types and strategies
- Unit testing examples
- Integration testing
- E2E testing
- Performance testing
- CI/CD integration

#### REPOSITORY_SCAN_REPORT.md
- Automated structure analysis
- Configuration review
- Security recommendations
- Performance suggestions
- Health metrics

#### FOLDER_LEVEL_DOCUMENTATION.md (this file)
- Detailed guide for each folder
- Key responsibilities
- Quick start commands
- File structure reference

---

## File Organization Summary

### By Purpose

| Purpose | Location |
|---------|----------|
| REST API | apps/api/src/index.js |
| Background Jobs | apps/worker/src/index.js |
| Documentation | docs/, apps/docs-site/ |
| Banking UI | apps/bank-ops-web/ |
| Customer UI | apps/customer-web/ |
| Workflow Builder | apps/workflow-builder-web/ |
| Type Definitions | packages/contracts/src/ |
| Runtime Engine | packages/core/src/ |
| Grid Processing | packages/grid-engine/src/ |
| Database | infra/db/, packages/core/src/db.js |
| Deployment | infra/docker-compose.yml, docker-compose manifests |
| Configuration | .env, package.json in each folder |

### By Access Pattern

| Pattern | Meaning | Examples |
|---------|---------|----------|
| **src/** | Source code | apps/api/src/, packages/core/src/ |
| **public/** | Static assets | apps/docs-site/public/, apps/bank-ops-web/public/ |
| **tests/** | Test files | apps/api/tests/ |
| **infra/** | Infrastructure | docker-compose.yml, database schemas |
| **docs/** | Documentation | ADRs, architecture decisions |
| **scripts/** | Utilities | Database seeding, migrations |
| **runtime-data/** | Output artifacts | Results, exports, logs |

---

## Maintenance Guidelines

### Regular Tasks

**Weekly:**
- Review error logs
- Check database growth
- Monitor performance metrics

**Monthly:**
- Run security audit (`npm audit`)
- Review and update dependencies
- Run performance benchmarks
- Re-run repository scan

**Quarterly:**
- Update documentation
- Review architecture decisions
- Plan infrastructure upgrades
- Assess scaling needs

### Backup Strategy

**Daily:**
- Database backup
- Application logs

**Weekly:**
- Full system snapshot
- Configuration backup

**Quarterly:**
- Archive old data
- Verify backup integrity

### Scaling Checklist

- [ ] Database connection pooling configured
- [ ] Multi-worker deployment tested
- [ ] Kubernetes manifests ready
- [ ] Load balancing configured
- [ ] Monitoring/alerting enabled
- [ ] Backup strategy in place
- [ ] Disaster recovery plan documented
- [ ] Performance benchmarks established

---

## Next Steps

1. **Quick Start:** Follow [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md#local-development)
2. **Development:** Read [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md)
3. **Testing:** See [TESTING_GUIDE.md](TESTING_GUIDE.md)
4. **Repository Health:** Review [REPOSITORY_SCAN_REPORT.md](REPOSITORY_SCAN_REPORT.md)
5. **Architecture:** Study `docs/architecture/decisions/`

---

## Quick Reference Commands

```bash
# Setup
npm install
npm test

# Development
cd apps/api && npm run dev
cd apps/worker && npm run dev
cd apps/docs-site && npm start

# Docker
docker compose up -d
docker compose logs -f

# Database
psql runtime_grid
SELECT * FROM workflows;

# Deployment
kubectl apply -f k8s/
npm run build && npm run deploy

# Monitoring
npm run benchmark
docker stats
```

