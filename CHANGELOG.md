# Changelog

## 2026-04-04

### Platform handbook and docs-site cleanup

- Added a new canonical platform handbook in:
  - `docs/PLATFORM_HANDBOOK.md`
  - `apps/docs-site/public/platform-handbook.html`
- Wired the new handbook into the repo root readme, docs index, docs-site homepage, smoke checks, and Playwright docs-site coverage
- Expanded the docs-site homepage so the handbook is now a first-class route from both the demo launcher cards and the documentation card grid
- Updated the docs index reading order so engineering readers now start from the new handbook before diving into narrower architecture and subsystem docs
- Cleaned stale placeholder contribution guidance around unmeasured performance targets so the repo docs stay concise and less template-like

## 2026-04-08

### Primary docs and secondary-reference consolidation

- Added `docs/SECONDARY_REFERENCE_GUIDES.md` to separate the primary docs set from older narrower or more historical guides
- Updated `docs/README.md` so the current docs flow now points readers first to the handbook and primary architecture/runtime docs, then to the secondary references only when needed
- Added explicit status banners to older guides including:
  - `docs/ARCHITECTURE_DIAGRAMS.md`
  - `docs/ARTIFACTS_GUIDE.md`
  - `docs/CREATING_ACTIONS.md`
  - `docs/EVENTS_SCENARIOS.md`
  - `docs/SCOPED_SESSIONS.md`
  - `docs/SUBSCRIPTIONS_GUIDE.md`
  - `docs/CONFIGURATION.md`
  - `docs/VM_DEPLOYMENT.md`
  - `docs/DEPRECATIONS.md`
- Updated the docs-site homepage so the platform handbook is now part of the default “Start Here” path and the docs card grid explicitly distinguishes secondary references from the primary docs path

## 2026-04-03

### Grid storage integrity and persistence hardening

- Added explicit grid-storage integrity status so historical metadata-only rows are reported as degraded instead of failing with opaque manifest errors
- Added degraded NDJSON and SVG fallbacks for storage keys whose canonical runtime files are no longer recoverable
- Updated the grid storage demo to surface integrity state in recent items and disable replay/content actions when a historical key is metadata-only
- Added a persistent `runtime_data` Docker volume for the API and worker so canonical grid artifacts survive container rebuilds
- Updated the storage substrate documentation to explain persistent runtime storage and degraded historical object behavior

### Grid research ledger and streamed overlay hardening

- Added a machine-readable grid research registry in `packages/grid-engine/src/grid-research-registry.json`
- Added a reusable research sweep module in `packages/grid-engine/src/research.js`
- Added `npm run research:grid` and the generated runtime cache at `runtime-data/grid-research/latest-results.json`
- Added additive API routes:
  - `/api/grid/research/registry`
  - `/api/grid/research/results`
  - `/api/grid/research/summary`
- Added the new docs/operator page:
  - `apps/docs-site/public/grid-research-ledger.html`
- Extended runtime metrics with research summary and grid-storage totals/chunking breakdowns
- Upgraded storage uploads so raw stream and multipart now both land on the same streamed storage-envelope builder
- Added family-aware storage overlays and a dedicated overlay route:
  - `/api/grid/storage/:storageKey/overlay`
- Expanded compare output with overlay-aware diff summaries for text, JSON, image, media, archive, and PDF-like content
- Persisted overlay and ingest metadata into `grid_storage` workflow context and artifacts
- Updated the grid storage demo and landing page to surface the research ledger and overlay-aware storage model
- Added the new engineering guide:
  - `docs/GRID_RESEARCH_AND_VALIDATION.md`

### Grid storage artifact recovery hardening

- Persisted full chunk topology and unique-chunk metadata into the `grid.storage.graph` artifact so the runtime retains enough canonical structure to reconstruct convenience artifacts
- Added automatic NDJSON manifest repair for storage-key and binding-key reads when the persisted manifest file is missing but the canonical storage spine is still recoverable
- Added automatic SVG visual artifact repair for storage-key and binding-key reads when the visual file is missing
- Hardened replay so missing chunk files can be rebuilt from the raw cache when that cache exists
- Expanded storage compare output with left/right shared-byte ratios so reuse is easier to interpret
- Added a destructive smoke regression that removes the manifest and visual files and verifies the runtime rebuilds them instead of surfacing raw `ENOENT` failures
- Added dual upload transport support on the same storage route so uploads can arrive as raw streamed bytes or multipart form-data without changing canonical storage identity
- Added a dedicated indexed `storage_bindings` table while keeping workflow-backed binding records for audit/history
- Expanded compare output with family-aware summaries for text, JSON, and larger binary/media payloads
- Updated the grid storage demo and landing copy so the transport mode, indexed bindings, richer compare summary, and self-healing artifact model are visible from the UI
- Added the new frontier page and engineering note for the remaining honest gap analysis:
  - `apps/docs-site/public/grid-frontier.html`
  - `docs/GRID_FRONTIER_AND_LIMITS.md`
