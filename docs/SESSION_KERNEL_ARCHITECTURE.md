# Session Kernel Architecture

## Purpose

The session kernel is the observer-relative runtime inside Runtime Grid. It treats one workflow as a closed execution scope shared by multiple subscribers, while keeping:

- one canonical session state
- one bounded tunnel memory
- many observer-relative projections
- many observer-relative intent surfaces
- one append-only event and receipt trail

This is the runtime for "same reality, different valid views" work.

## Core Primitives

### Session

A `Session` is a workflow record with `type = session_kernel`. It owns canonical state, participant membership, receipts, checkpoints, artifacts, and the current workflow head.

```js
{
  id: "workflow-uuid",
  type: "session_kernel",
  status: "processing",
  current_head_id: "head-uuid",
  context_json: {
    kernel: {
      sessionType: "approval_session",
      title: "Merchant review",
      status: "waiting_for_customer",
      closed: false
    },
    metadata: {},
    policy: {},
    tunnel: {
      contextRefs: {},
      artifactRefs: [],
      machineRefs: { phase: "waiting_for_customer" },
      stepOutputs: {},
      carry: {},
      recentActions: []
    },
    screens: {},
    domain: {}
  }
}
```

### Tunnel Memory

`tunnel` is bounded working memory carried by the orchestrator between steps and transitions.

It is reserved for:

- `contextRefs`: stable references to structured state
- `artifactRefs`: references to durable outputs
- `machineRefs`: phase, screen, machine position
- `stepOutputs`: recent deterministic step outputs
- `carry`: lightweight values needed by later transitions
- `recentActions`: short local trail for quick projection summaries

### Observer

An `Observer` is a participant in a session. Each observer has:

- `observer_id`
- `role`
- `display_name`
- `policy_json`
- independent subscription state

Observers share canonical state but never share identical exposure by default.

### Projection

A `Projection` is a derived observer-relative view of the session. It is UI-ready and should be deterministic from:

- canonical session state
- observer identity and role
- participant list
- recent receipts or checkpoints if needed

Projection is not edited directly by UI code.

### Intent Surface

An `IntentSurface` is the set of next-valid intents available to one observer right now.

It is derived from:

- current canonical state
- observer role and policy
- current machine position
- previous events and decisions
- intent handler availability rules

### Action, Event, Receipt, Checkpoint

- `Action`: the semantic mutation performed by an intent handler
- `Event`: append-only log entry describing transitions and observable state changes
- `Receipt`: durable record of who executed what, with resulting state hash
- `Checkpoint`: explicit rebuild anchor tied to a workflow head and state hash

## Runtime Components

```mermaid
flowchart LR
    UI["UI / API client"] --> API["Session Kernel API"]
    API --> Runtime["SessionKernelRuntime"]
    Runtime --> Store["RuntimeStore + Postgres"]
    Runtime --> IntentReg["SessionIntentRegistry"]
    Runtime --> ProjectionReg["SessionProjectionRegistry"]
    Worker["Background worker"] --> Runtime
    Store --> WF["workflows / heads / patch_bundles"]
    Store --> Intents["intents / claims"]
    Store --> Events["events"]
    Store --> Receipts["session_receipts"]
    Store --> Checkpoints["session_checkpoints"]
    Store --> Subs["session_participants / session_subscriptions"]
    Store --> Artifacts["artifacts"]
```

## Records Required To Run

The minimum complete runtime uses these records:

- `workflows`
- `heads`
- `patch_bundles`
- `intents`
- `claims`
- `events`
- `artifacts`
- `session_participants`
- `session_subscriptions`
- `session_receipts`
- `session_checkpoints`

## End-To-End Execution Flow

