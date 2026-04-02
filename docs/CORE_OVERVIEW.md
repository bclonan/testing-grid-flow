# Runtime Grid Core Overview

This is the single best overall view of the project as it exists today.

Use this file when you want to understand:

- what Runtime Grid is
- what is already implemented
- what apps, packages, demos, and operators exist
- how the system works end to end
- how to start using it locally
- where to go next for deeper architecture or extension details

## What Runtime Grid Is

Runtime Grid is an intent-first orchestration runtime for shared workflows, scoped sessions, and observer-relative views.

The system is built around one core idea:

```text
submit intent -> persist canonical state -> background worker executes -> runtime emits events and receipts -> observers subscribe to scoped projections -> next-valid intents are derived by the backend
```

That makes it useful for:

- workflow orchestration
- shared case or request handling
- customer and ops flows over the same underlying workflow
- machine-to-machine runs
- deterministic builder chains
- observer-relative UIs
- document and artifact unification
- replay, audit, and checkpoint-oriented execution

## Current Status

This repository is not a loose prototype anymore. It is a working local/internal orchestration platform with:

- a PostgreSQL-backed canonical runtime
- a worker-driven intent execution path
- deterministic intent surfaces
- a session kernel for shared scoped execution
- a block-based workflow builder
- frontend/service connectors
- live demos and operator pages
- unit, smoke, Playwright, and load-test entry points

It is strong for local and trusted-environment use.

It is not fully production-ready yet in the strict sense because the remaining hardening work still includes:

- authentication and authorization
- stricter secrets management
- tighter policy controls for trusted-only builder capabilities
- broader production telemetry and deployment hardening

## What Is Implemented

### Canonical Runtime

Implemented:

- workflows
- workflow heads
- patch bundles
- intents
- intent claims
- schedules
- events
- notes
- artifacts
- benchmark runs as durable workflow-backed records

### Builder And Chain Execution

Implemented:

- `POST /api/builder/run` creates workflows plus `chain.run` intents
- worker executes chains in the background
- sequential and parallel block execution
- prompt, provider prompt, DB, API, web search, file, transform, and context blocks
- structured context carry between steps
- shared docs, refs, metadata, files, and session records
- simple template references like `{input}` and `{{input}}`

### Session Kernel

Implemented:

- closed shared sessions
- participants, observers, and connection identities
- observer-relative projections
- observer-relative intent surfaces
- receipts and checkpoints
- replay-oriented history
- shared approval flow proving different observers see different next-valid actions from the same underlying session

### Deterministic Intent Surface Layer

Implemented:

- backend-derived affordance contracts
- per-observer next-valid actions
- reusable intent-surface UI helpers
- production launch-flow integration
- plugin-style intent packs

### Frontend And Service Integration

Implemented:

- connector package with workflow, builder, machine-run, and subscription helpers
- session-scoped store helpers for ids, refs, hashes, and views
- generated frontend hookup snippets from the builder
- examples for DOM/table updates from backend-driven workflow changes

### Demos And Operator Surfaces

Implemented:

- docs hub
- AI task bot
- workflow builder
- workflow list/detail observer surfaces
- session-kernel demo
- scoped multi-subscriber channel demo
- machine runner
- observer backend explorer
- storage manager
- runtime metrics
- universal substrate view
- grid collapse/expansion demo

## Mental Model

Think of the project in layers:

```mermaid
flowchart TD
    A["Frontend / Service / Builder / Machine Runner"] --> B["Intent Submission"]
    B --> C["API"]
    C --> D["Canonical Postgres Runtime"]
    D --> E["Worker"]
    E --> F["Transition Execution"]
    F --> G["Events / Receipts / Artifacts / Context Updates"]
    G --> H["Projection Engine"]
    G --> I["Intent Surface Resolver"]
    H --> J["Observer-Relative Views"]
    I --> K["Next-Valid Actions"]
    J --> L["Browsers / Services / Machines"]
    K --> L
```

Or more simply:

```text
intent -> observe -> execute -> emit -> project -> subscribe -> next intent
```

