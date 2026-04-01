# Observability And Metrics

This guide explains how to observe Runtime Grid as a live system instead of only as a set of APIs or demos.

The runtime should be read in four layers:

1. `workflow id` as the shared grid anchor
2. `stream connections` as live browser/service/process attachments
3. `session subscriptions` as durable observer attachment records
4. `database growth` as the long-lived pressure signal behind events, artifacts, intents, and workflow history

## Core idea

The runtime is not a queue with one consumer and one response.

It is:

```text
intent source -> canonical workflow state -> background execution -> append-only events -> observer-relative projections
```

That means observability must answer:

- how many workflows exist
- what kinds of workflows they are
- how many active stream listeners are attached
- which workflow ids have fan-out
- how many durable session subscriptions exist
- how quickly events and intents are growing
- how large the core tables are becoming

## Runtime metrics endpoint

The API exposes:

```text
GET /api/runtime/metrics
```

The payload includes:

- process metadata
- active SSE stream connection summary
- workflow fan-out by workflow id
- database size
- database connection count
- core table row counts
- workflow counts by status and type
- recent activity counts
- durable session subscription rows
- recent workflow updates

## Live operator page

Open:

```text
http://localhost:3003/runtime-metrics.html
```

This page is the easiest way to read the live grid because it puts the communication model and the metrics together:

- grid snapshot cards
- workflow fan-out table
- live stream connection table
- relation size table
- workflow counts by type and status
- session subscription table
- recent workflow activity

## Reading the grid correctly

### Workflow anchors

Each workflow id is a shared anchor.

If three browsers and one service are all attached to the same workflow id, the system should still have:

- one canonical workflow
- one event history
- one durable state chain
- many relative observers

### Live stream connections

Live stream connections are process-local connections known to the API process.

They are useful for answering:

- how many open SSE listeners exist right now
- which workflow ids are hot
- which views are active
- whether a single workflow is fanning out to many tabs or services

### Durable session subscriptions

Session subscriptions are not the same thing as live SSE connections.

They answer:

- who the session believes is attached
- which participant or observer a connection belongs to
- which transport/view/scope was last active
- what can be replayed or reattached later

### DB growth

DB growth is the long-horizon signal.

These tables matter most:

- `events`
- `artifacts`
- `intents`
- `heads`
- `workflows`
- `session_subscriptions`
- `session_receipts`
- `session_checkpoints`

If `events` grows quickly while workflow count stays nearly flat, the runtime may be emitting too many low-value events.

If `session_subscriptions` grows while live streams stay low, reconnect or cleanup behavior may need work.

If `artifacts` grows unusually fast, builder flows or projection writers may be producing too many versions.

## Communication model

```text
client/service -> API -> workflows/intents/events
worker -> claim -> execute -> heads/artifacts/events
observer -> stream or snapshot -> projection + intent surface
```

The important operational rule is:

```text
the frontend does not own workflow truth
the worker does not own workflow truth
the database-backed workflow does
```

Everything else is an observer, actor, executor, or projection writer around that shared core.

## What to watch first

For local or internal deployments, the most useful starting metrics are:

- active stream connections
- workflow fan-out by workflow id
- events last hour
- intents pending
- database size
- relation sizes for `events`, `artifacts`, and `workflows`

## Limits and current behavior

- live stream metrics are API-process local
- session subscription rows are durable
- database size and relation sizes are authoritative for the connected Postgres instance
- current metrics are optimized for operator visibility, not external monitoring export

For a future production pass, these metrics can be exported to Prometheus, OpenTelemetry, or a dedicated operations pipeline.