```mermaid
sequenceDiagram
    participant Customer
    participant API as Session API
    participant DB as Postgres
    participant Worker
    participant Kernel as SessionKernelRuntime
    participant Ops

    Customer->>API: POST /api/session-kernel/sessions
    API->>Kernel: createSession(...)
    Kernel->>DB: insert workflow, head, participants, receipt, checkpoint, events
    API-->>Customer: sessionId

    Customer->>API: GET observer snapshot
    Ops->>API: GET observer snapshot
    API->>Kernel: getObserverSnapshot(sessionId, observerId)
    Kernel->>DB: read session + participants + receipts + events
    Kernel-->>API: projection + intentSurface + history
    API-->>Customer: customer-relative view
    API-->>Ops: ops-relative view

    Ops->>API: POST intent request_info
    API->>Kernel: queueIntent(...)
    Kernel->>DB: insert intent
    API-->>Ops: accepted

    Worker->>DB: claim pending intent
    Worker->>Kernel: processIntent(intent)
    Kernel->>DB: lock workflow, mutate context, append head, receipt, checkpoint, events

    Customer->>API: SSE poll / observer refresh
    Ops->>API: SSE poll / observer refresh
    API->>Kernel: getObserverSnapshot(...)
    Kernel-->>API: updated relative projections + intent surfaces
    API-->>Customer: customer sees request for info
    API-->>Ops: ops sees waiting state
```

## Canonical State, Projection, And Intent Separation

The runtime keeps three distinct layers:

### Canonical state

Stored in `workflows.context_json`. Mutated only through the runtime.

### Projection

Built by a registered projection builder. Safe to tailor aggressively for the observer because it is derived and disposable.

### Intent surface

Built by registered intent handlers. It represents allowed next moves, not general command availability.

That separation is why the same session can safely power customer, ops, audit, kiosk, mobile, or service-to-service interfaces without duplicating business logic.

## Observer Pattern Options

The current implementation uses REST snapshots plus SSE refresh polling because it fits the repo and is easy to scale later.

Supported and future-compatible patterns:

- snapshot query only
- snapshot + SSE refresh
- snapshot + websocket diff stream
- queue/pubsub fanout backed by the same event log
- materialized projection cache for high-fanout readers

Transport never owns truth. Transport only ships derived updates.

## Why The Design Looks This Way

### Reuse existing workflow infrastructure

The kernel stores sessions in the existing workflow/head/intent/event spine. That avoids parallel persistence models and gives instant support for worker claiming, durable revisions, existing events, and artifacts.

### Least exposure by default

Projection and intent availability are observer-relative. The UI never receives more than it needs.

### Plugin seams instead of switch statements

New intent types register into `SessionIntentRegistry`. New projections register into `SessionProjectionRegistry`. The core runtime does not need per-domain branching.

### Replay first

Every meaningful transition generates a receipt, checkpoint, and events. That makes debugging and rehydration practical without requiring full event sourcing of every external side effect.

## Projection Flow

```mermaid
flowchart TD
    State["workflow.context_json"] --> Observer["observer + policy"]
    Participants["session_participants"] --> Builder["projection builder"]
    Receipts["recent receipts"] --> Builder
    Builder --> Projection["UI-ready projection"]
    Projection --> Screen["screen"]
    Projection --> Blocks["blocks"]
    Projection --> Summary["summary"]
    Projection --> Surface["intentSurface"]
```

## Intent Resolution Flow

```mermaid
flowchart TD
    Context["canonical state"] --> Check["handler.isAvailable(...)"]
    Observer["observer role/policy"] --> Check
    Participants["participants"] --> Check
    Check --> Descriptor["intent descriptor"]
    Descriptor --> Surface["observer intent surface"]
```

Each descriptor includes:

- `intentKey`
- `label`
- `description`
- `requiredInputs`
- `allowedActorTypes`
- `transitionTarget`
- `visibilityRules`

## Deterministic Intent Surface Plugin System

The session kernel now participates in the broader deterministic intent surface layer used across the repo.

The launch system should consume backend-derived intent surfaces the same way a client consumes hypermedia controls, except the controls are observer-relative, policy-shaped, and state-deterministic.

For session workflows that means:

