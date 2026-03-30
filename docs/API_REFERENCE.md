# API Reference

Complete endpoint documentation for Runtime Grid system.

## Base URL

```
http://localhost:3000
```

## Authentication

Currently no authentication required. In production, use:
- Bearer tokens in `Authorization` header
- API keys in `X-API-Key` header

---

## Workflows

Core workflow operations for managing transaction and builder workflows.

### List Workflows

**GET** `/api/workflows`

Query all workflows with optional filters.

**Query Parameters:**
- `type` - Filter by workflow type (e.g., `transaction_approval`, `workflow_chain`)
- `status` - Filter by status (pending, processing, completed, failed)
- `accountId` - Filter by account (for transaction workflows)
- `limit` - Maximum results (default: 100)
- `offset` - Pagination offset (default: 0)

**Response:**
```json
{
  "workflows": [
    {
      "id": "UUID",
      "type": "transaction_approval",
      "status": "completed",
      "account_id": "UUID",
      "context_json": {...},
      "created_at": "2026-03-29T00:00:00Z",
      "updated_at": "2026-03-29T00:01:00Z"
    }
  ],
  "total": 42,
  "limit": 100,
  "offset": 0
}
```

### Get Workflow

**GET** `/api/workflows/:workflowId`

Retrieve a specific workflow with full context.

**Response:**
```json
{
  "id": "abc123",
  "type": "transaction_approval",
  "status": "completed",
  "context_json": {
    "merchant": "Acme Corp",
    "amountCents": 5000,
    "approval": { "status": "approved" }
  },
  "artifacts": [
    { "type": "workflow.summary", "version": 1, "payload_json": {...} }
  ],
  "events": [
    { "id": 1, "type": "head.updated", "payload_json": {...} }
  ]
}
```

---

## Transactions

Create and manage transaction approval workflows.

### Create Transaction

**POST** `/api/transactions`

Create a new transaction workflow for approval.

**Request Body:**
```json
{
  "accountId": "UUID",
  "amount": 50.00,
  "merchant": "Coffee Shop",
  "scenario": "normal"
}
```

**Response:** 
```json
{
  "workflowId": "UUID",
  "accountId": "UUID",
  "status": "pending"
}
```

**Status Codes:**
- 201 Created
- 400 Bad Request (missing fields)
- 500 Internal Server Error

### List Transactions

**GET** `/api/transactions`

**Query Parameters:**
- `accountId` - Filter by account
- `status` - pending, processing, completed, failed
- `limit` - Max results
- `offset` - Pagination

---

## Builder Chains

Advanced workflow chains with transformations and context carrying.

### Get Available Templates

**GET** `/api/builder/templates`

List all pre-built workflow templates.

**Response:**
```json
{
  "templates": [
    {
      "id": "db-read-with-context",
      "name": "Database Read with Conditional Logic",
      "description": "Query database and route based on results",
      "steps": [
        { "type": "db.read", "query": "...", "outputKey": "..." },
        { "type": "transform.conditional", "condition": "...", ... }
      ]
    }
  ]
}
```

### Run Builder Workflow

**POST** `/api/builder/run`

Create and execute a workflow chain.

**Request Body:**
```json
{
  "name": "my-chain",
  "input": "value",
  "steps": [
    {
      "type": "db.read",
      "query": "SELECT COUNT(*) as total FROM accounts",
      "outputKey": "stats"
    },
    {
      "type": "transform.conditional",
      "condition": "stats.total > 10",
      "ifTrue": "Many accounts",
      "ifFalse": "Few accounts",
      "outputKey": "analysis"
    }
  ]
}
```

**Response:**
```json
{
  "workflowId": "UUID",
  "status": "processing"
}
```

**Status Codes:**
- 202 Accepted (async processing)
- 400 Bad Request (invalid steps)
- 500 Internal Server Error

### Get Builder Workflow Status

**GET** `/api/builder/workflows/:workflowId`

Check execution status and results.

**Response:**
```json
{
  "workflow": {
    "id": "UUID",
    "status": "completed",
    "context_json": {
      "stats": { "total": 42 },
      "analysis": "Many accounts"
    }
  }
}
```

### Get Builder Output File

**GET** `/api/builder/files/:workflowId/:fileName`

Download generated file from builder workflow.

**Response:** Binary file content

**Status Codes:**
- 200 OK
- 404 Not Found

---

## AI Scenarios

Store and retrieve AI assistant scenarios with instructions and expertise.

### Store Scenario

**POST** `/api/scenarios/store`

Create or update an AI scenario by unique key.

