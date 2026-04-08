# Runtime Grid Platform Handbook

This is the canonical handbook for the whole Runtime Grid platform.

Use it when you want one place that explains:

- what the platform is
- what is implemented today
- how the core runtime works
- what the math and substrate layers mean
- which apps, demos, and operator pages exist
- how to use the system locally
- what is hardened and what is still a production boundary

For deeper detail, this handbook links out to the more focused engineering docs.

## 1. What Runtime Grid Is

Runtime Grid is an intent-first orchestration platform built around one durable rule:

```text
submit intent -> persist canonical state -> execute in the background -> emit events and receipts -> derive observer-relative views -> derive next-valid actions -> continue from the same anchor
```

The platform is not a collection of disconnected demos. It is one shared runtime that supports:

- workflow orchestration
- session-based shared execution
- observer-relative UI projections
- backend-derived intent surfaces
- machine-facing idempotent runs
- document and artifact unification
- content-addressed storage and replay
- research overlays on top of canonical bytes

## 2. The Core Thesis

Runtime Grid keeps workflow truth in one durable anchor instead of scattering it across:

- frontend-local state
- backend process memory
- queue payloads
- per-role response models
- one-off tool executions

The platform always tries to keep these concerns separated:

- canonical state
- requested work
- background execution
- append-only history
- observer-relative projection
- next-valid actions

That separation is what lets the same runtime support customer/ops workflows, machine runs, builder chains, session-based approvals, document unification, and grid-storage replay without inventing a new execution model for each one.

## 3. Mental Model

The shortest honest model is:

```text
input -> intent -> canonical workflow/session state -> worker execution -> events/receipts/artifacts -> scoped projections -> next-valid intents
```

There are three important surfaces:

1. Canonical runtime surface
   This is the durable anchor in Postgres plus runtime-data artifacts.
2. Observer surface
   This is what browsers, operators, services, or machines can see from the same anchor.
3. Intent surface
   This is what the backend says is valid to do next for one observer right now.

## 4. Main Runtime Objects

These are the main concepts that make the platform work.

| Object | Meaning |
|---|---|
| `workflow` | canonical orchestration anchor |
| `head` | latest committed state pointer |
| `intent` | requested unit of work or transition |
| `claim` | worker lease over an intent |
| `event` | append-only transition record |
| `receipt` | durable execution record |
| `artifact` | saved output, file reference, or derived result |
| `checkpoint` | replay/resume anchor |
| `session` | closed shared execution scope |
| `participant` | durable actor identity inside a session |
| `observer` | relative view identity |
| `connection` | live browser/service/process attachment |
| `projection` | observer-relative derived state |
| `intent surface` | backend-derived next-valid actions |
| `binding` | access/share handle layered over canonical stored content |
| `storage key` | content hash identity for stored bytes |

## 5. System Architecture

At a high level:

```text
frontend / service / builder / machine runner
  -> API
  -> canonical Postgres runtime
  -> worker claims intents
  -> worker executes transitions or chains
  -> runtime writes heads, events, receipts, artifacts, storage metadata
  -> projection layer derives scoped views
  -> intent-surface layer derives next-valid actions
  -> browsers / services / operators observe and continue
```

Main implementation pieces:

| Layer | What it does | Current implementation |
|---|---|---|
| API gateway | accepts requests, creates workflows, serves projections, metrics, storage, sessions | `apps/api/src/index.js` |
| Worker | claims and executes intents and schedules | `apps/worker/src/index.js`, `packages/core/src/processor.js` |
| Canonical runtime | persists workflows, heads, events, artifacts, grid-storage state | `packages/core/src/runtime.js` |
| Builder runtime | executes chain steps, context carry, parallel groups, output shaping | `packages/core/src/builder.js` |
| Session kernel | shared session model, projections, checkpoints, receipts, intent surfaces | `packages/core/src/session-kernel.js` |
| Deterministic intent surface | backend-derived affordances for observers | `packages/core/src/intent-surface.js` |
| Grid engine | encoding, chunking, overlays, storage economics, research ledger helpers | `packages/grid-engine/src/index.js`, `packages/grid-engine/src/research.js` |
| Connectors | thin frontend/service integration helpers | `packages/connectors/src/index.js` |