- Revalidated with:
  - `npm test`
  - `npm run test:smoke`
  - `npm run test:e2e`

### Grid storage economics and host-resolution hardening

- Added storage representation economics to the grid-storage runtime and demo so each stored object can show:
  - original bytes
  - canonical replay bytes
  - relative index bytes
  - total stored bytes
  - new versus reused bytes when chunk dedupe applies
- Added best-effort representation backfill for older or reused grid-storage entries so the recent-items list stays useful even when earlier workflow rows predate the newer representation fields
- Updated the grid storage demo to mark whether size metrics are stored directly or derived/backfilled from manifest files
- Improved the recent-items table so it surfaces canonical replay, relative index, total stored bytes, and representation source instead of only basic file metadata
- Normalized interactive docs-site API access to prefer `127.0.0.1` when the page is opened on `localhost`, which fixes browser-side hangs on this Windows host for:
  - the scoped multi-subscriber channel demo
  - the grid storage substrate demo
- Hardened content-addressed reuse so re-uploading the same bytes no longer returns misleading new metadata/access for an already-stored object; the canonical stored manifest stays authoritative for that key
- Added a binding layer for grid storage so one canonical content hash can now expose multiple explicit access handles without mutating the underlying stored object
- Added a compare route and demo path for inspecting shared chunks and changed chunk regions between two stored versions
- Switched the main binary upload route to streamed ingress on the API side so large uploads no longer depend on Express raw-body buffering semantics
- Added clearer missing-artifact handling so missing manifests, chunks, or visuals return explicit storage errors instead of opaque filesystem crashes
- Expanded the hub and storage docs copy so the representation economics are visible from the main landing path and the storage guide
- Revalidated with:
  - `npm test`
  - `npm run test:smoke`
  - `npx playwright test --project=chromium e2e/docs-site.spec.js`

## 2026-04-02

### Simpler builder input and context references

- Added simpler template references so builder chains can use either `{input}` or `{{input}}` for starting input, variables, and prior step outputs
- Exported and tested builder template rendering directly so single-brace and nested-path references are covered by unit tests
- Added a new `Available Values And Context Carry` guide to the workflow builder so users can see:
  - what values are available right now
  - how `outputKey` values flow into later steps
  - how shared docs, refs, and metadata stay attached as the orchestrator continues
- Expanded smoke coverage to verify single-brace template references execute correctly through the real worker/runtime path
- Expanded Playwright coverage so the live builder page now asserts the new context-carry explainer is visible

### Core overview documentation pass

- Added a new [docs/CORE_OVERVIEW.md](docs/CORE_OVERVIEW.md) file as the single overall readme for the project
- Documented:
  - what Runtime Grid is
  - what is currently implemented
  - apps, packages, demos, and operator surfaces
  - the canonical runtime model
  - end-to-end flow and architecture
  - how to start and use the system locally
  - the current production-readiness boundary
- Linked the new overview from the repo root readme and docs index so it acts as the main front door for engineering readers

### Deep project audit documentation pass

- Added a new [docs/PROJECT_AUDIT_AND_STATUS.md](docs/PROJECT_AUDIT_AND_STATUS.md) file with a more rigorous engineering audit of the repository
- Documented:
  - production-readiness estimates by subsystem
  - what is hardened vs soft vs trusted-only
  - the actual runtime/framework stack
  - active apps, demos, packages, scripts, tests, and infra files
  - thin, empty, secondary, and likely cleanup areas
- Linked the new audit doc from the root readme and docs index

### Grid storage substrate demo

- Extended the grid engine so it can encode arbitrary byte payloads into:
  - content-addressed chunks
  - ordered NDJSON replay manifests
  - sampled point graphs
  - generator windows
  - deterministic state hashes
