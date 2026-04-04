# API Reference

Current API surface for the local Runtime Grid stack.

Base URL:

```text
http://localhost:3000
```

Authentication:

- The local stack is open by default.
- Production should add authentication and role-based authorization before exposing write routes.

## Service Root

### `GET /`

Returns the service index and core URLs.

Example response:

```json
{
  "service": "runtime-grid-api",
  "ok": true,
  "docsUrl": "http://localhost:3003",
  "builderUrl": "http://localhost:3004",
  "customerUrl": "http://localhost:3001",
  "bankOpsUrl": "http://localhost:3002",
  "healthUrl": "/health",
  "summary": "Intent-driven workflow runtime with deterministic intent surfaces, scoped workflow views, background orchestration, and block-based builder support.",
  "keyEndpoints": [
    "/api/workflows",
    "/api/workflows/:id/affordances",
    "/api/builder/templates",
    "/api/builder/block-catalog",
    "/api/machines/templates",
    "/api/machines/runs",
    "/api/channel-demo/bootstrap",
    "/api/events/stream"
  ]
}
```

### `GET /health`

Checks API and database connectivity.

## Accounts

### `GET /api/accounts`

Returns seeded account rows used by the transaction approval example and benchmark flows.

## Workflows

### `GET /api/workflows`

Returns the current workflow rows ordered by `updated_at DESC`.

### `GET /api/workflows/:id`

Returns the workflow row plus:

- `artifacts`
- `notes`
- `history`
- `schedules`

### `GET /api/workflows/:id/observer`

Returns an observer/debug snapshot with:

- `workflow`
- `intents`
- `claims`
- `events`
- `context`
- `sessionRecords`
- `sharedDocs`
- `references`

Use this for storage/debugging views, not as the main frontend integration contract.

## Deterministic Intent Surfaces

These endpoints are the preferred frontend and launch integration surface when a workflow type has a registered deterministic intent-surface provider.

### `GET /api/workflows/:id/projection`

Query parameters:

- `observerId`
- `observerRole`
- `participantId`
- `connectionId`
- `view`

Returns the backend-derived observer-relative projection only.

### `GET /api/workflows/:id/intent-surface`

Query parameters:

- `observerId`
- `observerRole`
- `participantId`
- `connectionId`
- `view`

Returns the backend-derived next-valid intent surface only.

### `GET /api/workflows/:id/affordances`

Query parameters:

- `observerId`
- `observerRole`
- `participantId`
- `connectionId`
- `view`
- `includeHistory=true|false`

Returns the combined affordance payload:

```json
{
  "workflowId": "UUID",
  "workflowType": "transaction_approval",
  "resourceKind": "workflow",
  "feature": "Deterministic Intent Surface Plugin System",
  "observer": {
    "observerId": "ops-ui",
    "role": "ops"
  },
  "projectionVersion": "HEAD_UUID",
  "stateHash": "hash",
  "generatedAt": "2026-03-31T00:00:00.000Z",
  "projection": { "screen": { "id": "launch-ops-review" } },
  "intentSurface": {
    "surfaceHash": "hash",
    "intents": [
      {
        "intentKey": "review.override_approve",
        "label": "Approve Workflow",
        "category": "decision",
        "disabled": false,
        "execution": {
          "method": "POST",
          "href": "/api/workflows/UUID/intents/review.override_approve",
          "handler": "review.override_approve"
        }
      }
    ]
  }
}
```

### `POST /api/workflows/:id/intents/:intentKey`

Queues a visible, allowed intent through the canonical runtime path.

Request body:

```json
{
  "observerId": "ops-ui",
  "observerRole": "ops",
  "participantId": null,
  "connectionId": null,
  "view": null,
  "senderId": "ops-ui",
  "idempotencyKey": "optional-stable-key",
  "inputs": {
    "reason": "Approved from the ops surface"
  }
}
```

Response:

```json
{
  "intentId": "UUID"
}
```

## Transactions

### `POST /api/transactions`

Creates a `transaction_approval` workflow and queues `transaction.submit`.

Request body:

```json
{
  "accountId": "UUID",
  "amount": 50,
  "merchant": "Coffee Shop",
  "scenario": "normal",
  "senderId": "customer-web"
}
```

### `POST /api/workflows/:id/notes`

Queues `review.add_note`.

### `POST /api/workflows/:id/manual-approve`

Queues `review.override_approve`.

### `POST /api/workflows/:id/manual-reject`

Queues `review.override_reject`.

