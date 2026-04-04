# Grid Storage Substrate

The grid storage substrate is the runtime-backed demo that treats arbitrary uploaded state as:

```text
raw bytes
-> content-addressed chunks
-> ordered NDJSON manifest
-> graph points, relative RGBD basis deltas, and generator windows
-> state hash
-> storage key
-> workflow/artifact anchor
-> replay / retrieve by key
```

## Purpose

This feature demonstrates that the runtime can:

- accept text or binary payloads
- preserve arbitrary file bytes losslessly
- split bytes into content-addressed chunks
- save an ordered NDJSON manifest for replay
- derive a graph/index layer for inspection and traversal
- derive a relative RGBD lattice so sampled states can be addressed as basis + delta moves
- use the content hash as a stable lookup key
- replay the content from chunk hashes and manifest order
- expose public, role-scoped, or private access
- show storage economics clearly enough to compare:
  - original file size
  - canonical replay size
  - relative index size
  - total stored bytes
  - new bytes written versus reused bytes when dedupe applies

## Main Routes

| Route | Purpose |
|---|---|
| `GET /api/grid/storage` | list recent stored grid objects |
| `GET /api/grid/storage/bindings` | list explicit access bindings layered over canonical content |
| `GET /api/grid/storage/compare?left=...&right=...` | compare two stored versions by chunk reuse and changed regions |
| `POST /api/grid/storage/store` | store text or base64 content |
| `POST /api/grid/storage/upload` | raw streamed binary or multipart form-data upload path for arbitrary file types |
| `POST /api/grid/storage/:storageKey/bind` | create an additional access binding for an existing canonical storage object |
| `GET /api/grid/storage/:storageKey` | load manifest with redacted or full observer-relative response |
| `GET /api/grid/storage/:storageKey/replay` | rebuild content from the ordered chunk manifest |
| `GET /api/grid/storage/:storageKey/content` | retrieve stored raw content when access is granted |
| `GET /api/grid/storage/:storageKey/blob` | stream the original stored file bytes back with the original content type |
| `GET /api/grid/storage/:storageKey/overlay` | retrieve the derived family-aware overlay for the same canonical bytes |
| `GET /api/grid/storage/:storageKey/graph.ndjson` | download the ordered NDJSON replay manifest |
| `GET /api/grid/storage/:storageKey/visual.svg` | retrieve the derived SVG visual artifact for the same stored state |
| `GET /api/grid/storage/bindings/:bindingKey/*` | read the same canonical content through a separate binding-specific access layer |

## Storage Model

Each stored object gets:

- a canonical workflow of type `grid_storage`
- a `grid.storage.manifest` artifact
- a `grid.storage.graph` artifact
- a `grid.storage.visual` artifact
- a raw file written under `runtime-data/grid-storage/<storageKey>.bin`
- a line-delimited manifest written under `runtime-data/grid-storage/<storageKey>.ndjson`
- a rendered SVG visual artifact written under `runtime-data/grid-storage/<storageKey>.svg`
- content-addressed chunk files under `runtime-data/grid-storage/chunks/<chunkHash>.bin`

In the Docker local stack, `runtime-data` is now mounted as a persistent named volume for the API and worker so canonical grid artifacts survive container rebuilds instead of disappearing while Postgres metadata remains.

The `storageKey` is the SHA-256 hash of the raw bytes.

Because the key is content-addressed, the same bytes map back to the same canonical stored object. In the current model:

- re-uploading the same bytes reuses the same canonical storage object
- the originally stored metadata/access policy stays authoritative for that storage key
- later callers get the existing object back instead of mutating its identity in place

That keeps dedupe honest and avoids "same content, different access policy" drift on the same key.

The dual-ingest path now shares one streamed envelope builder:

- raw upload requests can feed the chunk/topology builder directly
- multipart uploads are staged to disk and then replayed through the same streamed builder

That keeps the two transports on one canonical storage path instead of maintaining separate storage logic per transport.

## Binding Model

Bindings solve the next problem cleanly:

- one content hash should stay one canonical stored object
- different consumers may still need different access handles

The binding layer now allows:

- one canonical `storageKey`
- many explicit `bindingKey` objects
- each binding with its own access policy and name
- canonical replay/content bytes still coming from the same underlying storage object
- binding lookup and uniqueness now live in a dedicated indexed `storage_bindings` table