## Workspace Layout

### Apps

| App | Role | Default URL |
|---|---|---|
| `apps/api` | API and orchestration surface | `http://localhost:3000` |
| `apps/worker` | background intent and schedule execution | none |
| `apps/customer-web` | customer-facing example UI | `http://localhost:3001` |
| `apps/bank-ops-web` | ops-facing example UI | `http://localhost:3002` |
| `apps/docs-site` | docs, demos, operator tools | `http://localhost:3003` |
| `apps/workflow-builder-web` | block-based builder UI | `http://localhost:3004` |

### Packages

| Package | Role |
|---|---|
| `packages/core` | runtime logic, builder runtime, session kernel, deterministic intent surfaces |
| `packages/contracts` | shared DTO/contract definitions |
| `packages/connectors` | frontend and service connector helpers |
| `packages/benchmark-kit` | benchmark tooling |
| `packages/grid-engine` | grid encoding/decoding and related runtime helpers |
| `packages/observers` | observer-related utilities |
| `packages/projector` | projection-related helpers |

## Core Runtime Objects

The runtime revolves around a small set of durable concepts:

| Object | Meaning |
|---|---|
| `workflow` | the canonical orchestration anchor |
| `head` | the latest committed state pointer |
| `intent` | a requested transition to be executed by the runtime |
| `event` | an append-only record of meaningful change |
| `receipt` | an execution record explaining what happened |
| `artifact` | a saved output, file reference, or result payload |
| `session` | a closed shared execution scope over a workflow |
| `participant` | durable actor identity inside a session |
| `observer` | scoped view identity |
| `connection` | live browser/service/process attachment |
| `projection` | observer-relative derived view |
| `intent surface` | backend-derived next-valid actions for that observer right now |
| `checkpoint` | restorable point for replay or resume |

## End-To-End Flow

```mermaid
sequenceDiagram
    participant U as "User / Browser / Service"
    participant A as "API"
    participant DB as "Postgres Runtime"
    participant W as "Worker"
    participant P as "Projection + Intent Surface"

    U->>A: Submit workflow or session intent
    A->>DB: Persist workflow, context, and queued intent
    A-->>U: Return workflow/session id
    W->>DB: Claim pending intent
    W->>W: Execute transition or builder steps
    W->>DB: Commit state, events, receipts, artifacts
    P->>DB: Derive scoped projection + next-valid intents
    U->>A: Fetch snapshot or subscribe
    A-->>U: Return observer-relative projection + intent surface
```

## How It Communicates

There are three important communication paths:

### 1. Command Path

- builder, frontend, service, or machine submits an intent or workflow request
- API validates and persists the request
- worker claims and executes it

### 2. Observation Path

- clients fetch snapshots
- clients subscribe to live workflow/session streams
- operator pages query metrics, storage, and observer state

### 3. Derived UI Path

- backend computes projection from canonical state
- backend computes next-valid actions from state, observer, and policy
- frontend renders what the backend says is visible and allowed

## Demos And Operator Pages

These are the main live surfaces:

| Page | Purpose |
|---|---|
| `http://localhost:3003/` | docs hub and demo launcher |
| `http://localhost:3003/ai-task-bot.html` | orchestration client / task bot |
| `http://localhost:3003/workflows.html` | live workflow list and detail views |
| `http://localhost:3003/session-kernel.html` | shared session / observer-relative approval demo |
| `http://localhost:3003/machine-runner.html` | machine-facing run launcher |
| `http://localhost:3003/observer-backend.html` | workflow observer inspection |
| `http://localhost:3003/storage-manager.html` | storage, encode/decode, and DB inspection surface |
| `http://localhost:3003/runtime-metrics.html` | live connection, workflow, and DB metrics |
| `http://localhost:3003/universal-substrate.html` | document and artifact unification view |
| `http://localhost:3003/grid-collapse-expansion.html` | canonical anchor vs observer expansion demo |
| `http://localhost:3004` | block-based workflow builder |
| `http://localhost:3001` | customer example UI |
| `http://localhost:3002` | ops example UI |