## Builder

### `GET /api/builder/templates`

Returns the seeded workflow template library.

### `GET /api/builder/block-catalog`

Returns the block catalog used by the builder UI.

### `POST /api/builder/run`

Creates a `workflow_chain` workflow and queues `chain.run`.

Request body:

```json
{
  "name": "Nightly sync",
  "input": "Fetch health and shape a dashboard payload",
  "steps": [
    {
      "type": "api.call",
      "url": "http://api:3000/health",
      "responseType": "json",
      "outputKey": "health"
    },
    {
      "type": "output.shape",
      "shape": {
        "headline": "Runtime health",
        "ok": "{{health.body.ok}}"
      },
      "setAsOutput": true,
      "outputKey": "feed"
    }
  ],
  "variables": {
    "requestedBy": "builder"
  },
  "references": [],
  "docs": [],
  "metadata": {
    "source": "workflow-builder-web"
  }
}
```

Response:

```json
{
  "workflowId": "UUID",
  "headId": "UUID",
  "status": "pending"
}
```

### `GET /api/builder/workflows/:id`

Returns the workflow row plus a lightweight run status:

```json
{
  "workflow": { "id": "UUID", "status": "completed", "context_json": {} },
  "run": { "status": "completed" }
}
```

### `GET /api/builder/files/:workflowId/:fileName`

Returns a generated builder output file.

## Machine Runner Surface

This is the machine-facing alias over the same workflow runtime.

### `GET /api/machines/templates`

Returns builder templates in a machine-friendly, lighter shape.

### `POST /api/machines/runs`

Creates or reopens an idempotent machine run.

Request body:

```json
{
  "machineId": "nightly-sync-machine",
  "scopeKey": "ops/nightly",
  "templateId": "api-file-session-broadcast",
  "name": "Nightly API to session feed",
  "input": "health check",
  "variables": {
    "apiUrl": "http://api:3000/health"
  },
  "idempotencyKey": "machine-demo:nightly-sync:001"
}
```

If the key is new:

```json
{
  "workflowId": "UUID",
  "headId": "UUID",
  "status": "pending",
  "reused": false,
  "machineRunKey": "machine-demo:nightly-sync:001"
}
```

If the key already exists:

```json
{
  "workflowId": "UUID",
  "headId": "UUID",
  "status": "completed",
  "reused": true,
  "machineRunKey": "machine-demo:nightly-sync:001"
}
```

### `GET /api/machines/runs/:id`

Returns the durable machine-run summary:

- machine metadata
- timeline
- output
- files
- session records
- references
- artifacts/history

### `GET /api/machines/runs/:id/observe`

Returns a machine observer payload with:

- `resourceKind: "machine_run"`
- `observer`
- `projection`
- `intentSurface`

### `GET /api/machines/runs/:id/affordances`

Returns the same combined affordance pattern as workflow intent surfaces when supported, with a machine-friendly fallback payload otherwise.

### `POST /api/machines/runs/:id/intents/:intentKey`

Queues a machine-visible intent through the canonical runtime transition path.

## Session Kernel

Session kernel routes are mounted under `/api/session-kernel`.

### `POST /api/session-kernel/sessions`

Creates a shared session-kernel workflow.

### `GET /api/session-kernel/sessions/:id`

Returns the session record.

### `GET /api/session-kernel/sessions/:id/participants`

Returns durable session participants.

### `POST /api/session-kernel/sessions/:id/participants`

Registers a participant.

### `POST /api/session-kernel/sessions/:id/subscriptions`

Creates or updates a durable subscription row for:

- `participantId`
- `observerId`
- `connectionId`
- `view`
- `transport`

### `GET /api/session-kernel/sessions/:id/observe`

Returns:

- observer-relative projection
- observer-relative intent surface
- recent history

Supports participant, observer, and connection recovery on the same `:id`.

### `GET /api/session-kernel/sessions/:id/projection`

Returns just the projection.

### `GET /api/session-kernel/sessions/:id/intent-surface`

Returns just the intent surface.

### `GET /api/session-kernel/sessions/:id/history`

Returns replay-oriented history.

### `POST /api/session-kernel/sessions/:id/intents/:intentKey`

Queues a session-kernel intent.

### `POST /api/session-kernel/sessions/:id/checkpoints`

Creates a checkpoint snapshot.

## Benchmarks

Benchmarks are now persisted as workflow-backed `benchmark_run` records and executed through the worker.

### `POST /api/benchmarks/transaction`

