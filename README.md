# Runtime Grid Demo

Runtime Grid is a local, event-sourced workflow sandbox with:

- A PostgreSQL-backed API on `3000`
- Customer and ops UIs on `3001` and `3002`
- A docs/demo site with the AI Task Bot on `3003`
- A workflow builder UI on `3004`
- A background worker for intents and schedules
- A deterministic intent-surface layer so frontends can render backend-derived next-valid actions instead of hardcoding workflow branching

The intended mental model is:

```text
Frontend or integration action -> intent
Intent -> observe
Background orchestrator -> observe -> execute -> orchestrate downstream intents
Execution -> durable writes to workflow context, artifacts, files, channels, and optional scoped session stores
Subscribers -> observe scoped projections of the same workflow
```

The repository now treats the AI Task Bot as a real orchestration client. Instead of only picking helpers, you can start from prompts, variables, references, shared docs, and custom JSON chain steps, then branch work in parallel and push outputs back into shared workflow context.

Builder execution now also reuses the intent system. `POST /api/builder/run` creates a workflow plus a `chain.run` intent, and the worker executes the chain. That keeps builder orchestration aligned with the rest of the runtime instead of splitting execution between the API process and the worker.

## Local Start

```powershell
.\START.ps1
```

Or manually:

```powershell
cd infra
docker compose up -d --build
```

Then open:

- `http://localhost:3003/ai-task-bot.html`
- `http://localhost:3004`
- `http://localhost:3000/health`

## Stop

```powershell
.\STOP.ps1
```

## Verify

```powershell
cd infra
docker compose ps

curl.exe http://localhost:3000/health

cd ..
npm test
npm run test:smoke
```

Full local verification:

```powershell
npm run test:verify
npm run research:grid
```

## Core URLs

| Service | URL |
|---|---|
| API | `http://localhost:3000` |
| Customer UI | `http://localhost:3001` |
| Bank Ops UI | `http://localhost:3002` |
| Docs site / AI Task Bot | `http://localhost:3003` / `http://localhost:3003/ai-task-bot.html` |
| Workflow Builder | `http://localhost:3004` |

## Authoritative Docs

- [Platform handbook for the whole system: what it is, what is implemented, architecture, math/substrate model, demos, usage, and production boundary](docs/PLATFORM_HANDBOOK.md)
- [Core overall view of the whole project, current implementation status, apps, demos, and how to use it](docs/CORE_OVERVIEW.md)
- [Deep audit of the project, code surfaces, hardening status, production-readiness estimates, and active vs thin areas](docs/PROJECT_AUDIT_AND_STATUS.md)
- [Full orchestration architecture, replay, observer security, and extension model](docs/ORCHESTRATION_ARCHITECTURE.md)
- [Session kernel runtime, observer-relative projections, intent surfaces, and replay checkpoints](docs/SESSION_KERNEL_ARCHITECTURE.md)
- [Prompt splitting, variable extraction, and deterministic intent composition](docs/PROMPT_INTENT_COMPOSITION.md)
- [Grid storage substrate, dual ingest, indexed bindings, replay, and access modes](docs/GRID_STORAGE_SUBSTRATE.md)
- [Grid research ledger, cross-domain validation program, production vs research lanes, and experiment scorecards](docs/GRID_RESEARCH_AND_VALIDATION.md)
- [Grid frontier, remaining limits, zero-copy chunking, and format-aware diff roadmap](docs/GRID_FRONTIER_AND_LIMITS.md)
- [Local setup and operations](docs/LOCAL_SETUP_AND_EXTENSION.md)
- [Builder transforms and chain step types](docs/BUILDER_TRANSFORMS.md)
- [Reusable workflow templates, observer backend studio, and scoped session projections](docs/WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md)
- [Frontend connectors, scoped session store, and plugin guide](docs/FRONTEND_CONNECTORS_AND_PLUGIN.md)
- [API reference](docs/API_REFERENCE.md)
- [AI task bot details](docs/AI_TASK_BOT.md)
- [Production readiness](docs/PRODUCTION_READINESS.md)
- [Testing and validation guide](docs/TESTING.md)
- [Load testing guide](docs/LOAD_TESTING.md)
- [Observability, live grid metrics, and DB growth guide](docs/OBSERVABILITY_AND_METRICS.md)
- [Universal substrate, document unification, refs, artifacts, and transfer patterns](docs/UNIVERSAL_SUBSTRATE_AND_DOCUMENT_UNIFICATION.md)
- [White paper](docs/WHITE_PAPER.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Changelog](CHANGELOG.md)

## What Changed

- Fixed the broken compose file in [`infra/docker-compose.yml`](infra/docker-compose.yml)
- Reworked the AI Task Bot UI to use `POST /api/builder/run` instead of the broken `POST /api/workflows` path
- Extended chain creation to accept initial `variables`, `references`, `docs`, and `metadata`
- Added `parallel.group` and structured `context.merge` support in the builder runtime
- Reduced worker cold-start noise by waiting for the database before polling
- Moved builder execution behind the reusable intent/worker path
- Added worker tick overlap protection and safer schedule materialization
- Replaced random intent keys in several paths with stable idempotency defaults
- Moved benchmark execution onto workflow-backed benchmark records processed through the worker
- Added smoke coverage for parallel chain execution and shared context updates