## How To Use It

### Start The Stack

```powershell
.\START.ps1
```

Or manually:

```powershell
cd infra
docker compose up -d --build
```

### Fastest First Run

1. Open `http://localhost:3004`
2. Pick a starter recipe
3. Add input, variables, and blocks
4. Submit the workflow intent
5. Watch outputs and generated hookup code

### Best Demo For Shared Scoped Behavior

1. Open `http://localhost:3003/session-kernel.html`
2. Create a shared approval session
3. Observe customer and ops projections
4. Execute the next-valid intents shown for each observer

### Best Demo For Grid Topology

1. Open `http://localhost:3003/grid-collapse-expansion.html`
2. Choose an active workflow
3. Compare the canonical anchor with expanded observer and subscription surfaces

## Architecture Summary

The architecture is intentionally split into canonical state, background execution, derived views, and subscriptions.

### Canonical State

Stored durably in Postgres:

- workflows
- heads
- intents
- schedules
- events
- artifacts
- subscriptions
- checkpoints

### Execution

Handled by the worker:

- claim queued intents
- execute builder/session/runtime transitions
- write receipts, artifacts, and state updates
- trigger derived surfaces

### Projection

Derived from canonical state:

- raw workflow views
- customer views
- ops views
- audit views
- session-kernel observer views

### Intent Resolution

Derived from:

- current canonical state
- observer identity
- role/policy
- session/workflow lineage

### Subscription Fabric

Handled through:

- snapshot fetches
- workflow and session observe endpoints
- SSE-style live updates where used
- reconnectable observer and connection records

## What The Builder Does

The builder is not a separate toy runtime. It is a client over the same orchestration engine.

It supports:

- prompts and provider prompts
- DB test/read/execute blocks
- API call blocks
- GitHub and Google Docs style API-backed blocks
- web research blocks
- file read/write blocks
- transforms, templates, regex extraction, math, and conditionals
- context merge blocks
- session record blocks
- delay/wait blocks
- parallel groups

Each step can read:

- `{input}`
- workflow variables
- prior `outputKey` values
- nested structured results like `{apiResult.body.ok}`

## What The Session Kernel Adds

The session kernel turns a workflow into a shared scoped runtime:

- multiple browsers or services can attach to the same `:id`
- different observers get different projections
- different observers get different next-valid intent surfaces
- actions still mutate one canonical underlying reality

This is the foundation for shared case handling, review workflows, and observer-relative collaboration.

## Validation And Integrity

Main commands:

```powershell
npm test
npm run test:smoke
npm run test:e2e:chromium
npm run load:test
```

What is covered:

- unit behavior for core runtime helpers
- smoke verification for the API and main runtime flows
- Playwright coverage for apps and demos
- load-oriented verification through the benchmark path

## What To Read Next

Read these in order if you want the full system picture:

1. [../README.md](../README.md)
2. [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md)
3. [SESSION_KERNEL_ARCHITECTURE.md](SESSION_KERNEL_ARCHITECTURE.md)
4. [PROMPT_INTENT_COMPOSITION.md](PROMPT_INTENT_COMPOSITION.md)
5. [WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md](WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md)
6. [FRONTEND_CONNECTORS_AND_PLUGIN.md](FRONTEND_CONNECTORS_AND_PLUGIN.md)
7. [OBSERVABILITY_AND_METRICS.md](OBSERVABILITY_AND_METRICS.md)
8. [UNIVERSAL_SUBSTRATE_AND_DOCUMENT_UNIFICATION.md](UNIVERSAL_SUBSTRATE_AND_DOCUMENT_UNIFICATION.md)
9. [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)

## Short Version

Runtime Grid is a shared orchestration substrate:

- one canonical workflow/session reality
- many scoped observers
- backend-derived next-valid actions
- durable events, artifacts, and checkpoints
- builder, session, machine, and frontend surfaces over the same runtime

If you want one file that explains the whole project at a practical level, this is that file.
