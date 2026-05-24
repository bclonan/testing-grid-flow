<p><a target="_blank" href="https://app.eraser.io/workspace/4915YmVcxVEPus9TmvA0" id="edit-in-eraser-github-link"><img alt="Edit in Eraser" src="https://firebasestorage.googleapis.com/v0/b/second-petal-295822.appspot.com/o/images%2Fgithub%2FOpen%20in%20Eraser.svg?alt=media&amp;token=968381c8-a7e7-472a-8ed6-4a6626da5501"></a></p>

# Orchestration Architecture
This document describes the Runtime Grid orchestration platform as an implementation model:

```text
client or integration -> intent
intent -> observe
orchestrator -> claim -> execute -> emit events -> commit state -> write projections
observers -> subscribe to scoped projections or query snapshots
```
It is written as a builder-oriented reference for engineering, extension, and diagramming.

## 1. Core Model
The platform is built around one invariant:

```text
all meaningful work starts as an intent and all useful external reads happen through observation
```
The orchestrator never treats a request as a one-off RPC. Instead it:

1. Stores a workflow envelope.
2. Stores one or more intents describing requested work.
3. Lets an observer-capable worker claim those intents.
4. Executes deterministic or policy-approved side effects.
5. Commits workflow state updates.
6. Emits events.
7. Updates subscriber-facing projections.
This model separates:

- intent declaration
- execution
- projection
- observation
- replay
That separation is why the same runtime can support transaction approvals, workflow chains, code analysis, AI tasks, API integrations, UI feeds, or domain-specific pipelines without changing the orchestration core.

## 2. Major System Components
```mermaid
graph TD
A["Clients and Integrations<br/>web apps, bots, CLIs, services"] --> B["API / Intent Gateway"]
B --> C["Workflow Store<br/>Postgres workflows, heads, artifacts"]
B --> D["Intent Log<br/>intents, claims, schedules"]
D --> E["Background Orchestrator / Worker"]
E --> C
E --> F["Event Log"]
E --> G["Projection Writers"]
G --> H["Scoped Views<br/>raw, customer, ops, audit"]
G --> I["Session Records / UI Feeds"]
G --> J["Artifacts / Files / Shared Docs / References"]
H --> K["Observers via SSE / polling / DB readers"]
I --> K
J --> K
```
### Required components
| Component | Responsibility | Current implementation |
| ----- | ----- | ----- |
| Intent gateway | Accept requests, validate shape, create workflows and intents | `apps/api/src/index.js`  |
| Workflow store | Persist canonical workflow state and history | `packages/core/src/runtime.js` + Postgres |
| Intent processor | Claim and execute intents | `packages/core/src/processor.js`  |
| Builder executor | Run multi-step chains deterministically | `packages/core/src/builder.js`  |
| Event stream | Publish immutable events for observers and projectors | workflow events + SSE |
| Projection layer | Produce scoped views, artifacts, and session-friendly outputs | runtime commits + view projection |
| Observer interfaces | Deliver workflow-relative state to clients and other machines | `/api/events/stream`, workflow queries, observer snapshot |
| Runtime metrics | Show live stream fan-out, DB growth, workflow pressure, and current grid topology | `/api/runtime/metrics`, `apps/docs-site/public/runtime-metrics.html`  |
### Optional components
| Component | Why add it |
| ----- | ----- |
| Separate projector workers | Isolate heavy projection builds from core intent execution |
| Dedicated subscription DB | Store denormalized projections for very high fan-out consumers |
| Plugin packages | Reuse intent handlers, block catalogs, provider adapters, and projectors |
| External queue | Add rate control or cross-region buffering if Postgres-only claiming is insufficient |
## 3. Base Objects And Records
The platform is intentionally small at the core. These are the base records required to run it.

### Workflow
The canonical unit of orchestration.

```json
{
  "id": "workflow-uuid",
  "type": "workflow_chain",
  "status": "processing",
  "account_id": null,
  "current_head_id": "head-uuid",
  "context_json": {
    "name": "Codebase review flow",
    "input": "Read repository and produce review plan",
    "variables": {
      "priority": "high"
    },
    "references": [],
    "sharedDocs": [],
    "sessionRecords": [],
    "timeline": []
  },
  "created_at": "2026-03-30T17:00:00Z",
  "updated_at": "2026-03-30T17:00:02Z"
}
```
### Head
A committed state checkpoint for the workflow. Heads form a commit-like chain.

