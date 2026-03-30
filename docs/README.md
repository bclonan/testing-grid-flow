# Documentation Index

Runtime Grid is an intent-first workflow runtime:

```text
frontend or integration action -> intent
intent -> observe
background orchestrator -> observe -> execute -> orchestrate downstream intents
execution -> durable writes to workflow context, files, artifacts, projections, and optional scoped session records
clients and other machines -> subscribe to scoped projections or query snapshots
```

Use this index as the current source of truth for setup, extension, templates, and runtime behavior.

## Start Here

| Need | File |
|---|---|
| Quick start and service map | [../README.md](../README.md) |
| Full architecture and design decisions | [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md) |
| Prompt decomposition and deterministic intent composition | [PROMPT_INTENT_COMPOSITION.md](PROMPT_INTENT_COMPOSITION.md) |
| Local setup, Docker, DB, and extension notes | [LOCAL_SETUP_AND_EXTENSION.md](LOCAL_SETUP_AND_EXTENSION.md) |
| API routes and request shapes | [API_REFERENCE.md](API_REFERENCE.md) |
| Troubleshooting | [TROUBLESHOOTING.md](TROUBLESHOOTING.md) |
| Production gaps and hardening notes | [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) |
| Change history | [../CHANGELOG.md](../CHANGELOG.md) |

## Builder And Orchestration

| Topic | File |
|---|---|
| Full architecture, security, replay, deterministic projections, and extension model | [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md) |
| Prompt splitting, variable extraction, orchestrator-managed memory, and deterministic composition | [PROMPT_INTENT_COMPOSITION.md](PROMPT_INTENT_COMPOSITION.md) |
| Block types, transforms, and chain behavior | [BUILDER_TRANSFORMS.md](BUILDER_TRANSFORMS.md) |
| Reusable templates, observer backend studio, DOM/table subscription patterns, and scoped session records | [WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md](WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md) |
| AI Task Bot and orchestration client behavior | [AI_TASK_BOT.md](AI_TASK_BOT.md) |
| Multi-server, arbitrary sources, refs, and hashed file patterns | [MULTI_SERVER_AND_SOURCE_WORKFLOWS.md](MULTI_SERVER_AND_SOURCE_WORKFLOWS.md) |

## Frontend And Connectors

| Topic | File |
|---|---|
| Frontend connector package, session-scoped store, relative `/:id/:id` helpers, and plugin extension points | [FRONTEND_CONNECTORS_AND_PLUGIN.md](FRONTEND_CONNECTORS_AND_PLUGIN.md) |
| Connector package readme | [../packages/connectors/README.md](../packages/connectors/README.md) |

## What Is In The Current Runtime

- Reusable builder blocks for prompt, provider prompt, DB test/read/execute, API calls, GitHub calls, Google Docs calls, web search, file read/write, JSON write, context merge, structured output shaping, artifact emission, delay, parallel groups, and scoped session records.
- A worker-driven orchestrator that executes `chain.run` intents and records events, context updates, timeline entries, output artifacts, and scoped projections.
- Scoped workflow views for raw, customer, ops, and audit subscribers.
- Observer snapshot support at `GET /api/workflows/:id/observer` for inspecting workflow state, intents, claims, events, context, shared docs, references, and session records.
- A docs-site observer studio at `http://localhost:3003/observer-backend.html`.
- A block-based workflow builder at `http://localhost:3004`.

## Tests

The smoke suite is the fastest way to verify the whole stack:

```powershell
node scripts/api-smoke-test.js
```

Current smoke coverage includes:
- API root and docs wording
- builder template catalog
- DB, transform, regex, file, API, and parallel builder flows
- channel projections
- AI scenarios
- codebase analysis
- observer snapshot with structured output and scoped session records

Status: `22/22` smoke checks passing in the latest local run.

## Recommended Reading Order

1. [../README.md](../README.md)
2. [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md)
3. [PROMPT_INTENT_COMPOSITION.md](PROMPT_INTENT_COMPOSITION.md)
4. [LOCAL_SETUP_AND_EXTENSION.md](LOCAL_SETUP_AND_EXTENSION.md)
5. [WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md](WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md)
6. [FRONTEND_CONNECTORS_AND_PLUGIN.md](FRONTEND_CONNECTORS_AND_PLUGIN.md)
7. [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)

Last updated: March 30, 2026