That means:

- the storage key remains the content identity
- the binding key becomes the access/share identity
- bindings do not mutate canonical content metadata in place

The canonical lossless guarantee comes from:

- ordered chunk manifest
- content-addressed chunk bytes
- deterministic state hash validation

The graph point view is an index and inspection surface layered on top of that.

## Representation Economics

Each stored object now reports a representation summary. The important fields are:

- `originalByteLength`
  The original payload size.
- `canonicalReplayByteLength`
  The exact replay footprint required to reconstruct the payload from `unique chunks + NDJSON manifest`.
- `sampledRepresentationByteLength`
  The sampled relative index footprint from `compressed points + RGBD lattice + generators`.
- `totalStoredByteLength`
  Canonical replay bytes plus convenience artifacts such as the SVG visual artifact and optional raw cache file.
- `newUniqueChunkByteLength`
  Bytes newly written as unique chunks for this upload.
- `reusedUniqueChunkByteLength`
  Bytes reused from already-stored chunks.
- `newBytesWrittenThisUpload`
  The total bytes written for this upload, including manifest and visual artifact.

Use these numbers carefully:

- for a novel large binary such as a video, `canonicalReplayByteLength` is usually close to the original size, because the system is preserving the exact payload losslessly
- `sampledRepresentationByteLength` is much smaller, but it is the index/diff layer, not the full canonical truth
- real storage savings grow when related uploads reuse chunk hashes instead of writing fresh bytes
- this is an honest content-addressed replay substrate, not a claim of globally minimal compression

## Access Model

Supported modes:

- `public`
- `role`
- `private`

Optional `shareKey` support can also unlock role/private content.

### Observer-relative behavior

- authorized observers get the full manifest, replay, and stored content
- unauthorized observers still get a manifest shape, but previews are redacted and content retrieval is blocked

That keeps the demo aligned with the broader observer-relative design of the runtime.

## Graph Envelope

The current implementation uses:

- content-addressed chunks for canonical replay
- NDJSON manifest lines for ordered reconstruction
- sampled byte-level compressed point spans for graph inspection
- a relative RGBD basis and delta lattice over sampled points
- generator windows derived from chunk order

The default chunker is now `content-defined`, with `fixed` still available for comparison or deterministic window sizing.

The current graph is intentionally simple and deterministic:

```json
{
  "compressedPoints": [
    {
      "indexStart": 0,
      "indexEnd": 3,
      "count": 4,
      "value": 65,
      "x": 1,
      "y": 4,
      "bucket": 0,
      "channel": "G"
    }
  ],
  "generators": [
    {
      "generatorId": "chunk:0",
      "algorithm": "content-addressed-content-defined",
      "start": 0,
      "length": 65536,
      "bucket": 0,
      "hash": "..."
    }
  ]
}
```

This still does not claim mathematically minimal compression. The stronger claim is:

- arbitrary bytes are preserved losslessly
- replay is deterministic
- addressing is stable by content hash
- graph/index structures remain inspectable and extensible
- chunk dedupe keeps the atomic storage pieces smaller and reusable
- relative RGBD deltas reduce the sampled graph description compared with only absolute points

For larger files, this is the intended split:

- the full payload remains canonical in the content-addressed chunk store
- replay remains exact from manifest + chunk bytes
- the relative RGBD lattice acts as a sampled diff/index layer over representative state windows
- generator windows and chunk hashes give stable anchors for relating small changes back to large files

## Relative RGBD Lattice

To better match the "state as a cube of bases" idea, the sampled graph is also expressed as:

- one basis point
- a run-compressed sequence of relative deltas
- channel transitions over `R`, `G`, `B`, and `D`

That means the sampled graph can be addressed as:

```text
basis point
-> move dx, dy, dz, dbucket, dchannel, dvalue
-> repeat
-> reconstruct sampled state positions
```

This is not a proof of a deep number-theory compression law. It is a deterministic relative-state model that is:

- reversible for the sampled graph
- smaller than storing only absolute sampled points
- easier to inspect as state transitions
- more aligned with direct grid/lattice indexing

## Replay Model

Replay can happen in two ways:

- read the raw stored bytes from the storage path
- rebuild bytes from the ordered NDJSON manifest plus chunk hashes

The replay endpoint returns whether the replayed bytes match the stored manifest hash.