**Request Body:**
```json
{
  "scenarioKey": "code-reviewer-assistant",
  "type": "ai_assistant",
  "context": {
    "expertise": ["JavaScript", "Node.js", "TypeScript"],
    "role": "Code Review AI",
    "focus": "Security and performance"
  },
  "instructions": "Review code for security vulnerabilities, performance issues, and best practices"
}
```

**Response:**
```json
{
  "workflowId": "UUID",
  "scenarioKey": "code-reviewer-assistant",
  "status": "completed"
}
```

**Status Codes:**
- 201 Created
- 400 Bad Request (missing fields)
- 500 Internal Server Error

### Get Scenario by Key

**GET** `/api/scenarios/:scenarioKey`

Retrieve scenario with full context and instructions.

**Response:**
```json
{
  "id": "UUID",
  "type": "ai_assistant",
  "context_json": {
    "scenarioKey": "code-reviewer-assistant",
    "type": "ai_assistant",
    "context": {
      "expertise": ["JavaScript", "Node.js"],
      "role": "Code Review AI"
    },
    "instructions": "...",
    "learnings": [],
    "createdAt": "2026-03-29T00:00:00Z"
  }
}
```

**Status Codes:**
- 200 OK
- 404 Not Found

### List Scenarios

**GET** `/api/scenarios`

List all stored scenarios.

**Query Parameters:**
- `type` - Filter by type (ai_assistant, etc.)
- `limit` - Max results
- `offset` - Pagination

---

## Code Analysis

Analyze code files and full codebases.

### Create Code Analysis

**POST** `/api/code-analysis/create`

Analyze a single code file.

**Request Body:**
```json
{
  "codeId": "optional-id",
  "filePath": "src/handler.js",
  "code": "const handler = (req, res) => { ... }",
  "senderId": "optional-sender"
}
```

**Response:**
```json
{
  "workflowId": "UUID",
  "codeId": "UUID",
  "status": "processing"
}
```

---

## Codebase Analysis

Analyze complete project directories with ID-to-ID linking.

### Analyze Codebase

**POST** `/api/codebase/analyze`

Analyze entire codebase/directory with multiple files.

**Request Body:**
```json
{
  "projectId": "express-api-demo",
  "projectName": "Express API Demo",
  "metadata": {
    "framework": "Express.js",
    "language": "JavaScript",
    "version": "1.0"
  },
  "files": [
    {
      "path": "src/index.js",
      "content": "const express = require('express'); ..."
    },
    {
      "path": "src/routes.js",
      "content": "function setupRoutes(app) { ... }"
    }
  ]
}
```

**Response:**
```json
{
  "workflowId": "UUID",
  "projectId": "express-api-demo",
  "fileCount": 2
}
```

**Status Codes:**
- 201 Created
- 400 Bad Request (missing fields or empty files)
- 500 Internal Server Error

### Query Codebase by ProjectId

**GET** `/api/codebase/:projectId`

Retrieve full codebase analysis including all files.

**Response:**
```json
{
  "context_json": {
    "projectId": "express-api-demo",
    "projectName": "Express API Demo",
    "fileCount": 3,
    "totalSize": 405,
    "files": [
      {
        "fileId": "file-0",
        "path": "src/index.js",
        "language": "JavaScript",
        "size": 101,
        "linesOfCode": 4,
        "complexity": 2,
        "functions": [{ "name": "express" }, { "name": "app" }],
        "imports": ["express"]
      }
    ],
    "summary": {
      "totalFunctions": 6,
      "averageComplexity": 3.67,
      "languages": ["JavaScript"]
    }
  }
}
```

**Status Codes:**
- 200 OK
- 404 Not Found

### Query Codebase File (ID-to-ID Pattern)

**GET** `/api/codebase/:projectId/:fileId`

Retrieve specific file analysis within codebase.

**Response:**
```json
{
  "projectId": "express-api-demo",
  "fileId": "file-0",
  "path": "src/index.js",
  "language": "JavaScript",
  "size": 101,
  "linesOfCode": 4,
  "complexity": 2,
  "functions": [
    { "name": "express" },
    { "name": "app" }
  ],
  "imports": ["express"],
  "isText": true
}
```

**Status Codes:**
- 200 OK
- 404 Not Found

---

## GitHub Repository

Ingest and store GitHub repository metadata.

### Ingest GitHub Repo

**POST** `/api/github-repo/ingest`

Store GitHub repository information.

**Request Body:**
```json
{
  "repoId": "runtime-grid-core",
  "owner": "gridtwo",
  "repo": "runtime-grid-core",
  "url": "https://github.com/gridtwo/runtime-grid-core",
  "topics": ["workflow", "runtime", "event-sourcing"],
  "description": "Core runtime engine with intent-based orchestration"
}
```