- Added a runtime-backed grid storage flow that:
  - stores uploaded text or file content
  - writes raw bytes under `runtime-data/grid-storage`
  - writes unique chunk bytes under `runtime-data/grid-storage/chunks`
  - records `grid_storage` workflow anchors
  - saves `grid.storage.manifest` and `grid.storage.graph` artifacts
  - replays content from chunk manifests and content-addressed chunk files
- Added a raw binary upload path plus public, role-scoped, and private/share-key retrieval behavior to demonstrate observer-relative storage access across arbitrary file types
- Added the live demo page at `http://localhost:3003/grid-storage-substrate.html`
- Added engineering documentation in [docs/GRID_STORAGE_SUBSTRATE.md](docs/GRID_STORAGE_SUBSTRATE.md)
- Expanded unit, smoke, and Playwright coverage to verify store, replay, and retrieval behavior

### Grid storage substrate improvements

- Added support for `content-defined` chunking, with `fixed` chunking kept as an explicit comparison mode
- Extended the sampled graph model with a relative RGBD basis and delta lattice for direct state-transition style indexing
- Added a first-class SVG visual artifact derived from the same storage envelope, so each stored state now has a reopenable visual surface by storage key
- Improved the grid storage demo so the chunking algorithm and chunk size are visible and configurable from the page
- Reworked the browser upload path to send selected files directly as raw binary, which is much more reliable for media like MP4 than converting whole files to browser-side base64 first
- Added automatic file metadata selection plus raw blob/media preview support so uploaded images, audio, video, and other files can be reopened from the same storage key
- Increased the default raw upload limit for local/internal grid storage flows and made it configurable through `GRID_STORAGE_UPLOAD_LIMIT`
- Added clearer relative-mapping state cards so larger files show the sampled diff/index layer separately from the full canonical chunk store
- Expanded integrity tests to cover:
  - plain text
  - JSON
  - SVG-like text
  - arbitrary binary payloads
  - relative RGBD lattice reconstruction
- Expanded smoke and docs coverage so the visual artifact route and page rendering are validated too
- Cleaned up the grid storage docs and demo copy so the lossless chunk/NDJSON model is clearer than the earlier point-compression-only framing

## 2026-03-30

### Shared session addressing pass

- Formalized the shared-session addressing model so the same `:id` can be observed by many browsers, services, and processes without splitting canonical state
- Extended the session kernel to distinguish:
  - `participantId` for durable attached session identity
  - `observerId` for logical actor/view identity
  - `connectionId` for live browser/service/process subscriptions
- Added durable subscription metadata on `session_subscriptions` for:
  - `participant_id`
  - `connection_id`
  - `observer_kind`
  - `view_name`
  - `scope_id`
- Added read-only synthetic observer support so anonymous or unattached `connectionId` subscribers can observe a least-exposure surface without gaining mutable intents
- Added `POST /api/session-kernel/sessions/:id/subscriptions` and `GET /api/session-kernel/sessions/:id/observe` to make subscription and observe semantics explicit
- Updated the generic workflow affordance routes so `participantId`, `connectionId`, and `view` selectors flow through the deterministic intent surface runtime
- Fixed participant subscription creation during session bootstrap and ensured `participantId`-addressed intent execution preserves the real observer identity in queued intents
- Expanded smoke and Playwright API coverage to verify:
  - connection-based observer recovery
  - anonymous read-only observers
  - participant-addressed session intent execution
  - durable subscription records for connection-scoped listeners

### Simpler builder and frontend hookup pass

- Reworked the workflow builder so it now offers:
  - quick-start recipe cards
  - a plain-language starter workflow builder
  - generated frontend hookup snippets for fetch, connector, DOM, and React usage
- Updated the docs homepage with a new `Start Here` section that explains the shortest path:
  - pick a recipe
  - fill plain-language fields
  - submit the intent
  - copy the generated frontend code
- Expanded smoke and Playwright coverage so the simpler builder and docs entry points are now validated too

## 2026-03-31

### White paper and load-test tooling pass

- Added the engineering white paper at `docs/WHITE_PAPER.md`
- Added the load-test guide at `docs/LOAD_TESTING.md`
- Added the live load-test script at `scripts/load-test.js`
- Added package scripts:
  - `npm run load:test`
  - `npm run load:test:heavy`
- Updated README and docs index links so the new validation and architecture materials are discoverable

### Universal substrate documentation pass

- Added the docs-site page at `apps/docs-site/public/universal-substrate.html`
- Added the engineering guide at `docs/UNIVERSAL_SUBSTRATE_AND_DOCUMENT_UNIFICATION.md`
- Linked the universal substrate material from the docs-site homepage, top-level README, and docs index
- Added smoke and docs-site browser coverage for the new page and homepage links

