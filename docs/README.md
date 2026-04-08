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
| Canonical platform handbook covering the whole system, architecture, substrate model, demos, usage, and production boundary | [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md) |
| One-file overall project view, implementation status, demos, architecture, and usage | [CORE_OVERVIEW.md](CORE_OVERVIEW.md) |
| Deep audit of active code surfaces, readiness estimates, hardening boundaries, and thin/secondary areas | [PROJECT_AUDIT_AND_STATUS.md](PROJECT_AUDIT_AND_STATUS.md) |
| Full architecture and design decisions | [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md) |
| Session kernel, tunnel memory, observer projections, and intent surfaces | [SESSION_KERNEL_ARCHITECTURE.md](SESSION_KERNEL_ARCHITECTURE.md) |
| Prompt decomposition and deterministic intent composition | [PROMPT_INTENT_COMPOSITION.md](PROMPT_INTENT_COMPOSITION.md) |
| Hash-addressed grid storage, compressed point graphs, replay, and public/role/private retrieval | [GRID_STORAGE_SUBSTRATE.md](GRID_STORAGE_SUBSTRATE.md) |
| Cross-domain experiment registry, production/research lanes, and the grid research scorecard | [GRID_RESEARCH_AND_VALIDATION.md](GRID_RESEARCH_AND_VALIDATION.md) |
| Honest frontier page for zero-copy chunking, format-aware diffs, and the limits of universal compression claims | [GRID_FRONTIER_AND_LIMITS.md](GRID_FRONTIER_AND_LIMITS.md) |
| Local setup, Docker, DB, and extension notes | [LOCAL_SETUP_AND_EXTENSION.md](LOCAL_SETUP_AND_EXTENSION.md) |
| Testing scripts, where to add tests, and validation flow | [TESTING.md](TESTING.md) |
| Load-test commands, benchmark path, metric deltas, and operator reading guide | [LOAD_TESTING.md](LOAD_TESTING.md) |
| Observability, runtime metrics, grid topology, and DB growth reading guide | [OBSERVABILITY_AND_METRICS.md](OBSERVABILITY_AND_METRICS.md) |
| Universal substrate, canonical envelopes, refs, artifacts, and transfer packs | [UNIVERSAL_SUBSTRATE_AND_DOCUMENT_UNIFICATION.md](UNIVERSAL_SUBSTRATE_AND_DOCUMENT_UNIFICATION.md) |
| White paper overview of the runtime, intent model, sessions, substrate, and production shape | [WHITE_PAPER.md](WHITE_PAPER.md) |
| Live demo of grid expansion into observers and collapse back into canonical DB-backed records | `http://localhost:3003/grid-collapse-expansion.html` |
| API routes and request shapes | [API_REFERENCE.md](API_REFERENCE.md) |
| Troubleshooting | [TROUBLESHOOTING.md](TROUBLESHOOTING.md) |
| Production gaps and hardening notes | [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) |
| Secondary and legacy reference docs that still have useful detail but are no longer the best front door | [SECONDARY_REFERENCE_GUIDES.md](SECONDARY_REFERENCE_GUIDES.md) |
| Change history | [../CHANGELOG.md](../CHANGELOG.md) |

## Builder And Orchestration

| Topic | File |
|---|---|
| Full architecture, security, replay, deterministic projections, and extension model | [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md) |
| Session kernel execution flow, checkpoints, and observer-relative approval runtime | [SESSION_KERNEL_ARCHITECTURE.md](SESSION_KERNEL_ARCHITECTURE.md) |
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

## Secondary And Historical References

These docs are still useful, but they are no longer the best first stop for understanding the system:

- [SECONDARY_REFERENCE_GUIDES.md](SECONDARY_REFERENCE_GUIDES.md)
- [ARCHITECTURE_DIAGRAMS.md](ARCHITECTURE_DIAGRAMS.md)
- [ARTIFACTS_GUIDE.md](ARTIFACTS_GUIDE.md)
- [CREATING_ACTIONS.md](CREATING_ACTIONS.md)
- [DATA_MODELS.md](DATA_MODELS.md)
- [EVENTS_SCENARIOS.md](EVENTS_SCENARIOS.md)
- [SCOPED_SESSIONS.md](SCOPED_SESSIONS.md)
- [SUBSCRIPTIONS_GUIDE.md](SUBSCRIPTIONS_GUIDE.md)
- [DEPRECATIONS.md](DEPRECATIONS.md)

## What Is In The Current Runtime

- Reusable builder blocks for prompt, provider prompt, DB test/read/execute, API calls, GitHub calls, Google Docs calls, web search, file read/write, JSON write, context merge, structured output shaping, artifact emission, delay, parallel groups, and scoped session records.
- A worker-driven orchestrator that executes `chain.run` intents and records events, context updates, timeline entries, output artifacts, and scoped projections.
- A session-kernel runtime for closed shared sessions with observer-relative projections, observer-relative intent surfaces, receipts, checkpoints, and replay-oriented history.
- A deterministic intent-surface plugin system for both session-kernel flows and transaction launch flows, with shared backend-derived affordance contracts.
- Scoped workflow views for raw, customer, ops, and audit subscribers.
- A session-kernel demo at `http://localhost:3003/session-kernel.html`.
- Observer snapshot support at `GET /api/workflows/:id/observer` for inspecting workflow state, intents, claims, events, context, shared docs, references, and session records.
- A docs-site observer studio at `http://localhost:3003/observer-backend.html`.
- A live runtime metrics page at `http://localhost:3003/runtime-metrics.html`.
- A block-based workflow builder at `http://localhost:3004`.
- A machine-runner surface at `http://localhost:3003/machine-runner.html`.

## Tests

The smoke suite is the fastest way to verify the whole stack:

```powershell
npm test
npm run test:smoke
```

Current smoke coverage includes:
- API root and docs wording
- session-kernel docs/demo discoverability
- builder template catalog
- DB, transform, regex, file, API, and parallel builder flows
- channel projections
- AI scenarios
- codebase analysis
- observer snapshot with structured output and scoped session records
- session-kernel shared-session create, projection divergence, intent-surface divergence, approval transitions, receipts, checkpoints, and subscriptions

Status: smoke suite includes the session-kernel approval flow in addition to the existing orchestration checks.

For the full local validation flow, including Chromium E2E:

```powershell
npm run test:verify
```

## Recommended Reading Order

1. [../README.md](../README.md)
2. [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md)
3. [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md)
4. [SESSION_KERNEL_ARCHITECTURE.md](SESSION_KERNEL_ARCHITECTURE.md)
5. [PROMPT_INTENT_COMPOSITION.md](PROMPT_INTENT_COMPOSITION.md)
6. [LOCAL_SETUP_AND_EXTENSION.md](LOCAL_SETUP_AND_EXTENSION.md)
7. [WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md](WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md)
8. [FRONTEND_CONNECTORS_AND_PLUGIN.md](FRONTEND_CONNECTORS_AND_PLUGIN.md)
9. [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)

Last updated: April 8, 2026