If the canonical manifest or chunk files are missing, the runtime now returns a clear missing-artifact response instead of a generic filesystem crash.

## Version Compare

The compare route and demo panel now show:

- whether two storage keys are identical
- how many unique chunks are shared
- how many bytes are shared through chunk reuse
- which chunk regions changed by ordinal position
- a family-aware summary for text, JSON, and larger binary/media payloads

This is the practical view of "small changes over large files" in the current system.

The compare output also now reports:

- `sharedByteRatioLeft`
- `sharedByteRatioRight`

Those ratios make it easier to see how much of each object is still covered by shared unique chunks.

The compare output also now includes family-aware overlays where available:

- text line/paragraph/token summaries
- JSON top-level and path-aware summaries
- archive entry estimates
- image dimension summaries
- media atom/track-style summaries
- PDF page/object estimates

## Artifact Recovery

The storage runtime now stores enough canonical chunk topology in the workflow artifact layer to repair some missing convenience files.

That means:

- if the NDJSON manifest file is missing, the API can rebuild it from persisted chunk topology or raw cache when available
- if the visual SVG artifact is missing, the API can regenerate it from the same persisted storage envelope
- replay and content retrieval still remain anchored on the canonical content hash and chunk spine

If an older historical row still has metadata but no longer has recoverable canonical runtime artifacts, the API now reports an explicit degraded integrity state instead of surfacing an opaque manifest error. In that case the object is metadata-visible but not replayable until the same bytes are uploaded again under the same content hash.

## Research And Validation

The storage substrate now participates in a formal cross-domain research program:

- registry: `GET /api/grid/research/registry`
- results: `GET /api/grid/research/results`
- summary: `GET /api/grid/research/summary`
- local sweep script: `npm run research:grid`

That program is documented in [GRID_RESEARCH_AND_VALIDATION.md](GRID_RESEARCH_AND_VALIDATION.md).

This is intentionally limited:

- if both the ordered manifest and recoverable chunk topology are gone, exact replay order cannot be reconstructed
- if canonical chunk files are missing and no raw cache exists, the runtime still fails closed

So the practical durability model is:

- canonical identity: `storageKey`
- canonical replay spine: ordered chunk topology + content-addressed chunk bytes
- convenience artifacts: NDJSON and SVG, both repairable when the stored spine is still present

## Dual Ingest

The storage API now accepts both of these transport styles through the same upload route:

- raw streamed request bodies for larger machine or binary uploads
- multipart form-data for browser-friendly file submission flows

Both modes land in the same canonical storage model:

- same content hash
- same content-addressed chunk plan
- same replay and access model
- same graph and artifact outputs

## Demo Page

Open:

- `http://localhost:3003/grid-storage-substrate.html`

Use it to:

1. paste text or upload a file
2. choose `content-defined` or `fixed` chunking
3. pick `public`, `role`, or `private`
4. store the payload
5. inspect the storage key, chunk summary, graph summary, and generator windows
6. inspect the relative RGBD basis and delta lattice
7. inspect the rendered SVG artifact for the same stored state
8. replay by storage key
9. retrieve the stored content
10. open the raw blob route for direct media/file preview
11. fetch the NDJSON replay manifest
12. test retrieval with or without the right role/share key
13. compare original size, canonical replay size, relative index size, total stored bytes, and dedupe/write costs in the representation cards and recent-items table
14. create a second binding over the same storage key without changing canonical content identity
15. compare two versions to inspect shared chunks, changed regions, and family-aware summaries
16. switch between multipart and raw streamed ingest when uploading files

## Code Surfaces

Main implementation files:

- `packages/grid-engine/src/index.js`
- `packages/core/src/runtime.js`
- `apps/api/src/index.js`
- `apps/docs-site/public/grid-storage-substrate.html`

## Important Limits

- this is a real runtime-backed demo, but still optimized for local/internal use
- the upload route now supports both raw streaming and multipart form-data, but very large files would still benefit from a deeper zero-copy or true multipart chunk-processing pass in a future version
- access rules are useful and meaningful, but they are not a replacement for full production auth/RBAC
- the current chunker supports both `content-defined` and `fixed`, but it is still a pragmatic deterministic chunker rather than a globally optimal compression codec
- the relative RGBD lattice intentionally covers the sampled graph/index layer, not the full raw payload directly; the full payload remains lossless in chunk storage