```json
{
  "id": "head-uuid",
  "workflow_id": "workflow-uuid",
  "parent_id": "previous-head-uuid",
  "committed_by": "builder-worker",
  "status": "processing",
  "summary": "Ran db.read and output.shape",
  "state_hash": "sha256-like-hash",
  "created_at": "2026-03-30T17:00:02Z"
}
```
### Intent
An explicit request for work.

```json
{
  "id": "intent-uuid",
  "workflow_id": "workflow-uuid",
  "sender_id": "workflow-builder-web",
  "type": "chain.run",
  "status": "pending",
  "parent_head_id": "head-uuid",
  "idempotency_key": "chain.run:workflow-uuid",
  "payload_json": {
    "workflowId": "workflow-uuid"
  },
  "created_at": "2026-03-30T17:00:01Z"
}
```
### Claim
The worker’s lease on an intent.

```json
{
  "id": "claim-uuid",
  "intent_id": "intent-uuid",
  "observer_id": "demo-worker",
  "status": "claimed",
  "lease_until": "2026-03-30T17:00:11Z"
}
```
### Event
Immutable record of something that happened.

```json
{
  "id": "event-uuid",
  "workflow_id": "workflow-uuid",
  "type": "chain.step",
  "payload_json": {
    "stepType": "db.read",
    "outputKey": "dbResult",
    "contextUsed": ["variables.priority", "input"]
  },
  "created_at": "2026-03-30T17:00:02Z"
}
```
### Artifact
A durable published result for downstream systems or UIs.

```json
{
  "id": "artifact-uuid",
  "workflow_id": "workflow-uuid",
  "type": "workflow.output",
  "version": 3,
  "payload_json": {
    "headline": "Ops-ready summary",
    "status": "complete"
  }
}
```
### Schedule
A future intent emitter.

```json
{
  "id": "schedule-uuid",
  "workflow_id": "workflow-uuid",
  "target_intent_type": "credit_check.requested",
  "payload_json": {
    "workflowId": "workflow-uuid"
  },
  "run_at": "2026-03-30T17:15:00Z",
  "status": "pending"
}
```
### Session Record
A subscriber-facing projection stored in workflow context or a projection store.

```json
{
  "kind": "ui-feed",
  "name": "table-update",
  "payload": {
    "rows": [
      { "id": "a1", "status": "ready" }
    ]
  },
  "createdAt": "2026-03-30T17:00:03Z"
}
```
### Shared Doc / Reference
Workflow-scoped durable context.

```json
{
  "key": "repo-summary",
  "title": "Repository summary",
  "content": "The repo contains API, worker, and builder components."
}
```
```json
{
  "type": "db",
  "name": "billing-primary",
  "reference": "postgres://cluster-a/subscriptions"
}
```
## 4. End-To-End Flow
```mermaid
sequenceDiagram
    participant U as User / Client
    participant API as API Gateway
    participant DB as Workflow Store
    participant W as Orchestrator Worker

## 5. Observability And Runtime Metrics

The platform should be observable at both the workflow layer and the system layer.

### Workflow-layer observability

- workflow snapshots
- observer snapshots
- intent surfaces
- event history
- receipts and checkpoints
- artifacts

### System-layer observability

- live SSE stream connections
- workflow fan-out by workflow id
- durable session subscriptions
- workflow counts by type and status
- recent event and intent volume
- database relation sizes
- database connection pressure

The current runtime surfaces this through:

- `GET /api/runtime/metrics`
- `http://localhost:3003/runtime-metrics.html`
- `http://localhost:3003/observer-backend.html`
- `http://localhost:3003/storage-manager.html`

Operationally, this lets an engineer answer:

- what is attached to the grid right now
- which workflow ids are hot
- whether the runtime is mostly idle, broad, or high-fan-out
- whether event, artifact, or workflow tables are growing faster than expected

The important distinction is:

- live stream connections are API-process local
- session subscription rows are durable
- workflow state remains canonical in PostgreSQL
    participant PX as Projector
    participant OBS as Observer Client

    U->>API: POST /api/builder/run
    API->>DB: create workflow
    API->>DB: insert chain.run intent
    API-->>U: workflowId + intent accepted
    W->>DB: list claimable intents
    W->>DB: claim chain.run
    W->>DB: read workflow context
    W->>W: execute deterministic step graph
    W->>DB: commit head + context + artifact + events
    W->>PX: emit chain.step / chain.completed
    PX->>DB: update scoped projections / session records
    OBS->>API: subscribe workflow_view=ops
    API-->>OBS: projected events
    OBS->>API: GET /api/workflows/:id/observer
    API->>DB: load workflow + intents + claims + events + context
    API-->>OBS: observer snapshot
