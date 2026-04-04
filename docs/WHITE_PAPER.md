# Runtime Grid White Paper

## Executive Summary

Runtime Grid is a database-backed orchestration runtime for workflows, shared sessions, observer-relative views, and deterministic intent surfaces. Its core design choice is that canonical state lives in one durable workflow or session anchor, while views, actions, and subscriptions are derived from that state rather than hand-maintained separately in each frontend or service.

This makes the system useful as:

- a workflow engine
- a scoped multi-observer session runtime
- a universal substrate for document-heavy domains
- a transport layer for machine-facing orchestration
- a replayable audit and receipt system

## Core Thesis

The platform is built around this loop:

```text
action or input
  -> intent
  -> durable canonical state
  -> background orchestration
  -> append-only events and receipts
  -> observer-relative projections and next-valid intents
```

The frontend does not own workflow truth.
The worker does not own workflow truth.
The database-backed runtime anchor does.

## Why This Exists

Many systems split process state across too many layers:

- frontend-local UI state
- backend process memory
- ad hoc queue payloads
- denormalized operational tables
- copy-pasted per-role response models

Runtime Grid takes the opposite approach:

- one canonical anchor
- deterministic derived surfaces
- one event/receipt history
- many observer-relative views

## Main Primitives

- `Workflow`
  Canonical durable execution anchor
- `Session`
  Closed shared execution scope with participants and observer-relative views
- `Intent`
  Requested transition or unit of work
- `Projection`
  Derived observer-relative representation
- `Intent Surface`
  Derived next-valid actions for one observer
- `Event`
  Append-only transition record
- `Receipt`
  Durable confirmation of meaningful execution
- `Checkpoint`
  Saved progression point for rebuild or resume
- `Artifact`
  Addressable output or attached source material
- `Subscription`
  Live or durable observer attachment

## Architecture Summary

### API

The API is responsible for:

- creating workflows and sessions
- storing canonical state
- serving projections and affordances
- exposing metrics and storage inspection surfaces

### Worker

The worker is responsible for:

- claiming pending intents
- executing background orchestration
- emitting new events and state transitions

### Postgres

Postgres stores:

- workflows
- heads
- intents
- events
- artifacts
- notes
- schedules
- session subscriptions
- session checkpoints
- session receipts

### UIs and connectors

The browser apps and connector package are intentionally thinner:

- they submit inputs or intents
- they subscribe to projections
- they render server-derived affordances

## Deterministic Intent Surface

A major idea in the system is that the backend ships next-valid actions.

That means:

- customer and ops can see different actions on the same session
- frontend branching logic becomes thinner
- new plugins can extend allowed actions without rewriting every UI

This is effectively hypermedia for workflow execution, but observer-relative and state-deterministic rather than resource-static.

## Session Kernel

The session kernel turns the workflow model into a shared scoped runtime.

Key behaviors:

- many observers can attach to one session id
- each observer gets a different projection
- each observer gets a different next-valid intent surface
- actions still mutate one canonical state

## Universal Substrate

The same runtime can also unify heterogeneous documents and records:

- PDFs
- OCR text
- structured forms
- evidence bundles
- machine-generated records

These can all land in one canonical envelope with:

- source metadata
- entity refs
- artifact refs
- lineage
- workflow/session anchor

That makes the platform suitable for tax, compliance, casework, claims, and other mixed-document domains.

## Grid Storage Substrate

The storage substrate extends the same runtime model into arbitrary file and document persistence.

It provides:

- canonical content identity by hash
- content-addressed chunk reuse
- explicit indexed bindings over canonical content
- replayable NDJSON manifests
- observer-relative retrieval and access checks
- sampled relative RGBD lattice and generator views for inspection

The current storage path now supports both:

- raw streamed uploads for larger machine-driven payloads
- multipart form-data uploads for browser-driven file submission

Both ingest modes land in the same canonical chunked substrate, so transport choice does not change stored identity.

## Grid Research Ledger

The storage/grid layer now has a formal validation program rather than ad hoc theory additions.

That program introduces:

- a machine-readable experiment registry
- explicit `production_lane` and `research_lane` separation
- bounded cross-domain corpus sweeps
- pass/fail promotion gates before a candidate can influence canonical behavior

This keeps the project honest:

- canonical truth remains raw bytes, content-addressed chunks, ordered topology, and deterministic replay
- overlays such as relative RGBD lattices, torus/boundary views, and family-aware diffs are derived layers
- research-only ideas may remain visible, but they do not become authoritative runtime behavior unless they also pass production gates

## Load And Integrity Model

The current repo now supports three meaningful integrity layers:

1. unit tests for deterministic core behavior
2. smoke tests for live API/worker/DB flows
3. Playwright coverage for browser and production-style paths

It also supports local load testing through the benchmark API and runtime metrics surface, which validates:

- benchmark durability
- transaction workflow creation under load
- DB growth
- event and intent pressure

## What Is Production-Shaped

- durable workflow state
- worker-based intent execution
- deterministic observer surfaces
- benchmark durability
- operator metrics and storage inspection
- replay-oriented session history
- content-addressed storage with indexed bindings and repairable convenience artifacts

## What Is Not Yet Fully Production-Ready

- authentication and RBAC
- secrets management
- strict safe policy layer for all builder capabilities
- multi-node shared telemetry for live stream metrics
- distributed load and failover testing

## Conclusion

Runtime Grid is no longer just a demo UI over a few endpoints. It is a coherent runtime with a durable canonical core, observer-relative surface model, machine-facing orchestration path, and a growing operator/tooling story around metrics, storage, replay, and document unification.

The most important architectural rule is still the simplest one:

```text
many observers
one canonical anchor
derived views
durable transitions
```
