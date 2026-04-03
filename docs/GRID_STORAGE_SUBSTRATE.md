# Grid Storage Substrate

The grid storage substrate is the runtime-backed demo that treats arbitrary uploaded state as:

```text
raw bytes
-> graph points
-> compressed point spans
-> generator windows
-> state hash
-> storage key
-> workflow/artifact anchor
-> replay / retrieve by key
```

## Purpose

This feature demonstrates that the runtime can:

- accept text or binary payloads
- reduce them into a deterministic point graph
- save the raw bytes and the graph envelope
- use the content hash as a stable lookup key
- replay the content from compressed graph data
- expose public, role-scoped, or private access

## Main Routes

| Route | Purpose |
|---|---|
| `GET /api/grid/storage` | list recent stored grid objects |
| `POST /api/grid/storage/store` | store text or base64 content |
| `GET /api/grid/storage/:storageKey` | load manifest with redacted or full observer-relative response |
| `GET /api/grid/storage/:storageKey/replay` | rebuild content from compressed graph points |
| `GET /api/grid/storage/:storageKey/content` | retrieve stored raw content when access is granted |

## Storage Model

Each stored object gets:

- a canonical workflow of type `grid_storage`
- a `grid.storage.manifest` artifact
- a `grid.storage.graph` artifact
- a raw file written under `runtime-data/grid-storage/<storageKey>.bin`

The `storageKey` is the SHA-256 hash of the raw bytes.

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

- byte-level points
- compressed point spans for repeated adjacent values
- fixed-size generator windows

The current graph is intentionally simple:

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
      "generatorId": "g0",
      "algorithm": "byte-window",
      "start": 0,
      "length": 64,
      "bucket": 0,
      "hash": "..."
    }
  ]
}
```

This is not claiming mathematically minimal compression. It is a deterministic graph-friendly encoding that is easy to inspect, replay, and extend.

## Replay Model

Replay can happen in two ways:

- read the raw stored bytes from the storage path
- rebuild bytes from `grid.storage.graph.compressedPoints`

The replay endpoint returns whether the replayed bytes match the stored manifest hash.

## Demo Page

Open:

- `http://localhost:3003/grid-storage-substrate.html`

Use it to:

1. paste text or upload a file
2. pick `public`, `role`, or `private`
3. store the payload
4. inspect the storage key, graph summary, and generator windows
5. replay by storage key
6. test retrieval with or without the right role/share key

## Code Surfaces

Main implementation files:

- `packages/grid-engine/src/index.js`
- `packages/core/src/runtime.js`
- `apps/api/src/index.js`
- `apps/docs-site/public/grid-storage-substrate.html`

## Important Limits

- this is a real runtime-backed demo, but still optimized for local/internal use
- the current upload path uses JSON bodies, so very large files should move to streaming or multipart handling in a future pass
- access rules are useful and meaningful, but they are not a replacement for full production auth/RBAC
