# Multi-Server And Arbitrary-Source Workflows

This guide explains how to use Runtime Grid as the orchestrator when your workflow needs to pull from more than one place, subscribe to multiple streams, or track external resources such as databases, file stores, hashed file names, and APIs.

## Core idea

Runtime Grid works best when the workflow is the durable control plane.

That means:

- external systems stay external
- the workflow stores references to them
- builder steps read, transform, merge, and emit outputs
- subscribers observe the workflow through scoped views

Instead of copying everything into one giant payload, keep the workflow state focused on:

- what the source is
- how to reach it
- what was fetched
- what was produced
- what should happen next

## What counts as a "source"

In practice, a source can be any of these:

- a PostgreSQL table or query
- another database or schema
- an internal API
- an external API
- a file path
- a blob/object key
- a hashed file name
- a queue/topic/channel
- a codebase record
- a document or shared note

## Recommended workflow shape

Use the workflow context to track:

- `variables`
- `references`
- `sharedDocs`
- `metadata`

Recommended pattern:

```text
seed input
  -> add references to sources
  -> fetch or query from one or more places
  -> normalize outputs into workflow variables
  -> branch in parallel if useful
  -> merge notes/docs/results back into shared context
  -> emit artifacts or files
  -> stream scoped updates to subscribers
```

## Multi-server pattern

If you need multiple services or connectors, treat each external system as a source reference plus an execution step.

Example source references:

```json
[
  {
    "type": "db",
    "name": "primary-orders",
    "connection": "postgres://orders-host/db",
    "query": "SELECT id, status FROM orders WHERE updated_at > NOW() - INTERVAL '1 day'"
  },
  {
    "type": "api",
    "name": "erp-service",
    "baseUrl": "https://erp.internal.local",
    "path": "/v1/shipments"
  },
  {
    "type": "file",
    "name": "daily-export",
    "path": "runtime-data/exports/2026-03-30.json"
  }
]
```

The current runtime already supports arbitrary references in `createChainWorkflow(...)`.

That means you can seed a workflow with references now, even if a new fetch step still needs to be added.

## Databases

For DB-backed workflows:

1. store the DB reference in `references`
2. use `db.read` for supported reads
3. write the result into `variables`
4. derive later branching from those variables

Example:

```json
{
  "name": "db-fan-in",
  "input": "refresh order state",
  "references": [
    { "type": "db", "name": "orders", "query": "SELECT COUNT(*) AS total FROM orders" },
    { "type": "db", "name": "accounts", "query": "SELECT COUNT(*) AS total FROM accounts" }
  ],
  "steps": [
    { "type": "db.read", "query": "SELECT COUNT(*) AS total FROM orders", "outputKey": "orders" },
    { "type": "db.read", "query": "SELECT COUNT(*) AS total FROM accounts", "outputKey": "accounts" },
    { "type": "transform.template", "template": "orders={{orders.total}} accounts={{accounts.total}}", "outputKey": "summary" }
  ]
}
```

## APIs and arbitrary servers

If you want to call arbitrary APIs or multiple servers, add a dedicated step type in the builder executor.

Recommended shape:

```json
{
  "type": "http.fetch",
  "method": "GET",
  "url": "https://service-a.local/v1/data",
  "headers": {
    "Authorization": "Bearer {{apiToken}}"
  },
  "outputKey": "serviceAResult"
}
```

To support that:

1. open [`apps/api/src/index.js`](../apps/api/src/index.js)
2. extend `executeBuilderAtomicStep(...)`
3. normalize the response into a JSON-safe value
4. store it in `context.variables`
5. add smoke coverage in [`scripts/api-smoke-test.js`](../scripts/api-smoke-test.js)

## Hashed file names and file subscriptions

If your workflow should track generated files or hashed file names, store them as references and outputs instead of hiding them inside ad hoc logs.

Recommended file reference shape:

```json
{
  "type": "file",
  "name": "artifact-report",
  "path": "runtime-data/outputs/report-a13f9b2c.json",
  "hash": "a13f9b2c",
  "contentType": "application/json"
}
```

Good patterns:

- write the file with `file.write_text`
- store the resulting file metadata in `variables` or `references`
- merge a doc entry into `sharedDocs`
- emit an artifact that points back to the file

If you need a file-watcher or hashed-file subscription model, add a step like:

```json
{
  "type": "file.watch",
  "sourceKey": "artifactPath",
  "hashAlgorithm": "sha256",
  "outputKey": "fileState"
}
```

That step does not exist yet, but the runtime is already structured so you can add it cleanly.

## Arbitrary places to subscribe

A subscription target does not have to be only the default SSE workflow stream.

You can model subscriptions around:

- workflow event streams
- file updates
- DB polling checkpoints
- API polling checkpoints
- channel messages
- external queue checkpoints

Recommended rule:

- keep the live subscription mechanism outside the workflow when needed
- store the subscription cursor/checkpoint inside the workflow context

Useful metadata example:

```json
{
  "metadata": {
    "subscriptions": [
      { "type": "workflow_view", "view": "ops" },
      { "type": "file_watch", "path": "runtime-data/outputs/report-a13f9b2c.json" },
      { "type": "db_poll", "name": "orders", "cursorColumn": "updated_at" }
    ]
  }
}
```

## Shared docs and arbitrary references

If multiple branches or servers contribute to the same job, use `sharedDocs` as your accumulation layer.

Example:

```json
{
  "type": "context.merge",
  "target": "sharedDocs",
  "value": [
    {
      "key": "service-a-note",
      "content": "Service A returned {{serviceAResult.total}} records"
    }
  ]
}
```

This is the cleanest way to keep one orchestrator view of many upstream systems.

## Suggested extension strategy

When you need new source types, add them in this order:

1. define a reference shape
2. define a step type that fetches or watches the source
3. write outputs into workflow variables
4. merge important summaries into shared docs
5. emit an artifact or file if downstream systems need a stable output
6. add smoke coverage

## Current best entry points

For implementation:

- [`packages/core/src/runtime.js`](../packages/core/src/runtime.js)
- [`apps/api/src/index.js`](../apps/api/src/index.js)
- [`scripts/api-smoke-test.js`](../scripts/api-smoke-test.js)

For usage:

- [`docs/LOCAL_SETUP_AND_EXTENSION.md`](./LOCAL_SETUP_AND_EXTENSION.md)
- [`docs/AI_TASK_BOT.md`](./AI_TASK_BOT.md)
- [`docs/BUILDER_TRANSFORMS.md`](./BUILDER_TRANSFORMS.md)

## Practical recommendation

If you are deciding between embedding raw external payloads everywhere versus keeping references plus normalized outputs, prefer:

- references for source identity
- variables for immediate step results
- shared docs for accumulated summaries
- artifacts/files for durable outputs

That keeps the orchestrator understandable even when the workflow touches many servers, many DBs, and many file locations.
