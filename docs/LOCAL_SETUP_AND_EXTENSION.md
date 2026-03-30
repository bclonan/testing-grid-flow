# Local Setup and Extension Guide

This is the authoritative setup document for running and extending the repository locally.

## What the stack includes

The local stack starts these services:

| Service | Port | Purpose |
|---|---:|---|
| PostgreSQL | `5432` | Event store and workflow state |
| API | `3000` | REST endpoints and SSE event streaming |
| Customer UI | `3001` | Customer-facing workflow view |
| Bank Ops UI | `3002` | Ops-facing workflow view |
| Docs site | `3003` | Demo hub and AI Task Bot |
| Workflow Builder | `3004` | Chain builder UI |
| Worker | none | Background intent and schedule processing |

## Prerequisites

- Docker Desktop with Compose enabled
- Node.js 18+ if you want to run scripts from the host
- PowerShell 7+ on Windows if you want to use `START.ps1` and `STOP.ps1`

## Fastest way to run locally

From the repository root:

```powershell
.\START.ps1
```

That script:

1. Starts the Docker Compose stack from `infra/`
2. Waits for API health on `http://localhost:3000/health`
3. Prints the main URLs you need

## Manual local start

```powershell
cd infra
docker compose up -d --build
docker compose ps
curl.exe http://localhost:3000/health
```

If health returns `{"ok":true}`, the stack is ready.

## Stop the stack

```powershell
.\STOP.ps1
```

Or manually:

```powershell
cd infra
docker compose down --remove-orphans
```

## Database setup

The database is initialized automatically from:

- [`infra/db`](../infra/db)

The API and worker use this connection string inside Docker:

```text
postgres://postgres:postgres@db:5432/runtime_grid
```

The Compose file loads environment values from:

- [`infra/.env`](../infra/.env)

Local trusted development enables these builder capabilities:

- `BUILDER_DB_READ_ENABLED=true`
- `BUILDER_UNSAFE_EVAL_ENABLED=true`

For production or any less-trusted environment, disable them unless you have added stronger policy and access controls.

## Basic health checks

Use these after startup:

```powershell
curl.exe http://localhost:3000/health
curl.exe http://localhost:3003/ai-task-bot.html
curl.exe http://localhost:3004/
```

List containers:

```powershell
cd infra
docker compose ps
```

Tail logs:

```powershell
docker compose logs -f api worker db
```

## Run the smoke tests

From the repository root:

```powershell
node scripts/api-smoke-test.js
```

The smoke test covers:

- API health
- seeded accounts
- grid encode/decode
- transaction workflow creation
- builder templates
- builder chains
- advanced chain transforms
- code analysis APIs
- scenario storage
- codebase analysis
- parallel chain execution and shared-doc merging

## How to use the AI Task Bot

Open:

- `http://localhost:3003/ai-task-bot.html`

The page now supports:

- Workflow name
- Task type and priority
- Description
- Primary prompt or seed input
- Optional helper presets
- Initial variables JSON
- References JSON array
- Shared docs JSON array
- Custom chain steps JSON

### Important behavior

The helper cards are only presets now. They do not define the workflow by themselves. The actual run is determined by the JSON steps sent to:

```text
POST /api/builder/run
```

That endpoint now creates the workflow and queues a `chain.run` intent. The worker executes the chain, so builder runs follow the same durable execution path as the rest of the runtime.

## How to use the Workflow Builder

Open:

- `http://localhost:3004`

This is the lighter-weight chain builder. It is still useful for quick builder runs and template experiments, but the AI Task Bot is now the more flexible orchestration surface.

## Extending the chain runtime

Builder chains are created in:

- [`packages/core/src/runtime.js`](../packages/core/src/runtime.js)
- [`apps/api/src/index.js`](../apps/api/src/index.js)

### Current supported context on chain creation

`createChainWorkflow(...)` accepts:

- `name`
- `input`
- `steps`
- `variables`
- `references`
- `docs`
- `metadata`

### Current supported step types

- `ai.mock`
- `db.read`
- `transform.uppercase`
- `transform.template`
- `transform.concat`
- `transform.regex`
- `transform.math`
- `transform.conditional`
- `json.extract`
- `file.write_text`
- `delay.wait`
- `context.merge`
- `parallel.group`
- `artifact.emit`

### Add a new step type

1. Open [`apps/api/src/index.js`](../apps/api/src/index.js)
2. Extend `executeBuilderAtomicStep(...)`
3. If the step needs orchestration across branches, update `executeParallelGroup(...)`
4. Add or extend smoke coverage in [`scripts/api-smoke-test.js`](../scripts/api-smoke-test.js)
5. Update [`BUILDER_TRANSFORMS.md`](./BUILDER_TRANSFORMS.md)

## Hardened local workflow

For repeatable local development:

1. Start the full Compose stack
2. Verify API health before opening the UIs
3. Confirm the worker is running before testing builder chains
4. Run `node scripts/api-smoke-test.js` after backend or builder changes
5. Tail `api` and `worker` logs during chain/runtime work
6. Treat [`README.md`](../README.md) and this guide as the top-level source of truth

## Common issues

### `yaml: mapping values are not allowed in this context`

That was caused by an invalid `depends_on` block in the compose file and is now fixed in:

- [`infra/docker-compose.yml`](../infra/docker-compose.yml)

### Worker logs `ECONNREFUSED` on startup

The worker now waits for the database before polling. If you still see failures, confirm:

```powershell
cd infra
docker compose ps
docker compose logs worker db
```

### Builder workflow is stuck in `pending`

Builder workflows are now executed by the worker through a queued `chain.run` intent. If a builder run does not advance, check:

```powershell
cd infra
docker compose ps
docker compose logs worker api
```

### AI Task Bot shows `Unexpected token '<'`

That was caused by the old UI posting to a missing endpoint and trying to parse HTML as JSON. The bot now posts to `/api/builder/run` and validates JSON responses.

## Related docs

- [AI Task Bot](./AI_TASK_BOT.md)
- [Builder transforms](./BUILDER_TRANSFORMS.md)
- [API reference](./API_REFERENCE.md)
- [Multi-server and arbitrary-source workflows](./MULTI_SERVER_AND_SOURCE_WORKFLOWS.md)
- [Production readiness](./PRODUCTION_READINESS.md)
- [Troubleshooting](./TROUBLESHOOTING.md)