- the same approval-session plugin still owns the truth for next-valid actions
- the generic workflow affordance endpoint can project those actions without a session-specific frontend
- the same execution contract shape is used by both the session demo and production launch views

Per observer, the contract includes:

- observer identity and role
- projection version and state hash
- deterministic intent descriptors
- input contracts
- visibility and enablement rules
- execution route references
- delegated execution metadata

## Replay And Rebuild

The runtime stores enough durable data to rebuild progression reliably:

1. load workflow context and current head
2. load receipts, checkpoints, and events
3. select a checkpoint as the anchor
4. replay forward conceptually using subsequent receipts and events
5. regenerate current projection by rerunning the projection builder

Current implementation stores canonical post-transition context in the workflow row and uses checkpoints plus receipts for audit and rebuild support. This is intentionally simpler than full event-sourced reconstruction of every external side effect.

### Replay example

```js
const checkpoint = latestCheckpoint(sessionId);
const workflow = loadWorkflow(sessionId);
const receipts = listReceiptsAfter(checkpoint.created_at);
const projection = buildProjection({
  workflow,
  observer,
  receipts
});
```

## Orchestrator-Managed Input And Output

The secure orchestrator owns all mutation and durable writes.

Inputs enter as:

- session creation payloads
- intent submissions
- deterministic attached inputs in `payload_json.inputs`

Outputs leave as:

- canonical state updates in `context_json`
- artifacts
- receipts
- checkpoints
- events
- observer-relative projections
- refreshed intent surfaces

Clients do not mutate state directly. They request an intent, then observe the result.

## Scoped Lightweight Bidirectional Subscriptions

The API exposes:

- `GET /api/session-kernel/sessions/:id/observer?observerId=...`
- `GET /api/session-kernel/sessions/:id/stream?observerId=...`

That stream is the interface layer over any session workflow:

- observer connects with session id and observer id
- kernel recomputes projection and intent surface
- subscription state is updated in `session_subscriptions`
- client receives only the observer-relative screen and actions

This stays lightweight because subscribers do not receive raw canonical state unless their role explicitly requires it.

## Arbitrary Deterministic Databases For Subscriptions And Projections

The runtime assumes a deterministic primary store for canonical state and subscription checkpoints. In this repo that store is Postgres.

The pattern also supports:

- Postgres canonical state + Redis ephemeral fanout
- Postgres canonical state + SQLite edge cache
- Postgres canonical state + per-client projection tables

The rule is:

- canonical writes happen once in the secure orchestrator
- projections can be rebuilt deterministically from canonical state plus observer context
- subscriptions record only enough state to resume efficiently

## Keeping Mesh-Like Subscriptions Efficient

Efficiency comes from:

- single canonical session write per transition
- observer-relative projection generation on demand
- per-observer subscription records with `last_event_id` and projection hash
- bounded recent receipts rather than unlimited hot memory
- SSE refresh that only emits when new relevant events arrive

For larger scale, add projection caches keyed by `(sessionId, observerId, headId)`, broker-backed fanout, event-type filtering, and subscription sharding by session id.

## Creating And Managing Projections

A projection builder is registered once per session type.

```js
projectionRegistry.register({
  sessionTypes: ["approval_session"],
  build({ workflow, context, observer, participants, receipts, intentSurface }) {
    return {
      sessionId: workflow.id,
      observer: { observerId: observer.observer_id, role: observer.role },
      screen: { id: "ops-review", blocks: [] },
      intentSurface
    };
  }
});
```

Projection builders should avoid direct DB writes, ad hoc UI flags stored in canonical state, and observer-specific mutations.

## Adding New Intent Types