## 6. What Is Implemented

### Canonical workflow runtime

Implemented:

- durable workflows and heads
- queued intents and claims
- append-only events
- artifacts and notes
- workflow-backed benchmark runs
- runtime metrics and topology inspection

### Builder and orchestration runtime

Implemented:

- `POST /api/builder/run`
- worker-driven `chain.run` execution
- sequential and parallel steps
- prompts, transforms, DB calls, API calls, file writes, context merge, regex, output shaping
- simple context references like `{input}` and `{priorOutput}`
- seeded starter templates

### Session kernel

Implemented:

- shared sessions
- participants, observers, and connection ids
- observer-relative projections
- observer-relative intent surfaces
- receipts, checkpoints, and replay-oriented history
- customer/ops approval demo proving different views over one underlying session

### Deterministic intent surface layer

Implemented:

- combined projection + affordance contracts
- per-observer next-valid actions
- reusable frontend affordance rendering
- plugin-style intent packs
- production transaction review integration

### Grid storage substrate

Implemented:

- raw streamed and multipart uploads
- canonical content hash identity
- content-addressed chunks
- NDJSON manifests
- replay and blob retrieval
- indexed bindings over canonical content
- derived overlays and compare output
- repairable manifest and SVG convenience artifacts
- storage economics and reuse metrics

### Research and validation lane

Implemented:

- domain taxonomy
- machine-readable experiment registry
- production lane vs research lane separation
- bounded cross-domain sweep model
- runtime/operator research surfaces

## 7. The Math And Substrate Model

The platform now keeps an explicit boundary between canonical truth and derived math layers.

### Canonical truth

Canonical truth is:

- raw bytes
- content-addressed chunks
- ordered manifest/topology
- deterministic replay

That is the authoritative substrate for exact reconstruction.

### Derived grid/state layer

The grid or torus-style layer is a derived inspection model on top of canonical bytes and state. It exists to help with:

- relative addressing
- sampled state comparison
- generator and lattice views
- boundary and transition analysis
- operator visibility
- research overlays

It does not replace canonical truth.

### Honest current formulation

The most honest current formulation is:

```text
observed system behavior
=
canonical arithmetic / storage / workflow base
+ derived torus-state or lattice layer
+ residual event / transition / memory field
```

For storage, that becomes:

```text
raw bytes
-> chunks
-> manifest
-> replay
-> derived overlays
```

For workflows, that becomes:

```text
intent
-> canonical workflow state
-> event/receipt trail
-> observer-relative projection
-> next-valid intents
```

For research, the current rule is:

```text
no theory or overlay gets promoted into the production path unless it improves a measured target or survives a formal research gate without weakening the live system
```

## 8. Production Surface Vs Research Surface

### Production surface

Production-shaped, practical parts of the system:

- canonical workflow runtime
- worker-based intent execution
- session kernel
- deterministic intent surfaces
- machine runner
- content-addressed storage
- indexed bindings
- replay, blob retrieval, and compare
- runtime metrics
- smoke, unit, and browser regression coverage

### Research surface

Research overlays and bounded experiment areas:

- torus-style or lattice-style overlays
- boundary/transition analysis
- recurrence/depth overlays
- spectral or structural overlays
- family-aware compare views

Research ideas can exist in the product as:

- visualization
- operator analysis
- comparison tooling
- experiment results

They do not become canonical truth automatically.

## 9. Apps, Demos, And Operator Pages

Main surfaces:

| Surface | URL | Purpose |
|---|---|---|
| Docs hub | `http://localhost:3003/` | launch point for docs, demos, and operator tools |
| Platform handbook | `http://localhost:3003/platform-handbook.html` | complete product-level handbook |
| AI Task Bot | `http://localhost:3003/ai-task-bot.html` | orchestration client |
| Workflow Builder | `http://localhost:3004` | plain-language builder and generated hookup code |
| Live Workflows | `http://localhost:3003/workflows.html` | workflow explorer |
| Session Kernel Demo | `http://localhost:3003/session-kernel.html` | shared session and observer-relative views |
| Observer Backend Studio | `http://localhost:3003/observer-backend.html` | inspect workflow observer state |
| Storage Manager | `http://localhost:3003/storage-manager.html` | runtime storage and DB inspection |
| Grid Storage Demo | `http://localhost:3003/grid-storage-substrate.html` | store, replay, bind, compare |
| Grid Research Ledger | `http://localhost:3003/grid-research-ledger.html` | experiment registry and scorecards |
| Runtime Metrics | `http://localhost:3003/runtime-metrics.html` | live topology and DB/runtime pressure |
| Universal Substrate | `http://localhost:3003/universal-substrate.html` | document-unification narrative |
| Grid Collapse Demo | `http://localhost:3003/grid-collapse-expansion.html` | expanded observer surface vs canonical core |
| Machine Runner | `http://localhost:3003/machine-runner.html` | idempotent machine-facing runs |