```
### What is persisted in the flow
| Stage | Persisted record |
| ----- | ----- |
| Request accepted | workflow, initial head, initial intent |
| Worker claims | claim record, intent status update |
| Step completes | workflow context, timeline entry, chain.step event |
| Final output emitted | artifact, head update, chain.completed event |
| Client projection generated | session record, scoped view payload, optional projection DB row |
## 5. Minimal Bare-Metal Setup
The smallest useful deployment is:

1. PostgreSQL
2. API process
3. Worker process
4. Optional static docs or frontend process
### Required runtime tables
- `workflows` 
- `heads` 
- `patch_bundles` 
- `intents` 
- `claims` 
- `events` 
- `artifacts` 
- `notes` 
- `schedules` 
### Minimal local commands
```powershell
# terminal 1
docker compose up -d db

# terminal 2
$env:DATABASE_URL="postgres://postgres:postgres@localhost:5432/runtime_grid"
node apps/api/src/index.js

# terminal 3
$env:DATABASE_URL="postgres://postgres:postgres@localhost:5432/runtime_grid"
node apps/worker/src/index.js

# optional terminals
node apps/docs-site/server.js
node apps/workflow-builder-web/server.js
```
### Minimal runtime contract
You can run the platform without customer/ops UIs if you have:

- one way to submit intents
- one worker loop to claim and process intents
- one durable store for workflow state
- one observer mechanism for reading events or projections
## 6. Actions, Events, And Flows
### Current intent types
| Intent type | Purpose |
| ----- | ----- |
| `transaction.submit`  | Start transaction approval logic |
| `balance_check.requested`  | Execute balance validation |
| `credit_check.requested`  | Execute credit validation |
| `review.add_note`  | Append review notes |
| `review.override_approve`  | Manual approval |
| `review.override_reject`  | Manual rejection |
| `chain.run`  | Execute builder step graph |
| `scenario.store`  | Store AI scenario data |
| `scenario.learn`  | Learn or update a scenario |
| `scenario.query`  | Query scenario state |
| `code.analyze`  | Analyze code payload |
| `github.ingest`  | Ingest repo data |
| `assistant.respond`  | Produce assistant output |
| `codebase.ingest`  | Ingest codebase files |
### Current event types
| Event type | Meaning |
| ----- | ----- |
| `head.updated`  | New committed workflow state |
| `artifact.updated`  | Published artifact changed |
| `intent.status`  | Intent lifecycle changed |
| `schedule.status`  | Schedule lifecycle changed |
| `note.added`  | Review note added |
| `channel.message`  | Channel message published |
| `chain.step`  | A chain step completed |
| `chain.completed`  | A chain run completed |
| `scenario.stored`  | Scenario persisted |
| `codebase.analyzed`  | Codebase finished analysis |
| `github.ingested`  | GitHub import completed |
### Flow categories
| Flow | Description |
| ----- | ----- |
| Command flow | create intent -> observe -> execute -> commit |
| Projection flow | consume events -> update scoped payloads |
| Replay flow | read heads/events/artifacts -> reconstruct |
| Schedule flow | materialize delayed intent |
| Query flow | fetch workflow snapshot or observer snapshot |
## 7. Observer Patterns
Observation is a first-class interface, not a side effect.

### Pattern A: raw event stream
Use when:

- debugging
- auditing
- building new projectors
Mechanism:

- subscribe to firehose or workflow events
- apply custom client-side filters
### Pattern B: scoped workflow view
Use when:

- one workflow must be seen differently by customer, ops, audit, or machine observers
Mechanism:

- subscribe with `subscriptionType=workflow_view` 
- set `view=raw|customer|ops|audit` 
- server projects each event relative to the target view
### Pattern C: observer snapshot polling
Use when:

- a client wants durable truth instead of transient edge events
Mechanism:

- fetch `GET /api/workflows/:id/observer` 
- combine with SSE for change detection
### Pattern D: projection DB subscriptions
Use when:

- subscribers need low-latency reads at scale
- the canonical workflow DB should not serve every UI query
Mechanism:

- consume events
- upsert a denormalized projection table
- let clients read or subscribe to that projection store
### Pattern E: bidirectional lightweight observer session
Use when:

- a UI both watches workflow state and emits follow-up intents
Mechanism:

- observer subscribes to scoped projection
- observer sends new intents for actions, comments, approvals, or edits
- orchestrator remains the only writer of canonical workflow state
This is the preferred interface layer over any workflow because the client does not mutate workflow state directly. It only:

- observes
- requests
- acknowledges
## 8. Orchestrator-Managed Input And Output
The orchestrator is the authority over workflow I/O contracts.

### Input envelope
```json
{
  "name": "repo-analysis",
  "input": "Read repository and derive task plan",
  "variables": {
    "priority": "high",
    "repoPath": "/repos/app"
  },
  "references": [
    { "type": "git", "name": "repo", "reference": "https://github.com/org/repo" }
  ],
  "docs": [
    { "key": "brief", "content": "Focus on architecture and tests." }
  ],
  "metadata": {
    "requestedBy": "ops-console"
  },
  "steps": []
}
```
### Output classes
| Output class | Use |
| ----- | ----- |
| `variables`  | raw step outputs and intermediate values |
| `context.output`  | final primary output for the workflow |
| `artifacts`  | versioned published payloads |
| `files`  | durable outputs for external consumers |
| `sessionRecords`  | client- or machine-facing scoped feeds |
| `sharedDocs`  | generated durable knowledge |
| `references`  | external pointers for downstream work |
### Why orchestrator-managed I/O matters
- Every step reads from a known context surface.
- Every write is auditable.
- Every subscriber can replay from the same durable truth.
- Arbitrary integrations can be normalized into the same runtime model.
## 9. State History, Replay, And Reconstruction
The platform stores enough information to reconstruct workflow state.

### What is stored
- workflow context snapshot
- head chain
- patch bundles
- immutable events
- artifacts
- schedules
- session records in workflow context or projection DB
### Replay model
```mermaid
graph LR
A["Workflow row"] --> B["Current head"]
B --> C["Head history"]
C --> D["Patch bundles"]
D --> E["Reconstructed context"]
A --> F["Events"]
A --> G["Artifacts"]
E --> H["Rebuilt projections"]
F --> H
G --> H
```
### Replay strategies
| Strategy | How |
| ----- | ----- |
| Snapshot-first replay | load workflow context and current head, then read recent events |
| Full rebuild | start from initial patch bundle and replay head chain |
| Projection rebuild | consume events and artifacts to recreate projection tables |
| Observer replay | apply scoped projection function to event history for one observer |
### Replay / rebuild example
```pseudo
workflow = loadWorkflow(workflowId)
heads = loadHeads(workflowId, oldest_first=true)
events = loadEvents(workflowId)