### Grid collapse and expansion demo pass

- Added the docs-site page at `apps/docs-site/public/grid-collapse-expansion.html`
- Added a live operator/demo surface showing:
  - one workflow anchor expanding into observers, projections, fan-out, and subscriptions
  - the same runtime collapsing back into canonical DB-backed workflow, intent, event, artifact, and subscription records
- Linked the page from the docs-site homepage, runtime metrics, storage manager, and universal substrate pages
- Added smoke and docs-site browser coverage for the new page

### Runtime metrics and observability pass

- Added `GET /api/runtime/metrics` so the API now exposes:
  - active SSE stream connections
  - workflow fan-out by workflow id
  - database size and connection pressure
  - core table counts
  - workflow counts by status and type
  - recent activity and durable session subscription rows
- Added the docs-side operator page at `apps/docs-site/public/runtime-metrics.html`
- Linked runtime metrics from the homepage, observer backend studio, and storage manager
- Added the observability guide in `docs/OBSERVABILITY_AND_METRICS.md`
- Extended the architecture docs to describe runtime observability and metrics surfaces
- Fixed the observer backend studio to listen to named SSE events instead of only generic `onmessage`
- Added smoke and browser coverage for the runtime metrics page and metrics endpoint

### Session kernel and storage operator pass

- Rebuilt `session-kernel.html` into a fuller operator surface with:
  - session topology
  - customer, ops, and read-only probe observers
  - canonical state and workflow observer snapshot panels
  - replay/history tables
  - direct subscribe and inspect commands for each observer path
- Expanded `storage-manager.html` with:
  - DB shape and raw inspection commands
  - a grid encode/decode inspector that explains the encode/decode path is not encryption
- Expanded `runtime-metrics.html` with independent subscribe commands so operators can attach directly to workflow, workflow-view, and metrics surfaces from other processes or tabs
- Updated smoke and Chromium docs-site coverage so the richer session-kernel, storage-manager, and runtime-metrics pages are now validated

### Scoped channel demo concurrency fix

- Fixed the docs-site scoped channel demo so it no longer opens four SSE connections per tab
- Switched the demo to one shared workflow stream per page and snapshot refreshes on live events, which avoids browser per-origin SSE connection limits
- Added browser identity keys and workflow-id reopen support to the channel demo so multiple tabs can run independent demos or reopen the same workflow intentionally
- Added Chromium coverage proving two browser pages can bootstrap, publish, and observe separate channel workflows concurrently without cross-talk

### Runtime cleanup and benchmark durability pass

- Moved benchmark tracking off the API-local `Map` and into workflow-backed `benchmark_run` records executed through the worker intent path
- Added `benchmark.transaction_run` and `benchmark_run` so benchmark execution now follows the same durable orchestration model as other runtime work
- Refreshed the API reference to match the live routes, including:
  - deterministic intent surfaces
  - machine runner endpoints
  - session-kernel routes
  - durable benchmark endpoints
- Refreshed the connector package README so it documents machine-run helpers and the current client surface
- Updated production-readiness and docs index notes to reflect the newer benchmark durability and machine-runner surface
- Corrected stale quick-reference wording that still implied database persistence had not been implemented

### Machine runner surface pass

- Added a clean machine-facing runtime surface with:
  - `GET /api/machines/templates`
  - `POST /api/machines/runs`
  - `GET /api/machines/runs/:id`
  - `GET /api/machines/runs/:id/observe`
  - `GET /api/machines/runs/:id/affordances`
  - `POST /api/machines/runs/:id/intents/:intentKey`
- Added deterministic machine-run idempotency so the same machine run key reopens the same workflow instead of creating duplicates
- Added connector helpers for services and frontends:
  - `listMachineTemplates()`
  - `startMachineRun()`
  - `getMachineRun()`
  - `observeMachineRun()`
  - `getMachineAffordances()`
  - `executeMachineIntent()`
- Added the docs-side `machine-runner.html` page so teams can submit idempotent machine jobs, inspect observer-ready output, and copy working integration code
- Linked the new machine side from the main docs homepage
- Added connector unit coverage and smoke coverage for machine templates, idempotent machine runs, and machine observe/affordance payloads

### Professional starter workflow seeding pass

