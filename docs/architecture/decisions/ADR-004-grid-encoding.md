# ADR-004: Start grid storage with semantic encoding and reversible decode

## Status
Accepted

## Decision
Use the grid first for dictionary entries, regions, overlays, projection manifests, and reversible text-to-token encoding with lightweight compression.

## Why
This lets the grid become practically useful immediately without forcing large opaque blobs into coordinate storage too early.

## Consequences
- Grid-native features can be demonstrated today.
- Encode/decode paths can be benchmarked and evolved.
- Future richer compression or cipher layers can extend the same token format.