Creates a benchmark workflow and queues `benchmark.transaction_run`.

Request body:

```json
{
  "count": 10,
  "scenarios": ["normal", "low_credit"],
  "timeoutMs": 30000,
  "pollMs": 500
}
```

Response:

```json
{
  "benchmarkId": "UUID",
  "workflowId": "UUID",
  "status": "running"
}
```

### `GET /api/benchmarks/:id`

Returns the durable benchmark summary:

```json
{
  "benchmarkId": "UUID",
  "workflowId": "UUID",
  "workflowType": "benchmark_run",
  "status": "completed",
  "startedAt": "2026-03-31T00:00:00.000Z",
  "completedAt": "2026-03-31T00:00:04.000Z",
  "benchmarkType": "transaction-benchmark",
  "options": { "count": 1 },
  "result": {
    "count": 1,
    "durationMs": 1400,
    "statusCounts": { "approved": 1 },
    "timedOut": false
  },
  "error": null
}
```

## Channel Demo

### `POST /api/channel-demo/bootstrap`

Creates the shared scoped channel demo workflow.

### `POST /api/channel-demo/:workflowId/publish`

Publishes one message and updates raw/customer/ops/audit projections.

### `GET /api/channel-demo/:workflowId`

Returns channel state:

- `workflowId`
- `channelName`
- `projections`
- `messages`

## Grid Encode / Decode

### `GET /api/grid`

Returns the current grid dictionary and regions.

### `POST /api/grid/encode`

Encodes free text into grid tokens and compressed output.

### `POST /api/grid/decode`

Decodes compressed or raw tokens back to text.

## Grid Storage

### `GET /api/grid/storage`

Lists recent grid-storage objects with representation economics.

### `POST /api/grid/storage/store`

Stores text or base64 content through the canonical grid-storage workflow path.

### `POST /api/grid/storage/upload`

Stores arbitrary file bytes through the dual-ingest path:

- raw stream uploads
- multipart form-data uploads

Both transports land in the same canonical chunk/topology pipeline.

### `GET /api/grid/storage/:storageKey`

Returns the observer-relative manifest payload for one stored object.

### `GET /api/grid/storage/:storageKey/replay`

Rebuilds bytes from the ordered chunk manifest and returns replay integrity status.

### `GET /api/grid/storage/:storageKey/content`

Returns base64 and text-like content when access is granted.

### `GET /api/grid/storage/:storageKey/blob`

Streams the original stored bytes back with the original content type.

### `GET /api/grid/storage/:storageKey/graph.ndjson`

Downloads the NDJSON topology/manifold export.

### `GET /api/grid/storage/:storageKey/visual.svg`

Returns the derived SVG visual artifact.

### `GET /api/grid/storage/:storageKey/overlay`

Returns the derived family-aware overlay for the same canonical bytes.

### `GET /api/grid/storage/compare?left=...&right=...`

Returns shared-chunk, changed-region, and overlay-aware compare output.

### `GET /api/grid/storage/bindings`
### `POST /api/grid/storage/:storageKey/bind`

List or create explicit access/share bindings over canonical content identity.

## Grid Research Ledger

### `GET /api/grid/research/registry`

Returns the machine-readable experiment registry and domain taxonomy.

### `GET /api/grid/research/results`

Returns the latest research sweep output. `?refresh=1` recomputes the scorecard before returning it.

### `GET /api/grid/research/summary`

Returns the compact production/research scorecard used by operator surfaces.

## Scenarios, Code Analysis, Codebase, GitHub Repo Storage

### `POST /api/scenarios/store`
### `GET /api/scenarios/:scenarioKey`
### `POST /api/code-analysis/create`
### `POST /api/github-repo/ingest`
### `POST /api/codebase/analyze`
### `GET /api/codebase/:projectId`
### `GET /api/codebase/:projectId/:fileId`

These routes persist structured records into the same workflow/artifact system and are mainly used by the docs demos and example flows.

## Event Streaming

### `GET /api/events/stream`

SSE stream endpoint.

Query parameters:

- `subscriptionType`
- `workflowId`
- `view`
- `types`
- `lastId`

Common subscription types:

- `firehose`
- `workflow`
- `workflow_view`
- `session_view`
- `artifacts`
- `schedules`
- `benchmarks`

## Notes

- UUID routes validate format and return `400` for malformed IDs.
- Write routes generally return `202` when they queue background work.
- The worker is required for intent, schedule, builder, session-kernel, and benchmark progression.
