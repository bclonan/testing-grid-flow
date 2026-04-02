# Project Audit And Current Status

This is the most complete engineering-facing overview of the repository.

It is intentionally more rigorous than the normal overview docs. It answers:

- what the project is
- what stack and framework choices it uses
- what is implemented
- what is hardened
- what is only safe in trusted local/internal environments
- what is still incomplete
- what demos and operator pages exist
- what the main code files do
- what looks active, thin, stale, or secondary

## Executive Summary

Runtime Grid is an intent-first orchestration runtime built on:

- Node.js
- Express
- PostgreSQL
- Docker Compose
- vanilla HTML/CSS/JS frontends
- worker-driven background execution
- deterministic observer-relative projections and intent surfaces

The core architecture is real and working:

- canonical workflow state is persisted in Postgres
- actions are submitted as intents
- a worker claims and executes pending intents
- events, artifacts, receipts, and checkpoints are recorded
- frontends and services observe derived projections
- the backend computes next-valid actions per observer

This repository is strong for:

- local development
- internal tools
- trusted-environment orchestration
- architecture demos that are backed by real runtime code

This repository is not yet fully production-ready for broad untrusted use because it still needs:

- authentication and RBAC
- stricter secrets management
- harder policy enforcement around trusted builder capabilities
- stronger multi-instance telemetry and operational controls

## Current Production Readiness Estimate

These are engineering estimates, not guarantees.

| Area | Estimate | Status | Notes |
|---|---:|---|---|
| Canonical workflow runtime | 80% | strong | durable workflow/intents/events path exists and is exercised |
| Worker orchestration path | 80% | strong | intent claiming/execution is real; needs broader production ops hardening |
| Session kernel | 75% | strong | core model is implemented and tested; auth/policy still basic |
| Deterministic intent surfaces | 75% | strong | backend-derived affordances are working; more packs can be added |
| Builder runtime | 65% | usable with caution | strong local/internal utility, but trusted-only capabilities remain |
| Frontend connector package | 70% | usable | clean enough for integration; still lightweight rather than enterprise SDK-grade |
| Customer / ops sample apps | 65% | usable | good proving surfaces, not polished enterprise apps |
| Docs and operator pages | 85% | strong | broad and useful, though some secondary docs still overlap |
| Observability / metrics | 65% | usable | good local operator view, not full production observability |
| Load testing | 60% | basic but real | load path exists; broader mixed-workload testing still needed |
| Security hardening | 40% | incomplete | biggest remaining gap |
| Production deployment posture | 45% | incomplete | local Docker posture is good; prod controls still needed |

## Core Framework

This is not a custom framework in the packaged, branded sense. It is a repo-specific orchestration platform built from a small set of explicit primitives and common infrastructure.

### Runtime Stack

- Language: JavaScript with ESM modules
- Backend HTTP: Express 4
- Database: PostgreSQL 16
- Runtime packaging: npm workspaces
- Local infra: Docker Compose
- Frontends: static HTML/CSS/JS served by simple Node servers
- Background execution: separate worker process
- Testing:
  - Jest for unit coverage
  - Playwright for browser E2E
  - custom smoke runner for API/runtime verification
  - custom load runner for benchmark/load verification

### Architectural Style

- intent-first
- event-oriented
- canonical-state plus derived-projection
- worker-executed transitions
- observer-relative views
- backend-derived next-valid actions

### Core Loop

```text
client/service submits intent
-> API persists canonical request
-> worker claims and executes
-> runtime writes heads/events/artifacts/receipts
-> projection layer derives scoped views
-> intent surface layer derives next-valid actions
-> browsers/services observe and continue
```

## What The System Is

Runtime Grid is a shared orchestration substrate.

It can be used as:

- a workflow engine
- a scoped shared-session engine
- a machine-run orchestrator
- a deterministic builder-chain runtime
- an observer-relative review/approval runtime
- a document and artifact unification substrate
- a backend-driven UI action model

The repository combines those ideas into one runtime rather than treating them as separate products.

## Hardened / Finalized / Soft Areas

### Hardened Enough For Local And Internal Use

- Postgres-backed canonical workflow persistence
- worker-driven intent execution
- deterministic builder chains
- session kernel shared-session flow
- observer-relative projections
- deterministic intent surfaces
- benchmark runs as durable workflow-backed records
- core smoke coverage
- Chromium Playwright coverage for the main apps and demos