**Response:**
```json
{
  "workflowId": "UUID",
  "repoId": "runtime-grid-core",
  "owner": "gridtwo"
}
```

---

## Grid Encoding

Text compression and encoding using grid-native dictionary.

### Encode Text

**POST** `/api/grid/encode`

Encode text to tokens and compressed format.

**Request Body:**
```json
{
  "text": "hello workflow"
}
```

**Response:**
```json
{
  "text": "hello workflow",
  "tokens": [72, 101, 108, 108, 111, 32, 87, 111, 114, ...],
  "compressed": [1, 5, 72, 1, 6, 101, ...],
  "compressionRatio": 0.65
}
```

### Decode Text

**POST** `/api/grid/decode`

Decode compressed tokens back to text.

**Request Body:**
```json
{
  "compressed": [1, 5, 72, 1, 6, 101, ...]
}
```

**Response:**
```json
{
  "text": "hello workflow"
}
```

---

## Benchmarks

Performance testing and transaction throughput measurement.

### Create Benchmark

**POST** `/api/benchmarks/transaction`

Launch a transaction benchmark run.

**Request Body:**
```json
{
  "count": 100,
  "scenarios": ["normal", "high_risk"],
  "timeoutMs": 60000,
  "pollMs": 250
}
```

**Response:**
```json
{
  "benchmarkId": "UUID",
  "status": "running"
}
```

**Status Codes:**
- 202 Accepted (async processing)
- 400 Bad Request

### Get Benchmark Results

**GET** `/api/benchmarks/:benchmarkId`

Check benchmark status and results.

**Response:**
```json
{
  "benchmarkId": "UUID",
  "status": "completed",
  "startedAt": "2026-03-29T00:00:00Z",
  "completedAt": "2026-03-29T00:00:05Z",
  "results": {
    "totalTransactions": 100,
    "completedCount": 95,
    "failedCount": 5,
    "averageTimeMs": 52,
    "minTimeMs": 10,
    "maxTimeMs": 150,
    "throughputPerSecond": 20
  }
}
```

---

## Events & Streaming

Real-time event streaming with multiple subscription modes.

### Subscribe to Events (SSE)

**GET** `/api/events/stream`

Server-sent events stream for real-time updates.

**Query Parameters:**

**Subscription Types:**

| Type | Params | Purpose |
|------|--------|---------|
| `firehose` | - | All events |
| `workflow` | `workflowId` | Specific workflow |
| `event_type` | `types=type1,type2` | Specific event types |
| `schedules` | - | Schedule events only |
| `artifacts` | - | Artifact/head updates |
| `benchmarks` | - | Benchmark events |
| `workflow_view` | `workflowId`, `view=raw/customer/ops/audit` | Scoped projection |

**Example Usage:**
```bash
# All events
curl http://localhost:3000/api/events/stream?subscriptionType=firehose

# Specific workflow
curl http://localhost:3000/api/events/stream?subscriptionType=workflow&workflowId=abc123

# Specific event types
curl http://localhost:3000/api/events/stream?subscriptionType=event_type&types=head.updated,note.added

# Workflow with scoped view
curl http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=abc123&view=customer
```

**Response (Streaming):**
```
data: {"id":1,"workflow_id":"abc123","type":"head.updated","payload_json":{...}}
data: {"id":2,"workflow_id":"abc123","type":"note.added","payload_json":{...}}
...
```

---

## Health & System

### Health Check

**GET** `/health`

System health status.

**Response:**
```json
{
  "ok": true,
  "timestamp": "2026-03-29T00:00:00Z",
  "uptime": 3600
}
```

### Get Accounts

**GET** `/api/accounts`

List all demo accounts.

**Response:**
```json
[
  {
    "id": "UUID",
    "name": "Alice",
    "email": "alice@example.com",
    "balance_cents": 100000
  }
]
```

---

## Error Responses

All endpoints return consistent error responses:

### 400 Bad Request
```json
{
  "error": "Missing required field: accountId"
}
```

### 404 Not Found
```json
{
  "error": "Workflow not found"
}
```

### 500 Internal Server Error
```json
{
  "error": "Database connection failed"
}
```

---

## Rate Limiting

Currently no rate limiting. In production:
- Implement token bucket algorithm
- Warn at 80%, block at 100%
- Return `429 Too Many Requests`

---

## Pagination

Endpoints supporting pagination:
- Include `limit` (default: 100, max: 1000)
- Include `offset` (default: 0)
- Response includes `total` count

---

## Sorting

Endpoints supporting sorting:
- Use `sortBy` parameter (e.g., `created_at`, `updated_at`)
- Use `sortOrder` parameter (`asc` or `desc`, default: `desc`)
