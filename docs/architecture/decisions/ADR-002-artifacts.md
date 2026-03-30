# ADR-002: Frontends consume artifacts and heads, not raw grid math

## Status
Accepted

## Decision
Treat artifacts and committed heads as the boundary for frontends, docs, and benchmarks.

## Why
This keeps UIs simple while the grid remains the semantic substrate for dictionary entries, regions, overlays, and projection manifests.

## Consequences
- UI code stays stable as grid internals evolve.
- Docs and benchmarks can replay the same artifacts the apps see.
- The grid can grow in sophistication without breaking app ergonomics.
