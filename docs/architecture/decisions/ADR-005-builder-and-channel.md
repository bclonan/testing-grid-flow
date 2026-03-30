# ADR-005 — Scoped Channel Demo and Workflow Builder

## Status
Accepted

## Context
We need a clear demonstration that multiple subscribers can observe the same underlying workflow/grid channel while receiving different scoped projections, and we need an initial workflow builder that shows chainable observable tasks on top of the same runtime.

## Decision
- Add a channel demo workflow type that stores shared messages in workflow context.
- Expose a `workflow_view` subscription mode that projects the same event stream into `raw`, `customer`, `ops`, or `audit` views.
- Add a workflow builder UI and API that create a workflow of type `workflow_chain`.
- Execute chain steps sequentially while advancing heads and timeline entries for observability.
- Support safe initial step families: mock AI, text transforms, JSON extraction, file writes, delays, and emitted artifacts.

## Consequences
- The runtime now demonstrates scoped communication over one shared channel without introducing a separate message bus.
- The workflow builder remains intentionally constrained but proves the model for later AI/API task chaining.
- Generated files stay local to the runtime for now and are not treated as the primary system of record.
