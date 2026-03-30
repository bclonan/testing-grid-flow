# Changelog

## 2026-03-30

### Repository cleanup pass

- Removed legacy root-level report, summary, quick-reference, and duplicate documentation files that no longer matched the current docs structure
- Removed stale AI Task Bot quickstart/reference artifacts and an old phase completion report from `docs/`
- Cleared generated Playwright report output, test-results output, and a stale runtime output file from the workspace
- Updated `.gitignore` so generated reports and runtime output artifacts stay out of the repo by default

### Architecture and prompt composition documentation pass

- Added the full engineering architecture guide in [docs/ORCHESTRATION_ARCHITECTURE.md](./docs/ORCHESTRATION_ARCHITECTURE.md)
- Added the prompt and intent composition guide in [docs/PROMPT_INTENT_COMPOSITION.md](./docs/PROMPT_INTENT_COMPOSITION.md)
- Documented:
  - base runtime records and object shapes
  - end-to-end orchestration flows
  - replay and reconstruction
  - observer patterns and projection stores
  - observer-relative security and deterministic scoped payloads
  - prompt splitting, variable extraction, orchestrator-managed memory, and extension patterns
- Linked both new docs from the repo README and docs index

### Reusable templates, observer backend, and scoped session projection pass

- Added reusable builder blocks and templates for:
  - provider-backed prompt calls
  - database connection tests and trusted execute steps
  - GitHub and Google Docs API calls
  - file JSON writes
  - structured output shaping
  - scoped session record persistence
  - web research and API-to-file-to-session projection flows
- Added observer snapshot support at `GET /api/workflows/:id/observer` so clients can inspect workflow context, intents, claims, events, references, shared docs, and session records in one response
- Added the new observer backend studio page at [`apps/docs-site/public/observer-backend.html`](./apps/docs-site/public/observer-backend.html)
- Added the new reusable templates and observer guide in [docs/WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md](./docs/WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md)
- Expanded the workflow builder UI catalog so the new block types are available from the visual builder instead of only raw JSON
- Hardened the shared Postgres pool so admin disconnects are logged instead of crashing the API and worker during DB restarts
- Expanded smoke coverage to verify:
  - richer template and block catalog availability
  - observer snapshot behavior
  - structured output shaping
  - scoped session record persistence

### Intent-first wording and frontend connector pass

- Added the new frontend connector package in [`packages/connectors`](./packages/connectors) with:
  - scoped session store support
  - relative route helpers for nested `/:id/:id` paths
  - SSE subscription helpers
  - plugin hooks for requests, responses, events, and store changes
- Added the full frontend integration guide in [docs/FRONTEND_CONNECTORS_AND_PLUGIN.md](./docs/FRONTEND_CONNECTORS_AND_PLUGIN.md)
- Updated the main docs to emphasize the intended runtime flow:
  - frontend or integration action -> intent
  - intent -> observe
  - orchestrator -> observe -> execute -> orchestrate downstream intents
  - execution -> durable writes to workflow state, artifacts, files, channels, refs, docs, and optional scoped session stores
- Reworked the workflow builder language so it now frames the UI as an intent-submission client rather than a direct executor
- Updated the docs homepage wording so the builder is described as an intent-ready workflow client
- Expanded smoke coverage to assert:
  - API root summary reflects the intent-first model
  - workflow builder serves the new intent-first copy
  - docs homepage serves the updated builder wording