- Moved the builder starter library into a shared module at `apps/api/src/builder-library.js`
- Expanded the starter set into a broader professional catalog covering:
  - prompt-driven briefs and handoffs
  - database health, reads, and execute flows
  - API checks and API-to-session projections
  - file intake and file output flows
  - regex, math, conditional, and aggregation transforms
  - parallel review and delayed follow-up control flows
  - frontend/session feed bootstrap patterns
  - network and credential-backed templates for web research and provider calls
- Added readiness metadata so teams can distinguish:
  - `local`
  - `network`
  - `credentials`
- Added unit coverage for the seeded builder library in `tests/api/builder-library.test.js`
- Tightened smoke validation so the API now asserts the expanded professional template coverage and readiness mix

### Testing and operator tooling pass

- Replaced the loose `npm test` setup with a repo-scoped unit harness:
  - `package.json`
  - `jest.config.cjs`
  - `tests/core/deterministic-intent-surface.test.js`
- Added easier validation scripts:
  - `npm test`
  - `npm run test:smoke`
  - `npm run test:e2e:chromium`
  - `npm run test:verify`
- Added the new runtime-backed storage inspection page at `apps/docs-site/public/storage-manager.html`
- Promoted observer and storage tooling onto the docs hub homepage so the main project surface exposes both clearly
- Updated the docs with a dedicated testing guide in `docs/TESTING.md`
- Tightened UI and coverage:
  - improved `e2e/workflow-builder.spec.js` to test the real builder flow
  - extended `e2e/docs-site.spec.js` and `scripts/api-smoke-test.js` to cover the storage manager page
  - cleaned the live workflows page to lean on intent surfaces instead of list-level manual approve/reject shortcuts

### Scoped channel demo output fix

- Repaired the docs homepage channel demo so the raw, customer, ops, and audit panes render the current snapshot projections instead of relying only on live SSE timing
- Added clearer per-pane summaries and kept live event appends as supplemental output
- Extended `e2e/docs-site.spec.js` so Playwright now boots the channel demo, publishes a message, and verifies the pane outputs render across the docs site

### Deterministic intent surface plugin system pass

- Added the new deterministic hypermedia intent layer as a first-class runtime capability in:
  - `packages/core/src/intent-surface.js`
  - enriched session-kernel descriptors in `packages/core/src/session-kernel.js`
  - enriched approval-session plugin descriptors in `packages/core/src/session-kernel-approval.js`
- Added generic backend endpoints for workflow projection, workflow intent surfaces, combined affordance payloads, and generic intent execution
- Kept the session-kernel approval plugin as the demo plugin proving observer-relative affordances from the same session
- Added a production transaction-approval intent pack so launch and ops flows can consume the same backend-derived affordance model immediately
- Added a shared frontend helper at `apps/docs-site/public/intent-surface-ui.js`
- Integrated backend-derived affordances into:
  - `apps/docs-site/public/session-kernel.html`
  - `apps/bank-ops-web/public/index.html`
  - `apps/docs-site/public/workflows.html`
- Expanded smoke coverage to verify:
  - observer-relative differences through the generic affordance endpoint
  - production launch affordances for low-credit transaction review
  - canonical runtime transitions still execute through queued intents

### Session kernel runtime pass

- Added the new observer-relative tunnel runtime / session kernel architecture:
  - canonical session state stored on top of the existing workflow/head/event/intents spine
  - tunnel memory for bounded carry-forward working context
  - session participants and subscription records
  - observer-relative projections and next-valid intent surfaces
  - receipts, checkpoints, and replay-oriented history
- Added new session-kernel schema support in `infra/db/003_session_kernel.sql`
- Added the core session runtime and approval-session plugin in:
  - `packages/core/src/session-kernel.js`
  - `packages/core/src/session-kernel-approval.js`
- Wired session intent execution through the background worker and reusable intent processor
- Added session-kernel API routes for session create/load, participants, projections, intent surfaces, intent execution, history, checkpoints, and SSE refresh
- Added the new session-kernel demo page at `apps/docs-site/public/session-kernel.html`
- Added the engineering doc in [docs/SESSION_KERNEL_ARCHITECTURE.md](./docs/SESSION_KERNEL_ARCHITECTURE.md)
- Added `AGENTS.md` so the observer-relative runtime model is captured as a project instruction file
- Expanded smoke coverage to validate:
  - session-kernel docs/demo discoverability
  - shared session creation
  - customer vs ops projection differences
  - customer vs ops intent surface differences
  - request-info and approve transitions
  - receipt and checkpoint history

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