### Implemented But Still Soft

- runtime metrics and operator pages
- connector package
- customer and ops example UIs
- machine-runner surfaces
- load-test path
- plugin-style extension surfaces

### Implemented But Trusted-Environment Only

- builder DB execution
- builder arbitrary file I/O
- any remaining trusted eval-like or privileged builder operations

These are useful and working, but they are not yet safe defaults for open multi-tenant production use.

### Not Finalized

- authentication
- RBAC / permission model
- secret management posture
- true multi-node shared telemetry
- hardened production deployment playbooks
- externally facing zero-trust posture

## Core Data And Runtime Model

### Main Durable Concepts

| Concept | Meaning |
|---|---|
| workflow | canonical orchestration anchor |
| head | latest committed state pointer |
| intent | requested transition |
| claim | worker claim over an intent |
| event | append-only meaningful transition record |
| receipt | execution record |
| artifact | saved output, file info, or generated result |
| checkpoint | replay/resume anchor |
| session | closed shared execution scope |
| participant | durable actor in a session |
| observer | relative viewing identity |
| connection | live browser/service/process attachment |
| projection | observer-relative view derived from canonical state |
| intent surface | backend-derived next-valid actions for that observer |

### Design Rules In Practice

- canonical state changes only through runtime transitions
- projections are derived, not hand-maintained UI state
- next actions are derived by the backend, not guessed by the frontend
- multiple observers can attach to the same canonical anchor
- one workflow/session can produce many relative views
- replay and inspection are first-class concerns

## Apps, Surfaces, And Demos

### Service Apps

| App | Role | URL | Status |
|---|---|---|---|
| API | canonical runtime and public HTTP surface | `http://localhost:3000` | core |
| Worker | background intent and schedule executor | none | core |
| Customer UI | customer-side example | `http://localhost:3001` | proving app |
| Bank Ops UI | ops-side example | `http://localhost:3002` | proving app |
| Docs Site | docs, demos, operator pages | `http://localhost:3003` | strong |
| Workflow Builder | block-based workflow authoring UI | `http://localhost:3004` | strong |

### Main Demo / Operator Pages

| Page | Purpose | Status |
|---|---|---|
| `/` on docs site | landing page / route hub | active |
| `/ai-task-bot.html` | orchestration client demo | active |
| `/workflows.html` | workflow explorer / observer flow | active |
| `/session-kernel.html` | shared session + relative observers | active |
| `/machine-runner.html` | machine-facing orchestration | active |
| `/observer-backend.html` | workflow observer inspection | active |
| `/storage-manager.html` | storage/grid/db inspection | active |
| `/runtime-metrics.html` | runtime and DB metrics | active |
| `/universal-substrate.html` | document/artifact unification narrative | active |
| `/grid-collapse-expansion.html` | canonical anchor vs observer expansion | active |

## Code Inventory

The tables below focus on the active code surfaces in the repo.

### Apps

| File | Role | Status | Notes |
|---|---|---|---|
| `apps/api/src/index.js` | main API routes, orchestration endpoints, metrics, builder, machine-runner, workflow routes | core | large central file; functional but should eventually be split further |
| `apps/api/src/session-kernel-routes.js` | session-kernel specific routing helpers | active | good separation from main API file |
| `apps/api/src/builder-library.js` | seeded starter workflow/block templates | active | useful catalog; should continue to evolve |
| `apps/worker/src/index.js` | worker poll loop and execution entrypoint | core | simple and effective |
| `apps/customer-web/server.js` | static customer app server | active | thin |
| `apps/customer-web/public/index.html` | customer sample UI | active | proving surface, not a full product app |
| `apps/bank-ops-web/server.js` | static ops app server | active | thin |
| `apps/bank-ops-web/public/index.html` | ops sample UI with affordance rendering | active | proving surface |
| `apps/docs-site/server.js` | static docs/demo server | active | thin |
| `apps/docs-site/public/index.html` | docs hub / demo launcher / channel demo | active | large multipurpose page |
| `apps/docs-site/public/ai-task-bot.html` | AI task bot orchestration client | active | useful operator/demo surface |
| `apps/docs-site/public/ai-task-bot-integration.html` | AI task bot integration explainer/demo page | active | secondary |
| `apps/docs-site/public/workflows.html` | workflow list/detail and affordance surface | active | key observer page |
| `apps/docs-site/public/session-kernel.html` | session-kernel demo/operator page | active | key shared-session demo |
| `apps/docs-site/public/machine-runner.html` | machine-run orchestration UI | active | key machine-facing demo |
| `apps/docs-site/public/observer-backend.html` | inspect workflow observer state and surfaces | active | operator-facing |
| `apps/docs-site/public/storage-manager.html` | inspect DB/storage/grid encoding | active | operator-facing |
| `apps/docs-site/public/runtime-metrics.html` | runtime metrics and DB/operator visibility | active | operator-facing |
| `apps/docs-site/public/universal-substrate.html` | substrate/unification narrative and examples | active | architectural explainer |
| `apps/docs-site/public/grid-collapse-expansion.html` | canonical-vs-expanded grid demo | active | architectural explainer |
| `apps/docs-site/public/intent-surface-ui.js` | reusable affordance rendering helpers for demos/apps | active | useful shared FE helper |
| `apps/workflow-builder-web/server.js` | static builder server | active | thin |
| `apps/workflow-builder-web/public/index.html` | main block-based workflow builder UI | core | strong user-facing surface |