state = {}
for head in heads:
  patch = loadPatchBundle(head.id)
  state = applyPatch(state, patch)

opsProjection = []
for event in events:
  opsProjection.append(projectForView("ops", event.payload))
```
## 10. Arbitrary Deterministic Databases For Subscriptions, State, And Projections
The workflow DB is canonical, but projection stores can be arbitrary if they remain deterministic.

### Deterministic projection rule
A projection database is valid if:

1. It derives only from canonical workflow state, events, or approved external reads.
2. It uses stable keys.
3. It can be rebuilt from source records.
4. It does not become the hidden source of truth.
### Recommended projection table shape
```sql
CREATE TABLE workflow_projections (
  projection_key text primary key,
  workflow_id uuid not null,
  observer_scope text not null,
  version bigint not null,
  state_hash text not null,
  payload_json jsonb not null,
  updated_at timestamptz not null default now()
);
```
### Recommended subscription cursor table
```sql
CREATE TABLE subscription_cursors (
  subscriber_id text not null,
  stream_key text not null,
  last_event_id uuid,
  updated_at timestamptz not null default now(),
  primary key (subscriber_id, stream_key)
);
```
### Deterministic key examples
- `workflow:{workflowId}:view:ops` 
- `workflow:{workflowId}:session:{recordName}` 
- `observer:{observerId}:workflow:{workflowId}:doc:{docKey}` 
### Why arbitrary projection DBs work
The orchestrator never assumes one query engine. It assumes:

- deterministic inputs
- stable mapping logic
- rebuildability
- versioned projection writes
That is enough to support:

- Postgres read models
- key-value stores
- document stores
- UI cache tables
- edge subscription replicas
## 11. Mesh-Like Observer Efficiency
Large observer graphs become expensive if every client replays raw workflow state independently. The efficient pattern is:

1. canonical event emission once
2. deterministic projection fan-out once
3. cheap many-reader subscriptions from scoped views
```mermaid
graph TD
A["Workflow event"] --> B["Projector"]
B --> C["raw view"]
B --> D["customer view"]
B --> E["ops view"]
B --> F["audit view"]
B --> G["session record feeds"]
C --> H["many raw observers"]
D --> I["many customer observers"]
E --> J["many ops observers"]
F --> K["many audit observers"]
G --> L["DOM/table subscribers"]
```
### Efficiency rules
- Project once per event, not once per subscriber.
- Keep projection payloads small and purpose-built.
- Use stable output shapes.
- Let SSE notify and snapshots supply durable state.
- Batch projector writes when fan-out is high.
- Version projection rows so clients can de-duplicate.
## 12. Creating And Managing Projections
### Projection contract
```ts
type ProjectionWriter = {
  key(event): string
  shouldHandle(event): boolean
  buildState(previousState, event, workflow): object
  write(key, state, version): Promise<void>
}
```
### Current built-in projection modes
- raw
- customer
- ops
- audit
- session record output
- artifact output
### Projection lifecycle
1. Receive event.
2. Select projector(s).
3. Load previous projection state if needed.
4. Build next deterministic state.
5. Write versioned projection.
6. Expose to observers.
### Example: table feed projection
```pseudo
if event.type == "chain.completed":
payload = workflow.context.output.rows
writeProjection(
  key = "workflow:" + workflow.id + ":table",
  state = { rows: payload, updatedAt: now() },
  version = workflow.headVersion
)
```
## 13. Secure Observer-Relative Data
The same workflow can expose different payloads to different observers. In more advanced cases, the same document or event stream can be intentionally meaningful only to the correct observer.

### Design goal
Expose one canonical workflow while ensuring:

- the correct observer sees useful data
- the wrong observer sees meaningless, partial, or shuffled data
- the orchestrator can still replay and audit everything
### Recommended pattern
Store:

- canonical raw payload
- projection policy
- deterministic transform metadata
- observer scope version
Do not store:

- untracked random per-delivery mutations
- observer-side hidden state as the only source of meaning
### Deterministic observer-relative transform
```pseudo
function projectForObserver(rawPayload, observerId, workflowId, scopeVersion):
seed = hash(workflowId + ":" + observerId + ":" + scopeVersion)
visibleFields = policyForObserver(observerId)
masked = maskFields(rawPayload, visibleFields)
shuffled = deterministicShuffle(masked.fragments, seed)
tokens = mapFragmentsWithDeterministicAliases(shuffled, seed)
return {
  observerId,
  scopeVersion,
  payload: tokens,
  transformHash: hash(tokens)
}
```
### Example
Canonical document:

```json
{
  "customerName": "A. Rivera",
  "riskScore": 812,
  "routingReason": "Repeated ACH reversals",
  "internalFlag": "fraud-watch"
}
```
Correct ops observer:

```json
{
  "recordId": "wf-123",
  "customerName": "A. Rivera",
  "riskScore": 812,
  "routingReason": "Repeated ACH reversals"
}
```
Incorrect customer observer:

```json
{
  "recordId": "wf-123",
  "customerName": "A. Rivera",
  "status": "under review",
  "detail": "Additional verification in progress"
}
```
Incorrect third-party observer with no scope:

```json
{
  "recordId": "wf-123",
  "fragments": ["slot-2", "slot-7", "slot-1"],
  "tokens": ["view-denied", "opaque", "opaque"]
}
```
### Why this is still replayable and auditable
- The canonical raw payload remains stored.
- The projection policy is versioned.
- The transform seed is deterministic from stored identifiers.
- The orchestrator can recompute exactly what any observer should have seen.
This gives you:

- auditability
- deterministic replay
- per-observer least-information delivery
- centralized control from the secure orchestrator
## 14. How The System Supports Any Domain
The runtime is domain-agnostic because it only requires:

- a workflow type
- intent types
- handlers
- projection rules
Everything else is domain payload.

Examples:

| Domain | Workflow context | Intents | Projections |
| ----- | ----- | ----- | ----- |
| banking | balance, risk, notes | checks, override, review | customer, ops, audit |
| developer tooling | files, symbols, prompts | analyze, summarize, fix | IDE panel, task table |
| logistics | shipment refs, route state | assign, reroute, confirm | dispatcher, customer, warehouse |
| healthcare operations | case refs, claims, docs | triage, request info, approve | member, provider, auditor |
## 15. Plugins, New Intent Types, And Extensions
### Extension path for a new intent type
1. Add intent constant to contracts.
2. Define payload shape.
3. Add processor handler.
4. Add API entrypoint or builder block.
5. Emit events.
6. Add projection logic.
7. Add smoke tests.
### Concrete extension example: `document.parse` 
```ts
export const INTENT_TYPES = {
  ...existing,
  DOCUMENT_PARSE: "document.parse"
}
```
```pseudo
switch (intent.type):
case "document.parse":
  file = loadReference(intent.payload.fileRef)
  parsed = parseDocument(file, intent.payload.mode)
  context.variables.parsedDocument = parsed
  emit("document.parsed", { fields: parsed.fields.length })
  commitWorkflowUpdate(...)
