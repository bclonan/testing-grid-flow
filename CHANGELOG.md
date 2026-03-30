# Changelog

## 2026-03-30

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
