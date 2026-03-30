# ADR-001: Postgres is the bedrock runtime store

## Status
Accepted

## Decision
Use Postgres as the source of truth for workflows, heads, intents, claims, patch bundles, schedules, schedule runs, artifacts, and events.

## Why
The runtime needs durable replay, ordered commits, recoverable schedules, and multi-process worker coordination.

## Consequences
- Runtime state survives restarts.
- Scheduling and retries are durable.
- Workers can coordinate through claims.
- Read models can be rebuilt from persisted history.