### Packages

| File | Role | Status | Notes |
|---|---|---|---|
| `packages/core/src/index.js` | core export barrel | active | thin |
| `packages/core/src/runtime.js` | canonical runtime persistence and workflow operations | core | one of the most important files |
| `packages/core/src/processor.js` | worker-executed intent processing | core | one of the most important files |
| `packages/core/src/builder.js` | builder block runtime and chain execution | core | powerful, but still partly trusted-environment oriented |
| `packages/core/src/session-kernel.js` | session runtime, participants, subscriptions, checkpoints, observer surfaces | core | major architectural file |
| `packages/core/src/session-kernel-approval.js` | concrete approval/session plugin flow | active | proving vertical slice |
| `packages/core/src/intent-surface.js` | deterministic intent surface/plugin system | core | central to backend-derived affordances |
| `packages/core/src/db.js` | Postgres pool and DB helpers | core | active |
| `packages/core/src/security.js` | sanitization/template rendering helpers | active | important supporting utility |
| `packages/core/src/validation.js` | validation helpers | active | supporting |
| `packages/core/src/utils.js` | misc runtime utilities | active | supporting |
| `packages/core/src/error-handler.js` | API/runtime error formatting helper | active | supporting |
| `packages/core/src/logger.js` | logging helper | active | supporting |
| `packages/contracts/src/index.js` | shared constants and contract enums | core | canonical contract surface |
| `packages/connectors/src/index.js` | frontend/service connector SDK | active | good integration surface |
| `packages/connectors/README.md` | connector usage guide | active | now important for FE integration |
| `packages/benchmark-kit/src/index.js` | benchmark helpers | active | supporting |
| `packages/benchmark-kit/src/cli.js` | benchmark CLI | active | supporting |
| `packages/grid-engine/src/index.js` | grid encode/decode and substrate helpers | active | niche but important conceptually |
| `packages/projector/src/index.js` | projection helper package | thin | small utility layer rather than a deep subsystem |

### Thin / Incomplete Package Areas

| Path | State | Meaning |
|---|---|---|
| `packages/observers/src` | empty | package shell exists but no current active code |

This is not breaking anything, but it is a good candidate for either removal, implementation, or clearer archival treatment.

### Scripts

| File | Role | Status | Notes |
|---|---|---|---|
| `scripts/api-smoke-test.js` | end-to-end smoke verification for runtime/API/demo surfaces | core validation | very important current safety net |
| `scripts/load-test.js` | load / benchmark runner against live system | active | useful but still basic |
| `scripts/seed.js` | local seed helper | active | supporting |
| `scripts/seed-scenarios.js` | scenario seed helper | active | supporting |
| `scripts/seed-scenarios-api.js` | API-driven scenario seeding helper | active | supporting |

### Unit And E2E Test Files