```js
intentRegistry.register({
  key: "session.case.assign",
  sessionTypes: ["case_session"],
  allowedRoles: ["ops"],
  isAvailable({ context, observer }) {
    return observer.role === "ops" && context.kernel.status === "submitted";
  },
  describe({ observer }) {
    return {
      intentKey: "session.case.assign",
      label: "Assign case",
      requiredInputs: [{ key: "assignee", type: "text", required: true }],
      allowedActorTypes: ["ops"],
      visibilityRules: { observerRole: observer.role }
    };
  },
  execute({ context, inputs }) {
    context.domain.assignee = inputs.assignee;
    context.kernel.status = "assigned";
    return {
      context,
      summary: `Assigned to ${inputs.assignee}`,
      receiptPayload: { assignee: inputs.assignee }
    };
  }
});
```

## Example Vertical Slice In This Repo

The first complete slice is `approval_session`:

- customer creates a request
- ops sees the same session through a richer review projection
- ops can request info, approve, reject, or close
- customer only sees customer-valid intents
- both observers share one canonical session state
- each transition creates receipts, checkpoints, heads, and events

## Observer-Relative Security Example

The same session document can be meaningful only to the correct observer by deriving data relative to observer context.

```js
const sharedDecision = {
  decisionId: "dec-123",
  internalReason: "risk-score-97",
  publicReason: "Additional review required"
};

function projectDecision(observer) {
  if (observer.role === "ops") return sharedDecision;
  return {
    decisionId: sharedDecision.decisionId,
    publicReason: sharedDecision.publicReason
  };
}
```

Incorrect observers still receive deterministic but incomplete data. Replay remains valid because the secure orchestrator stores full canonical state, projection rules are deterministic, and receipts capture who saw and did what.

## Bare-Metal / Minimal Setup

Minimum local stack:

1. Postgres
2. API service
3. worker service
4. one client that can call REST and optionally SSE

Minimal boot sequence:

```powershell
cd infra
docker compose up -d postgres api worker docs-site
node scripts/api-smoke-test.js
```

Manual flow:

1. `POST /api/session-kernel/sessions`
2. `GET /api/session-kernel/sessions/:id/observer?observerId=customer-1`
3. `GET /api/session-kernel/sessions/:id/observer?observerId=ops-1`
4. `POST /api/session-kernel/sessions/:id/intents/session.approval.request_info`
5. observe updated projections and history

## API Surface

Current routes:

- `POST /api/session-kernel/sessions`
- `GET /api/session-kernel/sessions/:id`
- `POST /api/session-kernel/sessions/:id/participants`
- `GET /api/session-kernel/sessions/:id/participants`
- `GET /api/session-kernel/sessions/:id/subscriptions`
- `GET /api/session-kernel/sessions/:id/projection`
- `GET /api/session-kernel/sessions/:id/intent-surface`
- `GET /api/session-kernel/sessions/:id/observer`
- `POST /api/session-kernel/sessions/:id/intents/:intentKey`
- `GET /api/session-kernel/sessions/:id/history`
- `POST /api/session-kernel/sessions/:id/checkpoints`
- `GET /api/session-kernel/sessions/:id/checkpoints`
- `GET /api/session-kernel/sessions/:id/stream`

## Tradeoffs

### Chosen

- reuse workflow infrastructure instead of building a separate session stack
- store current canonical state directly for fast reads
- use receipts and checkpoints for replay support
- keep projection and intent resolution as pure derivation layers

### Not chosen in this pass

- full distributed mesh execution
- full external side-effect event sourcing
- websocket-only transport
- per-observer canonical state copies

## Extension Points

- add new `sessionType` values
- register new intent handlers
- register new projection builders
- add new transport adapters over the same snapshot model
- add observer-relative field obfuscation policies
- add external artifact stores while keeping receipt and checkpoint anchors

## Files

Primary implementation files:

- `packages/core/src/session-kernel.js`
- `packages/core/src/session-kernel-approval.js`
- `apps/api/src/session-kernel-routes.js`
- `apps/docs-site/public/session-kernel.html`
- `infra/db/003_session_kernel.sql`

The session kernel is intentionally narrow: reliable canonical state, deterministic projections, deterministic next-valid intent surfaces, and replayable transition history.