## 10. How To Use The Platform

### Fastest path

1. Start the stack.
2. Open the builder or AI Task Bot.
3. Pick a starter recipe or describe a workflow.
4. Submit the intent-ready workflow.
5. Observe it through the docs site, workflow list, or session/operator pages.
6. Copy the generated frontend/service integration code if needed.

### Local startup

```powershell
.\START.ps1
```

Or:

```powershell
cd infra
docker compose up -d --build
```

### Main local URLs

| Service | URL |
|---|---|
| API | `http://localhost:3000` |
| Customer UI | `http://localhost:3001` |
| Bank Ops UI | `http://localhost:3002` |
| Docs site | `http://localhost:3003` |
| Builder | `http://localhost:3004` |

### Core verification

```powershell
npm test
npm run test:smoke
npm run test:e2e
```

Optional deeper verification:

```powershell
npm run test:verify
npm run load:test
npm run research:grid
```

## 11. How Frontends And Services Integrate

There are three main integration styles.

### Frontend integration

Use the connector package or generated code from the builder.

Frontend responsibilities:

- submit input or intent
- subscribe to projections
- render backend-derived affordances

Frontend should not hardcode most workflow branching.

### Service or machine integration

Use machine runs or direct workflow APIs when the caller is another process.

Service responsibilities:

- submit idempotent run keys
- observe status and outputs
- continue from canonical state instead of local assumptions

### Operator integration

Use the docs site operator pages for:

- metrics
- observer inspection
- storage integrity
- research ledger visibility

## 12. Hardening Status

### Strong today

- canonical runtime persistence
- worker execution path
- session kernel model
- deterministic intent surfaces
- content-addressed storage and replay
- indexed bindings
- repairable storage convenience artifacts
- runtime metrics
- test coverage across unit, smoke, and Playwright

### Still a production boundary

- authentication
- RBAC and policy hardening
- secrets management
- stricter trusted-only builder controls
- broader multi-instance telemetry and deployment hardening

### Honest production statement

Runtime Grid is strong for local, internal, and trusted-environment use. It is production-shaped and professionally structured, but not yet fully production-ready for broad untrusted deployment until auth, RBAC, secrets, and stricter policy controls are completed.

## 13. Recommended Reading

Read in this order:

1. [CORE_OVERVIEW.md](CORE_OVERVIEW.md)
2. [PROJECT_AUDIT_AND_STATUS.md](PROJECT_AUDIT_AND_STATUS.md)
3. [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md)
4. [SESSION_KERNEL_ARCHITECTURE.md](SESSION_KERNEL_ARCHITECTURE.md)
5. [GRID_STORAGE_SUBSTRATE.md](GRID_STORAGE_SUBSTRATE.md)
6. [GRID_RESEARCH_AND_VALIDATION.md](GRID_RESEARCH_AND_VALIDATION.md)
7. [GRID_FRONTIER_AND_LIMITS.md](GRID_FRONTIER_AND_LIMITS.md)
8. [WHITE_PAPER.md](WHITE_PAPER.md)

## 14. Scope Notes

This handbook intentionally draws a hard line:

- the platform supports research overlays
- the platform supports mathematical and structural inspection layers 
- the platform does not currently claim universal optimal compression
- the platform does not currently claim a replacement for classical arithmetic or a universal theorem

What it does claim, and does well, is:

- one canonical runtime
- one observer-relative orchestration model
- one content-addressed storage substrate
- one bounded research-and-validation program for improvements
H
That is the cleanest description of the project as it exists today.