```
### Builder block example
```json
{
  "type": "document.parse",
  "sourceRef": "invoicePdf",
  "mode": "ocr+fields",
  "outputKey": "parsedInvoice"
}
```
## 16. Tradeoffs And Alternatives
### Why this design was chosen
| Decision | Why |
| ----- | ----- |
| Intent log before execution | decouples request acceptance from execution |
| Worker claim model | supports background, retryable, observable work |
| Event + head history | enables replay and audit |
| Scoped projections | keeps clients simple and least-privilege |
| Deterministic projection stores | allows scaling reads without hidden state |
### Tradeoffs
| Tradeoff | Cost | Benefit |
| ----- | ----- | ----- |
| More records per workflow | extra storage | replay, audit, debugging |
| Projection layer | more moving parts | cheap read fan-out and scoped security |
| Intent indirection | slightly more latency | reliability, decoupling, retries |
| Canonical state plus projections | duplication | performance and interface isolation |
### Comparison to alternatives
| Approach | Weakness compared to this model |
| ----- | ----- |
| direct RPC only | poor replay, audit, and subscription support |
| client-managed state transitions | weak control and inconsistent projections |
| queue-only async jobs | good execution decoupling, poor workflow queryability |
| event sourcing without scoped projections | replay exists, but clients pay too much reconstruction cost |
| denormalized read-model only | fast reads, weak canonical audit source |
## 17. Recommended Engineering Rules
1. Never let external clients write canonical workflow state directly.
2. Treat projections as rebuildable, never authoritative.
3. Make idempotency keys deterministic.
4. Prefer small, typed intents over giant opaque commands.
5. Emit events for every state boundary worth auditing.
6. Shape outputs before exposing them to subscribers.
7. Keep observer-relative security logic deterministic and versioned.
8. Store enough metadata to rebuild any projection exactly.
## Deterministic Intent Surface Plugin System
Runtime Grid now exposes a deterministic hypermedia-style affordance layer on top of workflow and session state.

It behaves like HATEOAS for orchestrated work, but the controls are:

- observer-relative
- policy-shaped
- state-deterministic
- produced by pluggable intent packs
The core contract is delivered through:

- `GET /api/workflows/:id/projection` 
- `GET /api/workflows/:id/intent-surface` 
- `GET /api/workflows/:id/affordances` 
- `POST /api/workflows/:id/intents/:intentKey` 
This keeps frontend launch surfaces thinner because the backend ships the next-valid controls, required inputs, disable reasons, and execution routes.

## 18. Related Implementation Files
- [﻿packages/core/src/runtime.js](../packages/core/src/runtime.js) 
- [﻿packages/core/src/processor.js](../packages/core/src/processor.js) 
- [﻿packages/core/src/builder.js](../packages/core/src/builder.js) 
- [﻿packages/core/src/db.js](../packages/core/src/db.js) 
- [﻿packages/contracts/src/index.js](../packages/contracts/src/index.js) 
- [﻿apps/api/src/index.js](../apps/api/src/index.js) 
- [﻿apps/worker/src/index.js](../apps/worker/src/index.js) 




<!--- Eraser file: https://app.eraser.io/workspace/4915YmVcxVEPus9TmvA0 --->