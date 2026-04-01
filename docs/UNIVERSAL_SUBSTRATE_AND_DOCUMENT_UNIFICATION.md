# Universal Substrate And Document Unification

Runtime Grid can be used as a universal substrate for document-heavy domains. The idea is simple: arbitrary source material lands once, gets normalized into a canonical envelope, is attached to durable refs and artifacts, and is then orchestrated through observer-relative projections and deterministic intent surfaces instead of being recopied into every downstream workflow.

This is especially useful for domains that mix structured and unstructured records, such as tax, compliance, healthcare claims, case operations, insurance, and investigations. An IRS-style example is helpful because it contains almost every awkward data shape at once:

- structured forms and transcripts
- correspondence and notices
- OCR text from scans
- attachments and evidence bundles
- payment records and ledger rows
- human comments and machine-generated scores

## Core Model

The substrate model is:

```text
source material
  -> canonical envelope
  -> refs + artifacts + lineage
  -> workflow/session anchor
  -> enrich / reconcile / review / transfer intents
  -> observer-relative projections
  -> downstream transfer packs or scoped records
```

The workflow id or session id becomes the shared anchor. The system should avoid creating many competing copies of the same business record.

## Canonical Envelope

Use one normalized envelope shape per ingested document or case bundle.

```json
{
  "source": {
    "kind": "irs.notice",
    "sourceSystem": "upload.portal",
    "sourceId": "notice-cp2000-2025-000184",
    "receivedAt": "2026-04-01T09:18:00Z",
    "contentType": "application/pdf"
  },
  "document": {
    "documentId": "doc_01JIRSNOTICE",
    "title": "CP2000 notice",
    "filingYear": 2024,
    "jurisdiction": "us-federal",
    "checksum": "sha256:...",
    "pages": 7
  },
  "entities": {
    "taxpayer": {
      "tinRef": "ref:tins/primary",
      "name": "A. Rivera"
    },
    "case": {
      "caseRef": "ref:cases/cp2000-2024-184",
      "status": "open"
    },
    "payments": [
      {
        "amount": 2400.12,
        "taxPeriod": "2024-Q4"
      }
    ]
  },
  "artifacts": {
    "binaryRef": "artifact://documents/doc_01JIRSNOTICE/original.pdf",
    "ocrTextRef": "artifact://documents/doc_01JIRSNOTICE/ocr.txt",
    "fieldMapRef": "artifact://documents/doc_01JIRSNOTICE/fields.json"
  },
  "lineage": {
    "workflowId": "wf_...",
    "ingestIntentId": "intent_...",
    "checkpointId": "chk_..."
  }
}
```

This shape is not meant to flatten the whole business domain into one table. It exists to give the orchestrator one deterministic addressable record that later steps can reason from.

## What To Store Where

Use the existing runtime storage surfaces deliberately.

### Workflow context

Use workflow context for:

- normalized fields needed by later intents
- case state
- entity refs
- configuration and execution variables
- linkage to external systems

### Shared docs

Use shared docs for:

- response drafts
- merged case summaries
- structured reconciliation outputs
- case notebooks

### Artifacts

Use artifacts for:

- original PDFs and binary uploads
- OCR outputs
- extracted JSON
- generated response packets
- transfer packages

### Session records

Use session records for:

- UI-scoped but durable overlays
- assistant working sets
- transfer-preparation summaries
- step-specific lightweight state

## IRS-Style Document Types

An IRS-style system may need to unify all of the following:

- returns and schedules
- transcripts
- notices
- taxpayer correspondence
- identity documents
- payment confirmations
- statements and attachments
- machine-generated extraction or risk outputs

The universal substrate approach is to store each source as an artifact plus normalized overlay, then link them through case refs and entity refs.

## Observer-Relative Orchestration

The same substrate should produce different views for different actors.

```text
same workflow id
  -> taxpayer projection
  -> enrolled agent projection
  -> examiner projection
  -> ops projection
  -> audit projection
```

Examples:

- taxpayer sees notice summary, outstanding requests, and allowed submission intents
- enrolled agent sees representation details, evidence requirements, and response-package intents
- examiner sees transcript mismatches, prior notices, and review intents
- ops sees transfer readiness, queue labels, and routing intents
- audit sees receipts, lineage, and redacted traces

This is why canonical state and derived projection should stay separate.

## Transfer Pattern

Downstream systems often do not need full workflow internals. They need a deterministic transfer pack.

```json
{
  "transferPack": {
    "caseRef": "ref:cases/cp2000-2024-184",
    "documentRefs": [
      "artifact://documents/doc_01JIRSNOTICE/original.pdf",
      "artifact://documents/doc_01JOCR/ocr.txt"
    ],
    "entitiesRef": "doc://shared/entities/case-index",
    "projection": "ops-transfer",
    "expectedConsumer": "case-routing-service",
    "receiptRef": "receipt://workflow/wf_.../transfer-pack-01"
  }
}
```

The orchestrator should generate this pack from canonical state plus a chosen projection contract.

## Why This Fits The Existing Runtime

This repo already has the primitives needed for a universal substrate:

- workflow context for normalized business state
- refs and shared docs for cross-step memory
- artifacts for large or binary payloads
- observer-relative projections for least-exposure views
- deterministic intent surfaces for server-derived next actions
- receipts, checkpoints, and events for replay and audit

That means the platform does not need a parallel “document unification system.” The universal substrate is an orchestration mode built from the same core runtime.

## Practical Builder Pattern

```text
input + metadata + refs + doc envelope
  -> file.read_text or ingest upload
  -> transform.regex / structured extraction
  -> context.merge normalized refs
  -> db.read or api.call to enrich external records
  -> parallel.group for validation, scoring, and summarization
  -> artifact.write for packets or transfer bundles
  -> session.record or projection update for UI consumers
```

## Commands

Create a simple unification workflow:

```powershell
curl.exe -X POST http://localhost:3000/api/builder/run `
  -H "Content-Type: application/json" `
  -d "{\"name\":\"IRS substrate ingest\",\"input\":\"Normalize inbound case pack\",\"variables\":{\"domain\":\"tax\"},\"references\":{\"source_case\":\"irs/cp2000/2024/184\"},\"docs\":{\"envelope\":{\"kind\":\"irs.notice\"}},\"steps\":[{\"type\":\"context.merge\",\"source\":{\"caseStage\":\"ingested\"},\"outputKey\":\"merged\"}]}"
```

Inspect the shared observer surface:

```powershell
curl.exe "http://localhost:3000/api/workflows/WORKFLOW_ID/affordances?observerId=examiner-ui&observerRole=ops&includeHistory=true"
```

Inspect storage and growth:

```powershell
curl.exe http://localhost:3000/api/runtime/metrics
curl.exe http://localhost:3000/api/workflows/WORKFLOW_ID/observer
```

## Design Guidance

- keep one canonical substrate per case or bundle
- keep binary artifacts addressable rather than prematurely flattening them
- normalize fields incrementally as enrichment improves
- project views per observer instead of duplicating records
- generate downstream transfer packs from canonical state plus projection contract
- preserve lineage so external consumers can be traced back to source artifacts and receipts

## Related Surfaces

- `http://localhost:3003/universal-substrate.html`
- `http://localhost:3003/storage-manager.html`
- `http://localhost:3003/session-kernel.html`
- `http://localhost:3003/runtime-metrics.html`
