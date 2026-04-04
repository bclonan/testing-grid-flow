# Grid Research And Validation

Runtime Grid now treats grid/storage theory work as a bounded, versioned validation program instead of an open-ended hypothesis stream.

The governing rule is:

```text
no new theorem, encoding, or overlay counts unless it improves a measured production target
or survives a formal research gate without weakening the live system
```

## Why This Exists

The project already had:

- canonical byte storage
- content-addressed chunk reuse
- deterministic replay
- relative RGBD lattice inspection
- self-repairing manifest and visual artifacts

What it did not yet have was a formal answer to:

- which new ideas are under test
- which domains are included
- which ideas are production-promoted
- which ideas remain research-only
- which ideas failed and should not steer the core

This document defines that missing layer.

## Core Model

The storage/runtime core stays:

```text
raw bytes
-> content-addressed chunks
-> ordered NDJSON topology
-> deterministic replay
```

Everything else is layered over that canonical spine:

- relative RGBD lattice
- generator windows
- torus/boundary overlays
- format-aware summaries and diffs
- compare views
- research scorecards

Those layers are useful, but they are not a second source of truth.

## Domain Taxonomy

The registry now treats the search space as broad but bounded.

Current domain families:

- arithmetic / residue / torus-state
- information theory / entropy / coding
- chunking / dedupe / rolling boundary detection
- signal processing / wavelet / spectral overlays
- graph theory / lattice / topology
- dynamical systems / attractors / recurrence
- text / token / AST / semantic overlays
- JSON / schema / path-aware structure overlays
- archive / container / nested object overlays
- image / video / audio / document overlays
- anomaly / trap / transition detection
- workload / operational cost / replay economics

The machine-readable registry lives at:

- [packages/grid-engine/src/grid-research-registry.json](../packages/grid-engine/src/grid-research-registry.json)

## Two Lanes

Every experiment must declare one lane.

### `production_lane`

Used when the goal is to improve the live system:

- lower new bytes written
- better chunk reuse
- lower replay cost
- lower memory pressure
- faster ingest
- better diff/operator quality
- no integrity loss

### `research_lane`

Used when the goal is explanatory or exploratory:

- invariant quality
- boundary/trap separation
- topological stability
- state-memory interpretation
- theorem-supporting evidence

Promotion rule:

- research-only ideas may remain visible
- they do not change canonical runtime behavior unless they also pass production-lane gates

## Registry Shape

Each experiment record includes:

- `experimentId`
- `version`
- `domainFamily`
- `lane`
- `status`
- `hypothesis`
- `targetTask`
- `corpusFamilies`
- `canonicalBaseline`
- `candidateMethod`
- `metrics`
- `passRule`

The current API exposes:

- `GET /api/grid/research/registry`
- `GET /api/grid/research/results`
- `GET /api/grid/research/summary`

## Corpus Sweep

The current sweep uses a closed but extensible matrix across:

- text
- JSON
- source-like text
- PDF-like payloads
- archive-like payloads
- image fixtures
- audio fixtures
- video fixtures
- mixed snapshots
- pathological cases such as tiny files, repeated bytes, and random bytes

Each corpus has:

- family
- file name
- content type
- base payload
- variant payload
- holdout flag

The live script is:

```powershell
npm run research:grid
```

It writes the latest scorecard to:

- `runtime-data/grid-research/latest-results.json`

## Current Experiments

The first program intentionally focuses on practical substrate questions:

- fixed chunking baseline
- content-defined chunking reuse test
- streamed envelope generation equivalence
- relative RGBD lattice validation
- family-aware overlay pack
- torus/boundary overlay as visualization-only research

## Acceptance Gates

### Always required

- replay remains exact
- content hash identity remains stable
- overlays do not replace canonical truth
- no regression in smoke, unit, or E2E coverage
- no regression in docs/demo usability

### Production lane

An experiment only counts as improved if it beats its baseline on a measured target and stays positive on holdout coverage where relevant.

Examples:

- shared unique byte ratio improves on multiple corpus pairs
- streamed path matches buffered path across all corpora
- family-aware overlays cover enough real corpus families to be useful

### Research lane

Research-only ideas can remain visible when they:

- remain deterministic
- preserve replay correctness
- improve explanation or operator visibility
- do not claim production authority they have not earned

## Current Status

The current sweep is intentionally honest.

- accepted production:
  - fixed chunking baseline
  - streamed dual-ingest equivalence
  - family-aware overlay pack
- visualization-only:
  - relative RGBD lattice
  - torus/boundary overlay
- still running:
  - content-defined chunking reuse improvement

That means the project is not pretending a universal theorem has been proven. It is promoting what measurably helps while preserving the broader theory as a structured research lane.

## Operator Surface

Use:

- `http://localhost:3003/grid-research-ledger.html`

That page shows:

- active hypotheses
- accepted vs running vs visualization-only status
- per-experiment summaries
- corpus families
- production boundary reminders

## Relationship To The Storage Substrate

The storage runtime remains:

- lossless
- content-addressed
- replayable
- observer-relative at retrieval time

The research program exists to improve it, not to destabilize it.
