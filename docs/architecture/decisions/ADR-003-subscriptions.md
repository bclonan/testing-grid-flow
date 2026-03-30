# ADR-003: Subscriptions are filtered views over the event log

## Status
Accepted

## Decision
Support firehose, workflow-scoped, event-type filtered, schedule-focused, artifact-focused, and benchmark-focused subscriptions over the persisted events stream.

## Why
Different consumers need different update granularity. A bank ops app cares about workflow updates, while docs and debugging tools may want the full firehose.

## Consequences
- One persisted log powers many subscriber types.
- Notifications remain hints; the log stays the truth.
- Consumers can reconnect and resume from the last event id.
