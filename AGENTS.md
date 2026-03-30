# AGENTS.md

## Mission
Implement this project as an observer-relative tunnel runtime with a session kernel, tunnel memory, relative projections, relative intent surfaces, replayable events/receipts, and pluggable intents/projections.

## Core rules
- Use the existing repo stack and conventions
- No stubs, no fake implementations, no starter-only code
- Canonical state is mutated only through runtime transitions
- Projection is derived from state
- Intent surfaces are derived from state + observer + policy
- Least exposure by default
- Prefer typed contracts and clean adapters
- Keep persistence, projection, intent resolution, and transport separated
- Build one real end-to-end approval flow proving:
  - same session
  - different observer projections
  - different observer intent surfaces
  - replayable event/receipt trail

## Deliverables
- core runtime code
- schema/migrations if needed
- APIs for session, projection, intent surface, intent execution, history
- wired UI for the example flow
- tests
- concise architecture doc

## Working pattern
1. Inspect repo
2. Summarize reuse points
3. Make implementation plan
4. Implement
5. Run tests/build
6. Summarize files changed and decisions

## Deterministic intent surface enhancement

Add a deterministic hypermedia intent layer to the runtime.

Rules:
- backend ships next-valid intents per observer/session
- frontend renders server-derived affordances where practical
- implement one demo plugin proving the pattern
- integrate the same pattern into the real production launch flow
- new intent packs must be pluggable without rewriting core runtime