| File | Role | Status |
|---|---|---|
| `tests/core/deterministic-intent-surface.test.js` | intent surface behavior | active |
| `tests/core/builder-safe-expression.test.js` | builder safe expression support | active |
| `tests/core/builder-template-render.test.js` | builder template syntax support | active |
| `tests/api/builder-library.test.js` | builder template catalog tests | active |
| `tests/connectors/runtime-grid-connector.test.js` | connector SDK tests | active |
| `tests/agent.seed.spec.ts` | seed-oriented test surface | secondary |
| `e2e/api.spec.js` | runtime/API/E2E orchestration flows | active |
| `e2e/customer-web.spec.js` | customer app browser flow | active |
| `e2e/bank-ops.spec.js` | ops app browser flow | active |
| `e2e/docs-site.spec.js` | docs/demo/operator page coverage | active |
| `e2e/workflow-builder.spec.js` | builder UI browser coverage | active |
| `e2e/seed.spec.ts` | seed-related browser flow | secondary |
| `e2e/fixtures/global-setup.js` | Playwright setup | active |
| `e2e/fixtures/global-teardown.js` | Playwright teardown | active |
| `e2e/fixtures/test-fixtures.js` | shared Playwright helpers | active |

### Infra And Schema

| File | Role | Status | Notes |
|---|---|---|---|
| `infra/docker-compose.yml` | local multi-service runtime | core | strong local ops surface |
| `infra/.env` | local env and trusted builder flags | active | important warning: enables trusted-only builder capabilities |
| `infra/.env.example` | baseline env example | active | supporting |
| `infra/db/001_schema.sql` | base runtime schema | core | foundational |
| `infra/db/002_seed.sql` | seed data | active | supporting |
| `infra/db/003_session_kernel.sql` | session-kernel schema additions | core | foundational for session runtime |

## Which Parts Are Most “Final”

These look the closest to stable architecture:

- canonical workflow runtime shape
- intent/worker execution model
- deterministic intent surface concept
- session kernel concept
- docs-site as an operator/demo shell
- builder as a block-based client over the same runtime

## Which Parts Are Most Likely To Keep Changing

- builder template catalog
- docs-site page organization and copy
- load-test shapes
- connector ergonomics
- production hardening controls
- plugin pack growth for more domains and workflow types

## Outdated, Secondary, Or Potential Cleanup Areas

### Most Important Current Flags

- `infra/.env` currently enables:
  - `BUILDER_UNSAFE_EVAL_ENABLED=true`
  - `BUILDER_DB_READ_ENABLED=true`
  - `BUILDER_ARBITRARY_FILE_IO_ENABLED=true`

That is acceptable for trusted local development, but it is the clearest sign that the current stack is not yet broadly production-safe.

### Secondary Or Overlapping Areas

- `docs` contains many useful files, but some are clearly primary while others are secondary or historical
- `apps/api/src/index.js` is effective but large enough that it should eventually be decomposed further
- `packages/observers` is an empty shell today
- generated output directories like `playwright-report`, `test-results`, and runtime output folders are operational artifacts, not source of truth

## Best Current Reading Order

If someone new needs to understand the system, use this order:

1. `README.md`
2. `docs/CORE_OVERVIEW.md`
3. `docs/PROJECT_AUDIT_AND_STATUS.md`
4. `docs/ORCHESTRATION_ARCHITECTURE.md`
5. `docs/SESSION_KERNEL_ARCHITECTURE.md`
6. `docs/PROMPT_INTENT_COMPOSITION.md`
7. `docs/WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md`
8. `docs/FRONTEND_CONNECTORS_AND_PLUGIN.md`
9. `docs/OBSERVABILITY_AND_METRICS.md`
10. `docs/PRODUCTION_READINESS.md`

## Most Important Engineering Truths

- This is not “just docs and demos.” The underlying runtime is real.
- The backend is the source of truth for next-valid actions.
- The project’s strongest unique idea is one canonical anchor with many observer-relative projections and affordances.
- The session-kernel and deterministic intent-surface layers are the clearest architectural differentiators.
- The main production gap is security hardening, not lack of core runtime behavior.

## Bottom Line

Runtime Grid today is a substantial orchestration platform with:

- a real canonical runtime
- real worker execution
- real observer-relative views
- real deterministic intent surfaces
- a real block-based builder
- real demos and operator tooling
- real automated validation

It is already useful and coherent.

It is not yet “fully hardened platform product” complete.

If you want one sentence:

Runtime Grid is a working intent-first orchestration substrate whose architecture is ahead of its security hardening, not the other way around.
