# Workflow Templates And Observer Guide

This guide covers the newer reusable workflow blocks, preset templates, and the observer view used to inspect background orchestration.

## What Was Added

### Reusable blocks

- `prompt.generate`
- `prompt.provider`
- `api.call`
- `api.call.github`
- `api.call.google_docs`
- `web.search`
- `db.test_connection`
- `db.read`
- `db.execute`
- `file.read_text`
- `file.write_text`
- `file.write_json`
- `transform.template`
- `transform.uppercase`
- `transform.concat`
- `transform.regex`
- `transform.math`
- `transform.conditional`
- `output.shape`
- `context.merge`
- `session.record`
- `artifact.emit`
- `delay.wait`
- `parallel.group`

### New template categories

- generic AI provider requests
- DB connection and query flows
- stored procedure or execute flows
- API call to file and session broadcast
- GitHub API lookup
- Google Docs API lookup
- web research
- DOM and table feed projection patterns

### Observer tooling

- workflow observer endpoint:
  - `GET /api/workflows/:id/observer`
- docs page:
  - `http://localhost:3003/observer-backend.html`

## Block Semantics

### `prompt.provider`

Use this when you want to call an OpenAI-compatible provider instead of the local mock prompt block.

Expected inputs:

- `endpoint`
- `model`
- `apiKey` or a templated variable
- `prompt`
- optional `responsePath`

The result is stored in the selected `outputKey` and can be passed into later steps or emitted as final output.

### `db.test_connection`

Runs a small query such as:

```sql
SELECT 1 as ok
```

Use it to:

- validate the runtime DB is reachable
- measure connection/query latency
- gate later query or execute blocks

### `db.execute`

Runs a trusted statement or stored-procedure-style command.

Examples:

```sql
SELECT NOW() as executed_at
```

```sql
CALL refresh_materialized_view()
```

```sql
SELECT * FROM some_function()
```

### `file.write_json`

Writes a structured payload as JSON so another tool, human, or machine can read the durable output later.

### `output.shape`

Projects a structured object for downstream steps and subscribers.

Use this when you want:

- a stable payload shape for later intents
- a client-friendly view model
- a simple durable shape for session records or file output

### `session.record`

Writes a durable record into workflow context under `context.sessionRecords`.

This is useful when:

- a client UI wants a stable feed it can subscribe to
- another machine needs to observe workflow-produced UI records
- you want a projection separate from raw workflow variables

Session records are stored in workflow context, so they are durable and can be fetched later through the workflow or observer endpoints.

## Template Examples

### Generic AI provider request

Flow:

1. Send prompt to provider
2. Capture provider response
3. Emit final output

Use this when the workflow should call a real model provider instead of the mock prompt block.

### DB connection test and query

Flow:

1. Test DB health
2. Query runtime data
3. Shape a stable output object
4. Store a session record for subscribers

### Web research brief

Flow:

1. Search the web
2. Create a short research summary
3. Store research session record
4. Emit final output

### API call to file and session broadcast

Flow:

1. Call an API
2. Shape a stable projection
3. Save JSON file
4. Persist a session record

### DOM and table feed

Flow:

1. Query rows
2. Shape a headline
3. Save a session record for clients
4. Emit row data

This is the clearest template for client-side DOM and table updates.

## Observer Backend Studio

Open:

- `http://localhost:3003/observer-backend.html`

It shows:

- workflow summary
- current context snapshot
- timeline entries with `contextUsed`
- intents
- claims
- recent events
- session records
- shared docs
- references
- a status-pill example
- a table-binding example

This page is meant to answer:

- what intent is pending or done
- what the orchestrator executed
- what context each step used
- what durable projections were written
- what a client could subscribe to

## DOM And Table Subscription Pattern

### Single element update

```js
const stream = new EventSource(
  `/api/events/stream?subscriptionType=workflow_view&workflowId=${workflowId}&view=ops`
);

stream.onmessage = (event) => {
  const payload = JSON.parse(event.data);
  document.querySelector('#statusPill').textContent = payload.status || 'processing';
};
```

### Table refresh from durable projection

```js
async function refreshObserverTable(workflowId) {
  const snapshot = await fetch(`/api/workflows/${workflowId}/observer`).then((r) => r.json());
  const rows = Array.isArray(snapshot.context.output)
    ? snapshot.context.output
    : snapshot.context.variables?.rows || [];

  renderTable(rows);
}
```

### Hybrid approach

Use SSE for change detection and a one-shot snapshot fetch for full table data:

```js
stream.onmessage = async () => {
  await refreshObserverTable(workflowId);
};
```

This is usually the safest UI pattern:

- event stream tells you when something changed
- snapshot fetch gives you the latest durable truth

## Projection Rules

If you want output to flow cleanly into later steps or client subscribers:

1. keep raw step outputs in `variables`
2. use `output.shape` when you want a stable contract
3. use `session.record` when clients or other machines should observe a durable projection
4. use `artifact.emit` when the workflow should expose a primary output
5. use `file.write_json` when another system should consume a durable file artifact

## Suggested Design Pattern

For most reusable workflows:

1. ingest prompt, refs, docs, or DB state
2. perform prompt, API, DB, or file steps
3. use `output.shape` to stabilize the payload
4. use `session.record` to expose a subscriber-friendly feed
5. optionally write a JSON file
6. optionally emit final output

That gives you:

- a raw execution trace
- a durable shaped result
- a client-facing or machine-facing session-style record
- an optional file artifact

## Related Files

- [`apps/api/src/index.js`](../apps/api/src/index.js)
- [`packages/core/src/builder.js`](../packages/core/src/builder.js)
- [`packages/core/src/runtime.js`](../packages/core/src/runtime.js)
- [`apps/workflow-builder-web/public/index.html`](../apps/workflow-builder-web/public/index.html)
- [`apps/docs-site/public/observer-backend.html`](../apps/docs-site/public/observer-backend.html)
- [`docs/FRONTEND_CONNECTORS_AND_PLUGIN.md`](./FRONTEND_CONNECTORS_AND_PLUGIN.md)
